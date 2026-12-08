/**
 * Data contracts for every extensible entity (docs/03 §2 rule 2).
 *
 * The simulation never branches on ids: it reads these definitions and calls the
 * optional hooks. Hooks are *data* describing behaviour and stay inside src/sim
 * semantics (numbers in, effects out) so new content never edits sim/systems.
 *
 * P0 ships the shape of every record with empty content; balance numbers arrive
 * with their phase (P2 enemies, P3 towers, P4 boons) and always come from docs/02.
 */
import type { Identifiable } from '../core/registry.js';

/** Damage schools used by the element interactions of docs/05 §3.3. */
export type DamageSchool = 'blade' | 'ember' | 'bolt' | 'physical';

/** Synergy tags (docs/05 §3.2). Every boon/tower/vow carries at most one. */
export type SynergyTag = 'ember' | 'frost' | 'bolt' | 'warden' | 'keep';

/** Target-priority weights (docs/03 §4). Higher weight wins; ties fall back to distance. */
export interface TargetPriorityWeights {
  readonly sapperHeadingToTower: number;
  readonly wraith: number;
  readonly closestToKeep: number;
  readonly closestToWarden: number;
}

/** Values the StatModifier pipeline is allowed to touch (docs/03 §2 rule 3). */
export type StatKey =
  'damage' | 'range' | 'attackRate' | 'cooldown' | 'moveSpeed' | 'maxHealth' | 'goldGain' | 'towerCost';

/** Optional behaviour hooks; all receive scalar values and return nothing. */
export interface EntityHooks {
  readonly onHit?: (damage: number, targetId: string) => number;
  readonly onKill?: (gold: number) => number;
  readonly onTick?: (dt: number) => void;
}

/** Geometry hints for the procedural enemy mesh (docs/02 §2.1). */
export interface EnemyBodyMetrics {
  readonly bodyRadius: number;
  readonly hoverHeight: number;
  readonly pathOffset: number;
  readonly attackRange: number;
  readonly attackDamagePerSecond: number;
}

export interface EnemyDef extends Identifiable {
  readonly displayNameKey: string;
  /** Presentation metrics shared with the renderer (radius, hover height, facing). */
  readonly body?: EnemyBodyMetrics | undefined;
  readonly maxHealth: number;
  readonly speed: number;
  /** Damage dealt to the keep when it leaks through (docs/02 §6). */
  readonly leakDamage: number;
  readonly goldReward: number;
  /** Flat damage reduction per hit (Brute: 8). */
  readonly armor: number;
  /** Multiplier applied to tower damage (Wraith: 0.4). */
  readonly towerDamageMultiplier: number;
  readonly targetPriority: TargetPriorityWeights;
  readonly hooks?: EntityHooks;
}

export interface TowerLevelDef {
  readonly cost: number;
  readonly damage: number;
  /** Attacks per second. */
  readonly rate: number;
  readonly range: number;
}

export interface TowerDef extends Identifiable {
  readonly displayNameKey: string;
  readonly cost: number;
  readonly damage: number;
  readonly rate: number;
  readonly range: number;
  readonly damageSchool: DamageSchool;
  readonly synergyTag: SynergyTag;
  /** Single-target (Ballista) vs area (Ember Mortar) vs chain (Spark Coil). */
  readonly targeting: 'single' | 'area' | 'chain';
  readonly branches?: {
    readonly a: { readonly id: string; readonly displayNameKey: string };
    readonly b: { readonly id: string; readonly displayNameKey: string };
  };
  readonly hooks?: EntityHooks;
}

export interface BoonDef extends Identifiable {
  readonly displayNameKey: string;
  readonly descriptionKey: string;
  readonly rarity: 'common' | 'rare' | 'cursed';
  readonly synergyTag: SynergyTag;
  /** Stat modifiers this boon contributes to the pipeline. */
  readonly modifiers: readonly StatModifierSeed[];
  readonly hooks?: EntityHooks;
}

export interface StatModifierSeed {
  readonly stat: StatKey;
  /** Additive (flat) component, applied before multiplicative ones. */
  readonly add?: number;
  /** Multiplicative component, expressed as a factor delta (0.15 => x1.15). */
  readonly mult?: number;
}

export interface VowDef extends Identifiable {
  readonly displayNameKey: string;
  readonly synergyTag: SynergyTag;
  readonly startingModifiers: readonly StatModifierSeed[];
}

/**
 * Warden weapon abstraction (docs/04 §5, docs/02 §17).
 * Default is the blade; alternate weapons are future data entries only.
 */
export interface WeaponDef extends Identifiable {
  readonly displayNameKey: string;
  /** Arc of the swing in degrees (blade: 100). */
  readonly arcDegrees: number;
  readonly range: number;
  readonly damage: number;
  readonly attacksPerSecond: number;
  readonly damageSchool: DamageSchool;
  readonly synergyTag: SynergyTag;
}

export interface WardenDef extends Identifiable {
  readonly displayNameKey: string;
  readonly maxHealth: number;
  readonly moveSpeed: number;
  readonly reviveDelaySeconds: number;
  readonly defaultWeaponId: string;
}
