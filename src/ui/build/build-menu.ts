/**
 * Contextual build UI (docs/02 §5, docs/04 P3 task 2).
 *
 * Design rules that this file exists to enforce:
 *  - NO permanent "build" button on mobile. The player walks to a ring and taps it;
 *    the radial menu appears AT THE SITE, under the thumb that opened it.
 *  - Every hit target is >= 56 px (docs/02 §12 minimum for a phone thumb).
 *  - The cost is on the button, and an unaffordable option is visibly refused with
 *    the exact missing amount — never silently disabled.
 *  - Choosing a tower shows its range immediately (the render layer draws the ring);
 *    confirming is the second tap on the same button, so a mis-tap costs nothing.
 *  - Selling shows a 3-second undo at full cost (docs/04 P3 task 3).
 *
 * Pure DOM, no engine imports: it can be unit tested in jsdom.
 */
import type { I18n } from '../i18n/index.js';
import type { TranslationKey } from '../i18n/en.js';
import type { TowerDef } from '../../data/types.js';

export interface BuildSiteView {
  readonly id: string;
  /** Screen position (px, canvas-relative) of the ring's centre. */
  readonly screenX: number;
  readonly screenY: number;
  /** True when the warden is close enough to build here. */
  readonly inReach: boolean;
  /** Tower already standing here, if any. */
  readonly builtDefId: string | null;
}

export interface BuildUiCallbacks {
  readonly onPreview: (siteId: string, defId: string) => void;
  readonly onConfirm: (siteId: string, defId: string) => void;
  readonly onSell: (siteId: string) => void;
  readonly onUndoSell: (siteId: string) => void;
  readonly onClose: () => void;
}

export interface BuildUi {
  readonly element: HTMLElement;
  /** Opens the radial menu for one site. */
  open(siteId: string): void;
  close(): void;
  readonly isOpen: boolean;
  readonly openSiteId: string | null;
  /** Re-renders affordability after the gold changes; cheap and idempotent. */
  refresh(gold: number): void;
  /** Installs the callbacks (the caller needs the object before binding). */
  bind(callbacks: BuildUiCallbacks): void;
  /** Tells the menu what stands on the open site, so it offers a sale, not a build. */
  setBuilt(siteId: string, defId: string | null, refund: number): void;
  /** Starts (or restarts) the 3 s undo window for a sale. */
  showUndo(siteId: string, refund: number): void;
  /** Screen anchor for the currently open site (recomputed by the caller each tap). */
  setAnchor(siteId: string, x: number, y: number): void;
  update(dt: number): void;
  dispose(): void;
}

export interface BuildUiOptions {
  readonly i18n: I18n;
  readonly container?: HTMLElement;
  readonly towers: readonly TowerDef[];
  /** Sell refund ratio from the data layer (docs/02 §5: 70%). */
  readonly sellRatio: number;
}

const UNDO_SECONDS = 3;
const RADIUS_PX = 118;

export function createBuildUi(options: BuildUiOptions): BuildUi {
  const { i18n, towers, sellRatio } = options;
  const container = options.container ?? document.body;

  const element = document.createElement('div');
  element.className = 'build-ui';
  element.hidden = true;

  const title = document.createElement('div');
  title.className = 'build-ui__title';
  title.textContent = i18n.t('build.title');

  const ring = document.createElement('div');
  ring.className = 'build-ui__ring';

  const undo = document.createElement('div');
  undo.className = 'build-ui__undo';
  undo.hidden = true;
  const undoButton = document.createElement('button');
  undoButton.type = 'button';
  undoButton.className = 'build-ui__undo-button';
  const undoTrack = document.createElement('span');
  undoTrack.className = 'build-ui__undo-track';
  const undoFill = document.createElement('span');
  undoFill.className = 'build-ui__undo-fill';
  undoTrack.append(undoFill);
  undoButton.append(undoTrack);
  undo.append(undoButton);

  element.append(title, ring, undo);
  container.append(element);

  const buttons = new Map<string, HTMLButtonElement>();
  const previewDef = new Map<string, string>();
  const costs = new Map<string, number>();
  for (const def of towers) {
    costs.set(def.id, def.cost);
  }

  let callbacks: BuildUiCallbacks | null = null;
  let openSiteId: string | null = null;
  let anchor = { x: 0, y: 0 };
  let gold = 0;
  void sellRatio;
  let undoSeconds = 0;
  let undoSite: string | null = null;

  const label = (key: TranslationKey, params?: Record<string, string | number>): string =>
    params ? i18n.t(key, params) : i18n.t(key);

  const buildButton = (def: TowerDef, index: number): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'build-ui__option';
    button.dataset['defId'] = def.id;
    const angle = (index / Math.max(1, towers.length)) * Math.PI * 2 - Math.PI / 2;
    button.style.setProperty('--bx', `${Math.cos(angle) * RADIUS_PX}px`);
    button.style.setProperty('--by', `${Math.sin(angle) * RADIUS_PX}px`);

    const name = document.createElement('span');
    name.className = 'build-ui__option-name';
    const nameKey = def.id === 'ballista' ? 'build.ballista' : 'build.emberMortar';
    name.textContent = label(nameKey);

    const cost = document.createElement('span');
    cost.className = 'build-ui__option-cost';
    cost.textContent = label('build.cost', { gold: def.cost });

    const range = document.createElement('span');
    range.className = 'build-ui__option-range';
    range.textContent = label('build.range', { range: def.range });

    button.append(name, cost, range);
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!callbacks || !openSiteId) return;
      // First tap previews (range ring + cost), second tap commits the same tower.
      if (previewDef.get(openSiteId) !== def.id) {
        previewDef.set(openSiteId, def.id);
        button.dataset['selected'] = 'true';
        callbacks.onPreview(openSiteId, def.id);
        return;
      }
      callbacks.onConfirm(openSiteId, def.id);
    });
    buttons.set(def.id, button);
    return button;
  };

  const sellButton = document.createElement('button');
  sellButton.type = 'button';
  sellButton.className = 'build-ui__sell';
  sellButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (callbacks && openSiteId) callbacks.onSell(openSiteId);
  });

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'build-ui__close';
  closeButton.textContent = '✕';
  closeButton.setAttribute('aria-label', label('common.cancel'));
  closeButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    api.close();
  });

  towers.forEach((def, index) => ring.append(buildButton(def, index)));
  element.append(sellButton, closeButton);

  const position = (): void => {
    element.style.setProperty('--anchor-x', `${Math.round(anchor.x)}px`);
    element.style.setProperty('--anchor-y', `${Math.round(anchor.y)}px`);
  };

  const refresh = (nextGold: number): void => {
    gold = nextGold;
    for (const [defId, button] of buttons) {
      const cost = costs.get(defId) ?? 0;
      const affordable = gold >= cost;
      button.dataset['affordable'] = affordable ? 'true' : 'false';
      const costNode = button.querySelector<HTMLElement>('.build-ui__option-cost');
      if (costNode) {
        costNode.textContent = affordable
          ? label('build.cost', { gold: cost })
          : label('build.notEnough', { missing: cost - gold });
      }
    }
    const selected = openSiteId ? previewDef.get(openSiteId) : undefined;
    for (const [defId, button] of buttons) {
      button.dataset['selected'] = defId === selected ? 'true' : 'false';
    }
  };

  const api: BuildUi = {
    element,
    get isOpen(): boolean {
      return openSiteId !== null;
    },
    get openSiteId(): string | null {
      return openSiteId;
    },
    open(siteId: string): void {
      openSiteId = siteId;
      previewDef.delete(siteId);
      element.hidden = false;
      element.dataset['siteId'] = siteId;
      position();
      refresh(gold);
    },
    close(): void {
      if (openSiteId === null) return;
      openSiteId = null;
      element.hidden = true;
      delete element.dataset['siteId'];
      callbacks?.onClose();
    },
    refresh,
    bind(next: BuildUiCallbacks): void {
      callbacks = next;
    },
    setBuilt(siteId: string, defId: string | null, refund: number): void {
      if (!openSiteId || openSiteId !== siteId) return;
      sellButton.hidden = defId === null;
      sellButton.textContent = defId === null ? '' : label('build.sell', { refund: Math.round(refund) });
      for (const button of buttons.values()) button.hidden = defId !== null;
      title.textContent = defId === null ? label('build.title') : label('build.occupied');
    },
    showUndo(siteId: string, refund: number): void {
      undoSite = siteId;
      undoSeconds = UNDO_SECONDS;
      undo.hidden = false;
      undoButton.textContent = '';
      const text = document.createElement('span');
      text.className = 'build-ui__undo-label';
      text.textContent = label('build.sell', { refund });
      undoButton.append(undoTrack, text);
      undoFill.style.width = '100%';
    },
    setAnchor(siteId: string, x: number, y: number): void {
      if (openSiteId !== siteId) return;
      anchor = { x, y };
      position();
    },
    update(dt: number): void {
      if (undoSeconds <= 0) return;
      undoSeconds = Math.max(0, undoSeconds - dt);
      undoFill.style.width = `${Math.round((undoSeconds / UNDO_SECONDS) * 100)}%`;
      if (undoSeconds === 0 && undoSite) {
        undoSite = null;
        undo.hidden = true;
      }
    },
    dispose(): void {
      element.remove();
    },
  };

  // The undo button is wired once, outside the animated label, so a tap during the
  // countdown always works even as the fill is being repainted.
  undoButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!undoSite) return;
    const siteId = undoSite;
    undoSite = null;
    undoSeconds = 0;
    undo.hidden = true;
    callbacks?.onUndoSell(siteId);
  });

  return api;
}
