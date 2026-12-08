/**
 * Tower definitions (docs/02 §5).
 *
 * P3 registers exactly the two towers its command allows: Ballista and Ember Mortar.
 * Frost Totem and Spark Coil are data entries for P4/P6 — adding them here plus one
 * registry line is the whole integration (docs/03 §2 rule 2).
 *
 * Numbers verbatim from docs/02 §5:
 *   Ballista     50 gold · 30 dmg · 1.1/s · 9u  · single target
 *     branch A "pierce": hits 3 targets
 *     branch B "heavy" : damage x1.8, rate x0.6
 *   Ember Mortar 75 gold · 45 dmg · 0.5/s · 10u · area r=2.5, predictive, slow shell
 *     branch A "scorched ground": 8/s for 3s
 *     branch B "cluster": 3 small bombs
 *
 * Branches are DATA ONLY in P3 (no upgrade UI — that is P4).
 */
import type { TowerDef } from './types.js';

/** Behaviour the projectile system needs; kept apart from the balance numbers. */
export interface TowerBodyDef {
  /** Time a projectile needs to reach its target (visual + predictive aiming). */
  readonly projectileSpeed: number;
  /** Blast radius for area towers (0 for single-target). */
  readonly splashRadius: number;
  /**
   * Mortar shells are lobbed: they predict where the target will be and land after a
   * fixed flight time (docs/02 §5), so they need a lead calculation.
   */
  readonly lobbed: boolean;
  /** Flight time used to predict the landing point of a lobbed shell. */
  readonly flightTime: number;
  /** Height of the tower pivot, used for the recoil animation. */
  readonly pivotHeight: number;
}

export const TOWER_BODY: Readonly<Record<string, TowerBodyDef>> = Object.freeze({
  ballista: {
    projectileSpeed: 26,
    splashRadius: 0,
    lobbed: false,
    flightTime: 0,
    pivotHeight: 1.55,
  },
  'ember-mortar': {
    projectileSpeed: 9,
    splashRadius: 2.5,
    lobbed: true,
    flightTime: 0.55,
    pivotHeight: 1.35,
  },
});

export const TOWER_DEFINITIONS: readonly TowerDef[] = [
  {
    id: 'ballista',
    displayNameKey: 'tower.ballista',
    cost: 50,
    damage: 30,
    rate: 1.1,
    range: 9,
    damageSchool: 'physical',
    synergyTag: 'warden',
    targeting: 'single',
    branches: {
      a: { id: 'pierce', displayNameKey: 'tower.ballista.pierce' },
      b: { id: 'heavy', displayNameKey: 'tower.ballista.heavy' },
    },
  },
  {
    id: 'ember-mortar',
    displayNameKey: 'tower.emberMortar',
    cost: 75,
    damage: 45,
    rate: 0.5,
    range: 10,
    damageSchool: 'ember',
    synergyTag: 'ember',
    targeting: 'area',
    branches: {
      a: { id: 'scorched', displayNameKey: 'tower.emberMortar.scorched' },
      b: { id: 'cluster', displayNameKey: 'tower.emberMortar.cluster' },
    },
  },
];

/** Order the radial build menu shows the towers in (docs/02 §5). */
export const BUILD_ORDER: readonly string[] = ['ballista', 'ember-mortar'];

/** Market rules from docs/02 §5: sell returns 70%, level 2 costs +60% of base. */
export const SELL_REFUND_RATIO = 0.7;
export const UPGRADE_COST_RATIO = 0.6;
