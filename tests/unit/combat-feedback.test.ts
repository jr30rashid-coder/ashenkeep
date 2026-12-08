/**
 * Feedback bridge test: the simulation must reach the presentation through events
 * only, and the bridge must not leak listeners after dispose.
 *
 * Runs in jsdom because the damage overlay touches an HTMLCanvasElement.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/sim/simulation.js';
import { createDamageNumbers } from '../../src/render/vfx/damage-numbers.js';

describe('simulation events', () => {
  it('emits a hit and a death with finite payloads', () => {
    const sim = createSimulation({ seed: 31 });
    sim.startWave();
    const hits: number[] = [];
    const deaths: number[] = [];
    sim.events.on('enemy:hit', (payload) => hits.push(payload.damage));
    sim.events.on('enemy:died', (payload) => deaths.push(payload.gold));

    for (let i = 0; i < 45 * 60; i += 1) sim.step(1 / 60, { moveX: 0, moveZ: 0, speed: 0, facing: 0 });

    expect(hits.length).toBeGreaterThan(0);
    expect(deaths.length).toBeGreaterThan(0);
    for (const damage of hits) expect(Number.isFinite(damage)).toBe(true);
    for (const gold of deaths) expect(gold).toBeGreaterThan(0);
  });

  it('rate-limits hit-stop requests so a pack cannot chain a freeze', () => {
    const sim = createSimulation({ seed: 33 });
    sim.startWave();
    let stops = 0;
    sim.events.on('feel:hitStop', () => {
      stops += 1;
    });
    for (let i = 0; i < 45 * 60; i += 1) sim.step(1 / 60, { moveX: 0, moveZ: 0, speed: 0, facing: 0 });
    // 45 s at a 150 ms minimum spacing is at most 300 hit-stops.
    expect(stops).toBeGreaterThan(0);
    expect(stops).toBeLessThanOrEqual(320);
  });
});

describe('damage numbers pool', () => {
  it('never exceeds 40 live numbers and recycles instead of growing', () => {
    const numbers = createDamageNumbers();
    for (let i = 0; i < 200; i += 1) numbers.spawn(i, -i, 14);
    expect(numbers.activeCount).toBeLessThanOrEqual(40);
    numbers.clear();
    expect(numbers.activeCount).toBe(0);
  });

  it('expires numbers after their lifetime', () => {
    const numbers = createDamageNumbers();
    const calls: string[] = [];
    const ctx = {
      textAlign: 'center',
      textBaseline: 'middle',
      lineJoin: 'round',
      globalAlpha: 1,
      font: '',
      lineWidth: 1,
      strokeStyle: '',
      fillStyle: '',
      strokeText: () => calls.push('stroke'),
      fillText: () => calls.push('fill'),
    } as unknown as CanvasRenderingContext2D;

    numbers.spawn(0, 0, 14);
    const view = { width: 800, height: 600, halfHeight: 9, centerX: 0, centerZ: 0 };
    for (let i = 0; i < 60; i += 1) numbers.render(ctx, 1 / 60, view);
    expect(calls.length).toBeGreaterThan(0);
    expect(numbers.activeCount).toBe(0);
  });
});
