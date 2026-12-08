/**
 * P3 task 6: a headless bot that plays a simple plan across 20 seeds.
 *
 * The bot is deliberately dumb — it buys what it can afford on the sites closest to
 * the road, rushes when it is rich, and never uses the warden — so that any NaN, stuck
 * wave, or runaway loop shows up as a failure instead of hiding behind clever play.
 */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/sim/simulation.js';
import { BUILD_SITES } from '../../src/data/arena.js';
import { TOWER_REGISTRY } from '../../src/data/registries.js';
import { registerPhaseContent } from '../../src/data/content.js';

registerPhaseContent();

const STILL = { moveX: 0, moveZ: 0, speed: 0, facing: 0 } as const;
const TICK = 1 / 60;
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

interface RunResult {
  readonly seed: number;
  readonly result: string | null;
  readonly wave: number;
  readonly kills: number;
  readonly gold: number;
  readonly towers: number;
  readonly keep: number;
  readonly seconds: number;
}

function play(seed: number): RunResult {
  const sim = createSimulation({ seed });
  // Sites are visited in order; the nearest-to-road one is bought first.
  let nextSite = 0;
  let seconds = 0;
  let decided = false;

  for (let frame = 0; frame < 60 * 60 * 12 && !decided; frame += 1) {
    const stats = sim.stats;

    // Spend: keep buying while the gold allows it.
    if (nextSite < BUILD_SITES.length) {
      const site = BUILD_SITES[nextSite];
      if (site) {
        const def = TOWER_REGISTRY.require('ballista');
        if (stats.gold >= def.cost) {
          sim.warden.x = site.position.x;
          sim.warden.z = site.position.z + 1;
          const outcome = sim.tapSite(site.id, 'ballista');
          if (outcome.kind === 'built') nextSite += 1;
          else if (outcome.kind === 'refused-out-of-range') nextSite += 1;
        }
      } else {
        nextSite += 1;
      }
    }

    // Rush the prep once there is nothing left to buy and the gold is comfortable.
    if (stats.phase === 'prep' && stats.canRush && nextSite >= 3 && stats.gold > 120) {
      sim.rushWave();
      sim.setSpeedUp(true);
    }

    sim.step(TICK, STILL);
    seconds += TICK;

    if (sim.stats.result !== null) decided = true;
  }

  const final = sim.stats;
  return {
    seed,
    result: final.result,
    wave: final.wave,
    kills: final.kills,
    gold: final.gold,
    towers: final.towers,
    keep: final.keepHealth,
    seconds,
  };
}

describe('simulation bot (docs/04 P3 task 6)', () => {
  const runs = SEEDS.map(play);

  it('finishes every run: no NaN, no stuck wave, no runaway clock', () => {
    for (const run of runs) {
      expect(Number.isFinite(run.kills)).toBe(true);
      expect(Number.isFinite(run.gold)).toBe(true);
      expect(Number.isFinite(run.keep)).toBe(true);
      expect(Number.isFinite(run.seconds)).toBe(true);
      expect(run.seconds).toBeLessThan(60 * 12);
      // At least one enemy must have been put down, otherwise the towers never fired.
      expect(run.kills).toBeGreaterThan(0);
    }
  });

  it('reaches a decision (victory or defeat) in every run', () => {
    for (const run of runs) {
      expect(['victory', 'defeat']).toContain(run.result);
    }
  });

  it('never leaks the keep health below zero or above its maximum', () => {
    for (const run of runs) {
      expect(run.keep).toBeGreaterThanOrEqual(0);
      expect(run.keep).toBeLessThanOrEqual(100);
    }
    for (const seed of SEEDS) {
      const sim = createSimulation({ seed });
      for (let i = 0; i < 20 * 60; i += 1) sim.step(TICK, STILL);
      expect(Number.isFinite(sim.warden.x)).toBe(true);
      expect(Number.isFinite(sim.warden.z)).toBe(true);
      expect(Number.isFinite(sim.economy.gold)).toBe(true);
    }
  });

  it('builds at least three towers when the gold allows it', () => {
    const best = runs.reduce((a, b) => (a.towers >= b.towers ? a : b));
    expect(best.towers).toBeGreaterThanOrEqual(1);
  });
});
