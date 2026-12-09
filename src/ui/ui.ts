/** واجهة المستخدم: HUD + القوائم + الشاشات */

import type { Difficulty, GamePhase, QualityLevel, TowerType } from '../core/types';
import { bus } from '../core/events';
import { audio } from '../audio/audio';
import { loadSave, persistSave, type SaveData } from '../core/settings';
import { TOWER_DEFS, TOWER_ORDER } from '../entities/tower';
import { ENEMY_NAMES } from '../entities/enemy';
import { WAVES } from '../game/waves';
import type { Game } from '../game/game';

export interface UiHooks {
  applyQuality(q: QualityLevel): void;
  startBattle(d: Difficulty): void;
}

const TOWER_GLYPHS: Record<TowerType, string> = {
  sniper: '⌖',
  flame: '◈',
  frost: '❄',
  storm: '✦',
};

const ABILITY_GLYPHS: Record<string, string> = {
  strike: '⚔',
  dash: '»',
  shield: '⛨',
  blast: '✹',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, cls?: string, html?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

export class UI {
  save: SaveData;
  private game: Game;
  private hooks: UiHooks;
  private root: HTMLElement;

  // عناصر HUD
  private hudTop!: HTMLElement;
  private waveTitle!: HTMLElement;
  private waveSub!: HTMLElement;
  private prepFill!: HTMLElement;
  private prepBarWrap!: HTMLElement;
  private startWaveBtn!: HTMLElement;
  private ashEl!: HTMLElement;
  private keepBar!: HTMLElement;
  private keepText!: HTMLElement;
  private heroCard!: HTMLElement;
  private heroHpBar!: HTMLElement;
  private heroHpText!: HTMLElement;
  private heroLevel!: HTMLElement;
  private xpFill!: HTMLElement;
  private abilityBar!: HTMLElement;
  private abilityEls = new Map<string, { fill: HTMLElement; text: HTMLElement; root: HTMLElement }>();
  private buildBar!: HTMLElement;
  private buildBtns = new Map<TowerType, HTMLButtonElement>();
  private towerPanel!: HTMLElement;
  private towerPanelName!: HTMLElement;
  private towerPanelLv!: HTMLElement;
  private towerStats!: HTMLElement;
  private upgradeBtn!: HTMLButtonElement;
  private sellBtn!: HTMLButtonElement;
  private toastContainer!: HTMLElement;
  private bannerWrap!: HTMLElement;
  private cornerHint!: HTMLElement;

  // الشاشات
  private screens = new Map<string, HTMLElement>();
  private currentScreen: string | null = 'menu';
  private settingsReturn: 'menu' | 'pause' = 'menu';
  private segButtons = new Map<string, HTMLButtonElement[]>();

  constructor(root: HTMLElement, game: Game, hooks: UiHooks) {
    this.root = root;
    this.game = game;
    this.hooks = hooks;
    this.save = loadSave();
    audio.sfxVolume = this.save.settings.sfxVolume;
    audio.musicVolume = this.save.settings.musicVolume;

    this.buildHud();
    this.buildScreens();
    this.bindBus();
    this.applyPhase('menu');
  }

  // ══════════ البناء ══════════

  private buildHud(): void {
    this.hudTop = el('div', 'hud-top hidden');

    // بطاقة الموجة (يمين)
    const waveCard = el('div', 'card wave-card clickable');
    this.waveTitle = el('div', 'wave-title', 'الموجة —');
    this.waveSub = el('div', 'wave-sub', '');
    this.prepBarWrap = el('div', 'prep-bar', '<i style="width:100%"></i>');
    this.prepFill = this.prepBarWrap.firstElementChild as HTMLElement;
    this.startWaveBtn = el('button', 'btn primary', 'ابدأ الموجة الآن ⚔');
    (this.startWaveBtn as HTMLElement).style.marginTop = '9px';
    (this.startWaveBtn as HTMLElement).style.width = '100%';
    this.startWaveBtn.addEventListener('click', () => {
      audio.unlock();
      audio.play('uiClick');
      this.game.startWaveNow();
    });
    waveCard.append(this.waveTitle, this.waveSub, this.prepBarWrap, this.startWaveBtn);

    // بطاقة الموارد (يسار)
    const statsCard = el('div', 'card stats-card');
    const ashRow = el('div', 'stat-row');
    ashRow.innerHTML = '<span>الرماد</span>';
    this.ashEl = el('span', 'ash-count', '<i class="ash-icon"></i> 0');
    ashRow.appendChild(this.ashEl);
    const keepRow = el('div', 'stat-row');
    keepRow.innerHTML = '<span>صحة النواة</span>';
    this.keepBar = el('div', 'hp-bar', '<i></i><span></span>');
    this.keepText = this.keepBar.querySelector('span')!;
    keepRow.appendChild(this.keepBar);
    statsCard.append(ashRow, keepRow);

    this.hudTop.append(waveCard, statsCard);
    this.root.appendChild(this.hudTop);

    // بطاقة البطل
    this.heroCard = el('div', 'card hero-card hidden');
    const heroName = el('div', 'hero-name');
    heroName.innerHTML = '<span>الحارس الأخير</span>';
    this.heroLevel = el('span', 'level-badge', 'المستوى 1');
    heroName.appendChild(this.heroLevel);
    this.heroHpBar = el('div', 'hp-bar', '<i></i><span></span>');
    this.heroHpText = this.heroHpBar.querySelector('span')!;
    this.xpFill = el('div', 'xp-bar', '<i style="width:0%"></i>').firstElementChild as HTMLElement;
    this.heroCard.append(heroName, this.heroHpBar, this.xpFill);
    this.root.appendChild(this.heroCard);

    // شريط المهارات
    this.abilityBar = el('div', 'ability-bar hidden');
    const abilities = [
      { id: 'strike', key: 'LMB', name: 'ضربة الطاقة' },
      { id: 'dash', key: 'Shift', name: 'اندفاع الحارس' },
      { id: 'shield', key: 'E', name: 'درع النواة' },
      { id: 'blast', key: 'Q', name: 'انفجار الرماد' },
    ];
    for (const a of abilities) {
      const slot = el('div', 'ability ready');
      slot.title = a.name;
      slot.innerHTML = `
        <span class="glyph">${ABILITY_GLYPHS[a.id]}</span>
        <span class="key">${a.key}</span>
        <span class="cd-fill"></span>
        <span class="cd-text"></span>`;
      const fill = slot.querySelector('.cd-fill') as HTMLElement;
      const text = slot.querySelector('.cd-text') as HTMLElement;
      this.abilityEls.set(a.id, { fill, text, root: slot });
      this.abilityBar.appendChild(slot);
    }
    this.root.appendChild(this.abilityBar);

    // شريط البناء
    this.buildBar = el('div', 'build-bar hidden');
    const hint = el('div', 'hint', 'اختر نوع البرج — أو اضغط 1 – 4');
    this.buildBar.appendChild(hint);
    for (const type of TOWER_ORDER) {
      const def = TOWER_DEFS[type];
      const btn = el('button', 'tower-btn') as HTMLButtonElement;
      btn.innerHTML = `
        <span class="t-key">${TOWER_ORDER.indexOf(type) + 1}</span>
        <span class="t-glyph" style="color:#${def.color.toString(16).padStart(6, '0')}">${TOWER_GLYPHS[type]}</span>
        <span class="t-name">${def.name}</span>
        <span class="t-cost"><i class="ash-icon"></i>${def.levels[0].cost}</span>
        <span class="t-desc">${def.desc}</span>`;
      btn.addEventListener('click', () => {
        audio.unlock();
        const r = this.game.tryBuild(type);
        if (!r.ok) {
          audio.play('uiDeny');
          if (r.reason) this.toast(r.reason, 'bad');
        }
      });
      this.buildBtns.set(type, btn);
      this.buildBar.appendChild(btn);
    }
    this.root.appendChild(this.buildBar);

    // بطاقة البرج المحدد
    this.towerPanel = el('div', 'tower-panel hidden');
    const h3 = el('h3');
    this.towerPanelName = el('span', '', '—');
    this.towerPanelLv = el('span', 'lv', 'المستوى 1');
    h3.append(this.towerPanelName, this.towerPanelLv);
    this.towerStats = el('div', 'stats-grid');
    this.upgradeBtn = el('button', 'btn primary', 'ترقية') as HTMLButtonElement;
    this.sellBtn = el('button', 'btn danger', 'بيع') as HTMLButtonElement;
    this.upgradeBtn.addEventListener('click', () => {
      audio.unlock();
      const r = this.game.tryUpgrade();
      if (!r.ok) {
        audio.play('uiDeny');
        if (r.reason) this.toast(r.reason, 'bad');
      } else audio.play('upgrade');
    });
    this.sellBtn.addEventListener('click', () => {
      audio.unlock();
      const r = this.game.trySell();
      if (!r.ok) {
        audio.play('uiDeny');
        if (r.reason) this.toast(r.reason, 'bad');
      }
    });
    const actions = el('div', 'actions');
    actions.append(this.upgradeBtn, this.sellBtn);
    this.towerPanel.append(h3, this.towerStats, actions);
    this.root.appendChild(this.towerPanel);

    // التنبيهات واللافتات
    this.toastContainer = el('div', 'toast-container');
    this.root.appendChild(this.toastContainer);
    this.bannerWrap = el('div');
    this.root.appendChild(this.bannerWrap);

    this.cornerHint = el('div', 'corner-hint hidden', 'Esc — إيقاف مؤقت · عجلة الفأرة: تقريب · زر وسطي: تحريك الكاميرا');
    this.root.appendChild(this.cornerHint);
  }

  private buildScreens(): void {
    // ─── القائمة الرئيسية ───
    const menu = el('div', 'screen');
    const menuPanel = el('div', 'panel');
    menuPanel.innerHTML = `
      <div class="title-block">
        <div class="ar">حصون الرماد: آخر حارس</div>
        <div class="en">ASHENKEEP · THE LAST WARDEN</div>
        <div class="tagline">أنت القائد، وأنت المقاتل، وأنت المسؤول عن بقاء الحصن.</div>
      </div>`;
    const menuBtns = el('div', 'menu-buttons');

    // اختيار الصعوبة
    const diffRow = el('div', 'setting-row');
    diffRow.innerHTML = '<div class="label">الصعوبة<small>تؤثر على صحة الأعداء والضرر والرماد</small></div>';
    const diffSeg = this.makeSeg([
      { id: 'easy', label: 'سهل' },
      { id: 'normal', label: 'متوسط' },
      { id: 'hard', label: 'قاتل', disabled: !this.save.hardUnlocked },
    ], this.save.settings.difficulty, (id) => {
      this.save.settings.difficulty = id as Difficulty;
      persistSave(this.save);
      audio.play('uiClick');
    });
    diffRow.appendChild(diffSeg);
    menuBtns.appendChild(diffRow);

    const startBtn = el('button', 'btn primary', 'ابدأ الدفاع ⚔');
    startBtn.addEventListener('click', () => {
      audio.unlock();
      audio.play('uiClick');
      this.hooks.startBattle(this.save.settings.difficulty);
    });
    const settingsBtn = el('button', 'btn', 'الإعدادات ⚙');
    settingsBtn.addEventListener('click', () => {
      audio.unlock();
      audio.play('uiClick');
      this.settingsReturn = 'menu';
      this.showScreen('settings');
    });
    menuBtns.append(startBtn, settingsBtn);
    menuPanel.appendChild(menuBtns);

    const tips = el('div', 'tips');
    tips.innerHTML = `
      <b>التحكم:</b> <kbd>WASD</kbd> حركة · زر الفأرة الأيسر ضربة · <kbd>Q</kbd> انفجار الرماد ·
      <kbd>E</kbd> درع النواة · <kbd>Shift</kbd> اندفاع · زر أيمن: أمر حركة ·
      <kbd>Space</kbd> استدعاء مبكر للموجة (مكافأة رماد)`;
    menuPanel.appendChild(tips);
    menu.appendChild(menuPanel);
    this.addScreen('menu', menu);

    // ─── الإعدادات ───
    const settings = el('div', 'screen');
    const sPanel = el('div', 'panel');
    sPanel.innerHTML = '<h2>الإعدادات</h2>';

    const qRow = el('div', 'setting-row');
    qRow.innerHTML = '<div class="label">جودة الرسوم<small>الأعلى = ظلال وجزيئات أكثر</small></div>';
    const qSeg = this.makeSeg([
      { id: 'low', label: 'منخفضة' },
      { id: 'medium', label: 'متوسطة' },
      { id: 'high', label: 'عالية' },
    ], this.save.settings.quality, (id) => {
      this.save.settings.quality = id as QualityLevel;
      persistSave(this.save);
      this.hooks.applyQuality(this.save.settings.quality);
      audio.play('uiClick');
    });
    qRow.appendChild(qSeg);
    sPanel.appendChild(qRow);

    const sfxRow = el('div', 'setting-row');
    sfxRow.innerHTML = '<div class="label">مستوى المؤثرات</div>';
    const sfx = el('input') as HTMLInputElement;
    sfx.type = 'range'; sfx.min = '0'; sfx.max = '100';
    sfx.value = String(Math.round(this.save.settings.sfxVolume * 100));
    sfx.addEventListener('input', () => {
      this.save.settings.sfxVolume = Number(sfx.value) / 100;
      audio.setSfxVolume(this.save.settings.sfxVolume);
      persistSave(this.save);
    });
    sfxRow.appendChild(sfx);
    sPanel.appendChild(sfxRow);

    const musRow = el('div', 'setting-row');
    musRow.innerHTML = '<div class="label">مستوى الموسيقى</div>';
    const mus = el('input') as HTMLInputElement;
    mus.type = 'range'; mus.min = '0'; mus.max = '100';
    mus.value = String(Math.round(this.save.settings.musicVolume * 100));
    mus.addEventListener('input', () => {
      this.save.settings.musicVolume = Number(mus.value) / 100;
      audio.setMusicVolume(this.save.settings.musicVolume);
      persistSave(this.save);
    });
    musRow.appendChild(mus);
    sPanel.appendChild(musRow);

    const shakeRow = el('div', 'setting-row');
    shakeRow.innerHTML = '<div class="label">اهتزاز الكاميرا<small>عند الانفجارات والضربات الثقيلة</small></div>';
    const shakeSeg = this.makeSeg([
      { id: 'on', label: 'مفعّل' },
      { id: 'off', label: 'معطّل' },
    ], this.save.settings.cameraShake ? 'on' : 'off', (id) => {
      this.save.settings.cameraShake = id === 'on';
      persistSave(this.save);
      audio.play('uiClick');
    });
    shakeRow.appendChild(shakeSeg);
    sPanel.appendChild(shakeRow);

    const backBtn = el('button', 'btn primary', 'رجوع');
    backBtn.style.marginTop = '18px';
    backBtn.style.width = '100%';
    backBtn.addEventListener('click', () => {
      audio.play('uiClick');
      this.showScreen(this.settingsReturn);
    });
    sPanel.appendChild(backBtn);
    settings.appendChild(sPanel);
    this.addScreen('settings', settings);

    // ─── الإيقاف المؤقت ───
    const pause = el('div', 'screen');
    const pPanel = el('div', 'panel');
    pPanel.innerHTML = '<h2>الحصن موقوف</h2>';
    const pBtns = el('div', 'menu-buttons');
    const resumeBtn = el('button', 'btn primary', 'استئناف');
    resumeBtn.addEventListener('click', () => { audio.play('uiClick'); this.game.resume(); });
    const restartBtn = el('button', 'btn', 'إعادة المعركة');
    restartBtn.addEventListener('click', () => {
      audio.play('uiClick');
      this.hooks.startBattle(this.save.settings.difficulty);
    });
    const pSettingsBtn = el('button', 'btn', 'الإعدادات ⚙');
    pSettingsBtn.addEventListener('click', () => {
      audio.play('uiClick');
      this.settingsReturn = 'pause';
      this.showScreen('settings');
    });
    const quitBtn = el('button', 'btn danger', 'القائمة الرئيسية');
    quitBtn.addEventListener('click', () => { audio.play('uiClick'); this.game.toMenu(); });
    pBtns.append(resumeBtn, restartBtn, pSettingsBtn, quitBtn);
    pPanel.appendChild(pBtns);
    pause.appendChild(pPanel);
    this.addScreen('pause', pause);

    // ─── النصر ───
    const victory = el('div', 'screen');
    const vPanel = el('div', 'panel');
    vPanel.innerHTML = `
      <h2 class="good">صمد الحصن! ⚒</h2>
      <p style="color:var(--text-dim);font-size:14px">سقط «حارس الفراغ»… ونواة الرماد ما زالت مشتعلة.</p>
      <div class="result-stats">
        <div><span>الموجات</span><b id="v-waves">10/10</b></div>
        <div><span>قتلى</span><b id="v-kills">0</b></div>
        <div><span>مستوى البطل</span><b id="v-level">1</b></div>
      </div>`;
    const vBtns = el('div', 'menu-buttons');
    const againBtn = el('button', 'btn primary', 'معركة جديدة');
    againBtn.addEventListener('click', () => {
      audio.play('uiClick');
      this.hooks.startBattle(this.save.settings.difficulty);
    });
    const vMenuBtn = el('button', 'btn', 'القائمة الرئيسية');
    vMenuBtn.addEventListener('click', () => { audio.play('uiClick'); this.game.toMenu(); });
    vBtns.append(againBtn, vMenuBtn);
    vPanel.appendChild(vBtns);
    victory.appendChild(vPanel);
    this.addScreen('victory', victory);

    // ─── الهزيمة ───
    const defeat = el('div', 'screen');
    const dPanel = el('div', 'panel');
    dPanel.innerHTML = `
      <h2 class="bad">سقطت النواة…</h2>
      <p style="color:var(--text-dim);font-size:14px">انطفأ الضوء الأخير في الحصن — لكن الحارس يعود دائماً.</p>
      <div class="result-stats">
        <div><span>صمدت حتى</span><b id="d-wave">—</b></div>
        <div><span>قتلى</span><b id="d-kills">0</b></div>
        <div><span>المستوى</span><b id="d-level">1</b></div>
      </div>`;
    const dBtns = el('div', 'menu-buttons');
    const retryBtn = el('button', 'btn primary', 'أعد المحاولة');
    retryBtn.addEventListener('click', () => {
      audio.play('uiClick');
      this.hooks.startBattle(this.save.settings.difficulty);
    });
    const dMenuBtn = el('button', 'btn', 'القائمة الرئيسية');
    dMenuBtn.addEventListener('click', () => { audio.play('uiClick'); this.game.toMenu(); });
    dBtns.append(retryBtn, dMenuBtn);
    dPanel.appendChild(dBtns);
    defeat.appendChild(dPanel);
    this.addScreen('defeat', defeat);
  }

  private makeSeg(
    opts: { id: string; label: string; disabled?: boolean }[],
    active: string,
    onPick: (id: string) => void,
  ): HTMLElement {
    const seg = el('div', 'seg');
    const btns: HTMLButtonElement[] = [];
    for (const o of opts) {
      const b = el('button', o.id === active ? 'on' : '', o.label) as HTMLButtonElement;
      b.disabled = !!o.disabled;
      if (o.disabled) b.title = 'تُفتح بالفوز في المعركة الأولى';
      b.addEventListener('click', () => {
        btns.forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        onPick(o.id);
      });
      btns.push(b);
      seg.appendChild(b);
    }
    this.segButtons.set(active + opts.map((o) => o.id).join(), btns);
    return seg;
  }

  private addScreen(id: string, node: HTMLElement): void {
    node.classList.add('hidden');
    this.root.appendChild(node);
    this.screens.set(id, node);
  }

  private bindBus(): void {
    bus.on('toast', ({ text, kind }) => this.toast(text, kind));
    bus.on('waveStart', ({ wave, banner }) => {
      this.showBanner(banner, `تتحصن الأبراج — صدّ ${wave} من ${WAVES.length}`);
    });
    bus.on('bossSpawn', () => {
      this.showBanner('⚠ حارس الفراغ ظهر ⚠', 'استعد للضربة الكبرى — إسناده يتبعه', true);
    });
    bus.on('victory', () => {
      this.save.victories++;
      this.save.furthestWave = WAVES.length;
      this.save.hardUnlocked = true;
      // فتح الصعوبة القاتلة في القائمة
      persistSave(this.save);
      this.refreshVicStats();
      this.showScreen('victory');
      // تحديث أزرار الصعوبة
      const hardBtns = [...this.screens.get('menu')!.querySelectorAll('.seg button')];
      const hardBtn = hardBtns[hardBtns.length - 1] as HTMLButtonElement | undefined;
      if (hardBtn) {
        hardBtn.disabled = false;
        hardBtn.title = '';
      }
    });
    bus.on('defeat', () => {
      if (this.game.wave > this.save.furthestWave) this.save.furthestWave = this.game.wave;
      persistSave(this.save);
      this.refreshDefStats();
      this.showScreen('defeat');
    });
    bus.on('phaseChange', ({ phase }) => this.applyPhase(phase as GamePhase));
  }

  private refreshVicStats(): void {
    const set = (id: string, v: string) => {
      const n = this.screens.get('victory')!.querySelector('#' + id);
      if (n) n.textContent = v;
    };
    set('v-kills', String(this.game.kills));
    set('v-level', String(this.game.hero.level));
    set('v-waves', `${WAVES.length}/${WAVES.length}`);
  }

  private refreshDefStats(): void {
    const set = (id: string, v: string) => {
      const n = this.screens.get('defeat')!.querySelector('#' + id);
      if (n) n.textContent = v;
    };
    set('d-kills', String(this.game.kills));
    set('d-level', String(this.game.hero.level));
    set('d-wave', `الموجة ${Math.max(1, this.game.wave)}`);
  }

  // ══════════ الحالة ══════════

  private applyPhase(phase: GamePhase): void {
    const inBattle = phase === 'prep' || phase === 'combat' || phase === 'paused';
    this.hudTop.classList.toggle('hidden', !inBattle);
    this.heroCard.classList.toggle('hidden', !inBattle);
    this.abilityBar.classList.toggle('hidden', !inBattle);
    this.cornerHint.classList.toggle('hidden', !inBattle);
    if (phase !== 'prep' && phase !== 'combat') {
      this.buildBar.classList.add('hidden');
      this.towerPanel.classList.add('hidden');
    }

    const screenFor: Record<string, string | null> = {
      menu: 'menu',
      paused: 'pause',
      won: 'victory',
      lost: 'defeat',
      prep: null,
      combat: null,
    };
    const target = screenFor[phase] ?? null;
    if (target !== this.currentScreen) this.showScreen(target);
  }

  /** معالجة مفتاح Esc */
  escape(): void {
    if (this.currentScreen === 'settings') {
      audio.play('uiClick');
      this.showScreen(this.settingsReturn);
      return;
    }
    if (this.game.phase === 'prep' || this.game.phase === 'combat') {
      audio.play('uiClick');
      this.game.pause();
    } else if (this.game.phase === 'paused') {
      audio.play('uiClick');
      this.game.resume();
    }
  }

  showScreen(id: string | null): void {
    for (const [key, node] of this.screens) {
      node.classList.toggle('hidden', key !== id);
    }
    this.currentScreen = id;
  }

  toast(text: string, kind: 'info' | 'good' | 'bad' | 'boss' = 'info'): void {
    const t = el('div', `toast ${kind}`, text);
    this.toastContainer.appendChild(t);
    window.setTimeout(() => t.remove(), 3200);
    // احتفاظ بـ 4 تنويبات كحد أقصى
    while (this.toastContainer.children.length > 4) {
      this.toastContainer.firstElementChild?.remove();
    }
  }

  private showBanner(title: string, sub: string, boss = false): void {
    this.bannerWrap.innerHTML = '';
    const b = el('div', boss ? 'banner boss' : 'banner', `<h2>${title}</h2><p>${sub}</p>`);
    this.bannerWrap.appendChild(b);
    window.setTimeout(() => b.remove(), 3100);
  }

  // ══════════ التحديث كل إطار ══════════

  update(): void {
    const g = this.game;
    const phase = g.phase;
    if (phase === 'menu' || phase === 'won' || phase === 'lost') return;

    // الموارد والنواة
    this.ashEl.innerHTML = `<i class="ash-icon"></i> ${g.ash}`;
    const keepRatio = g.keep.hp / g.keep.maxHp;
    (this.keepBar.querySelector('i') as HTMLElement).style.width = `${keepRatio * 100}%`;
    this.keepBar.classList.toggle('low', keepRatio < 0.35);
    this.keepText.textContent = `${Math.ceil(g.keep.hp)} / ${g.keep.maxHp}`;

    // البطل
    const heroRatio = g.hero.hp / g.hero.maxHp;
    (this.heroHpBar.querySelector('i') as HTMLElement).style.width = `${heroRatio * 100}%`;
    this.heroHpBar.classList.toggle('low', heroRatio < 0.35);
    this.heroHpText.textContent = g.hero.dead
      ? `إعادة ظهور… ${Math.ceil(g.hero.respawnTimer)}`
      : `${Math.ceil(g.hero.hp)} / ${g.hero.maxHp}`;
    this.heroLevel.textContent = `المستوى ${g.hero.level}`;
    this.xpFill.style.width = `${Math.min(100, (g.hero.xp / g.hero.xpNext) * 100)}%`;

    // المهارات
    for (const a of g.hero.abilities) {
      const refs = this.abilityEls.get(a.id);
      if (!refs) continue;
      const pct = a.remaining > 0 ? (a.remaining / a.cd) * 100 : 0;
      refs.fill.style.height = `${pct}%`;
      refs.text.textContent = a.remaining > 0.6 ? String(Math.ceil(a.remaining)) : '';
      refs.root.classList.toggle('ready', a.remaining <= 0);
    }

    // بطاقة الموجة
    if (phase === 'prep') {
      this.waveTitle.textContent = `الموجة ${g.wave + 1} / ${WAVES.length}`;
      this.waveSub.textContent = `الاستعداد… ${Math.max(0, Math.ceil(g.prepTimer))} ثانية`;
      this.prepBarWrap.classList.remove('hidden');
      this.prepFill.style.width = `${Math.max(0, (g.prepTimer / 30) * 100)}%`;
      this.startWaveBtn.classList.remove('hidden');
    } else {
      this.waveTitle.textContent = `الموجة ${g.wave} / ${WAVES.length}`;
      const remaining = g.enemies.length;
      this.waveSub.textContent = remaining > 0 ? `أعداء في الساحة: ${remaining}` : 'الموجة تكتمل…';
      this.prepBarWrap.classList.add('hidden');
      this.startWaveBtn.classList.add('hidden');
    }

    // شريط البناء
    const spotOpen = !!g.selectedSpot && !g.selectedSpot.occupied && (phase === 'prep' || phase === 'combat');
    this.buildBar.classList.toggle('hidden', !spotOpen);
    if (spotOpen) {
      for (const [type, btn] of this.buildBtns) {
        const cost = TOWER_DEFS[type].levels[0].cost;
        btn.disabled = g.ash < cost;
      }
    }

    // بطاقة البرج
    const tower = g.selectedTower;
    const showTower = !!tower && !tower.destroyed && (phase === 'prep' || phase === 'combat');
    this.towerPanel.classList.toggle('hidden', !showTower);
    if (tower && showTower) {
      const def = tower.def;
      const s = tower.stats;
      this.towerPanelName.textContent = def.name;
      this.towerPanelName.style.color = `#${def.color.toString(16).padStart(6, '0')}`;
      this.towerPanelLv.textContent = `المستوى ${tower.level} / 3`;
      this.towerStats.innerHTML = `
        <div>الضرر<b>${s.damage}${tower.type === 'flame' ? '/ث' : ''}</b></div>
        <div>المدى<b>${s.range}</b></div>
        <div>الصحة<b>${Math.ceil(tower.hp)}/${tower.maxHp}</b></div>
        ${s.chains ? `<div>التنقل<b>${s.chains} أهداف</b></div>` : ''}
        ${s.slowFactor ? `<div>الإبطاء<b>${Math.round((1 - s.slowFactor) * 100)}%</b></div>` : ''}
        <div>aura الحارس<b>${this.heroNear(tower.position) ? '+30%' : '—'}</b></div>
        <div>الرماد منهجوباً<b>${tower.invested}</b></div>`;
      const upCost = tower.upgradeCost;
      if (upCost === null) {
        this.upgradeBtn.textContent = 'أقصى مستوى';
        this.upgradeBtn.disabled = true;
      } else {
        this.upgradeBtn.textContent = `ترقية (+${upCost} رماد)`;
        this.upgradeBtn.disabled = g.ash < upCost;
      }
      this.sellBtn.textContent = `بيع (+${tower.sellValue} رماد)`;
    }
  }

  private heroNear(pos: { x: number; y: number; z: number }): boolean {
    const h = this.game.hero.position;
    if (this.game.hero.dead) return false;
    return Math.hypot(h.x - pos.x, h.z - pos.z) < this.game.hero.auraRadius;
  }

  /** أسماء الأعداء للـ tooltips لاحقاً */
  static enemyName = ENEMY_NAMES;
}
