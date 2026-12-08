/**
 * Adaptive quality controller (docs/02 §1, docs/03 §5).
 *
 * Control-flow only: a deterministic clock is injected so "how long at 40 FPS"
 * is exact instead of wall-clock dependent.
 */
import { describe, expect, it } from 'vitest';
import { QualityController } from '../../src/render/quality-controller.js';
import { QUALITY_TIERS, defaultQualityFor, qualityDescriptor } from '../../src/render/quality.js';

function makeClock(start = 0): { now: () => number; advance: (ms: number) => void } {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('quality tiers', () => {
  it('defines four tiers with monotonically cheaper settings', () => {
    const tiers = [0, 1, 2, 3].map((level) => qualityDescriptor(level as 0 | 1 | 2 | 3));
    expect(tiers[0]!.hardwareScaling).toBeGreaterThan(tiers[3]!.hardwareScaling);
    expect(tiers[0]!.maxEnemies).toBeLessThan(tiers[3]!.maxEnemies);
    expect(tiers[0]!.glow).toBe(false);
    expect(tiers[3]!.glow).toBe(true);
    expect(tiers[3]!.shadowMapSize).toBe(1024);
  });

  it('matches the docs/03 §5 table exactly', () => {
    expect(QUALITY_TIERS[0].hardwareScaling).toBe(2);
    expect(QUALITY_TIERS[1].hardwareScaling).toBe(1.5);
    expect(QUALITY_TIERS[2].hardwareScaling).toBe(1.25);
    expect(QUALITY_TIERS[3].hardwareScaling).toBe(1);
  });

  it('picks a device-appropriate starting tier', () => {
    expect(defaultQualityFor(false, 12)).toBe(3);
    expect(defaultQualityFor(false, 4)).toBe(2);
    expect(defaultQualityFor(true, 12)).toBe(1);
    expect(defaultQualityFor(true, 4)).toBe(0);
  });
});

describe('QualityController', () => {
  it('stays put at the target frame time', () => {
    const clock = makeClock();
    const controller = new QualityController({ initial: 3, now: clock.now });
    for (let i = 0; i < 200; i += 1) {
      clock.advance(16.7);
      controller.sample(16.7);
    }
    expect(controller.current).toBe(3);
    expect(controller.decision.reason).toBe('steady');
  });

  it('drops a tier when frames are consistently slow', () => {
    const clock = makeClock();
    const controller = new QualityController({ initial: 2, now: clock.now });
    let downgrades = 0;
    for (let i = 0; i < 200; i += 1) {
      clock.advance(33);
      if (controller.sample(33).reason === 'downgrade') downgrades += 1;
    }
    expect(downgrades).toBeGreaterThan(0);
    expect(controller.current).toBeLessThan(2);
  });

  it('never goes below tier 0', () => {
    const clock = makeClock();
    const controller = new QualityController({ initial: 0, now: clock.now });
    for (let i = 0; i < 400; i += 1) {
      clock.advance(60);
      controller.sample(60);
    }
    expect(controller.current).toBe(0);
  });

  it('only upgrades after a long sustained headroom window', () => {
    const clock = makeClock();
    const controller = new QualityController({ initial: 1, now: clock.now });

    // Fast frames, but not enough elapsed time yet.
    for (let i = 0; i < 40; i += 1) {
      clock.advance(4);
      controller.sample(4);
    }
    expect(controller.current).toBe(1);

    // Keep it up past the upgrade window.
    for (let i = 0; i < 3000; i += 1) {
      clock.advance(4);
      controller.sample(4);
    }
    expect(controller.current).toBeGreaterThan(1);
  });

  it('ignores invalid samples instead of corrupting the average', () => {
    const clock = makeClock();
    const controller = new QualityController({ initial: 2, now: clock.now });
    controller.sample(Number.NaN);
    controller.sample(0);
    controller.sample(-5);
    expect(controller.current).toBe(2);
  });

  it('reset() discards a stall after a tab switch', () => {
    const clock = makeClock();
    const controller = new QualityController({ initial: 3, now: clock.now });
    for (let i = 0; i < 40; i += 1) {
      clock.advance(16);
      controller.sample(16);
    }
    controller.reset();
    // A single huge frame after resume must not immediately drop the tier.
    clock.advance(2000);
    controller.sample(2000);
    expect(controller.current).toBe(3);
  });
});
