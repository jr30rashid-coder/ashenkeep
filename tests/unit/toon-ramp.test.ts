/**
 * Toon ramp integrity (docs/02 §17) and the anti-striping guarantee.
 *
 * The 3-step ramp used to be a 4x1 texture stretched across every primitive's UVs,
 * which showed up as diagonal banding on phones. It is now quantised in vertex
 * space, so these tests pin down the two properties that make that safe:
 *   1. exactly three distinct output bands;
 *   2. monotonic mapping (no interleaved bands, which would read as stripes).
 */
import { describe, expect, it } from 'vitest';
import { TOON_STEPS, quantiseToToonStep } from '../../src/render/vertex-colors.js';

describe('3-step toon quantisation', () => {
  it('ships exactly three bands, shadow -> mid -> light', () => {
    expect(TOON_STEPS).toHaveLength(3);
    expect(TOON_STEPS[0]).toBeLessThan(TOON_STEPS[1]);
    expect(TOON_STEPS[1]).toBeLessThan(TOON_STEPS[2]);
  });

  it('maps the full luminance range onto exactly those three values', () => {
    const bands = new Set<number>();
    for (let i = 0; i <= 200; i += 1) bands.add(quantiseToToonStep(i / 200));
    expect([...bands].sort((a, b) => a - b)).toEqual([...TOON_STEPS].sort((a, b) => a - b));
  });

  it('is monotonic, so no band can interleave and read as a stripe', () => {
    let previous = 0;
    for (let i = 0; i <= 400; i += 1) {
      const step = quantiseToToonStep(i / 400);
      expect(step).toBeGreaterThanOrEqual(previous);
      previous = step;
    }
  });

  it('snaps to the nearest band at the boundaries', () => {
    expect(quantiseToToonStep(0)).toBe(TOON_STEPS[0]);
    expect(quantiseToToonStep(1)).toBe(TOON_STEPS[2]);
    expect(quantiseToToonStep(0.74)).toBe(0.74);
  });

  it('clamps values outside 0..1', () => {
    expect(quantiseToToonStep(-3)).toBe(TOON_STEPS[0]);
    expect(quantiseToToonStep(9)).toBe(TOON_STEPS[2]);
  });
});
