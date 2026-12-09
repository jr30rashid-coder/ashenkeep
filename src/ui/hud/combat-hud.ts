/**
 * P2 combat HUD: a thin, non-interactive status strip.
 *
 * This is deliberately NOT the final HUD (P5 owns that). It exists so the P2 combat
 * loop can actually be evaluated: without seeing warden health, keep health, the wave
 * and the ultimate charge, nobody can judge whether the fight is fun.
 *
 * Layout rules that survive into P5 and are enforced here:
 *  - everything is anchored to the TOP edge, away from both thumbs;
 *  - bars are CSS widths only (no layout thrash) and are updated at ~10Hz;
 *  - all text comes from i18n keys, so RTL/LTR costs nothing.
 */
import type { I18n } from '../i18n/index.js';
import type { SimulationStats } from '../../sim/simulation.js';

export interface CombatHud {
  readonly element: HTMLElement;
  update(stats: SimulationStats, prepSeconds: number, nextWaveLabel?: string): void;
  dispose(): void;
}

export interface CombatHudOptions {
  readonly i18n: I18n;
  readonly container?: HTMLElement;
  /** Speed toggle handler (docs/02 §8: ×1.5 switch, HUD-owned in P3). */
  readonly onToggleSpeed?: (() => void) | undefined;
  /** Rush handler: ends the prep early and pays seconds x 2 (docs/02 §8). */
  readonly onRush?: (() => void) | undefined;
}

function makeBar(
  labelKey: Parameters<I18n['t']>[0],
  i18n: I18n,
): { root: HTMLElement; fill: HTMLElement; value: HTMLElement } {
  const root = document.createElement('div');
  root.className = 'combat-hud__bar';
  const label = document.createElement('span');
  label.className = 'combat-hud__label';
  label.textContent = i18n.t(labelKey);
  const track = document.createElement('span');
  track.className = 'combat-hud__track';
  const fill = document.createElement('span');
  fill.className = 'combat-hud__fill';
  track.append(fill);
  const value = document.createElement('span');
  value.className = 'combat-hud__value';
  value.textContent = '—';
  root.append(label, track, value);
  return { root, fill, value };
}

export function createCombatHud(options: CombatHudOptions): CombatHud {
  const { i18n } = options;
  const container = options.container ?? document.body;

  const element = document.createElement('div');
  element.className = 'combat-hud';

  const bars = document.createElement('div');
  bars.className = 'combat-hud__bars';
  const wardenBar = makeBar('hud.health', i18n);
  const keepBar = makeBar('hud.keep', i18n);
  bars.append(wardenBar.root, keepBar.root);

  // ---- P3 economy row: gold, combo, speed toggle, next-wave preview -------------
  const economy = document.createElement('div');
  economy.className = 'combat-hud__economy';
  const goldChip = document.createElement('span');
  goldChip.className = 'combat-hud__chip combat-hud__gold';
  const comboChip = document.createElement('span');
  comboChip.className = 'combat-hud__chip combat-hud__combo';
  const speedButton = document.createElement('button');
  speedButton.type = 'button';
  speedButton.className = 'combat-hud__speed';
  speedButton.textContent = i18n.t('hud.speedUp');
  speedButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    // HUD callbacks live INSIDE the pointer-event chain. If one throws, the browser
    // reports an unhandled error on every tap and the frame loop's error surface is
    // polluted; a defensive boundary keeps a cosmetic bug from looking like a crash.
    try {
      options.onToggleSpeed?.();
    } catch (error) {
      console.error('[hud] speed toggle failed', error);
    }
    // The label is repainted on the next HUD tick, but give immediate feedback so the
    // button never looks dead if the sim is paused.
    speedButton.dataset['on'] = speedButton.dataset['on'] === 'true' ? 'false' : 'true';
  });
  const rushButton = document.createElement('button');
  rushButton.type = 'button';
  rushButton.className = 'combat-hud__rush';
  rushButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      options.onRush?.();
    } catch (error) {
      console.error('[hud] rush failed', error);
    }
  });
  const nextWave = document.createElement('span');
  nextWave.className = 'combat-hud__next';
  economy.append(goldChip, comboChip, speedButton, rushButton, nextWave);

  const info = document.createElement('div');
  info.className = 'combat-hud__info';
  const waveChip = document.createElement('span');
  waveChip.className = 'combat-hud__chip';
  const killsChip = document.createElement('span');
  killsChip.className = 'combat-hud__chip';
  info.append(waveChip, killsChip);

  // Ultimate gauge: fills with kills, glows when ready (docs/02 §3).
  const ultimate = document.createElement('div');
  ultimate.className = 'combat-hud__ultimate';
  const ultimateFill = document.createElement('span');
  ultimateFill.className = 'combat-hud__ultimate-fill';
  ultimate.append(ultimateFill);

  element.append(bars, info, ultimate, economy);
  container.append(element);

  let lastSignature = '';

  return {
    element,
    update(stats: SimulationStats, prepSeconds: number, nextWaveLabel = ''): void {
      const wardenRatio = stats.wardenDown ? 0 : Math.max(0, stats.wardenHealth / 120);
      const keepRatio = Math.max(0, Math.min(1, stats.keepHealth / 100));
      // ~10Hz is enough for a health bar and keeps text layout off the critical path.
      const signature = `${stats.canRush}:${Math.floor(stats.prepRemaining)}:${Math.round(wardenRatio * 40)}:${Math.round(keepRatio * 40)}:${stats.wave}:${stats.wavePhase}:${Math.ceil(prepSeconds)}:${stats.kills}:${Math.round(stats.ultimateCharge * 20)}:${stats.wardenDown}:${Math.round(stats.gold)}:${stats.combo}:${stats.speedUp}:${nextWaveLabel}`;
      if (signature === lastSignature) return;
      lastSignature = signature;

      wardenBar.fill.style.width = `${Math.round(wardenRatio * 100)}%`;
      wardenBar.fill.dataset['danger'] = wardenRatio < 0.3 ? 'true' : 'false';
      wardenBar.value.textContent = stats.wardenDown
        ? i18n.t('hud.down')
        : `${Math.ceil(stats.wardenHealth)}`;

      keepBar.fill.style.width = `${Math.round(keepRatio * 100)}%`;
      keepBar.fill.dataset['danger'] = keepRatio < 0.3 ? 'true' : 'false';
      keepBar.value.textContent = `${Math.ceil(stats.keepHealth)}`;

      const waveLabel =
        stats.wavePhase === 'prep'
          ? i18n.t('hud.waveIncoming', { seconds: Math.max(0, Math.ceil(prepSeconds)) })
          : stats.wavePhase === 'clearing'
            ? i18n.t('hud.waveClearing')
            : `${i18n.t('hud.wave')} ${stats.wave}`;
      waveChip.textContent = waveLabel;
      killsChip.textContent = `${i18n.t('hud.kills')}: ${stats.kills}`;

      ultimateFill.style.width = `${Math.round(stats.ultimateCharge * 100)}%`;
      ultimate.dataset['ready'] = stats.ultimateCharge >= 1 ? 'true' : 'false';

      // ---- P3 economy --------------------------------------------------------
      goldChip.textContent = `${i18n.t('hud.gold')} ${Math.round(stats.gold)}`;
      if (stats.combo > 0) {
        comboChip.hidden = false;
        comboChip.dataset['tier'] = stats.comboBonus >= 0.5 ? '2' : stats.comboBonus > 0 ? '1' : '0';
        comboChip.textContent =
          stats.comboBonus > 0
            ? `${i18n.t('hud.combo', { count: stats.combo })} · ${i18n.t('hud.comboBonus', {
                percent: Math.round(stats.comboBonus * 100),
              })}`
            : i18n.t('hud.combo', { count: stats.combo });
      } else {
        comboChip.hidden = true;
      }
      // Rush is only offered while it can actually pay (prep, and waves left to run).
      rushButton.hidden = !stats.canRush;
      if (stats.canRush) {
        rushButton.textContent = i18n.t('hud.rush', {
          gold: Math.floor(stats.prepRemaining) * 2,
        });
      }
      speedButton.dataset['on'] = stats.speedUp ? 'true' : 'false';
      speedButton.setAttribute('aria-pressed', stats.speedUp ? 'true' : 'false');
      nextWave.textContent = nextWaveLabel;
    },
    dispose(): void {
      element.remove();
    },
  };
}
