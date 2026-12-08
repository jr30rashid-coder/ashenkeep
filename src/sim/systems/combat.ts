/**
 * Combat resolution (docs/02 §3, §6, §13).
 *
 * The warden's attack is automatic: a swing happens whenever the cooldown expires,
 * hits every enemy inside a 100° arc within 2.2u, applies damage minus flat armour,
 * knocks the target back, and flashes it for 60ms. Damage numbers, death shards and
 * hit-stop are requested through events, never applied here.
 *
 * The enemies deal damage to the warden on contact (docs/02 §3: normal enemies attack
 * the warden when closer than 2u; hounds chase up to 3u — both ranges are data).
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { Enemy } from '../entities/enemy.js';
import type { Warden } from '../entities/warden.js';
import type { EnemyDef, WeaponDef } from '../../data/types.js';
import { BLADE, COMBAT_FEEL } from '../../data/warden.js';
import { angleDelta } from '../../core/math.js';
import type { Pool } from '../../core/pool.js';
import type { SpatialHash } from '../../core/spatial-hash.js';
import type { PrioritisedTarget } from './targeting.js';

/** Flash duration on a hit (docs/02 §13: 60ms white flash). */
export const HIT_FLASH_SECONDS = 0.06;
/** Damage variance avoided on purpose: deterministic damage keeps replays exact. */
export const MIN_DAMAGE = 0;

export interface SwingResult {
  /** Number of enemies hit by this swing. */
  readonly hits: number;
  /** Total damage dealt (for the debug overlay). */
  readonly damage: number;
  /** True when at least one enemy died from this swing. */
  readonly killed: boolean;
}

/**
 * Applies one blade swing. `targets` must already be the enemies inside the arc
 * (the caller uses the spatial hash once per swing, not once per enemy).
 *
 * Armour subtracts from EVERY hit (docs/02 §6: Brute -8 per hit), so a big single
 * hit is worth more than many small ones.
 */
export function resolveSwing(
  warden: Warden,
  targets: Iterable<Enemy>,
  weapon: WeaponDef = BLADE,
  onHit?: (enemy: Enemy, damage: number) => void,
): SwingResult {
  let hits = 0;
  let damage = 0;
  let killed = false;

  const halfArc = (weapon.arcDegrees * Math.PI) / 360;
  const rangeSq = weapon.range * weapon.range;

  for (const enemy of targets) {
    if (!enemy.active || enemy.dead) continue;
    const dx = enemy.x - warden.x;
    const dz = enemy.z - warden.z;
    if (dx * dx + dz * dz > rangeSq) continue;
    const toEnemy = Math.atan2(dx, dz);
    if (Math.abs(angleDelta(warden.facing, toEnemy)) > halfArc) continue;

    const dealt = Math.max(MIN_DAMAGE, weapon.damage - enemy.armor);
    enemy.health -= dealt;
    enemy.hitFlash = HIT_FLASH_SECONDS;
    damage += dealt;
    hits += 1;

    // Knockback: a short impulse away from the warden, decayed by the movement system.
    const distance = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
    const impulse = (COMBAT_FEEL.hitKnockback / 0.1) * 1;
    enemy.knockback = 0.1;
    enemy.knockbackX = (dx / distance) * impulse;
    enemy.knockbackZ = (dz / distance) * impulse;

    if (enemy.health <= 0) {
      enemy.health = 0;
      enemy.state = 'dying';
      killed = true;
    }

    onHit?.(enemy, dealt);
  }

  return { hits, damage, killed };
}

/** True when the warden may swing right now. */
export function canSwing(warden: Warden, attacksPerSecond: number = BLADE.attacksPerSecond): boolean {
  return !warden.down && warden.attackCooldown <= 0 && attacksPerSecond > 0;
}

/** Starts a swing: sets the cooldown and the presentation timer. */
export function beginSwing(warden: Warden, attacksPerSecond: number = BLADE.attacksPerSecond): void {
  warden.attackCooldown = 1 / Math.max(0.0001, attacksPerSecond);
  warden.swingTimer = 0.18;
}

/** Advances the warden's own timers (attack, swing, dash, revive, i-frames). */
export function advanceWardenTimers(warden: Warden, dt: number, reviveDelay: number): boolean {
  if (warden.attackCooldown > 0) warden.attackCooldown = Math.max(0, warden.attackCooldown - dt);
  if (warden.swingTimer > 0) warden.swingTimer = Math.max(0, warden.swingTimer - dt);
  if (warden.dashCooldown > 0) warden.dashCooldown = Math.max(0, warden.dashCooldown - dt);
  if (warden.invulnerableTimer > 0) warden.invulnerableTimer = Math.max(0, warden.invulnerableTimer - dt);

  if (!warden.down) return false;

  warden.downTimer = Math.max(0, warden.downTimer - dt);
  if (warden.downTimer > 0) return false;

  // Revive at the keep with full health (docs/02 §3: no penalty but the time).
  warden.down = false;
  warden.health = warden.maxHealth;
  warden.invulnerableTimer = 1.2;
  warden.attackCooldown = 0.3;
  void reviveDelay;
  return true;
}

/**
 * Applies contact damage from every enemy in range. Returns the damage taken.
 * Invulnerability (dash) short-circuits the whole pass — that IS the dash.
 */
export function applyEnemyAttacks(
  warden: Warden,
  enemies: Iterable<Enemy>,
  defOf: (id: string) => EnemyDef | undefined,
  dt: number,
  onHit?: (damage: number, fromFacing: number) => void,
): number {
  if (warden.down || warden.invulnerableTimer > 0) return 0;

  let total = 0;
  for (const enemy of enemies) {
    if (!enemy.active || enemy.dead) continue;
    const def = defOf(enemy.defId);
    const range = def?.body?.attackRange ?? 2;
    const dps = def?.body?.attackDamagePerSecond ?? 8;
    const dx = warden.x - enemy.x;
    const dz = warden.z - enemy.z;
    if (dx * dx + dz * dz > range * range) {
      enemy.state = 'walking';
      continue;
    }

    enemy.state = 'attacking';
    enemy.facing = Math.atan2(dx, dz);
    const damage = dps * dt;
    total += damage;
    onHit?.(damage, Math.atan2(-dx, -dz));
  }

  if (total <= 0) return 0;

  warden.health = Math.max(0, warden.health - total);
  if (warden.health === 0) warden.down = true;
  return total;
}

/** Marks dead enemies for removal and returns how many the caller must release. */
export function collectDead(enemies: Pool<Enemy>): number {
  let count = 0;
  enemies.forEachActive((enemy) => {
    if (enemy.dead || enemy.leaked) count += 1;
  });
  return count;
}

/** Rebuilds the enemy spatial hash without allocating (docs/03 §4). */
export function rebuildEnemyGrid(hash: SpatialHash<Enemy>, enemies: Pool<Enemy>): void {
  const scratch = hash.beginRebuild();
  for (const enemy of enemies.slots) {
    if (!enemy.active || enemy.dead) continue;
    hash.insert(enemy);
    scratch.push(enemy);
  }
}

/** Reads the single best target out of the targeting slot. */
export function targetOf(slot: PrioritisedTarget): Enemy | null {
  return slot.enemy;
}
