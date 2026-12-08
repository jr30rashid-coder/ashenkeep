/**
 * Smart target priority (docs/02 §3, docs/03 §4).
 *
 * "Automatic smart attack": the player never aims, so the choice of target IS the
 * skill expression of the game. The weights live in data
 * (`EnemyDef.targetPriority`), and this system only compares them:
 *
 *   closest & inside the blade arc  → base score
 *   distance to the keep            → + weight * normalised proximity
 *   distance to the warden          → + weight * normalised proximity
 *   (sapper / wraith weights are inert in P2 — no towers yet — but the formula is
 *    final so P4 only adds enemies)
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { Enemy } from '../entities/enemy.js';
import type { EnemyDef } from '../../data/types.js';
import { angleDelta } from '../../core/math.js';
import type { PathGeometry } from '../path.js';

export interface TargetingWeights {
  readonly sapperHeadingToTower: number;
  readonly wraith: number;
  readonly closestToKeep: number;
  readonly closestToWarden: number;
}

export interface PrioritisedTarget {
  enemy: Enemy | null;
  score: number;
  distance: number;
}

/** Keeps a single result object so the hot loop does not allocate. */
export function createTargetSlot(): PrioritisedTarget {
  return { enemy: null, score: -Infinity, distance: Infinity };
}

/** Normalises a distance into 0..1 proximity (closer = 1). */
function proximity(distance: number, reference: number): number {
  if (!(reference > 0)) return 0;
  return Math.max(0, Math.min(1, 1 - distance / reference));
}

/**
 * Picks the best target for one swing.
 *
 * @param candidates  enemies returned by the spatial hash (all live)
 * @param defOf      definition lookup (registry read, no branching on ids)
 * @param keepDistance total path length, used to normalise "closer to the keep"
 */
export function selectTarget(
  candidates: Iterable<Enemy>,
  wardenX: number,
  wardenZ: number,
  facing: number,
  range: number,
  arcDegrees: number,
  defOf: (id: string) => EnemyDef | undefined,
  path: PathGeometry,
  out: PrioritisedTarget,
): PrioritisedTarget {
  out.enemy = null;
  out.score = -Infinity;
  out.distance = Infinity;

  const halfArc = (arcDegrees * Math.PI) / 360;
  const rangeSq = range * range;
  const totalPath = Math.max(1, path.totalLength);

  for (const enemy of candidates) {
    if (!enemy.active || enemy.dead) continue;
    const dx = enemy.x - wardenX;
    const dz = enemy.z - wardenZ;
    const distSq = dx * dx + dz * dz;
    if (distSq > rangeSq) continue;

    // Inside the blade arc? A target behind the warden is not hittable.
    const toTarget = Math.atan2(dx, dz);
    if (Math.abs(angleDelta(facing, toTarget)) > halfArc) continue;

    const def = defOf(enemy.defId);
    const weights = def?.targetPriority ?? {
      sapperHeadingToTower: 0,
      wraith: 0,
      closestToKeep: 2,
      closestToWarden: 1,
    };
    const distance = Math.sqrt(distSq);
    const keepProximity = Math.max(0, Math.min(1, enemy.pathDistance / totalPath));

    const score =
      weights.closestToKeep * keepProximity +
      weights.closestToWarden * proximity(distance, range) +
      1 / (1 + distance);

    if (score > out.score) {
      out.score = score;
      out.enemy = enemy;
      out.distance = distance;
    }
  }

  return out;
}

/** Ground targeting ring radius (docs/02 §2: the current target gets a light ring). */
export const TARGET_RING_RADIUS = 0.85;
