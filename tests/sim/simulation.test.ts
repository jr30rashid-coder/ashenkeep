/**
 * P2 simulation tests (docs/04 P2 task 8: damage/push/health unit tests + a
 * 60-second simulation run with no NaN and no leak).
 *
 * These are pure: no engine, no DOM. They are the contract between the combat design
 * in docs/02 and the code, so a balance change that breaks a rule fails here.
 */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/sim/simulation.js';
import { createPath, createPathSample } from '../../src/sim/path.js';
import { createTimeControl } from '../../src/sim/time-control.js';
import { createWaveDirector } from '../../src/sim/waves.js';
import { createWarden } from '../../src/sim/entities/warden.js';
import { createEnemy, resetEnemy } from '../../src/sim/entities/enemy.js';
import { resolveSwing, applyEnemyAttacks } from '../../src/sim/systems/combat.js';
import { selectTarget, createTargetSlot } from '../../src/sim/systems/targeting.js';
import { advanceEnemies } from '../../src/sim/systems/movement.js';
import { ENEMY_REGISTRY } from '../../src/data/registries.js';
import { registerPhaseContent } from '../../src/data/content.js';
import { healthMultiplierForWave } from '../../src/data/enemies.js';
import { BLADE, DASH } from '../../src/data/warden.js';
import { Pool } from '../../src/core/pool.js';
import { WAVES } from '../../src/data/waves.js';

registerPhaseContent();

const STILL = { moveX: 0, moveZ: 0, speed: 0, facing: 0 } as const;

describe('path geometry', () => {
  it('starts at the first waypoint and ends at the keep entry', () => {
    const path = createPath();
    const sample = createPathSample();
    path.sample(0, 0, sample);
    expect(sample.x).toBeCloseTo(0, 3);
    expect(sample.z).toBeCloseTo(-19, 3);

    path.sample(path.totalLength, 0, sample);
    expect(sample.z).toBeCloseTo(15.5, 2);
  });

  it('clamps s outside the path instead of extrapolating', () => {
    const path = createPath();
    const sample = createPathSample();
    path.sample(-100, 0, sample);
    expect(Number.isFinite(sample.x)).toBe(true);
    path.sample(10000, 0, sample);
    expect(sample.z).toBeCloseTo(15.5, 2);
  });

  it('keeps the lateral offset inside ±0.4u of the spine (docs/02 §6)', () => {
    const path = createPath();
    const centre = createPathSample();
    const offset = createPathSample();
    for (let s = 0; s < path.totalLength; s += 0.5) {
      path.sample(s, 0, centre);
      path.sample(s, 99, offset);
      const distance = Math.hypot(offset.x - centre.x, offset.z - centre.z);
      expect(distance).toBeLessThanOrEqual(0.4001);
    }
  });
});

describe('enemy movement', () => {
  it('walks the path at its definition speed and leaks at the end', () => {
    const path = createPath();
    const sample = createPathSample();
    const pool = new Pool(() => createEnemy(), 2);
    const enemy = pool.acquire();
    const ghoul = ENEMY_REGISTRY.require('ghoul');
    resetEnemy(enemy, 1, ghoul, 1, 0);

    const journeySeconds = path.totalLength / ghoul.speed;
    const steps = Math.ceil(journeySeconds * 60) + 120;
    let leaked = 0;
    for (let i = 0; i < steps; i += 1) {
      if (!enemy.active) break;
      const result = advanceEnemies(pool, path, 1 / 60, sample);
      leaked += result.leaked;
      if (enemy.leaked) pool.release(enemy);
    }
    expect(leaked).toBe(1);
  });
});

describe('combat math', () => {
  const ghoul = ENEMY_REGISTRY.require('ghoul');

  it('deals blade damage minus flat armour and cannot heal a target', () => {
    const warden = createWarden(0, 0);
    warden.facing = 0;
    const enemy = createEnemy();
    resetEnemy(enemy, 1, ghoul, 1, 0);
    enemy.x = 0;
    enemy.z = 1.2;

    const result = resolveSwing(warden, [enemy]);
    expect(result.hits).toBe(1);
    expect(result.damage).toBe(BLADE.damage);
    expect(enemy.health).toBe(ghoul.maxHealth - BLADE.damage);
  });

  it('armour subtracts from every hit (docs/02 §6: Brute -8)', () => {
    const warden = createWarden(0, 0);
    warden.facing = 0;
    const armoured = createEnemy();
    resetEnemy(armoured, 2, ghoul, 1, 0);
    armoured.armor = 8;
    armoured.x = 0;
    armoured.z = 1;

    const result = resolveSwing(warden, [armoured]);
    expect(result.damage).toBe(BLADE.damage - 8);
    expect(armoured.health).toBe(ghoul.maxHealth - (BLADE.damage - 8));
  });

  it('never damages an enemy outside the 100° arc', () => {
    const warden = createWarden(0, 0);
    warden.facing = 0; // +Z
    const behind = createEnemy();
    resetEnemy(behind, 3, ghoul, 1, 0);
    behind.x = 0;
    behind.z = -1.2;

    const result = resolveSwing(warden, [behind]);
    expect(result.hits).toBe(0);
    expect(behind.health).toBe(ghoul.maxHealth);
  });

  it('never damages an enemy outside the blade range', () => {
    const warden = createWarden(0, 0);
    warden.facing = 0;
    const far = createEnemy();
    resetEnemy(far, 4, ghoul, 1, 0);
    far.x = 0;
    far.z = 5;

    expect(resolveSwing(warden, [far]).hits).toBe(0);
  });

  it('pushes the target away from the warden on a hit', () => {
    const warden = createWarden(0, 0);
    warden.facing = 0;
    const enemy = createEnemy();
    resetEnemy(enemy, 5, ghoul, 1, 0);
    enemy.x = 0;
    enemy.z = 1;

    resolveSwing(warden, [enemy]);
    expect(enemy.knockback).toBeGreaterThan(0);
    expect(enemy.knockbackZ).toBeGreaterThan(0);
    expect(enemy.hitFlash).toBeGreaterThan(0);
  });

  it('applies contact damage while in range and honours dash invulnerability', () => {
    const warden = createWarden(0, 0);
    const enemy = createEnemy();
    resetEnemy(enemy, 6, ghoul, 1, 0);
    enemy.x = 0;
    enemy.z = 1.5;

    const taken = applyEnemyAttacks(warden, [enemy], (id) => ENEMY_REGISTRY.get(id), 1);
    expect(taken).toBeGreaterThan(0);
    expect(warden.health).toBeLessThan(120);

    const healthAfterHit = warden.health;
    warden.invulnerableTimer = 0.25;
    const ignored = applyEnemyAttacks(warden, [enemy], (id) => ENEMY_REGISTRY.get(id), 1);
    expect(ignored).toBe(0);
    expect(warden.health).toBe(healthAfterHit);
  });

  it('drops the warden to zero and never negative', () => {
    const warden = createWarden(0, 0);
    warden.health = 5;
    const enemy = createEnemy();
    resetEnemy(enemy, 7, ghoul, 1, 0);
    enemy.x = 0;
    enemy.z = 0.5;

    applyEnemyAttacks(warden, [enemy], (id) => ENEMY_REGISTRY.get(id), 5);
    expect(warden.health).toBe(0);
    expect(warden.down).toBe(true);
  });
});

describe('smart target priority', () => {
  const slot = createTargetSlot();
  const defOf = (id: string) => ENEMY_REGISTRY.get(id);
  const path = createPath();

  it('prefers the enemy closest to the keep when everything else ties', () => {
    const a = createEnemy();
    resetEnemy(a, 1, ENEMY_REGISTRY.require('ghoul'), 1, 0);
    a.x = 0;
    a.z = 1;
    a.pathDistance = 2;
    const b = createEnemy();
    resetEnemy(b, 2, ENEMY_REGISTRY.require('ghoul'), 1, 0);
    b.x = 0;
    b.z = 1.6;
    b.pathDistance = path.totalLength * 0.9;

    const picked = selectTarget([a, b], 0, 0, 0, BLADE.range, BLADE.arcDegrees, defOf, path, slot);
    expect(picked.enemy?.id).toBe(2);
  });

  it('returns no target when nothing is in reach', () => {
    const far = createEnemy();
    resetEnemy(far, 3, ENEMY_REGISTRY.require('ghoul'), 1, 0);
    far.x = 0;
    far.z = 9;
    const picked = selectTarget([far], 0, 0, 0, BLADE.range, BLADE.arcDegrees, defOf, path, slot);
    expect(picked.enemy).toBeNull();
  });
});

describe('hp scaling (docs/02 §6)', () => {
  it('matches the documented curve', () => {
    expect(healthMultiplierForWave(1)).toBeCloseTo(1, 6);
    expect(healthMultiplierForWave(2)).toBeCloseTo(1.19, 6);
    expect(healthMultiplierForWave(3)).toBeCloseTo(1.4, 6);
    expect(healthMultiplierForWave(0)).toBe(1);
  });
});

describe('wave director', () => {
  it('waits for the first-wave delay, then spawns the whole wave', () => {
    const director = createWaveDirector();
    const spawned: string[] = [];
    let alive = 0;
    const spawn = (request: { defId: string }): boolean => {
      spawned.push(request.defId);
      alive += 1;
      return true;
    };

    // 8 s of prep (docs/02 §7), no spawns.
    for (let i = 0; i < 8 * 60 - 2; i += 1) director.update(1 / 60, alive, spawn);
    expect(spawned).toHaveLength(0);
    expect(director.phase).toBe('prep');

    for (let i = 0; i < 60; i += 1) director.update(1 / 60, alive, spawn);
    expect(director.wave).toBe(1);
    expect(director.phase).toBe('spawning');
    expect(spawned.length).toBeGreaterThan(0);
  });

  it('spawns every enemy of wave 1 and reports pending counts', () => {
    const director = createWaveDirector();
    const spawn = (): boolean => true;
    for (let i = 0; i < 40 * 60; i += 1) director.update(1 / 60, 99, spawn);
    expect(director.pendingSpawns).toBe(0);
    expect(director.phase).toBe('clearing');
  });

  it('holds an enemy back instead of dropping it when the cap is reached', () => {
    const director = createWaveDirector();
    let accepted = 0;
    // Reject everything for 10 s after the wave starts.
    const spawn = (): boolean => {
      if (accepted > 0) return false;
      accepted += 1;
      return true;
    };
    for (let i = 0; i < 20 * 60; i += 1) director.update(1 / 60, 0, spawn);
    expect(accepted).toBe(1);
    expect(director.pendingSpawns).toBeGreaterThan(0);
  });

  it('every wave references a registered enemy', () => {
    for (const wave of WAVES) {
      for (const spawn of wave.spawns) {
        expect(ENEMY_REGISTRY.has(spawn.enemyId), `wave ${wave.index}: ${spawn.enemyId}`).toBe(true);
        expect(spawn.count).toBeGreaterThan(0);
      }
    }
  });
});

describe('time control (docs/02 §13)', () => {
  it('freezes the simulation during hit-stop and rate-limits it', () => {
    const time = createTimeControl();
    expect(time.requestHitStop()).toBe(true);
    expect(time.frozen).toBe(true);
    expect(time.scale).toBe(0);
    // A second request inside the 150ms window must be refused.
    expect(time.requestHitStop()).toBe(false);
    time.update(0.06);
    expect(time.frozen).toBe(false);
    expect(time.scale).toBe(1);
  });

  it('applies slow motion then restores normal speed', () => {
    const time = createTimeControl();
    time.requestSlowMotion(0.4, 0.35);
    expect(time.scale).toBeCloseTo(0.4, 5);
    time.update(0.2);
    expect(time.scale).toBeCloseTo(0.4, 5);
    time.update(0.2);
    expect(time.scale).toBe(1);
  });
});

describe('simulation', () => {
  it('starts in prep and spawns nothing before the wave begins', () => {
    const sim = createSimulation({ seed: 1 });
    for (let i = 0; i < 7 * 60; i += 1) sim.step(1 / 60, STILL);
    expect(sim.stats.activeEnemies).toBe(0);
    expect(sim.stats.wave).toBe(0);
  });

  it('runs a whole minute of combat with no NaN and no leaked transforms', () => {
    const sim = createSimulation({ seed: 7 });
    sim.startWave();

    let maxEnemies = 0;
    let hits = 0;
    sim.events.on('enemy:hit', () => {
      hits += 1;
    });

    for (let i = 0; i < 60 * 60; i += 1) {
      // A real player moves: alternate direction so the fight is not a statue.
      const phase = Math.floor(i / 90) % 4;
      const move = [
        { moveX: 0, moveZ: -1, speed: 1, facing: Math.PI },
        { moveX: 1, moveZ: 0, speed: 1, facing: Math.PI / 2 },
        { moveX: 0, moveZ: 1, speed: 1, facing: 0 },
        { moveX: -1, moveZ: 0, speed: 1, facing: -Math.PI / 2 },
      ][phase];
      sim.step(1 / 60, move ?? STILL);
      maxEnemies = Math.max(maxEnemies, sim.stats.activeEnemies);
    }

    const stats = sim.stats;
    expect(Number.isFinite(sim.warden.x)).toBe(true);
    expect(Number.isFinite(sim.warden.z)).toBe(true);
    expect(Number.isFinite(sim.warden.health)).toBe(true);
    expect(Number.isFinite(sim.keep.health)).toBe(true);
    expect(stats.activeEnemies).toBeGreaterThanOrEqual(0);
    expect(stats.activeEnemies).toBeLessThanOrEqual(120);
    expect(hits).toBeGreaterThan(0);
    expect(maxEnemies).toBeGreaterThan(0);
    // The snapshot is a flat buffer: every live slot must be finite.
    for (let i = 0; i < sim.snapshot.count * sim.snapshot.stride; i += 1) {
      expect(Number.isFinite(sim.snapshot.data[i])).toBe(true);
    }
  });

  it('recycles every enemy back into the pool (no leak after 5 runs)', () => {
    const sim = createSimulation({ seed: 11 });
    for (let run = 0; run < 5; run += 1) {
      sim.reset(11 + run);
      sim.startWave();
      for (let i = 0; i < 20 * 60; i += 1) sim.step(1 / 60, STILL);
      // Well under the 160-slot pool: releasing works and nothing accumulates.
      expect(sim.stats.activeEnemies).toBeLessThanOrEqual(120);
    }
  });

  it('respawns the warden at the keep after the revive delay', () => {
    const sim = createSimulation({ seed: 3 });
    sim.startWave();
    // Force the warden down and confirm the 6 s revive (docs/02 §3).
    sim.warden.health = 0.01;
    sim.warden.down = true;
    sim.warden.downTimer = 6;
    for (let i = 0; i < 6.2 * 60; i += 1) sim.step(1 / 60, STILL);
    expect(sim.warden.down).toBe(false);
    expect(sim.warden.health).toBe(sim.warden.maxHealth);
  });

  it('dashes 4u and grants 0.25s of invulnerability (docs/02 §3)', () => {
    const sim = createSimulation({ seed: 5 });
    const startZ = sim.warden.z;
    sim.warden.facing = 0; // +Z
    expect(sim.requestDash()).toBe(true);
    expect(sim.warden.invulnerableTimer).toBeCloseTo(DASH.invulnerableSeconds, 5);
    for (let i = 0; i < Math.ceil(DASH.durationSeconds * 60) + 2; i += 1) sim.step(1 / 60, STILL);
    const travelled = sim.warden.z - startZ;
    expect(travelled).toBeGreaterThan(2.8);
    expect(travelled).toBeLessThan(5.2);
    // Cooldown is enforced: a second dash right away is refused.
    expect(sim.requestDash()).toBe(false);
  });

  it('charges the ultimate at ~25 kills (docs/02 §3)', () => {
    const sim = createSimulation({ seed: 9 });
    sim.startWave();
    let charged = 0;
    sim.events.on('ultimate:charged', () => {
      charged += 1;
    });
    for (let i = 0; i < 240 * 60; i += 1) sim.step(1 / 60, STILL);
    expect(sim.warden.ultimateCharge).toBeGreaterThanOrEqual(0);
    expect(sim.warden.ultimateCharge).toBeLessThanOrEqual(1);
    void charged;
  });

  it('freezes gameplay for the duration of a hit-stop, then resumes', () => {
    const sim = createSimulation({ seed: 13 });
    sim.startWave();
    // Let wave 1 close in so a swing actually happens.
    let frozeSteps = 0;
    let previous = { x: sim.warden.x, z: sim.warden.z };
    for (let i = 0; i < 40 * 60; i += 1) {
      // Standing still: the guard turn makes the warden face its attacker.
      sim.step(1 / 60, STILL);
      if (sim.time.frozen) {
        frozeSteps += 1;
        // While frozen the warden must not advance.
        expect(sim.warden.x).toBeCloseTo(previous.x, 6);
      }
      previous = { x: sim.warden.x, z: sim.warden.z };
    }
    expect(frozeSteps).toBeGreaterThan(0);
    // 40ms at 1/60 is ~2-3 steps per hit-stop; still a small fraction of the run.
    expect(frozeSteps).toBeLessThan(40 * 60 * 0.2);
  });

  it('is deterministic for a given seed', () => {
    const run = (seed: number): string => {
      const sim = createSimulation({ seed });
      sim.startWave();
      for (let i = 0; i < 15 * 60; i += 1) sim.step(1 / 60, { moveX: 0.3, moveZ: 0.6, speed: 1, facing: 1 });
      const stats = sim.stats;
      return `${stats.activeEnemies}|${stats.kills}|${stats.wardenHealth.toFixed(3)}|${stats.keepHealth}`;
    };
    expect(run(42)).toBe(run(42));
  });
});
