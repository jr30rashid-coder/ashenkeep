/**
 * Tower entity (docs/02 §5).
 *
 * A tower lives on a fixed build site; its definition comes from TOWER_REGISTRY and
 * its body metrics from TOWER_BODY. Nothing here branches on the tower id.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { TowerDef } from '../../data/types.js';
import { TOWER_BODY, type TowerBodyDef } from '../../data/towers.js';

export interface Tower {
  active: boolean;
  /** Stable id for presentation events. */
  id: number;
  defId: string;
  /** Build site this tower occupies (`site-1` ... `site-6`). */
  siteId: string;
  x: number;
  z: number;
  /** Level 2 exists only with a branch chosen (P4); P3 towers are level 1. */
  level: 1 | 2;
  /** Total gold invested, used for the 70% sell refund. */
  invested: number;
  /** Seconds until the next shot. */
  cooldown: number;
  /** Facing in radians (0 = +Z), smoothed toward the current target. */
  facing: number;
  /** Id of the enemy this tower is aiming at (0 = none). */
  targetId: number;
  /** Seconds of the recoil animation (presentation reads it). */
  recoil: number;
  /** Seconds left of the "tower disabled by a Sapper" state (P4). */
  disabledTimer: number;
  /** Damage multiplier from the Sapper state, kept at 1 in P3. */
  damageScale: number;
  /** Rate multiplier (branch/modifiers), 1 in P3. */
  rateScale: number;
  /** Range in world units, resolved through the stat pipeline at build time. */
  range: number;
  damage: number;
  rate: number;
}

export function createTower(): Tower {
  return {
    active: false,
    id: 0,
    defId: '',
    siteId: '',
    x: 0,
    z: 0,
    level: 1,
    invested: 0,
    cooldown: 0,
    facing: 0,
    targetId: 0,
    recoil: 0,
    disabledTimer: 0,
    damageScale: 1,
    rateScale: 1,
    range: 0,
    damage: 0,
    rate: 0,
  };
}

export function bodyFor(defId: string): TowerBodyDef {
  return (
    TOWER_BODY[defId] ?? {
      projectileSpeed: 20,
      splashRadius: 0,
      lobbed: false,
      flightTime: 0,
      pivotHeight: 1.4,
    }
  );
}

/** True while the tower cannot fire (disabled by a Sapper, or still cooling down). */
export function isTowerReady(tower: Tower): boolean {
  return tower.active && tower.disabledTimer <= 0 && tower.cooldown <= 0;
}

/**
 * Initialises a pooled tower from its definition. Stat values are resolved by the
 * caller (so the modifier pipeline stays the single source of truth).
 */
export function resetTower(
  tower: Tower,
  id: number,
  def: TowerDef,
  siteId: string,
  x: number,
  z: number,
  stats: { readonly damage: number; readonly rate: number; readonly range: number },
): void {
  tower.active = true;
  tower.id = id;
  tower.defId = def.id;
  tower.siteId = siteId;
  tower.x = x;
  tower.z = z;
  tower.level = 1;
  tower.invested = def.cost;
  tower.cooldown = 0;
  tower.facing = 0;
  tower.targetId = 0;
  tower.recoil = 0;
  tower.disabledTimer = 0;
  tower.damageScale = 1;
  tower.rateScale = 1;
  tower.range = stats.range;
  tower.damage = stats.damage;
  tower.rate = stats.rate;
}
