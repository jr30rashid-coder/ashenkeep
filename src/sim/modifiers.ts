/**
 * StatModifier pipeline — the ONLY way a stat is changed (docs/03 §2 rule 3).
 *
 * Evaluation order is fixed:
 *   Base -> Talents -> Vow -> Boons -> Synergies -> Buffs
 *
 * Within a layer: sum all additive components first, then multiply by
 * (1 + sum of multiplicative components). Layers are then composed in order, and
 * every stage clamps to a floor so a stack of penalties can never produce a
 * negative damage, range or cooldown.
 *
 * Purity: this file is part of src/sim and imports nothing from Babylon/DOM.
 */
import type { StatKey, StatModifierSeed } from '../data/types.js';

export type ModifierLayer = 'talent' | 'vow' | 'boon' | 'synergy' | 'buff';

/** Layer order is normative; do not reorder without updating tests. */
export const LAYER_ORDER: readonly ModifierLayer[] = ['talent', 'vow', 'boon', 'synergy', 'buff'];

export interface StatModifier {
  readonly layer: ModifierLayer;
  readonly stat: StatKey;
  readonly add: number;
  readonly mult: number;
  /** Who applied it (boon id, vow id, buff id) — used by the debug overlay. */
  readonly sourceId: string;
}

export type StatBag = Partial<Record<StatKey, number>>;

/** Per-stat floor so pipelines can never yield nonsensical negatives. */
const STAT_FLOOR: Readonly<Record<StatKey, number>> = Object.freeze({
  damage: 0,
  range: 0,
  attackRate: 0.05,
  cooldown: 0,
  moveSpeed: 0,
  maxHealth: 1,
  goldGain: 0,
  towerCost: 0,
});

/** Seed minus the stat, so callers pass the stat positionally and the rest as a literal. */
export type StatSeed = Omit<StatModifierSeed, 'stat'>;

export function createModifier(
  layer: ModifierLayer,
  stat: StatKey,
  seed: StatSeed,
  sourceId: string,
): StatModifier {
  return {
    layer,
    stat,
    add: seed.add ?? 0,
    mult: seed.mult ?? 0,
    sourceId,
  };
}

export function fromSeeds(
  layer: ModifierLayer,
  seeds: readonly StatModifierSeed[],
  sourceId: string,
): readonly StatModifier[] {
  return seeds.map((seed) => createModifier(layer, seed.stat, seed, sourceId));
}

/**
 * Applies one layer's modifiers for a single stat onto a running value.
 * Additive first, then multiplicative, then the stat floor.
 */
export function applyLayerToStat(value: number, stat: StatKey, modifiers: readonly StatModifier[]): number {
  let add = 0;
  let mult = 0;
  for (const modifier of modifiers) {
    if (modifier.stat !== stat) continue;
    add += modifier.add;
    mult += modifier.mult;
  }
  const result = (value + add) * (1 + mult);
  return Math.max(STAT_FLOOR[stat], result);
}

/**
 * Resolves a stat through the full layer chain.
 * `layerModifiers` is keyed by layer; missing layers are skipped.
 */
export function resolveStat(
  stat: StatKey,
  base: number,
  layerModifiers: Partial<Record<ModifierLayer, readonly StatModifier[]>>,
): number {
  let value = base;
  for (const layer of LAYER_ORDER) {
    const modifiers = layerModifiers[layer];
    if (modifiers === undefined || modifiers.length === 0) continue;
    value = applyLayerToStat(value, stat, modifiers);
  }
  return Math.max(STAT_FLOOR[stat], value);
}

/** Resolves several stats at once (one pass per layer). */
export function resolveStats(
  base: StatBag,
  layerModifiers: Partial<Record<ModifierLayer, readonly StatModifier[]>>,
): StatBag {
  const resolved: StatBag = {};
  for (const [stat, value] of Object.entries(base) as [StatKey, number][]) {
    resolved[stat] = resolveStat(stat, value, layerModifiers);
  }
  return resolved;
}

/**
 * Groups modifiers into the pipeline shape. Order inside a layer is irrelevant
 * because same-layer modifiers are commutative (add then mult).
 */
export function groupByLayer(
  modifiers: readonly StatModifier[],
): Partial<Record<ModifierLayer, StatModifier[]>> {
  const grouped: Partial<Record<ModifierLayer, StatModifier[]>> = {};
  for (const modifier of modifiers) {
    const bucket = grouped[modifier.layer];
    if (bucket) bucket.push(modifier);
    else grouped[modifier.layer] = [modifier];
  }
  return grouped;
}

export function statFloor(stat: StatKey): number {
  return STAT_FLOOR[stat];
}
