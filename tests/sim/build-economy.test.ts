/**
 * P3 defence + economy tests (docs/04 P3 task 6).
 *
 * Covers: economy rules (start gold, kill rewards, combo tiers, sell refund, rush),
 * build accept/refuse, the 70% sale, the full retry reset, and the match FSM
 * (Prep -> Wave -> Result, victory, defeat).
 *
 * Pure: no engine, no DOM.
 */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/sim/simulation.js';
import { createEconomy, rushBonus, COMBO_WINDOW_SECONDS } from '../../src/sim/systems/economy.js';
import { createMatch } from '../../src/sim/match.js';
import { LEVEL1, intensityForWave, chapterForWave } from '../../src/data/levels/index.js';
import { TOWER_REGISTRY } from '../../src/data/registries.js';
import { registerPhaseContent } from '../../src/data/content.js';
import { SELL_REFUND_RATIO } from '../../src/data/towers.js';
import { BUILD_SITES } from '../../src/data/arena.js';

registerPhaseContent();

const STILL = { moveX: 0, moveZ: 0, speed: 0, facing: 0 } as const;
const TICK = 1 / 60;

/** Moves the warden next to a site so the contextual tap is in reach. */
function standAt(sim: ReturnType<typeof createSimulation>, siteId: string): void {
  const site = BUILD_SITES.find((entry) => entry.id === siteId);
  if (!site) throw new Error(`unknown site ${siteId}`);
  sim.warden.x = site.position.x;
  sim.warden.z = site.position.z + 1;
}

describe('economy (docs/02 §8)', () => {
  it('starts with the documented 100 gold and spends nothing on a look', () => {
    const economy = createEconomy(100);
    expect(economy.gold).toBe(100);
    expect(economy.canAfford(100)).toBe(true);
    expect(economy.canAfford(101)).toBe(false);
    expect(economy.gold).toBe(100);
  });

  it('refuses a purchase it cannot afford and changes nothing', () => {
    const economy = createEconomy(40);
    expect(economy.spend(75)).toBe(false);
    expect(economy.gold).toBe(40);
  });

  it('pays kill gold and raises the combo bonus at 10 and 25 kills', () => {
    const economy = createEconomy(0);
    for (let i = 0; i < 9; i += 1) {
      economy.update(TICK);
      economy.addKillReward(4);
    }
    expect(economy.combo).toBe(9);
    expect(economy.comboBonus).toBe(0);
    economy.addKillReward(4); // 10th
    expect(economy.comboBonus).toBeCloseTo(0.25, 6);
    for (let i = 0; i < 15; i += 1) economy.addKillReward(4); // 25th
    expect(economy.comboBonus).toBeCloseTo(0.5, 6);
  });

  it('drops the combo after the 2s window', () => {
    const economy = createEconomy(0);
    economy.addKillReward(4);
    economy.update(COMBO_WINDOW_SECONDS + 0.05);
    expect(economy.combo).toBe(0);
    expect(economy.comboBonus).toBe(0);
  });

  it('refunds exactly 70% on a sale', () => {
    const economy = createEconomy(0);
    economy.refund(50);
    expect(economy.gold).toBeCloseTo(50 * SELL_REFUND_RATIO, 6);
  });

  it('pays the rush bonus at 2 gold per remaining second', () => {
    expect(rushBonus(0)).toBe(0);
    expect(rushBonus(12.4)).toBe(24);
    expect(rushBonus(-3)).toBe(0);
  });
});

describe('building (docs/02 §5)', () => {
  it('builds a Ballista when the player can afford it and stands in reach', () => {
    const sim = createSimulation({ seed: 1 });
    standAt(sim, 'site-3');
    const outcome = sim.tapSite('site-3', 'ballista');
    expect(outcome.kind).toBe('built');
    expect(sim.economy.gold).toBe(100 - TOWER_REGISTRY.require('ballista').cost);
    expect(sim.stats.towers).toBe(1);
  });

  it('refuses when the gold is short and reports the missing amount', () => {
    const sim = createSimulation({ seed: 1, startGold: 40 });
    standAt(sim, 'site-3');
    const outcome = sim.tapSite('site-3', 'ember-mortar');
    expect(outcome.kind).toBe('refused-not-enough-gold');
    if (outcome.kind === 'refused-not-enough-gold') {
      expect(outcome.missing).toBe(75 - 40);
    }
    expect(sim.stats.towers).toBe(0);
    expect(sim.economy.gold).toBe(40);
  });

  it('refuses a tap on a site the warden is far away from (contextual touch)', () => {
    const sim = createSimulation({ seed: 1 });
    sim.warden.x = 0;
    sim.warden.z = 18;
    expect(sim.tapSite('site-1', 'ballista').kind).toBe('refused-out-of-range');
  });

  it('refuses an unknown tower id without touching the gold', () => {
    const sim = createSimulation({ seed: 1 });
    standAt(sim, 'site-3');
    expect(sim.tapSite('site-3', 'frost-totem').kind).toBe('refused-unknown-tower');
    expect(sim.economy.gold).toBe(100);
  });

  it('does not build two towers on one site: the second tap sells the first', () => {
    const sim = createSimulation({ seed: 1 });
    standAt(sim, 'site-3');
    expect(sim.tapSite('site-3', 'ballista').kind).toBe('built');
    const goldAfterBuild = sim.economy.gold;
    const second = sim.tapSite('site-3', 'ballista');
    expect(second.kind).toBe('sold');
    if (second.kind === 'sold') expect(second.refund).toBeCloseTo(50 * SELL_REFUND_RATIO, 6);
    expect(sim.stats.towers).toBe(0);
    expect(sim.economy.gold).toBeCloseTo(goldAfterBuild + 35, 6);
  });

  it('keeps one tower per site and never exceeds the six sockets', () => {
    const sim = createSimulation({ seed: 1 });
    for (const site of BUILD_SITES) {
      standAt(sim, site.id);
      sim.economy.addGold(1000);
      sim.tapSite(site.id, 'ballista');
    }
    expect(sim.stats.towers).toBe(BUILD_SITES.length);
  });
});

describe('match FSM (docs/04 P3 task 5)', () => {
  it('starts in prep with the documented 8s before wave 1', () => {
    const match = createMatch(LEVEL1);
    expect(match.state.phase).toBe('prep');
    expect(match.state.wave).toBe(0);
    expect(match.state.prepRemaining).toBe(LEVEL1.firstWaveDelaySeconds);
  });

  it('runs Prep -> Wave -> Prep and pays the rush bonus', () => {
    const started: number[] = [];
    const match = createMatch(LEVEL1);
    const tick = (dt: number, alive: number, pending: number): void =>
      match.tick({
        dt,
        enemiesAlive: alive,
        pendingSpawns: pending,
        keepHealth: 100,
        onStartWave: (wave) => started.push(wave),
        onResult: () => undefined,
      });

    for (let i = 0; i < 8 * 60 + 2; i += 1) tick(TICK, 0, 0);
    expect(match.state.phase).toBe('wave');
    expect(started).toEqual([1]);
    expect(match.state.intensity).toBe(intensityForWave(1));

    // Clear the wave (past the arming grace): back to prep with the 20s window.
    for (let i = 0; i < 30; i += 1) tick(TICK, 0, 0);
    expect(match.state.phase).toBe('prep');
    // The window is refilled to the full 20s and then immediately starts counting.
    expect(match.state.prepRemaining).toBeGreaterThan(LEVEL1.prepSeconds - 0.5);
    expect(match.state.prepRemaining).toBeLessThanOrEqual(LEVEL1.prepSeconds);

    const before = match.state.prepRemaining;
    const bonus = match.rush();
    expect(bonus).toBe(rushBonus(before));
    expect(bonus).toBeGreaterThan(0);
    // A second rush in the same window is a no-op, not free gold.
    expect(match.rush()).toBe(0);
    expect(match.state.prepRemaining).toBe(0);
  });

  it('reaches victory after the last playable wave', () => {
    const results: string[] = [];
    const match = createMatch(LEVEL1);
    for (let i = 0; i < 60 * 60 * 6; i += 1) {
      match.tick({
        dt: TICK,
        enemiesAlive: 0,
        pendingSpawns: 0,
        keepHealth: 100,
        onStartWave: () => undefined,
        onResult: (result) => results.push(result),
      });
      if (match.state.phase === 'result') break;
      void 0;
    }
    expect(match.state.result).toBe('victory');
    expect(results).toEqual(['victory']);
    expect(match.state.wave).toBe(LEVEL1.playableWaves);
  });

  it('loses as soon as the keep reaches zero', () => {
    const match = createMatch(LEVEL1);
    match.tick({
      dt: TICK,
      enemiesAlive: 3,
      pendingSpawns: 3,
      keepHealth: 0,
      onStartWave: () => undefined,
      onResult: () => undefined,
    });
    expect(match.state.phase).toBe('result');
    expect(match.state.result).toBe('defeat');
  });
});

describe('level data (docs/02 §7, docs/05 §2)', () => {
  it('stores all ten waves with the documented intensities', () => {
    expect(LEVEL1.waves).toHaveLength(10);
    expect(LEVEL1.playableWaves).toBe(5);
    const intensities = LEVEL1.waves.map((wave) => intensityForWave(wave.index));
    expect(intensities).toEqual([2, 3, 5, 4, 7, 5, 8, 6, 9, 10]);
    // docs/05 §2: a peak is always released on the next wave (7 -> 5, 8 -> 6,
    // 9 -> 10 is only allowed on the last wave of the level).
    for (let i = 1; i < intensities.length; i += 1) {
      const previous = intensities[i - 1] ?? 0;
      const current = intensities[i] ?? 0;
      if (previous >= 9) continue;
      if (previous >= 7) expect(current).toBeLessThanOrEqual(7);
    }
    // and the curve is monotonic across the three chapters in the way docs/05 §2 asks:
    // each chapter ends at least as intense as it started.
    expect((intensities[2] ?? 0) >= (intensities[0] ?? 0)).toBe(true);
    expect((intensities[6] ?? 0) >= (intensities[3] ?? 0)).toBe(true);
  });

  it('maps waves onto the three chapters of docs/05 §4', () => {
    expect(chapterForWave(1)).toBe('kindling');
    expect(chapterForWave(3)).toBe('kindling');
    expect(chapterForWave(4)).toBe('pressure');
    expect(chapterForWave(7)).toBe('pressure');
    expect(chapterForWave(8)).toBe('crisis');
    expect(chapterForWave(10)).toBe('crisis');
  });

  it('starts the player with the documented 100 gold', () => {
    expect(LEVEL1.startGold).toBe(100);
    const sim = createSimulation({ seed: 1 });
    expect(sim.economy.gold).toBe(100);
  });
});

describe('retry reset (docs/04 P3 task 5)', () => {
  it('leaves no residue: gold, towers, kills, waves, log and result are all cleared', () => {
    const sim = createSimulation({ seed: 12 });
    standAt(sim, 'site-3');
    sim.tapSite('site-3', 'ballista');
    for (let i = 0; i < 30 * 60; i += 1) sim.step(TICK, STILL);

    expect(sim.stats.towers).toBe(1);
    expect(sim.build.log.length).toBeGreaterThan(0);

    sim.reset(12);

    const stats = sim.stats;
    expect(stats.gold).toBe(LEVEL1.startGold);
    expect(stats.towers).toBe(0);
    expect(stats.activeEnemies).toBe(0);
    expect(stats.projectiles).toBe(0);
    expect(stats.kills).toBe(0);
    expect(stats.leaked).toBe(0);
    expect(stats.keepHealth).toBe(100);
    expect(stats.wardenHealth).toBe(120);
    expect(stats.combo).toBe(0);
    expect(stats.phase).toBe('prep');
    expect(stats.wave).toBe(0);
    expect(stats.prepRemaining).toBe(LEVEL1.firstWaveDelaySeconds);
    expect(stats.result).toBeNull();
    expect(stats.speedUp).toBe(false);
    expect(sim.build.log).toHaveLength(0);
    expect(sim.summary.towers).toBe(0);
    expect(sim.summary.kills).toBe(0);
    expect(sim.warden.ultimateCharge).toBe(0);
    // And a fresh run after the reset behaves exactly like a brand-new one.
    const fresh = createSimulation({ seed: 12 });
    for (let i = 0; i < 5 * 60; i += 1) {
      sim.step(TICK, STILL);
      fresh.step(TICK, STILL);
    }
    expect(sim.stats.activeEnemies).toBe(fresh.stats.activeEnemies);
    expect(sim.stats.prepRemaining).toBeCloseTo(fresh.stats.prepRemaining, 6);
  });
});
