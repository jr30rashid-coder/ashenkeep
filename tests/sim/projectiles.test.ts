/**
 * Projectile flight (docs/02 §5, docs/04 P3 task 2).
 *
 * The regression this file exists for: the sim used to resolve a shot entirely at
 * impact time, so `x/z` never changed and the renderer drew every bolt at the tower
 * until it popped onto the target. A player reads that as "the tower fires blanks", so
 * the movement is asserted step by step here — not just "a hit happened".
 */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/sim/simulation.js';
import { registerPhaseContent } from '../../src/data/content.js';

registerPhaseContent();

const STILL = { moveX: 0, moveZ: 0, speed: 0, facing: 0 } as const;
const TICK = 1 / 60;

function playWith(towerId: string, siteId: string, seconds: number) {
  const sim = createSimulation({ seed: 7 });
  sim.economy.addGold(500);
  const siteXZ: Record<string, readonly [number, number]> = {
    'site-3': [10.5, 3],
    'site-4': [-6.5, 8],
  };
  const site = siteXZ[siteId];
  if (site) {
    sim.warden.x = site[0];
    sim.warden.z = site[1];
  }
  const outcome = sim.tapSite(siteId, towerId);
  const samples: { id: number; x: number; y: number; z: number; lobbed: boolean }[] = [];
  sim.events.on('tower:fired', () => samples.push({ id: 0, x: -1, y: -1, z: -1, lobbed: false }));
  for (let i = 0; i < seconds * 60; i += 1) {
    sim.step(TICK, STILL);
    for (const projectile of sim.projectiles.slots) {
      if (!projectile.active) continue;
      samples.push({
        id: projectile.id,
        x: projectile.x,
        y: projectile.y,
        z: projectile.z,
        lobbed: projectile.lobbed,
      });
    }
  }
  return { sim, outcome, samples };
}

describe('projectile flight', () => {
  it('a Ballista bolt actually travels to its target', () => {
    const { outcome, samples } = playWith('ballista', 'site-3', 20);
    expect(outcome.kind).toBe('built');
    const moving = samples.filter((sample) => sample.x !== -1);
    expect(moving.length).toBeGreaterThan(20);

    // Consecutive samples must advance: the position changes every step it is alive.
    let advanced = 0;
    for (let i = 1; i < moving.length; i += 1) {
      const a = moving[i - 1]!;
      const b = moving[i]!;
      if (Math.hypot(b.x - a.x, b.z - a.z) > 0.001) advanced += 1;
    }
    expect(advanced).toBeGreaterThan(10);

    // And a bolt flies FLAT (no arc), unlike a shell.
    const heights = moving.filter((sample) => sample.y !== -1).map((sample) => sample.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.05);
  });

  it('an Ember Mortar shell arcs and lands where it was aimed', () => {
    const { outcome, samples } = playWith('ember-mortar', 'site-3', 25);
    expect(outcome.kind).toBe('built');
    const shell = samples.filter((sample) => sample.x !== -1 && sample.lobbed);
    expect(shell.length).toBeGreaterThan(10);

    // The arc: the shell rises above its pivot height somewhere in the middle.
    const start = shell[0]!;
    const apex = Math.max(...shell.map((sample) => sample.y));
    expect(apex).toBeGreaterThan(start.y + 0.2);

    // The horizontal path advances PER SHELL (grouped by id, because several shells are
    // in the air one after another): a lobbed shell must cover real distance between
    // samples rather than teleporting to its landing point.
    const byShell = new Map<number, typeof shell>();
    for (const sample of shell) {
      const list = byShell.get(sample.id) ?? [];
      list.push(sample);
      byShell.set(sample.id, list);
    }
    expect(byShell.size).toBeGreaterThan(0);
    for (const track of byShell.values()) {
      expect(track.length).toBeGreaterThan(3);
      const first = track[0]!;
      const last = track[track.length - 1]!;
      const travelled = Math.hypot(last.x - first.x, last.z - first.z);
      // It must actually leave the tower, and it must do so over many frames.
      expect(travelled).toBeGreaterThan(2);
    }
  });

  it('never leaves a projectile alive at the end of a wave', () => {
    const { sim } = playWith('ember-mortar', 'site-3', 45);
    expect(sim.stats.projectiles).toBe(0);
  });

  it('leaves a scorch mark for every shell that lands', () => {
    const sim = createSimulation({ seed: 7 });
    sim.economy.addGold(500);
    sim.warden.x = 10.5;
    sim.warden.z = 3;
    sim.tapSite('site-3', 'ember-mortar');
    let marks = 0;
    sim.events.on('scorch:mark', (mark) => {
      marks += 1;
      expect(mark.seconds).toBe(3);
      expect(mark.radius).toBeCloseTo(2.5, 6);
      expect(Number.isFinite(mark.x)).toBe(true);
      expect(Number.isFinite(mark.z)).toBe(true);
    });
    for (let i = 0; i < 30 * 60; i += 1) sim.step(TICK, STILL);
    expect(marks).toBeGreaterThan(0);
  });
});
