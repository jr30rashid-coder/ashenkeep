/**
 * Regression guard for the wave START contract.
 *
 * CI caught this in P3: `startWave()` armed the wave director directly, so enemies
 * spawned while the match FSM was still in prep. A player (and the E2E smoke test)
 * then saw `activeEnemies > 0` with `wave === 0`, and the wave began a second time when
 * the prep clock ran out. The FSM must be the only owner of "when does a wave start".
 */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/sim/simulation.js';
import { registerPhaseContent } from '../../src/data/content.js';

registerPhaseContent();

const STILL = { moveX: 0, moveZ: 0, speed: 0, facing: 0 } as const;
const TICK = 1 / 60;

describe('wave start (docs/02 §7)', () => {
  it('never spawns a wave the FSM has not started', () => {
    const sim = createSimulation({ seed: 5 });
    for (let i = 0; i < 240 * 60; i += 1) {
      sim.step(TICK, STILL);
      const stats = sim.stats;
      // The invariant: something is alive only once the FSM says a wave is running.
      if (stats.activeEnemies > 0) expect(stats.wave).toBeGreaterThanOrEqual(1);
      if (stats.phase === 'result') break;
    }
  });

  it('startWave() brings the wave up immediately, through the FSM', () => {
    const sim = createSimulation({ seed: 5 });
    expect(sim.stats.wave).toBe(0);
    expect(sim.stats.phase).toBe('prep');

    sim.startWave();
    sim.step(TICK, STILL);

    expect(sim.stats.wave).toBe(1);
    expect(sim.stats.phase).toBe('wave');
    // It does not also fire the prep countdown: the wave is running, not waiting.
    expect(sim.stats.prepRemaining).toBe(0);
  });

  it('does not start a second wave when the first one is already running', () => {
    const sim = createSimulation({ seed: 5 });
    sim.startWave();
    sim.step(TICK, STILL);
    sim.startWave();
    sim.startWave();
    for (let i = 0; i < 5 * 60; i += 1) sim.step(TICK, STILL);
    expect(sim.stats.wave).toBe(1);
    expect(sim.stats.phase).toBe('wave');
  });

  it('starts wave 1 by itself after the documented 8 s', () => {
    const sim = createSimulation({ seed: 5 });
    // A hair past 8 s: the FSM arms the wave on the step the clock hits zero.
    for (let i = 0; i < Math.ceil(8.05 * 60); i += 1) sim.step(TICK, STILL);
    expect(sim.stats.wave).toBe(1);
    expect(sim.stats.phase).toBe('wave');
  });
});
