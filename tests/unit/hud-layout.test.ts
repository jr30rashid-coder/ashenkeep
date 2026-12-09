/**
 * HUD stacking contract (phone screenshots, P3).
 *
 * The bug this locks down: the P1 diagnostic chips (fps + quality) sat at top-right with
 * `z-index: 25`, directly on top of the combat strip (`z-index: 22`), so every phone
 * screenshot showed "fps 56 · جودة الرسوم Medium" covering the warden's health bar.
 *
 * jsdom does not do layout, so the assertions are on the rules that CAUSED the overlap:
 * the two elements must not share the top-right corner, the strip must out-rank the
 * diagnostic layer, and the diagnostic layer must be opt-in.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createCombatHud } from '../../src/ui/hud/combat-hud.js';
import { createP1Hud } from '../../src/ui/hud/p1-hud.js';
import { createI18n } from '../../src/ui/i18n/index.js';
import { createSimulation } from '../../src/sim/simulation.js';
import { registerPhaseContent } from '../../src/data/content.js';
// jsdom does not apply stylesheets imported from JS, and vitest's CSS handling returns an
// empty string for `?raw` imports, so the POSITIONAL rules are asserted against the real
// stylesheet read from disk. Everything that is behaviour (hidden flags, click paths) is
// asserted on the live DOM instead.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// `process.cwd()` is the repo root under vitest; jsdom rewrites `import.meta.url`, so a
// file URL is not available here.
const hudCss = readFileSync(resolve(process.cwd(), 'src/ui/styles/hud.css'), 'utf8');

/**
 * Returns the declaration block that applies to `selector`.
 *
 * Handles the two shapes the stylesheet actually uses: a single rule
 * (`.a { ... }`) and a group rule (`.a,\n.b { ... }`), which is how the shared tap-target
 * rules are written. Comments are stripped before parsing because every rule is
 * documented inline and a `;` inside a comment would split a declaration in half.
 */
function ruleFor(selector: string): string {
  const withoutComments = hudCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // `<selector>` alone, or `<selector>` as one member of a comma-separated group.
  const pattern = new RegExp(
    `(?:^|\\n)(?:[^{}\\n][^{}]*?,\\s*)?${escaped}\\s*(?:,\\s*[^{}]+)?\\{([^{}]*)\\}`,
  );
  const match = pattern.exec(withoutComments);
  if (!match) throw new Error(`no CSS rule for ${selector}`);
  return match[1] ?? '';
}

function declarations(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  // Comments must go first: the stylesheet documents every fixture, and a `;` inside a
  // comment would otherwise split a declaration in half.
  for (const line of ruleFor(selector).split(';')) {
    const [property, ...rest] = line.split(':');
    if (!property || rest.length === 0) continue;
    out[property.trim()] = rest.join(':').trim();
  }
  return out;
}

describe('HUD layout', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('never stacks the diagnostic chips over the combat strip', () => {
    const i18n = createI18n('ar');
    const p1 = createP1Hud({ i18n });
    p1.setDiagnosticsVisible(false);
    const combat = createCombatHud({ i18n });

    const chips = p1.element.querySelector<HTMLElement>('.p1-hud__bar');
    expect(chips).not.toBeNull();

    // 1. The diagnostic layer is hidden unless it is asked for.
    expect(chips!.hidden).toBe(true);
    p1.setDiagnosticsVisible(true);
    expect(chips!.hidden).toBe(false);

    // 2. Even when shown, it is anchored to the BOTTOM-left, not the top.
    const chipStyle = declarations('.p1-hud__bar');
    expect(chipStyle['top']).toBe('auto');
    expect(chipStyle['bottom']).toContain('safe-area-inset-bottom');
    expect(chipStyle['left']).toContain('safe-area-inset-left');

    // 3. The strip paints above the diagnostic layer.
    const combatZ = Number(declarations('.combat-hud')['z-index']);
    const hudZ = Number(declarations('.p1-hud')['z-index']);
    expect(combatZ).toBeGreaterThan(hudZ);

    p1.dispose();
    combat.dispose();
  });

  it('keeps the strip inside the safe area on both sides', () => {
    const combat = createCombatHud({ i18n: createI18n('ar') });
    const style = declarations('.combat-hud');
    // Physical insets in both directions: RTL must not push the strip under the notch.
    expect(style['left']).toContain('safe-area-inset-left');
    expect(style['right']).toContain('safe-area-inset-right');
    expect(style['position']).toBe('fixed');
    combat.dispose();
  });

  it('keeps Nova off the screen in P3 but leaves Dash reachable', () => {
    const p1 = createP1Hud({ i18n: createI18n('ar') });
    p1.setNovaVisible(false);
    const nova = p1.element.querySelector<HTMLElement>('.p1-hud__button--nova');
    const dash = p1.element.querySelector<HTMLElement>('.p1-hud__button--dash');
    expect(nova?.hidden).toBe(true);
    // Dash is a real P2/P3 action and the only way to trigger it on a phone.
    expect(dash?.hidden).toBe(false);
    // A hidden button is actually removed from the layout, not merely transparent.
    expect(ruleFor('.p1-hud__button[hidden]')).toContain('display: none');
    p1.dispose();
  });

  it('gives the speed and rush controls a real 56px tap target', () => {
    // The screenshot complaint: the ×1.5 pill was 28px tall, well under the project's
    // own 56px rule. The pill stays compact for layout, and a pseudo-element supplies
    // the thumb-sized hit area on top of it.
    const pill = declarations('.combat-hud__speed');
    expect(pill['min-height']).toBe('34px');
    expect(pill['position']).toBe('relative');

    const hit = declarations('.combat-hud__speed::after');
    expect(hit['content']).toBe("''");
    expect(hit['position']).toBe('absolute');
    // 34 + 11 + 11 = 56px of reach, which is --tap-min.
    expect(hit['inset']).toBe('-11px -6px');

    // Same contract for the rush button.
    const rushPill = declarations('.combat-hud__rush');
    expect(rushPill['min-height']).toBe('34px');
    expect(ruleFor('.combat-hud__rush::after')).toContain('inset: -11px -6px');
  });

  it('makes the gold/combo/speed/rush row tappable but the strip itself transparent', () => {
    registerPhaseContent();
    const i18n = createI18n('ar');
    const combat = createCombatHud({ i18n });
    const sim = createSimulation({ seed: 1 });
    combat.update(sim.stats, 12, 'الموجة القادمة');

    // The strip must not eat arena taps...
    expect(declarations('.combat-hud')['pointer-events']).toBe('none');
    // ...but its controls must be reachable through it.
    for (const selector of ['.combat-hud__speed', '.combat-hud__rush']) {
      const control = combat.element.querySelector<HTMLElement>(selector);
      expect(control).not.toBeNull();
      expect(declarations(selector)['pointer-events']).toBe('auto');
    }
    combat.dispose();
  });
});
