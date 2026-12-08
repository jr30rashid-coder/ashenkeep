/**
 * Arena layout for P1 (single source of truth for geometry AND simulation tests).
 *
 * No Babylon and no DOM here so `tests/unit/arena-layout.test.ts` can verify the
 * map headlessly: the warden, the keep, the six build sites and the path all live
 * in the same coordinate space the renderer builds from.
 *
 * World units are `u` (≈1 metre), y is up, the ground plane is XZ.
 */
export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export interface BuildSite {
  readonly id: string;
  readonly position: Vec2;
  /** Rune ring radius in world units. */
  readonly radius: number;
}

export interface Torch {
  readonly id: string;
  readonly position: Vec2;
  /** Warm additive pool radius on the ground. */
  readonly poolRadius: number;
}

export interface Pillar {
  readonly id: string;
  readonly position: Vec2;
  readonly height: number;
  readonly radius: number;
}

export const ARENA = {
  /** Full width/depth of the plaza in world units. */
  size: 44,
  /** Tile edge length; the plaza is tiled 1x1 per docs/02 §2. */
  tileSize: 1,
  /** Playable bounds (camera + movement clamp), inset from the visual edge. */
  halfExtent: 20,
  /** Height of the raised plaza floor. */
  floorHeight: 0.6,
} as const;

/** The road the enemies will walk in P2; drawn lighter and used as a spine in P1. */
export const PATH_WAYPOINTS: readonly Vec2[] = [
  { x: 0, z: -19 },
  { x: 0, z: -10 },
  { x: 6, z: -4 },
  { x: 6, z: 5 },
  { x: 0, z: 11 },
  { x: 0, z: 15.5 },
];

export const PATH_WIDTH = 3.2;

export const KEEP: Vec2 = { x: 0, z: 17.5 };
export const KEEP_RADIUS = 2.6;
export const KEEP_MAX_HEALTH = 100;

export const WARDEN_SPAWN: Vec2 = { x: 0, z: 8 };

/** Six rune build sites (docs/02 §5: six fixed sites in level 1). */
export const BUILD_SITES: readonly BuildSite[] = [
  { id: 'site-1', position: { x: -6.5, z: -2 }, radius: 1.6 },
  { id: 'site-2', position: { x: 6.5, z: -8 }, radius: 1.6 },
  { id: 'site-3', position: { x: 10.5, z: 3 }, radius: 1.6 },
  { id: 'site-4', position: { x: -6.5, z: 8 }, radius: 1.6 },
  { id: 'site-5', position: { x: -11, z: 3.5 }, radius: 1.6 },
  { id: 'site-6', position: { x: 4, z: 13 }, radius: 1.6 },
];

export const TORCHES: readonly Torch[] = [
  { id: 'torch-gate-l', position: { x: -3.4, z: -15.5 }, poolRadius: 3.4 },
  { id: 'torch-gate-r', position: { x: 3.4, z: -15.5 }, poolRadius: 3.4 },
  { id: 'torch-mid-l', position: { x: -9.5, z: -1 }, poolRadius: 3 },
  { id: 'torch-mid-r', position: { x: 9.5, z: -1 }, poolRadius: 3 },
  { id: 'torch-keep-l', position: { x: -3.6, z: 14 }, poolRadius: 3.2 },
  { id: 'torch-keep-r', position: { x: 3.6, z: 14 }, poolRadius: 3.2 },
];

export const PILLARS: readonly Pillar[] = [
  { id: 'pillar-nw', position: { x: -14, z: -13 }, height: 5.2, radius: 0.7 },
  { id: 'pillar-ne', position: { x: 14, z: -13 }, height: 5.2, radius: 0.7 },
  { id: 'pillar-sw', position: { x: -14, z: 13 }, height: 4.4, radius: 0.7 },
  { id: 'pillar-se', position: { x: 14, z: 13 }, height: 4.4, radius: 0.7 },
];

/** Clamps a position into the playable bounds (used by the warden and the camera). */
export function clampToArena(position: Vec2, margin = 0): Vec2 {
  const limit = ARENA.halfExtent - margin;
  return {
    x: Math.min(limit, Math.max(-limit, position.x)),
    z: Math.min(limit, Math.max(-limit, position.z)),
  };
}

/** True when a point lies on the road (used by tests and, in P3, tower placement rules). */
export function isOnPath(position: Vec2, tolerance = PATH_WIDTH / 2): boolean {
  for (let i = 0; i < PATH_WAYPOINTS.length - 1; i += 1) {
    const a = PATH_WAYPOINTS[i];
    const b = PATH_WAYPOINTS[i + 1];
    if (!a || !b) continue;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lengthSq = abx * abx + abz * abz;
    if (lengthSq === 0) continue;
    const t = Math.min(1, Math.max(0, ((position.x - a.x) * abx + (position.z - a.z) * abz) / lengthSq));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = position.x - px;
    const dz = position.z - pz;
    if (dx * dx + dz * dz <= tolerance * tolerance) return true;
  }
  return false;
}
