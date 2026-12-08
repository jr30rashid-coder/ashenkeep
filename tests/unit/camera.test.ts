/**
 * Camera math (docs/02 §1): locked isometric constants, dead-zone follow, adaptive
 * ortho size and arena clamping. Pure functions only, no engine required.
 */
import { describe, expect, it } from 'vitest';
import {
  CAMERA_ALPHA,
  CAMERA_BETA,
  CAMERA_DEAD_ZONE,
  DESKTOP_ORTHO_HALF_HEIGHT,
  followTarget,
  orthoHalfHeightFor,
} from '../../src/render/camera.js';
import { ARENA } from '../../src/data/arena.js';

describe('isometric camera constants', () => {
  it('matches the spec exactly', () => {
    expect(CAMERA_ALPHA).toBeCloseTo(-Math.PI / 4, 10);
    expect(CAMERA_BETA).toBeCloseTo(0.9553, 4);
    // 0.9553 rad is ~35.26 degrees, the true isometric elevation.
    expect((CAMERA_BETA * 180) / Math.PI).toBeCloseTo(54.74, 1);
    expect(DESKTOP_ORTHO_HALF_HEIGHT).toBe(9);
    expect(CAMERA_DEAD_ZONE).toBe(1.5);
  });
});

describe('followTarget', () => {
  it('does not move inside the dead zone', () => {
    const start = { x: 0, z: 0 };
    const next = followTarget(start, { x: 1, z: 1 }, 0.016);
    expect(next.x).toBeCloseTo(0, 5);
    expect(next.z).toBeCloseTo(0, 5);
  });

  it('moves toward the warden past the dead zone', () => {
    const start = { x: 0, z: 0 };
    const next = followTarget(start, { x: 10, z: 0 }, 0.5);
    expect(next.x).toBeGreaterThan(0);
    expect(next.x).toBeLessThan(10);
  });

  it('converges to the warden over many frames', () => {
    let state = { x: 0, z: 0 };
    for (let i = 0; i < 240; i += 1) state = followTarget(state, { x: 6, z: -4 }, 1 / 60);
    // Dead zone means it trails just behind, never far off.
    expect(Math.hypot(state.x - 6, state.z + 4)).toBeLessThan(1.6);
  });

  it('clamps inside the arena so the view never shows past the edge', () => {
    let state = { x: 0, z: 0 };
    for (let i = 0; i < 400; i += 1) state = followTarget(state, { x: 500, z: -500 }, 1 / 60);
    expect(Math.abs(state.x)).toBeLessThanOrEqual(ARENA.halfExtent);
    expect(Math.abs(state.z)).toBeLessThanOrEqual(ARENA.halfExtent);
  });

  it('is frame-rate independent within tolerance', () => {
    let fast = { x: 0, z: 0 };
    for (let i = 0; i < 60; i += 1) fast = followTarget(fast, { x: 8, z: 0 }, 1 / 30);
    let slow = { x: 0, z: 0 };
    for (let i = 0; i < 120; i += 1) slow = followTarget(slow, { x: 8, z: 0 }, 1 / 60);
    expect(Math.abs(fast.x - slow.x)).toBeLessThan(0.6);
  });
});

describe('adaptive ortho size', () => {
  it('uses the desktop framing on desktop', () => {
    expect(orthoHalfHeightFor(1.78, false, 3)).toBe(DESKTOP_ORTHO_HALF_HEIGHT);
    expect(orthoHalfHeightFor(0.5, false, 3)).toBe(DESKTOP_ORTHO_HALF_HEIGHT);
  });

  it('zooms out on phones to keep the plaza readable', () => {
    const portrait = orthoHalfHeightFor(0.56, true, 2);
    const landscape = orthoHalfHeightFor(1.78, true, 2);
    expect(portrait).toBeGreaterThanOrEqual(landscape);
    expect(portrait).toBeLessThanOrEqual(12.5);
  });

  it('gives the weakest tier a slightly wider view', () => {
    expect(orthoHalfHeightFor(1.78, true, 0)).toBeGreaterThan(orthoHalfHeightFor(1.78, true, 3));
  });
});
