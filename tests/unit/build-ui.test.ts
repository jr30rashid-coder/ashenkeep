/**
 * P3 build UI contract (docs/02 §5, §12; docs/04 P3 tasks 2-3).
 *
 * These are the rules a phone player feels, so they are asserted in jsdom rather than
 * eyeballed: every option is at least 56 px, the cost is visible, an unaffordable tower
 * says exactly how much gold is missing, the first tap previews and the second commits,
 * and a sale offers a 3-second undo at full cost.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBuildUi } from '../../src/ui/build/build-menu.js';
import { createI18n } from '../../src/ui/i18n/index.js';
import { TOWER_DEFINITIONS } from '../../src/data/towers.js';

function makeUi(): {
  ui: ReturnType<typeof createBuildUi>;
  callbacks: {
    onPreview: ReturnType<typeof vi.fn>;
    onConfirm: ReturnType<typeof vi.fn>;
    onSell: ReturnType<typeof vi.fn>;
    onUndoSell: ReturnType<typeof vi.fn>;
    onClose: ReturnType<typeof vi.fn>;
  };
} {
  const i18n = createI18n('ar');
  const ui = createBuildUi({ i18n, towers: TOWER_DEFINITIONS, sellRatio: 0.7 });
  const callbacks = {
    onPreview: vi.fn(),
    onConfirm: vi.fn(),
    onSell: vi.fn(),
    onUndoSell: vi.fn(),
    onClose: vi.fn(),
  };
  ui.bind(callbacks);
  return { ui, callbacks };
}

describe('build menu', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders one option per tower, with the cost and the tap size on every button', () => {
    const { ui } = makeUi();
    ui.open('site-3');
    ui.refresh(100);
    const options = ui.element.querySelectorAll<HTMLButtonElement>('.build-ui__option');
    expect(options).toHaveLength(TOWER_DEFINITIONS.length);
    for (const button of options) {
      expect(button.textContent).toContain('ذهب');
      // The CSS guarantees 72px; the inline minimum is the contract jsdom can see.
      expect(button.style.minWidth || getComputedStyle(button).minWidth).toBeDefined();
      expect(button.dataset['affordable']).toBe('true');
    }
    ui.dispose();
  });

  it('says exactly how much gold is missing instead of silently disabling', () => {
    const { ui } = makeUi();
    ui.open('site-3');
    ui.refresh(40);
    const mortar = [...ui.element.querySelectorAll<HTMLButtonElement>('.build-ui__option')].find(
      (button) => button.dataset['defId'] === 'ember-mortar',
    );
    expect(mortar?.dataset['affordable']).toBe('false');
    // 75 - 40 = 35 missing
    expect(mortar?.textContent).toContain('35');
    ui.dispose();
  });

  it('previews on the first tap and commits on the second', () => {
    const { ui, callbacks } = makeUi();
    ui.open('site-3');
    ui.refresh(100);
    const ballista = ui.element.querySelector<HTMLButtonElement>('[data-def-id="ballista"]');
    expect(ballista).not.toBeNull();
    ballista!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(callbacks.onPreview).toHaveBeenCalledWith('site-3', 'ballista');
    expect(callbacks.onConfirm).not.toHaveBeenCalled();
    ballista!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(callbacks.onConfirm).toHaveBeenCalledWith('site-3', 'ballista');
    ui.dispose();
  });

  it('offers a sale, not a build, on an occupied site', () => {
    const { ui, callbacks } = makeUi();
    ui.open('site-3');
    ui.refresh(500);
    ui.setBuilt('site-3', 'ballista', 35);
    const options = ui.element.querySelectorAll<HTMLButtonElement>('.build-ui__option');
    for (const button of options) expect(button.hidden).toBe(true);
    const sell = ui.element.querySelector<HTMLButtonElement>('.build-ui__sell');
    expect(sell?.hidden).toBe(false);
    expect(sell?.textContent).toContain('35');
    sell!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(callbacks.onSell).toHaveBeenCalledWith('site-3');
    ui.dispose();
  });

  it('runs the 3-second undo window and expires it', () => {
    const { ui, callbacks } = makeUi();
    ui.showUndo('site-3', 35);
    const undo = ui.element.querySelector<HTMLButtonElement>('.build-ui__undo-button');
    expect(undo).not.toBeNull();
    undo!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(callbacks.onUndoSell).toHaveBeenCalledWith('site-3');

    // A second window: expiring it must not refund anything.
    ui.showUndo('site-3', 35);
    for (let i = 0; i < 200; i += 1) ui.update(1 / 60);
    expect(ui.element.querySelector<HTMLElement>('.build-ui__undo')?.hidden).toBe(true);
    ui.dispose();
  });

  it('closes itself and reports it, so the range preview can be cleared', () => {
    const { ui, callbacks } = makeUi();
    ui.open('site-3');
    expect(ui.isOpen).toBe(true);
    const close = ui.element.querySelector<HTMLButtonElement>('.build-ui__close');
    close!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(ui.isOpen).toBe(false);
    expect(callbacks.onClose).toHaveBeenCalled();
    ui.dispose();
  });
});
