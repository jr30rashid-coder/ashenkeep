/**
 * Enemy entity state (docs/02 §6).
 *
 * A plain mutable struct held in a pre-allocated Pool: the simulation never
 * allocates inside the hot loop (docs/03 §4). Presentation reads these fields via
 * `snapshot.ts` and never mutates them.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { EnemyDef } from '../../data/types.js';

/** States a P2 enemy can be in. `dying` is a presentation brief, not a gameplay state. */
export type EnemyState = 'walking' | 'attacking' | 'dying';

export interface Enemy {
  /** Pool contract. */
  active: boolean;
  /** Stable id for presentation events; never reused while the pool slot is live. */
  id: number;
  defId: string;
  /** Live scalar off the enemy definition (frozen data is copied, never mutated). */
  maxHealth: number;
  health: number;
  armor: number;
  speed: number;
  goldReward: number;
  leakDamage: number;
  /** Distance travelled along the path, world units. */
  pathDistance: number;
  /** Fixed lateral offset from the path spine (docs/02 §6, ±0.4u). */
  pathOffset: number;
  x: number;
  z: number;
  /** Facing in radians (0 = +Z). */
  facing: number;
  state: EnemyState;
  /** Seconds left in the current attack wind-up / swing. */
  attackTimer: number;
  /** Seconds of remaining hit flash (60ms per docs/02 §13). */
  hitFlash: number;
  /** Seconds of remaining knockback displacement. */
  knockback: number;
  knockbackX: number;
  knockbackZ: number;
  /** True once it leaked into the keep and must be removed. */
  leaked: boolean;
  /** True once health reached zero and must be removed (killed this step). */
  dead: boolean;
}

export function createEnemy(): Enemy {
  return {
    active: false,
    id: 0,
    defId: '',
    maxHealth: 1,
    health: 1,
    armor: 0,
    speed: 0,
    goldReward: 0,
    leakDamage: 0,
    pathDistance: 0,
    pathOffset: 0,
    x: 0,
    z: 0,
    facing: 0,
    state: 'walking',
    attackTimer: 0,
    hitFlash: 0,
    knockback: 0,
    knockbackX: 0,
    knockbackZ: 0,
    leaked: false,
    dead: false,
  };
}

/** (Re)initialises a pooled enemy from its definition. No allocation. */
export function resetEnemy(
  enemy: Enemy,
  id: number,
  def: EnemyDef,
  healthMultiplier: number,
  pathOffset: number,
  spawnDistance = 0,
): void {
  enemy.active = true;
  enemy.id = id;
  enemy.defId = def.id;
  enemy.maxHealth = def.maxHealth * healthMultiplier;
  enemy.health = enemy.maxHealth;
  enemy.armor = def.armor;
  enemy.speed = def.speed;
  enemy.goldReward = def.goldReward;
  enemy.leakDamage = def.leakDamage;
  enemy.pathDistance = spawnDistance;
  enemy.pathOffset = pathOffset;
  enemy.x = 0;
  enemy.z = 0;
  enemy.facing = 0;
  enemy.state = 'walking';
  enemy.attackTimer = 0;
  enemy.hitFlash = 0;
  enemy.knockback = 0;
  enemy.knockbackX = 0;
  enemy.knockbackZ = 0;
  enemy.leaked = false;
  enemy.dead = false;
}

/** Radius used for spatial-hash queries and blade reach. */
export function enemyRadius(def: EnemyDef): number {
  return def.body?.bodyRadius ?? 0.4;
}
