/**
 * Input math (docs/02 §1, §12): the mandatory "screen up = warden up the screen"
 * check, stick response curves and axis combination.
 */
import { describe, expect, it } from 'vitest';
import {
  CAMERA_YAW,
  applyStickResponse,
  combineAxes,
  facingFromAxis,
  screenToWorld,
} from '../../src/input/movement.js';
import { KEY_BINDINGS, SWALLOWED_KEYS } from '../../src/input/actions.js';

describe('screen -> world rotation', () => {
  it('rotates screen-up away from the viewer (up the screen)', () => {
    const world = screenToWorld(0, 1);
    // Camera sits at (+x, -z); moving up-screen walks to (-x, +z).
    expect(world.x).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(world.z).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('rotates screen-right to the world axis that reads as right on screen', () => {
    const world = screenToWorld(1, 0);
    expect(world.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(world.z).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('preserves length for every input direction', () => {
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      const world = screenToWorld(x, y);
      expect(Math.hypot(world.x, world.z)).toBeCloseTo(1, 6);
    }
  });

  it('is symmetric: opposite inputs give opposite vectors', () => {
    const up = screenToWorld(0, 1);
    const down = screenToWorld(0, -1);
    expect(up.x).toBeCloseTo(-down.x, 6);
    expect(up.z).toBeCloseTo(-down.z, 6);
  });

  it('defaults to the locked camera yaw', () => {
    expect(CAMERA_YAW).toBeCloseTo(-Math.PI / 4, 10);
  });
});

describe('stick response', () => {
  it('has a dead zone at rest', () => {
    expect(applyStickResponse(0, 0)).toEqual({ x: 0, z: 0 });
    expect(applyStickResponse(0.1, 0.1).x).toBe(0);
  });

  it('ramps smoothly from the dead zone to full tilt', () => {
    const half = applyStickResponse(0, 0.58);
    expect(half.z).toBeGreaterThan(0.3);
    expect(half.z).toBeLessThan(0.6);
    expect(applyStickResponse(0, 1).z).toBeCloseTo(1, 6);
  });

  it('clamps past the ring instead of growing', () => {
    const outside = applyStickResponse(0, 3);
    expect(outside.z).toBeLessThanOrEqual(1);
  });
});

describe('axis combination', () => {
  it('sums inputs and clamps to unit length', () => {
    const combined = combineAxes({ x: 1, z: 0 }, { x: 1, z: 0 });
    expect(Math.hypot(combined.x, combined.z)).toBeCloseTo(1, 6);
  });

  it('keeps keyboard + stick under 1 so diagonal is not faster', () => {
    const combined = combineAxes({ x: 0.7, z: 0.7 }, { x: 0, z: 1 });
    expect(Math.hypot(combined.x, combined.z)).toBeLessThanOrEqual(1.0001);
  });

  it('derives facing where 0 means +Z', () => {
    expect(facingFromAxis({ x: 0, z: 1 })).toBeCloseTo(0, 6);
    expect(facingFromAxis({ x: 1, z: 0 })).toBeCloseTo(Math.PI / 2, 6);
  });
});

describe('action bindings', () => {
  it('binds every documented key exactly once', () => {
    const keys = KEY_BINDINGS.flatMap((binding) => binding.keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('Space');
    expect(keys).toContain('KeyQ');
    expect(keys).toContain('KeyR');
  });

  it('swallows keys that would scroll the page', () => {
    for (const key of ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(SWALLOWED_KEYS.has(key)).toBe(true);
    }
  });
});
