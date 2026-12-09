/** منسّق اللعبة: الموجات، البناء، القتال، الاقتصاد، حالات الفوز والخسارة */

import * as THREE from 'three';
import type { Difficulty, EnemyType, GamePhase, TowerType } from '../core/types';
import type { SfxName } from '../audio/audio';
import { audio } from '../audio/audio';
import { bus } from '../core/events';
import type { Input } from '../core/input';
import { Fx } from '../fx/fx';
import { Enemy } from '../entities/enemy';
import { Hero } from '../entities/hero';
import { Keep } from '../entities/keep';
import { Tower, TOWER_DEFS } from '../entities/tower';
import type { BuildSpot, World } from '../world/world';
import type { BattleCtx } from './ctx';
import { DIFFICULTY_MODS, WAVES, waveHpMul, waveSpeedMul } from './waves';

interface Projectile {
  mesh: THREE.Mesh;
  target: Enemy | null;
  lastTargetPos: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  speed: number;
  life: number;
}

interface SpawnEvent {
  type: EnemyType;
  at: number;
}

const START_ASH = 300;
const PREP_TIME = 30;

export class Game implements BattleCtx {
  // ——— مكونات ———
  readonly fx: Fx;
  readonly keep: Keep;
  readonly hero: Hero;
  readonly world: World;
  readonly camera: THREE.Camera;
  private input: Input;
  private scene: THREE.Scene;

  // ——— حالة ———
  phase: GamePhase = 'menu';
  ash = START_ASH;
  wave = 0;
  kills = 0;
  time = 0;
  prepTimer = 0;
  difficultyMods = DIFFICULTY_MODS.normal;

  enemies: Enemy[] = [];
  towers: Tower[] = [];
  selectedSpot: BuildSpot | null = null;
  selectedTower: Tower | null = null;

  readonly keepPos = new THREE.Vector3(0, 0, 0);
  readonly pathPoints: THREE.Vector3[];

  private spawnQueue: SpawnEvent[] = [];
  private projectiles: Projectile[] = [];
  private waveElapsed = 0;
  private nextBossSummon = 0;
  private aimPoint: THREE.Vector3 | null = null;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private selectionRing: THREE.Mesh;
  private spotHighlight: THREE.Mesh;
  private sinceAshTick = 0;

  constructor(scene: THREE.Scene, world: World, camera: THREE.Camera, input: Input, fx: Fx) {
    this.scene = scene;
    this.world = world;
    this.camera = camera;
    this.input = input;
    this.fx = fx;
    this.pathPoints = world.pathVectors.map((v) => v.clone());

    this.keep = new Keep(scene);
    this.hero = new Hero(scene);
    scene.add(fx.group);

    // حلقة تحديد
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffd070, transparent: true, opacity: 0.9,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.position.y = 0.1;
    this.selectionRing.visible = false;
    scene.add(this.selectionRing);

    this.spotHighlight = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.3, 40),
      new THREE.MeshBasicMaterial({
        color: 0x49b8ff, transparent: true, opacity: 0.8,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.spotHighlight.rotation.x = -Math.PI / 2;
    this.spotHighlight.position.y = 0.12;
    this.spotHighlight.visible = false;
    scene.add(this.spotHighlight);
  }

  // ══════════ دورة الحياة ══════════

  startBattle(difficulty: Difficulty): void {
    this.difficultyMods = DIFFICULTY_MODS[difficulty];
    this.reset();
    this.phase = 'prep';
    this.prepTimer = PREP_TIME;
    bus.emit('phaseChange', { phase: 'prep' });
    bus.emit('toast', { text: 'ابنِ دفاعاتك — أولى الموجات قادمة!', kind: 'info' });
    audio.startMusic();
  }

  private reset(): void {
    for (const e of this.enemies) e.dispose(this.scene);
    for (const t of this.towers) t.dispose(this.scene);
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.ash = START_ASH;
    this.wave = 0;
    this.kills = 0;
    this.waveElapsed = 0;
    this.selectedSpot = null;
    this.selectedTower = null;
    this.selectionRing.visible = false;
    this.spotHighlight.visible = false;
    for (const s of this.world.buildSpots) {
      s.occupied = false;
      (s.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x1a3a55);
      s.ring.visible = true;
    }
    this.keep.hp = this.keep.maxHp;
    this.keep.shieldTimer = 0;
    this.hero.hp = this.hero.maxHp;
    this.hero.level = 1;
    this.hero.xp = 0;
    this.hero.xpNext = 60;
    this.hero.dead = false;
    this.hero.group.visible = true;
    this.hero.group.position.set(8, 0, 6);
    for (const a of this.hero.abilities) a.remaining = 0;
    bus.emit('keepHp', { hp: this.keep.hp, max: this.keep.maxHp });
    bus.emit('ashChange', { ash: this.ash });
    bus.emit('heroChanged', undefined);
  }

  pause(): void {
    if (this.phase !== 'prep' && this.phase !== 'combat') return;
    this.phase = 'paused';
    bus.emit('phaseChange', { phase: 'paused' });
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    if (this.wave === 0) this.phase = 'prep';
    else if (this.spawnQueue.length > 0 || this.enemies.length > 0) this.phase = 'combat';
    else this.phase = 'prep';
    bus.emit('phaseChange', { phase: this.phase });
  }

  toMenu(): void {
    this.phase = 'menu';
    audio.stopMusic();
    bus.emit('phaseChange', { phase: 'menu' });
  }

  // ══════════ التحديث الرئيسي ══════════

  update(dt: number): void {
    this.time += dt;
    this.fx.update(dt);
    this.world.update(dt);

    if (this.phase === 'menu') {
      this.keep.update(dt, this.time);
      return;
    }
    if (this.phase === 'won' || this.phase === 'lost') {
      this.keep.update(dt, this.time);
      this.updateProjectiles(dt);
      this.updateBillboards();
      return;
    }
    if (this.phase === 'paused') return;

    // ——— الإدخال والتحديد ———
    this.updateAim();
    this.handleSelectionInput();

    // ——— البطل ———
    this.hero.update(dt, this.input, this, this.aimPoint);

    // ——— المرحلة التمهيدية ———
    if (this.phase === 'prep') {
      this.prepTimer -= dt;
      if (this.input.wasPressed('Space')) this.startWave(true);
      else if (this.prepTimer <= 0) this.startWave(false);
    }

    // ——— ظهور الأعداء ———
    this.updateSpawns(dt);

    // ——— الأعداء ———
    for (const e of this.enemies) e.update(dt, this);
    // زعيم يستدعي إسناده
    if (this.phase === 'combat' && this.time >= this.nextBossSummon) {
      const boss = this.enemies.find((e) => !e.dead && e.type === 'boss');
      if (boss) {
        this.nextBossSummon = this.time + 9;
        const s = this.spawnEnemy('skulker', boss.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5)));
        if (s) {
          this.fx.burst(s.position.x, 1, s.position.z, 0x9a5cff, 16, { speed: 5, life: 0.6 });
          this.requestSfx('bossRoar');
        }
      }
    }

    // ——— الأبراج ———
    for (const t of this.towers) {
      const heroNear = !this.hero.dead && t.position.distanceTo(this.hero.position) < this.hero.auraRadius;
      t.update(dt, this, heroNear);
    }
    // إزالة المدمرة
    for (let i = this.towers.length - 1; i >= 0; i--) {
      const t = this.towers[i];
      if (t.destroyed) {
        this.fx.burst(t.position.x, 2, t.position.z, 0xff5340, 26, { speed: 7, life: 0.8 });
        this.fx.ring(t.position.x, 0.3, t.position.z, 0xff5340, 1, 6, 0.5);
        t.dispose(this.scene);
        this.towers.splice(i, 1);
        if (this.selectedTower === t) this.selectedTower = null;
        this.requestSfx('towerDestroyed');
        this.addShake(0.35);
        bus.emit('toast', { text: 'سقط برج! أعد بناءه قبل أن تخسر الموقع.', kind: 'bad' });
      }
    }

    // ——— القتال ———
    this.updateProjectiles(dt);

    // رماد تلقائي بطيء
    this.sinceAshTick += dt;
    if (this.sinceAshTick >= 1) {
      this.sinceAshTick = 0;
      this.addAsh(Math.round(1 * this.difficultyMods.ashMul));
    }

    // ——— تنظيف الأموات ———
    this.cleanupDead();

    // ——— النواة ———
    this.keep.update(dt, this.time);
    if (this.keep.hp <= 0) {
      this.lose();
      return;
    }

    // ——— انتهاء الموجة ———
    if (this.phase === 'combat' && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.endWave();
    }

    this.updateBillboards();
    this.updateSelectionVisuals();
  }

  // ══════════ الإصابة بالهدف والأرضية ══════════

  private updateAim(): void {
    this.raycaster.setFromCamera(
      { x: this.input.ndcX, y: this.input.ndcY } as THREE.Vector2,
      this.camera,
    );
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      this.aimPoint = hit;
    }
  }

  /** إسقاط النقرة على الأرض/الكائنات */
  private pick<T extends THREE.Object3D>(objects: T[]): { obj: T; point: THREE.Vector3 } | null {
    this.raycaster.setFromCamera(
      { x: this.input.ndcX, y: this.input.ndcY } as THREE.Vector2,
      this.camera,
    );
    const hits = this.raycaster.intersectObjects(objects, true);
    if (hits.length === 0) return null;
    let obj: THREE.Object3D | null = hits[0].object;
    while (obj && !objects.includes(obj as T)) obj = obj.parent;
    if (!obj) return null;
    return { obj: obj as T, point: hits[0].point };
  }

  private handleSelectionInput(): void {
    const input = this.input;

    // اختصارات البناء 1–4 عند تحديد نقطة بناء
    if (this.selectedSpot && !this.selectedSpot.occupied) {
      const hotkeys: [string, TowerType][] = [
        ['Digit1', 'sniper'],
        ['Digit2', 'flame'],
        ['Digit3', 'frost'],
        ['Digit4', 'storm'],
      ];
      for (const [key, type] of hotkeys) {
        if (input.wasPressed(key)) {
          const r = this.tryBuild(type);
          if (!r.ok) {
            this.requestSfx('uiDeny');
            bus.emit('toast', { text: r.reason ?? 'تعذّر البناء', kind: 'bad' });
          }
          break;
        }
      }
    }

    // نقرة يسرى: تحديد / بناء / هجوم
    if (input.leftClicked) {
      // 1) نقاط البناء
      const spotMeshes = this.world.buildSpots.filter((s) => !s.occupied).map((s) => s.mesh);
      const spotHit = this.pick(spotMeshes);
      if (spotHit) {
        const id = spotHit.obj.userData['spotId'] as number;
        const spot = this.world.buildSpots[id];
        this.selectSpot(spot);
        input.leftClicked = false; // استهلاك: لا يهاجم البطل
        return;
      }
      // 2) الأبراج
      const towerHit = this.pick(this.towers.map((t) => t.group));
      if (towerHit) {
        const tower = this.towers.find((t) => t.group === towerHit.obj);
        if (tower) {
          this.selectTower(tower);
          input.leftClicked = false;
          return;
        }
      }
      // 3) خارج الخريطة → تجاهل
      if (this.aimPoint && Math.abs(this.aimPoint.x) > 62) input.leftClicked = false;
    }

    // نقرة يمنى: أمر حركة أو فتح بطاقة برج
    if (input.rightClicked) {
      const towerHit = this.pick(this.towers.map((t) => t.group));
      if (towerHit) {
        const tower = this.towers.find((t) => t.group === towerHit.obj);
        if (tower) {
          this.selectTower(tower);
          return;
        }
      }
      if (this.aimPoint) {
        this.hero.setMoveOrder(this.aimPoint);
        this.selectSpot(null);
        this.selectTower(null);
      }
    }
  }

  selectSpot(spot: BuildSpot | null): void {
    this.selectedSpot = spot;
    if (spot) this.selectTower(null);
  }

  selectTower(tower: Tower | null): void {
    this.selectedTower = tower;
    if (tower) this.selectedSpot = null;
  }

  private updateSelectionVisuals(): void {
    const pulse = 0.75 + Math.sin(this.time * 5) * 0.25;
    if (this.selectedSpot) {
      this.spotHighlight.visible = true;
      this.spotHighlight.position.x = this.selectedSpot.position.x;
      this.spotHighlight.position.z = this.selectedSpot.position.z;
      (this.spotHighlight.material as THREE.MeshBasicMaterial).opacity = 0.55 + pulse * 0.35;
      this.spotHighlight.scale.setScalar(1 + pulse * 0.08);
    } else {
      this.spotHighlight.visible = false;
    }

    if (this.selectedTower && !this.selectedTower.destroyed) {
      const range = this.selectedTower.stats.range;
      this.selectionRing.visible = true;
      this.selectionRing.position.x = this.selectedTower.position.x;
      this.selectionRing.position.z = this.selectedTower.position.z;
      (this.selectionRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + pulse * 0.3;
      this.selectionRing.scale.setScalar(range);
    } else {
      this.selectionRing.visible = false;
    }
  }

  // ══════════ الموجات ══════════

  private startWave(early: boolean): void {
    this.wave++;
    if (this.wave > WAVES.length) {
      this.wave = WAVES.length;
      return;
    }
    const def = WAVES[this.wave - 1];
    this.phase = 'combat';
    this.waveElapsed = 0;
    this.spawnQueue = [];
    for (const g of def.groups) {
      for (let i = 0; i < g.count; i++) {
        this.spawnQueue.push({ type: g.type, at: g.delay + i * g.interval });
      }
    }
    this.spawnQueue.sort((a, b) => a.at - b.at);
    this.nextBossSummon = this.time + 12;

    if (early && this.prepTimer > 0) {
      const bonus = Math.round(this.prepTimer * 3);
      this.addAsh(bonus);
      bus.emit('toast', { text: `استدعاء مبكر! +${bonus} رماد`, kind: 'good' });
    }

    // مكافأة إتمام الموجة السابقة
    if (this.wave > 1) {
      const bonus = Math.round((40 + this.wave * 12) * this.difficultyMods.ashMul);
      this.addAsh(bonus);
      bus.emit('toast', { text: `مكافأة الموجة: +${bonus} رماد`, kind: 'good' });
    }

    bus.emit('waveStart', { wave: this.wave, banner: def.banner });
    this.requestSfx('waveStart');
    if (def.boss) {
      this.requestSfx('bossRoar');
      this.addShake(0.6);
      bus.emit('bossSpawn', undefined);
    }
    bus.emit('phaseChange', { phase: 'combat' });
  }

  /** بدء الموجة يدوياً من واجهة المرحلة التمهيدية */
  startWaveNow(): void {
    if (this.phase !== 'prep') return;
    this.startWave(true);
  }

  private endWave(): void {
    if (this.wave >= WAVES.length) {
      this.win();
      return;
    }
    this.phase = 'prep';
    this.prepTimer = 22;
    const heal = Math.round(this.keep.maxHp * 0.06);
    this.keep.heal(heal);
    for (const t of this.towers) t.heal(120);
    bus.emit('keepHp', { hp: this.keep.hp, max: this.keep.maxHp });
    bus.emit('toast', { text: `الموجة ${this.wave} صُدّت! استعد (${heal} ترميم للنواة)`, kind: 'good' });
    this.requestSfx('upgrade');
    bus.emit('phaseChange', { phase: 'prep' });
  }

  private updateSpawns(dt: number): void {
    if (this.phase !== 'combat') return;
    this.waveElapsed += dt;
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].at <= this.waveElapsed) {
      const ev = this.spawnQueue.shift()!;
      this.spawnEnemy(ev.type);
    }
  }

  // ══════════ إدارة الكيانات ══════════

  spawnEnemy(type: EnemyType, at?: THREE.Vector3): Enemy | null {
    if (this.enemies.length > 90) return null;
    const mods = this.difficultyMods;
    const hpMul = waveHpMul(Math.max(1, this.wave)) * mods.hpMul;
    const speedMul = waveSpeedMul(Math.max(1, this.wave));
    const pos = at ? at.clone() : this.pathPoints[0].clone();
    const e = new Enemy(type, pos, hpMul, speedMul);
    this.enemies.push(e);
    this.scene.add(e.group);
    if (!at) {
      this.world.pulsePortal();
      this.fx.burst(pos.x, 1.5, pos.z, 0x9a5cff, 10, { speed: 4, life: 0.5 });
    }
    if (type === 'boss') {
      this.fx.ring(pos.x, 0.3, pos.z, 0xc44dff, 2, 14, 0.9);
      this.addShake(0.8);
    }
    return e;
  }

  private cleanupDead(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.dead) continue;
      // مكافآت
      this.addAsh(Math.round(e.ash * this.difficultyMods.ashMul));
      this.kills++;
      const leveled = this.hero.addXp(e.xp);
      this.fx.burst(e.position.x, e.position.y + 1, e.position.z, e.type === 'boss' ? 0xc44dff : 0x7a4fd0, e.type === 'boss' ? 60 : 14, {
        speed: e.type === 'boss' ? 10 : 5, life: 0.7,
      });
      this.requestSfx('enemyDie');
      if (e.type === 'boss') this.addShake(0.7);
      if (leveled) {
        this.requestSfx('levelUp');
        bus.emit('toast', { text: `ارتقى الحارس إلى المستوى ${this.hero.level}!`, kind: 'good' });
        this.fx.ring(this.hero.position.x, 0.3, this.hero.position.z, 0xffd070, 1, 7, 0.6);
      }
      e.dispose(this.scene);
      this.enemies.splice(i, 1);
      bus.emit('heroChanged', undefined);
    }
  }

  damageEnemy(e: Enemy, amount: number): void {
    if (e.dead) return;
    e.takeDamage(amount);
    if (Math.random() < 0.3) this.requestSfx('enemyHit');
  }

  spawnProjectile(from: THREE.Vector3, target: Enemy, damage: number, color: number, speed: number): void {
    const geo = new THREE.SphereGeometry(0.22, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      target,
      lastTargetPos: target.position.clone(),
      velocity: new THREE.Vector3(),
      damage,
      speed,
      life: 2.5,
    });
  }

  chainLightning(from: THREE.Vector3, first: Enemy, damage: number, chains: number): void {
    const hit = new Set<Enemy>();
    let current: Enemy | null = first;
    let origin = from.clone();
    let dmg = damage;
    for (let i = 0; i < chains && current; i++) {
      this.fx.lightning(origin, current.position.clone().setY(current.position.y + 1.2), 0xb44dff, 6);
      this.damageEnemy(current, dmg);
      hit.add(current);
      origin = current.position.clone().setY(current.position.y + 1.2);
      dmg *= 0.75;
      // الهدف التالي
      let next: Enemy | null = null;
      let bestD = 9;
      for (const e of this.enemies) {
        if (e.dead || hit.has(e)) continue;
        const d = e.position.distanceTo(current.position);
        if (d < bestD) {
          bestD = d;
          next = e;
        }
      }
      current = next;
    }
  }

  applySlow(e: Enemy, factor: number, duration: number): void {
    e.applySlow(factor, duration);
  }

  applyBurn(e: Enemy, dps: number, duration: number): void {
    e.applyBurn(dps, duration);
  }

  notifyShield(seconds: number): void {
    this.keep.activateShield(seconds);
    bus.emit('keepHp', { hp: this.keep.hp, max: this.keep.maxHp });
  }

  onKeepAttacked(amount: number): void {
    const real = this.keep.takeDamage(amount * this.difficultyMods.dmgMul);
    this.fx.burst(
      this.keepPos.x + (Math.random() - 0.5) * 6, 2.5,
      this.keepPos.z + (Math.random() - 0.5) * 6,
      0xff5340, 8, { speed: 4, life: 0.5 },
    );
    if (real > 0) {
      this.requestSfx('keepHit');
      this.addShake(0.18);
      bus.emit('keepHp', { hp: this.keep.hp, max: this.keep.maxHp });
    }
  }

  // ══════════ البناء والترقية ══════════

  tryBuild(type: TowerType): { ok: boolean; reason?: string } {
    const spot = this.selectedSpot;
    if (!spot) return { ok: false, reason: 'اختر نقطة بناء أولاً' };
    if (spot.occupied) return { ok: false, reason: 'الموقع مشغول' };
    const def = TOWER_DEFS[type];
    const cost = def.levels[0].cost;
    if (this.ash < cost) return { ok: false, reason: 'رماد غير كافٍ' };

    this.ash -= cost;
    const tower = new Tower(type, spot.position);
    this.towers.push(tower);
    this.scene.add(tower.group);
    spot.occupied = true;
    (spot.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x0a1520);
    spot.ring.visible = false;

    this.fx.ring(spot.position.x, 0.3, spot.position.z, def.color, 1, 5, 0.5);
    this.fx.burst(spot.position.x, 1.5, spot.position.z, def.color, 20, { speed: 6, life: 0.6 });
    this.requestSfx('build');
    bus.emit('ashChange', { ash: this.ash });
    bus.emit('towerBuilt', { kind: type });
    this.selectTower(tower);
    return { ok: true };
  }

  tryUpgrade(): { ok: boolean; reason?: string } {
    const t = this.selectedTower;
    if (!t) return { ok: false, reason: 'اختر برجاً أولاً' };
    const cost = t.upgradeCost;
    if (cost === null) return { ok: false, reason: 'أقصى مستوى!' };
    if (this.ash < cost) return { ok: false, reason: 'رماد غير كافٍ' };
    this.ash -= cost;
    t.upgrade();
    this.fx.ring(t.position.x, 0.3, t.position.z, 0xffd070, 1, 5, 0.5);
    this.fx.burst(t.position.x, 3, t.position.z, 0xffd070, 18, { speed: 5, life: 0.6, up: 3 });
    this.requestSfx('upgrade');
    bus.emit('ashChange', { ash: this.ash });
    bus.emit('towerUpgraded', { level: t.level });
    return { ok: true };
  }

  trySell(): { ok: boolean; reason?: string } {
    const t = this.selectedTower;
    if (!t) return { ok: false, reason: 'اختر برجاً أولاً' };
    const value = t.sellValue;
    this.ash += value;
    const spot = this.world.buildSpots.find((s) => s.position.equals(t.position));
    if (spot) {
      spot.occupied = false;
      (spot.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x1a3a55);
      spot.ring.visible = true;
    }
    this.fx.burst(t.position.x, 1.5, t.position.z, 0x8a93a8, 12, { speed: 4, life: 0.5 });
    t.dispose(this.scene);
    this.towers = this.towers.filter((x) => x !== t);
    this.selectTower(null);
    this.requestSfx('sell');
    bus.emit('ashChange', { ash: this.ash });
    bus.emit('towerSold', undefined);
    return { ok: true };
  }

  addAsh(n: number): void {
    this.ash += n;
    bus.emit('ashChange', { ash: this.ash });
  }

  // ══════════ القذائف ══════════

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.target && !p.target.dead) p.lastTargetPos.copy(p.target.position);

      const aim = p.lastTargetPos.clone().setY(p.lastTargetPos.y + 1.2);
      const to = aim.sub(p.mesh.position);
      const dist = to.length();
      const step = p.speed * dt;

      if (dist <= step || p.life <= 0) {
        // أصاب
        if (p.target && !p.target.dead && dist <= step + 0.8) {
          this.damageEnemy(p.target, p.damage);
          this.fx.burst(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, 0xffc46b, 6, { speed: 4, life: 0.35 });
        }
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(to.normalize(), step);
      p.mesh.scale.setScalar(1 + Math.sin(this.time * 30) * 0.15);
    }
  }

  private updateBillboards(): void {
    for (const e of this.enemies) e.updateBillboard(this.camera);
    for (const t of this.towers) t.updateBillboard(this.camera);
  }

  // ══════════ النتائج ══════════

  private win(): void {
    this.phase = 'won';
    this.requestSfx('victory');
    bus.emit('victory', undefined);
    bus.emit('phaseChange', { phase: 'won' });
    audio.stopMusic();
  }

  private lose(): void {
    this.phase = 'lost';
    this.requestSfx('defeat');
    this.addShake(1);
    bus.emit('defeat', undefined);
    bus.emit('phaseChange', { phase: 'lost' });
    audio.stopMusic();
  }

  // ══════════ واجهة BattleCtx ══════════

  requestSfx(name: SfxName): void {
    audio.play(name);
  }

  addShake(amount: number): void {
    this.onShake(amount);
  }

  /** يضبطه main لربط الاهتزاز بالكاميرا */
  onShake: (amount: number) => void = () => {};
}
