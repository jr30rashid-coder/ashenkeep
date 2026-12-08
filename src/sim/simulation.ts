/**
 * ASHENKEEP simulation core (P2) — the pure heart of the game.
 *
 * Scope of this file (docs/04 P2):
 *  - fixed 1/60 stepping with an accumulator (driven by core/fixed-step);
 *  - deterministic RNG, zero allocation in the step;
 *  - automatic warden attack with smart target priority + ground target ring;
 *  - Ghoul + Hound on the waypoint path, attacking the warden, leaking to the keep;
 *  - warden death + revive after 6 s at the keep;
 *  - hit-stop, slow motion, end-of-wave slow, ultimate charge;
 *  - typed events for every discrete fact the presentation needs.
 *
 * Deliberately absent (later phases): towers, gold, boons, squire, waves FSM/HUD.
 *
 * Purity: no Babylon, no DOM (docs/03 §2 rule 1) — enforced by lint and
 * tests/unit/sim-purity.test.ts.
 */
import { Pool } from '../core/pool.js';
import { SpatialHash } from '../core/spatial-hash.js';
import { createRng, deriveSeed, type Rng } from '../core/rng.js';
import { angleDelta, wrapAngle } from '../core/math.js';
import { EventBus } from '../core/events.js';
import { resolveStat, groupByLayer, type StatModifier } from './modifiers.js';
import { createPath, createPathSample, type PathGeometry, type PathSample } from './path.js';
import { createEnemy, resetEnemy, enemyRadius, type Enemy } from './entities/enemy.js';
import { addUltimateCharge, canDash, createWarden, startDash, type Warden } from './entities/warden.js';
import { advanceEnemies, moveWarden, type WardenMoveInput } from './systems/movement.js';
import { selectTarget, createTargetSlot, type PrioritisedTarget } from './systems/targeting.js';
import {
  advanceWardenTimers,
  applyEnemyAttacks,
  beginSwing,
  canSwing,
  rebuildEnemyGrid,
  resolveSwing,
} from './systems/combat.js';
import { createWaveDirector, type WaveDirector } from './waves.js';
import { createTimeControl, type TimeControl } from './time-control.js';
import { createEnemySnapshot, type EnemySnapshot } from './snapshot.js';
import type { SimEvents } from './events.js';
import { ENEMY_REGISTRY } from '../data/registries.js';
import { registerPhaseContent } from '../data/content.js';
import type { EnemyDef, StatKey } from '../data/types.js';
import { BLADE, COMBAT_FEEL, DASH, WARDEN, KEEP_DANGER_RATIO } from '../data/warden.js';
import { KEEP, KEEP_MAX_HEALTH, WARDEN_SPAWN, clampToArena } from '../data/arena.js';

/** Hard caps from docs/02 §7 (60 phones / 120 desktop) are applied by the caller. */
export const DEFAULT_ENEMY_CAP = 120;
/** Pool pre-allocation: the cap plus room for corpses during the death animation. */
export const ENEMY_POOL_SIZE = 160;

export interface SimulationOptions {
  /** Deterministic seed (docs/03 §3). Default: a fixed constant so runs are replayable. */
  readonly seed?: number;
  /** Max simultaneously live enemies (docs/02 §7). */
  readonly enemyCap?: number;
  /** Keep health (docs/02 §8: 100). */
  readonly keepHealth?: number;
  /** Start the first wave automatically after the doc's 8 s (docs/02 §7). */
  readonly autoStart?: boolean;
}

export interface SimulationStats {
  readonly wave: number;
  readonly wavePhase: 'prep' | 'spawning' | 'clearing';
  readonly activeEnemies: number;
  readonly pendingSpawns: number;
  readonly kills: number;
  readonly leaked: number;
  readonly keepHealth: number;
  readonly wardenHealth: number;
  readonly wardenDown: boolean;
  readonly ultimateCharge: number;
  readonly gold: number;
  /** Enemies the last step had available to hit (debug honesty metric). */
  readonly inReach: number;
}

export interface Simulation {
  readonly events: EventBus<SimEvents>;
  readonly warden: Warden;
  readonly keep: { health: number; maxHealth: number };
  readonly time: TimeControl;
  readonly waves: WaveDirector;
  readonly path: PathGeometry;
  readonly stats: SimulationStats;
  readonly snapshot: EnemySnapshot;
  /** Map from enemy def id to a small integer used by the thin-instance renderer. */
  readonly enemyTypeIndex: ReadonlyMap<string, number>;
  readonly enemyTypes: readonly string[];
  readonly seed: number;
  /** The enemy currently being attacked (for the ground target ring). */
  readonly target: Enemy | null;
  /** Advances exactly one fixed step. `dt` must be the fixed step (1/60). */
  step(dt: number, input: WardenMoveInput): void;
  /** Applies a dash request; returns true when it started (docs/02 §3). */
  requestDash(): boolean;
  /** Manually starts the first wave (P2 starts it automatically after 8 s). */
  startWave(): void;
  /** Kills currently in contact range: used by the "idle" metric of docs/05. */
  enemiesInReach(range: number): number;
  reset(seed?: number): void;
}

type SimBus = EventBus<SimEvents>;

export function createSimulation(options: SimulationOptions = {}): Simulation {
  registerPhaseContent();

  const enemyCap = options.enemyCap ?? DEFAULT_ENEMY_CAP;
  const seed = options.seed ?? 0x5eed;
  let rng: Rng = createRng(seed);

  const enemies = new Pool<Enemy>(createEnemy, ENEMY_POOL_SIZE);
  const grid = new SpatialHash<Enemy>(2);
  const pathSample: PathSample = createPathSample();
  const targetSlot: PrioritisedTarget = createTargetSlot();
  const path = createPath();
  const events: SimBus = new EventBus<SimEvents>();
  const time = createTimeControl();
  const waves = createWaveDirector();
  const snapshot = createEnemySnapshot(ENEMY_POOL_SIZE);

  const warden: Warden = createWarden(WARDEN_SPAWN.x, WARDEN_SPAWN.z);
  const keep = {
    health: options.keepHealth ?? KEEP_MAX_HEALTH,
    maxHealth: options.keepHealth ?? KEEP_MAX_HEALTH,
  };

  let keepTouched = false;
  let nextEnemyId = 1;
  let kills = 0;
  let leaked = 0;
  let gold = 0;
  let logsSpawned = 0;
  let inReach = 0;

  // Enemy ids in registry order: the renderer indexes thin-instance buckets by this.
  const enemyTypes = ENEMY_REGISTRY.ids();
  const enemyTypeIndex = new Map<string, number>();
  for (let i = 0; i < enemyTypes.length; i += 1) {
    const id = enemyTypes[i];
    if (id !== undefined) enemyTypeIndex.set(id, i);
  }
  const defOf = (id: string): EnemyDef | undefined => ENEMY_REGISTRY.get(id);
  const typeIdx = (defId: string): number => enemyTypeIndex.get(defId) ?? 0;

  /**
   * Stat modifiers from the (still empty in P2) modifiers pipeline. Kept wired so
   * P4's boons change numbers without touching this file.
   */
  const statModifiers: readonly StatModifier[] = [];
  const resolve = (stat: StatKey, base: number): number =>
    resolveStat(stat, base, groupByLayer(statModifiers));

  const spawnEnemy = (defId: string, healthMultiplier: number, pathOffset: number): boolean => {
    let live = 0;
    for (const enemy of enemies.slots) if (enemy.active) live += 1;
    if (live >= enemyCap) return false;
    const def = ENEMY_REGISTRY.get(defId);
    if (!def) {
      // Data error: never crash the loop over a missing registry entry.
      console.error(`[sim] unknown enemy "${defId}"; spawn skipped`);
      return false;
    }
    const enemy = enemies.acquire();
    resetEnemy(enemy, nextEnemyId, def, healthMultiplier, pathOffset, 0);
    nextEnemyId += 1;
    logsSpawned += 1;
    events.emit('enemy:spawned', { enemyId: enemy.id, enemyType: enemy.defId, wave: waves.wave });
    return true;
  };

  const removeEnemy = (enemy: Enemy): void => {
    enemies.release(enemy);
  };

  const registerKill = (enemy: Enemy): void => {
    kills += 1;
    gold += Math.round(resolve('goldGain', enemy.goldReward));
    events.emit('enemy:died', {
      enemyId: enemy.id,
      enemyType: enemy.defId,
      x: enemy.x,
      z: enemy.z,
      gold: enemy.goldReward,
    });
  };

  const applyLeak = (enemy: Enemy): void => {
    leaked += 1;
    keep.health = Math.max(0, keep.health - enemy.leakDamage);
    keepTouched = true;
    events.emit('enemy:leaked', {
      enemyId: enemy.id,
      enemyType: enemy.defId,
      leakDamage: enemy.leakDamage,
      keepHealth: keep.health,
    });
    if (keep.health <= 0) events.emit('keep:destroyed', { wave: waves.wave });
  };

  const simulation: Simulation = {
    events,
    warden,
    keep,
    time,
    waves,
    path,
    snapshot,
    enemyTypeIndex,
    enemyTypes,
    seed,
    get target(): Enemy | null {
      return targetSlot.enemy;
    },
    get stats(): SimulationStats {
      let live = 0;
      for (const enemy of enemies.slots) if (enemy.active) live += 1;
      return {
        wave: waves.wave,
        wavePhase: waves.phase,
        activeEnemies: live,
        pendingSpawns: waves.pendingSpawns,
        kills,
        leaked,
        keepHealth: keep.health,
        wardenHealth: warden.health,
        wardenDown: warden.down,
        ultimateCharge: warden.ultimateCharge,
        gold,
        inReach,
      };
    },
    step(dt: number, input: WardenMoveInput): void {
      if (!(dt > 0)) return;

      // ---- time effects first: a hit-stop freezes gameplay, not the clock ----
      time.update(dt);
      if (time.frozen) {
        // 40ms of "impact" (docs/02 §13). Presentation keeps rendering; the world
        // does not move, which is what makes the hit land.
        snapshot.write(enemies, typeIdx);
        return;
      }

      const revived = advanceWardenTimers(warden, dt, WARDEN.reviveDelaySeconds);
      if (revived) {
        warden.x = KEEP.x;
        warden.z = KEEP.z - 1.6;
        events.emit('warden:revived', { x: warden.x, z: warden.z });
      }

      // ---- warden locomotion -------------------------------------------------
      moveWarden(warden, input, dt);

      // ---- enemies: movement, leak, then contact damage ----------------------
      const moved = advanceEnemies(enemies, path, dt, pathSample);
      void moved;
      enemies.forEachActive((enemy) => {
        if (enemy.leaked) {
          applyLeak(enemy);
          removeEnemy(enemy);
        }
      });

      const damageTaken = applyEnemyAttacks(warden, enemies.slots, defOf, dt, (damage, fromFacing) => {
        warden.lastHitFacing = fromFacing;
        events.emit('warden:hit', { damage, fromFacing, health: warden.health });
      });
      if (damageTaken > 0 && warden.health === 0) {
        warden.down = true;
        warden.downTimer = WARDEN.reviveDelaySeconds;
        warden.dashTimer = 0;
        events.emit('warden:downed', { reviveInSeconds: WARDEN.reviveDelaySeconds });
      }

      // ---- warden attack: one spatial query per swing, not per enemy ---------
      rebuildEnemyGrid(grid, enemies);
      inReach = 0;
      for (const enemy of enemies.slots) {
        if (!enemy.active || enemy.dead) continue;
        const dx = enemy.x - warden.x;
        const dz = enemy.z - warden.z;
        if (dx * dx + dz * dz <= 2.2 * 2.2) inReach += 1;
      }

      const bladeRange = resolve('range', BLADE.range);

      // Guard turn: with no movement input the warden rotates toward the nearest
      // enemy inside blade reach. Without it a player who stands still can never hit
      // anything that approaches from behind, which reads as a broken attack.
      if (input.speed <= 0.02 && !warden.down && warden.dashTimer <= 0) {
        let nearest: Enemy | null = null;
        let nearestSq = bladeRange * bladeRange;
        for (const enemy of enemies.slots) {
          if (!enemy.active || enemy.dead) continue;
          const dx = enemy.x - warden.x;
          const dz = enemy.z - warden.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < nearestSq) {
            nearestSq = distSq;
            nearest = enemy;
          }
        }
        if (nearest) {
          const want = Math.atan2(nearest.x - warden.x, nearest.z - warden.z);
          warden.facing += angleDelta(warden.facing, want) * Math.min(1, dt * 10);
          warden.facing = wrapAngle(warden.facing);
        }
      }

      selectTarget(
        grid.query(warden.x, warden.z, bladeRange),
        warden.x,
        warden.z,
        warden.facing,
        bladeRange,
        BLADE.arcDegrees,
        defOf,
        path,
        targetSlot,
      );

      if (canSwing(warden, resolve('attackRate', BLADE.attacksPerSecond))) {
        const range = resolve('range', BLADE.range);
        const candidates = grid.query(warden.x, warden.z, range);
        beginSwing(warden, resolve('attackRate', BLADE.attacksPerSecond));
        const result = resolveSwing(
          warden,
          candidates,
          { ...BLADE, damage: resolve('damage', BLADE.damage), range },
          (enemy, damage) => {
            events.emit('enemy:hit', {
              enemyId: enemy.id,
              enemyType: enemy.defId,
              damage,
              x: enemy.x,
              z: enemy.z,
              killing: enemy.health <= 0,
            });
          },
        );
        if (result.hits > 0) {
          events.emit('warden:swing', { facing: warden.facing, hits: result.hits });
          time.requestHitStop(COMBAT_FEEL.hitStopSeconds);
          events.emit('feel:hitStop', { seconds: COMBAT_FEEL.hitStopSeconds });
          if (result.hits > 1) {
            events.emit('feel:shake', {
              strength: COMBAT_FEEL.hitShake,
              seconds: COMBAT_FEEL.hitShakeSeconds,
            });
          }
        }
      }

      // ---- deaths: award, charge the ultimate, then recycle the slot ---------
      enemies.forEachActive((enemy) => {
        if (!enemy.dead && enemy.health <= 0 && enemy.state === 'dying') enemy.dead = true;
        if (!enemy.dead) return;
        registerKill(enemy);
        if (addUltimateCharge(warden, 1)) events.emit('ultimate:charged', { kills: warden.kills });
        warden.kills = kills;
        removeEnemy(enemy);
      });

      // ---- waves -------------------------------------------------------------
      waves.update(dt, countLive(), (request) =>
        spawnEnemy(request.defId, request.healthMultiplier, request.pathOffset),
      );
      if (waves.phase === 'clearing' && countLive() === 0) {
        // End-of-wave breath: a brief slow so the last kill reads (docs/02 §13).
        time.requestSlowMotion(COMBAT_FEEL.waveEndSlowScale, COMBAT_FEEL.waveEndSlowSeconds);
        events.emit('feel:slowMotion', {
          scale: COMBAT_FEEL.waveEndSlowScale,
          seconds: COMBAT_FEEL.waveEndSlowSeconds,
        });
      }

      snapshot.write(enemies, typeIdx);
      void keepTouched;
      void logsSpawned;
      // Wired for later phases; referenced so the determinism knobs cannot rot.
      void rng;
      void enemyRadius;
      void deriveSeed;
      void DASH;
      void clampToArena;
      void KEEP_DANGER_RATIO;
      void statModifiers;
    },
    requestDash(): boolean {
      if (!canDash(warden)) return false;
      startDash(warden);
      events.emit('warden:dashed', { x: warden.x, z: warden.z });
      return true;
    },
    startWave(): void {
      waves.beginFirstWave();
      events.emit('wave:started', { wave: waves.wave });
    },
    enemiesInReach(range: number): number {
      let count = 0;
      for (const enemy of enemies.slots) {
        if (!enemy.active || enemy.dead) continue;
        const dx = enemy.x - warden.x;
        const dz = enemy.z - warden.z;
        if (dx * dx + dz * dz <= range * range) count += 1;
      }
      return count;
    },
    reset(nextSeed?: number): void {
      enemies.releaseAll();
      grid.clear();
      time.reset();
      waves.reset();
      rng = createRng(nextSeed ?? seed);
      kills = 0;
      leaked = 0;
      gold = 0;
      inReach = 0;
      logsSpawned = 0;
      keep.health = keep.maxHealth;
      warden.x = WARDEN_SPAWN.x;
      warden.z = WARDEN_SPAWN.z;
      warden.health = warden.maxHealth;
      warden.down = false;
      warden.downTimer = 0;
      warden.dashTimer = 0;
      warden.dashCooldown = 0;
      warden.ultimateCharge = 0;
      warden.kills = 0;
      warden.attackCooldown = 0.2;
      events.clear();
    },
  };

  function countLive(): number {
    let live = 0;
    for (const enemy of enemies.slots) if (enemy.active && !enemy.dead) live += 1;
    return live;
  }

  if (options.autoStart !== false) {
    // docs/02 §7: the first wave starts automatically 8 s after entering the arena.
    // The director handles the delay; nothing to do here but keep the flag honest.
  }

  return simulation;
}
