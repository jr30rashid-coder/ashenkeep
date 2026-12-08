/**
 * Enemy movement along the path (docs/02 §6) and the warden's locomotion (§3).
 *
 * Enemies advance a single scalar `pathDistance`; the path geometry resolves it to
 * world coordinates. Hounds keep advancing while they are attacking (they circle),
 * ghouls stop. That behavioural difference is read from data, never from an id.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { Enemy } from '../entities/enemy.js';
import type { Warden } from '../entities/warden.js';
import type { PathGeometry, PathSample } from '../path.js';
import type { Pool } from '../../core/pool.js';
import { clampToArena } from '../../data/arena.js';
import { DASH, WARDEN } from '../../data/warden.js';

/** How far from the path end an enemy is considered to have reached the keep. */
export const KEEP_ARRIVAL_EPSILON = 0.35;

export interface MovementResult {
  /** Enemies that reached the keep this step (they must be removed). */
  readonly leaked: number;
}

export interface WardenMoveInput {
  readonly moveX: number;
  readonly moveZ: number;
  /** Normalized 0..1 from the input layer. */
  readonly speed: number;
  readonly facing: number;
}

/**
 * Moves every walking enemy. Returns the number that leaked into the keep.
 * `sample` is a reused scratch object: no allocation per enemy per frame.
 */
export function advanceEnemies(
  enemies: Pool<Enemy>,
  path: PathGeometry,
  dt: number,
  sample: PathSample,
): MovementResult {
  let leaked = 0;
  enemies.forEachActive((enemy) => {
    if (enemy.dead) return;

    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);

    // Knockback displacement decays quickly and is applied on top of the path.
    if (enemy.knockback > 0) {
      enemy.knockback = Math.max(0, enemy.knockback - dt);
      enemy.x += enemy.knockbackX * dt;
      enemy.z += enemy.knockbackZ * dt;
    }

    if (enemy.state !== 'attacking') {
      enemy.pathDistance += enemy.speed * dt;
    }

    if (enemy.pathDistance >= path.totalLength - KEEP_ARRIVAL_EPSILON) {
      enemy.leaked = true;
      leaked += 1;
      return;
    }

    path.sample(enemy.pathDistance, enemy.pathOffset, sample);
    // While attacking, the body stays where the path put it (only the animation moves).
    if (enemy.state !== 'attacking' || enemy.knockback <= 0) {
      enemy.x = sample.x;
      enemy.z = sample.z;
      enemy.facing = Math.atan2(sample.tx, sample.tz);
    }
  });
  return { leaked };
}

/**
 * Applies warden locomotion. Dash movement overrides input for its short duration
 * and travels `DASH.distance` along the current facing.
 */
export function moveWarden(warden: Warden, input: WardenMoveInput, dt: number): void {
  if (warden.down) {
    warden.speed = 0;
    return;
  }

  if (warden.dashTimer > 0) {
    const dashSpeed = DASH.distance / DASH.durationSeconds;
    const dx = Math.sin(warden.facing) * dashSpeed * dt;
    const dz = Math.cos(warden.facing) * dashSpeed * dt;
    const next = clampToArena({ x: warden.x + dx, z: warden.z + dz }, 0.9);
    warden.x = next.x;
    warden.z = next.z;
    warden.speed = 1;
    warden.dashTimer = Math.max(0, warden.dashTimer - dt);
    return;
  }

  const speed = Math.max(0, Math.min(1, input.speed));
  if (speed > 0.02) {
    const next = clampToArena(
      {
        x: warden.x + input.moveX * WARDEN.moveSpeed * speed * dt,
        z: warden.z + input.moveZ * WARDEN.moveSpeed * speed * dt,
      },
      0.9,
    );
    warden.x = next.x;
    warden.z = next.z;
    warden.facing = input.facing;
    warden.speed = speed;
  } else {
    warden.speed = 0;
  }
}
