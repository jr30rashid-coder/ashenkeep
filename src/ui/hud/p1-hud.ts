/**
 * Minimal P1 on-screen controls.
 *
 * NOT the final HUD (that is P5): only the two permanent right-thumb buttons that
 * later hold Dash and Nova, plus a quality chip. Sizes respect the 56px rule and
 * the safe area, and the panel never sits over the movement third of the screen.
 *
 * Buttons are placeholders that emit their action id so the input layer can be
 * exercised end to end in P1 without any combat logic.
 */
import { createI18n, type I18n } from '../i18n/index.js';
import type { ActionId } from '../../input/actions.js';

export interface P1Hud {
  readonly element: HTMLElement;
  setQualityLabel(label: string): void;
  setFps(fps: number): void;
  setTouchVisible(visible: boolean): void;
  dispose(): void;
}

export interface P1HudOptions {
  i18n?: I18n;
  container?: HTMLElement;
  onAction?: (action: ActionId) => void;
}

export function createP1Hud(options: P1HudOptions = {}): P1Hud {
  const i18n = options.i18n ?? createI18n();
  const container = options.container ?? document.body;
  const onAction = options.onAction;

  const element = document.createElement('div');
  element.className = 'p1-hud';

  // ---- right thumb cluster ------------------------------------------------
  const actions = document.createElement('div');
  actions.className = 'p1-hud__actions';

  const makeButton = (
    action: ActionId,
    labelKey: Parameters<I18n['t']>[0],
    modifier: string,
  ): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `p1-hud__button ${modifier}`;
    button.textContent = i18n.t(labelKey);
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onAction?.(action);
    });
    return button;
  };

  const dash = makeButton('dash', 'hud.dash', 'p1-hud__button--dash');
  const nova = makeButton('nova', 'hud.nova', 'p1-hud__button--nova');
  actions.append(nova, dash);
  element.append(actions);

  // ---- top bar: quality + fps (moved into the real HUD in P5) -------------
  const bar = document.createElement('div');
  bar.className = 'p1-hud__bar';

  const qualityChip = document.createElement('span');
  qualityChip.className = 'p1-hud__chip';
  qualityChip.textContent = `${i18n.t('quality.label')}: —`;

  const fpsChip = document.createElement('span');
  fpsChip.className = 'p1-hud__chip p1-hud__chip--fps';
  fpsChip.textContent = '— fps';

  bar.append(qualityChip, fpsChip);
  element.append(bar);

  container.append(element);

  return {
    element,
    setQualityLabel(label: string): void {
      qualityChip.textContent = `${i18n.t('quality.label')}: ${label}`;
    },
    setFps(fps: number): void {
      fpsChip.textContent = `${Math.round(fps)} fps`;
    },
    setTouchVisible(visible: boolean): void {
      element.classList.toggle('p1-hud--touch', visible);
    },
    dispose(): void {
      element.remove();
    },
  };
}
