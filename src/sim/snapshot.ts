/**
 * Simulation -> render transfer buffer (docs/03 §8, docs/04 P2).
 *
 * Entity transforms are written into a pre-allocated Float32Array with a fixed
 * stride and handed to the renderer as a flat view. No intermediate objects, no
 * allocation per frame, and the same buffer can be posted to a worker later without
 * changing the renderer.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { Enemy } from './entities/enemy.js';
import type { Pool } from '../core/pool.js';

/**
 * Per-enemy stride:
 *   0 x · 1 z · 2 facing · 3 healthRatio · 4 hitFlash(0..1) · 5 dying(0|1) · 6 typeIndex · 7 unused
 */
export const ENEMY_STRIDE = 8;

export interface EnemySnapshot {
  readonly data: Float32Array;
  /** Number of live entries written by the last `write` call. */
  readonly count: number;
  readonly stride: number;
  write(enemies: Pool<Enemy>, typeIndexOf: (defId: string) => number): void;
  at(index: number): EnemySnapshotEntry;
}

export interface EnemySnapshotEntry {
  x: number;
  z: number;
  facing: number;
  healthRatio: number;
  hitFlash: number;
  dying: boolean;
  typeIndex: number;
}

export function createEnemySnapshot(capacity: number): EnemySnapshot {
  const data = new Float32Array(Math.max(1, capacity) * ENEMY_STRIDE);
  const entry: EnemySnapshotEntry = {
    x: 0,
    z: 0,
    facing: 0,
    healthRatio: 1,
    hitFlash: 0,
    dying: false,
    typeIndex: 0,
  };
  let count = 0;

  return {
    data,
    get count(): number {
      return count;
    },
    stride: ENEMY_STRIDE,
    write(enemies: Pool<Enemy>, typeIndexOf: (defId: string) => number): void {
      let cursor = 0;
      const limit = data.length / ENEMY_STRIDE;
      for (const enemy of enemies.slots) {
        if (!enemy.active || enemy.dead || enemy.leaked) continue;
        if (cursor >= limit) break;
        const base = cursor * ENEMY_STRIDE;
        data[base] = enemy.x;
        data[base + 1] = enemy.z;
        data[base + 2] = enemy.facing;
        data[base + 3] = enemy.maxHealth > 0 ? Math.max(0, enemy.health / enemy.maxHealth) : 0;
        data[base + 4] = Math.min(1, Math.max(0, enemy.hitFlash / 0.06));
        data[base + 5] = enemy.state === 'dying' ? 1 : 0;
        data[base + 6] = typeIndexOf(enemy.defId);
        data[base + 7] = enemy.pathDistance;
        cursor += 1;
      }
      count = cursor;
    },
    at(index: number): EnemySnapshotEntry {
      const base = index * ENEMY_STRIDE;
      entry.x = data[base] ?? 0;
      entry.z = data[base + 1] ?? 0;
      entry.facing = data[base + 2] ?? 0;
      entry.healthRatio = data[base + 3] ?? 1;
      entry.hitFlash = data[base + 4] ?? 0;
      entry.dying = (data[base + 5] ?? 0) > 0.5;
      entry.typeIndex = data[base + 6] ?? 0;
      return entry;
    },
  };
}
