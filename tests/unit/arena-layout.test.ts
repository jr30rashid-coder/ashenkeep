/**
 * Arena data integrity (docs/02 §5, §7, §10).
 *
 * The layout is authored once in src/data/arena.ts and consumed by the renderer, the
 * movement clamp and (later) the wave data, so it is worth guarding: six build
 * sites, torches inside the plaza, a path that reaches the keep, no build site
 * standing on the road.
 */
import { describe, expect, it } from 'vitest';
import {
  ARENA,
  BUILD_SITES,
  KEEP,
  KEEP_RADIUS,
  PATH_WAYPOINTS,
  PILLARS,
  TORCHES,
  WARDEN_SPAWN,
  clampToArena,
  isOnPath,
} from '../../src/data/arena.js';

describe('arena layout', () => {
  it('has exactly six build sites with unique ids and positive radius', () => {
    expect(BUILD_SITES).toHaveLength(6);
    expect(new Set(BUILD_SITES.map((site) => site.id)).size).toBe(6);
    for (const site of BUILD_SITES) expect(site.radius).toBeGreaterThan(0);
  });

  it('keeps every build site inside the playable bounds', () => {
    for (const site of BUILD_SITES) {
      expect(Math.abs(site.position.x)).toBeLessThan(ARENA.halfExtent);
      expect(Math.abs(site.position.z)).toBeLessThan(ARENA.halfExtent);
    }
  });

  it('keeps build sites off the road so nothing blocks the path', () => {
    for (const site of BUILD_SITES) {
      expect(isOnPath(site.position, 1.2), `${site.id} sits on the path`).toBe(false);
    }
  });

  it('places torches and pillars inside the plaza', () => {
    for (const torch of [...TORCHES, ...PILLARS]) {
      expect(Math.abs(torch.position.x)).toBeLessThan(ARENA.halfExtent);
      expect(Math.abs(torch.position.z)).toBeLessThan(ARENA.halfExtent);
    }
    expect(TORCHES.length).toBeGreaterThanOrEqual(6);
    expect(PILLARS).toHaveLength(4);
  });

  it('routes the path from the gate to the keep', () => {
    const first = PATH_WAYPOINTS[0]!;
    const last = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!;
    expect(first.z).toBeLessThan(0);
    expect(last.z).toBeGreaterThan(0);
    // The keep must be reachable from the last waypoint (P2 walks this spine).
    expect(Math.hypot(last.x - KEEP.x, last.z - KEEP.z)).toBeLessThan(3);
    expect(KEEP_RADIUS).toBeGreaterThan(1);
  });

  it('detects points on the path', () => {
    const midpoint = { x: 0, z: -14.5 };
    expect(isOnPath(midpoint)).toBe(true);
    expect(isOnPath({ x: 18, z: 18 })).toBe(false);
  });

  it('spawns the warden inside the arena and behind the gate', () => {
    const clamped = clampToArena(WARDEN_SPAWN);
    expect(clamped).toEqual(WARDEN_SPAWN);
    expect(WARDEN_SPAWN.z).toBeGreaterThan(0);
  });

  it('clamps out-of-bounds positions with a margin', () => {
    expect(clampToArena({ x: 999, z: -999 }, 1)).toEqual({
      x: ARENA.halfExtent - 1,
      z: -(ARENA.halfExtent - 1),
    });
    const inside = { x: 3, z: -2 };
    expect(clampToArena(inside, 1)).toEqual(inside);
  });
});
