/**
 * The single source of extensibility (docs/01 §2.7, docs/03 §2 rule 2).
 *
 * P0 registers the registries and leaves them EMPTY on purpose: no gameplay and no
 * balance numbers may enter before its phase. Content is added as data in
 * src/data/{enemies,towers,boons}.ts (P2/P3/P4) and validated by
 * tests/unit/data-integrity.test.ts.
 *
 * Never write `switch (id)` inside src/sim/systems — register data here instead.
 */
import { Registry } from '../core/registry.js';
import type { BoonDef, EnemyDef, TowerDef, VowDef, WardenDef, WeaponDef } from './types.js';

export const ENEMY_REGISTRY = new Registry<EnemyDef>('ENEMY_REGISTRY');
export const TOWER_REGISTRY = new Registry<TowerDef>('TOWER_REGISTRY');
export const BOON_REGISTRY = new Registry<BoonDef>('BOON_REGISTRY');
export const VOW_REGISTRY = new Registry<VowDef>('VOW_REGISTRY');
export const WEAPON_REGISTRY = new Registry<WeaponDef>('WEAPON_REGISTRY');
export const WARDEN_REGISTRY = new Registry<WardenDef>('WARDEN_REGISTRY');

/**
 * Feature flags (docs/01 §6: seasons and cosmetic variants are gated, never branched).
 * Empty in P0 — a flag is added only when the feature it guards exists.
 */
export type FeatureFlag =
  'enableInfiniteMode' | 'enableDailyChallenge' | 'enableEditor' | 'enableCloudSave' | 'enableLeaderboard';

export const FEATURE_FLAGS: Readonly<Record<FeatureFlag, boolean>> = Object.freeze({
  enableInfiniteMode: false,
  enableDailyChallenge: false,
  enableEditor: false,
  enableCloudSave: false,
  enableLeaderboard: false,
});

export interface RegistryEntry {
  readonly name: string;
  readonly registry: Registry<{ readonly id: string }>;
}

/** Aggregated view used by the data-integrity test and the debug overlay. */
export const ALL_REGISTRIES: readonly RegistryEntry[] = [
  { name: 'ENEMY_REGISTRY', registry: ENEMY_REGISTRY },
  { name: 'TOWER_REGISTRY', registry: TOWER_REGISTRY },
  { name: 'BOON_REGISTRY', registry: BOON_REGISTRY },
  { name: 'VOW_REGISTRY', registry: VOW_REGISTRY },
  { name: 'WEAPON_REGISTRY', registry: WEAPON_REGISTRY },
  { name: 'WARDEN_REGISTRY', registry: WARDEN_REGISTRY },
];

export function totalRegisteredDefinitions(): number {
  return ALL_REGISTRIES.reduce((sum, entry) => sum + entry.registry.size, 0);
}
