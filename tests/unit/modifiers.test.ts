import { describe, expect, it } from 'vitest';
import {
  LAYER_ORDER,
  applyLayerToStat,
  createModifier,
  fromSeeds,
  groupByLayer,
  resolveStat,
  resolveStats,
  statFloor,
} from '../../src/sim/modifiers.js';

describe('StatModifier pipeline', () => {
  it('evaluates layers in the documented order (talent -> vow -> boon -> synergy -> buff)', () => {
    expect(LAYER_ORDER).toEqual(['talent', 'vow', 'boon', 'synergy', 'buff']);
  });

  it('applies additive before multiplicative inside one layer', () => {
    const modifiers = [
      createModifier('boon', 'damage', { add: 10 }, 'a'),
      createModifier('boon', 'damage', { mult: 0.5 }, 'b'),
    ];
    // (14 + 10) * 1.5 = 36
    expect(applyLayerToStat(14, 'damage', modifiers)).toBeCloseTo(36, 6);
  });

  it('composes layers multiplicatively in order', () => {
    const talent = [createModifier('talent', 'damage', { mult: 0.1 }, 'talent-1')];
    const boon = [createModifier('boon', 'damage', { mult: 0.2 }, 'boon-1')];
    // 14 * 1.1 * 1.2 = 18.48
    expect(resolveStat('damage', 14, { talent, boon })).toBeCloseTo(18.48, 6);
  });

  it('never returns a value below the stat floor', () => {
    const curse = [createModifier('boon', 'damage', { mult: -5 }, 'curse')];
    expect(resolveStat('damage', 30, { boon: curse })).toBe(statFloor('damage'));
    const cooldown = [createModifier('buff', 'cooldown', { add: -100 }, 'freeze')];
    expect(resolveStat('cooldown', 9, { buff: cooldown })).toBe(0);
    expect(
      resolveStat('maxHealth', 120, { buff: [createModifier('buff', 'maxHealth', { add: -999 }, 'x')] }),
    ).toBe(1);
  });

  it('ignores layers that do not apply and stats that do not match', () => {
    const modifiers = [createModifier('boon', 'range', { add: 2 }, 'reach')];
    expect(resolveStat('damage', 14, { boon: modifiers })).toBe(14);
    expect(resolveStat('range', 2.2, { boon: modifiers })).toBeCloseTo(4.2, 6);
  });

  it('is order independent for same-layer modifiers', () => {
    const a = createModifier('boon', 'damage', { add: 4 }, 'a');
    const b = createModifier('boon', 'damage', { mult: 0.25 }, 'b');
    const c = createModifier('boon', 'damage', { add: -1 }, 'c');
    expect(applyLayerToStat(10, 'damage', [a, b, c])).toBeCloseTo(
      applyLayerToStat(10, 'damage', [c, b, a]),
      9,
    );
  });

  it('resolves a bag of stats in one pass', () => {
    const resolved = resolveStats(
      { damage: 14, range: 2.2 },
      { boon: [createModifier('boon', 'damage', { mult: 0.15 }, 'nova-boost')] },
    );
    expect(resolved.damage).toBeCloseTo(16.1, 6);
    expect(resolved.range).toBeCloseTo(2.2, 6);
  });

  it('groups modifiers by layer', () => {
    const grouped = groupByLayer(fromSeeds('vow', [{ stat: 'damage', mult: 0.1 }], 'vow-ember'));
    expect(Object.keys(grouped)).toEqual(['vow']);
    expect(grouped.vow?.[0]?.sourceId).toBe('vow-ember');
  });
});
