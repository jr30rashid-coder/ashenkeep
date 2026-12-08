/**
 * Path geometry for enemy movement (docs/02 §6).
 *
 * Enemies walk the waypoint list with a lateral offset of ±0.4u. The path is
 * pre-sampled once into cumulative lengths so a "distance travelled" scalar (`s`)
 * maps to a world position with a binary search — no allocation, no trig in the
 * hot loop.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import { distance } from '../core/math.js';
import { PATH_WAYPOINTS, type Vec2 } from '../data/arena.js';

export type { Vec2 };

/** Mutable on purpose: one instance is reused for every enemy, every frame. */
export interface PathSample {
  x: number;
  z: number;
  /** Unit tangent along the path at this sample. */
  tx: number;
  tz: number;
}

export interface PathGeometry {
  readonly totalLength: number;
  /** Segment cumulative start distances, length = waypoints-1. */
  readonly segmentStarts: readonly number[];
  readonly waypoints: readonly Vec2[];
  /** Resolves a travelled distance into a world position with lateral offset. */
  sample(s: number, lateralOffset: number, out: PathSample): PathSample;
}

/** Lateral offsets never push an enemy further than this off the spine (docs/02 §6). */
export const MAX_PATH_OFFSET = 0.4;

export function createPath(waypoints: readonly Vec2[] = PATH_WAYPOINTS): PathGeometry {
  if (waypoints.length < 2) throw new Error('The enemy path needs at least two waypoints');

  const segmentStarts: number[] = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    if (!a || !b) throw new Error(`Missing waypoint at index ${i}`);
    segmentStarts.push(total);
    total += distance(a.x, a.z, b.x, b.z);
  }

  const sample = (s: number, lateralOffset: number, out: PathSample): PathSample => {
    const clamped = Math.min(total, Math.max(0, s));

    // Binary search for the segment containing `clamped`.
    let low = 0;
    let high = segmentStarts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if ((segmentStarts[mid] ?? 0) <= clamped) low = mid;
      else high = mid - 1;
    }

    const start = segmentStarts[low] ?? 0;
    const a = waypoints[low];
    const b = waypoints[low + 1];
    if (!a || !b) throw new Error(`Path segment ${low} is incomplete`);

    const segmentLength = Math.max(1e-6, distance(a.x, a.z, b.x, b.z));
    const t = Math.min(1, (clamped - start) / segmentLength);
    const tx = (b.x - a.x) / segmentLength;
    const tz = (b.z - a.z) / segmentLength;
    // Perpendicular in the XZ plane. Lateral offset is clamped so a data mistake in
    // an enemy definition can never throw a body off the road.
    const offset = Math.min(MAX_PATH_OFFSET, Math.max(-MAX_PATH_OFFSET, lateralOffset));

    out.x = a.x + (b.x - a.x) * t + -tz * offset;
    out.z = a.z + (b.z - a.z) * t + tx * offset;
    out.tx = tx;
    out.tz = tz;
    return out;
  };

  return { totalLength: total, segmentStarts, waypoints, sample };
}

/** Creates a reusable sample target (zero allocation per frame). */
export function createPathSample(): PathSample {
  return { x: 0, z: 0, tx: 0, tz: 1 };
}
