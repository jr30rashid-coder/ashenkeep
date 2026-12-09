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
 * P3 adds: towers on the six build sites, projectiles, the economy (gold, kill
 * rewards, combo, sell refund, rush bonus), the Prep -> Wave -> Result match FSM,
 * speed-up, wave preview/intensity and automatic gold sweep at wave end.
 *
 * Deliberately absent (later phases): Nova/Ashfall, squire, boons, upgrade branches,
 * the final UI.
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
import { BUILD_SITES, KEEP, KEEP_MAX_HEALTH, WARDEN_SPAWN, clampToArena } from '../data/arena.js';
import { bodyFor, createTower, resetTower, type Tower } from './entities/tower.js';
import { createProjectile, type Projectile } from './entities/projectile.js';
import { createEconomy, type Economy } from './systems/economy.js';
import { createBuildSystem, type BuildOutcome, type BuildSystem } from './systems/build.js';
import { createMatch, type Match, type MatchPhase, type MatchResult } from './match.js';
import { launchProjectile, predictLanding, updateProjectiles, updateTowers } from './systems/towers.js';
import { LEVEL1, intensityForWave } from '../data/levels/index.js';
import { TOWER_REGISTRY } from '../data/registries.js';
import { INTERACT_REACH } from '../data/warden.js';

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
  /** Starting gold override (docs/02 §8: 100). Used by tests and future talents. */
  readonly startGold?: number;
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
  // ---- P3: economy + match flow ------------------------------------------
  readonly phase: MatchPhase;
  readonly result: MatchResult;
  readonly prepRemaining: number;
  readonly canRush: boolean;
  readonly speedUp: boolean;
  readonly intensity: number;
  readonly combo: number;
  readonly comboBonus: number;
  readonly towers: number;
  readonly projectiles: number;
  readonly waveGold: number;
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

  // ---------------------------------------------------------------- P3 surface
  readonly economy: Economy;
  readonly build: BuildSystem;
  readonly match: Match;
  readonly towers: Pool<Tower>;
  readonly projectiles: Pool<Projectile>;
  readonly levelId: string;
  /** Totals for the result screen (docs/04 P3 task 5). */
  readonly summary: {
    readonly kills: number;
    readonly leaked: number;
    readonly goldEarned: number;
    readonly goldLeft: number;
    readonly towers: number;
    readonly wave: number;
    readonly result: MatchResult;
  };
  /** Contextual tap on a build site (docs/02 §5). */
  tapSite(siteId: string, towerDefId?: string | null): BuildOutcome;
  /** Reverts a sale within the 3 s window at full cost (P3 task 3). */
  undoSale(siteId: string): BuildOutcome;
  /** Ends the prep early and credits the rush bonus. */
  rushWave(): number;
  setSpeedUp(enabled: boolean): void;
  /** Tower the build menu has selected (null = no selection). */
  readonly selectedTowerDefId: string | null;
  selectTowerDef(defId: string | null): void;
  /** Range circle of the tower currently being previewed (build menu open). */
  readonly previewRange: { readonly siteId: string; readonly radius: number } | null;
  previewSite(siteId: string | null, defId?: string | null): void;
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
  const level = LEVEL1;
  // The director reads the LEVEL's wave list, not the legacy P2 demo waves: this is what
  // makes docs/02 §7 (Ghoul x10 + Brute x1 for wave 5) actually reach the arena.
  const waves = createWaveDirector(level.waves, level.firstWaveDelaySeconds, level.prepSeconds);
  const snapshot = createEnemySnapshot(ENEMY_POOL_SIZE);

  const towers = new Pool<Tower>(createTower, BUILD_SITES.length);
  const projectiles = new Pool<Projectile>(createProjectile, 48);
  const startGold = options.startGold ?? level.startGold;
  const economy = createEconomy(startGold);
  let selectedTowerDefId: string | null = null;
  let previewRange: { siteId: string; radius: number } | null = null;
  let nextTowerId = 1;
  let nextProjectileId = 1;
  let waveGoldAtStart = 0;
  /** Simulation clock used for interaction timestamps and the build log. */
  let elapsedSeconds = 0;

  const warden: Warden = createWarden(WARDEN_SPAWN.x, WARDEN_SPAWN.z);
  const keep = {
    health: options.keepHealth ?? KEEP_MAX_HEALTH,
    maxHealth: options.keepHealth ?? KEEP_MAX_HEALTH,
  };

  let keepTouched = false;
  let nextEnemyId = 1;
  let kills = 0;
  let leaked = 0;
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

  const spawnTowerEntity = (
    tower: Tower,
    def: { id: string; cost: number },
    site: { id: string; position: { x: number; z: number } },
  ): void => {
    resetTower(tower, nextTowerId, def as never, site.id, site.position.x, site.position.z, {
      damage: resolve('damage', (def as { damage?: number }).damage ?? 0),
      rate: resolve('attackRate', (def as { rate?: number }).rate ?? 1),
      range: resolve('range', (def as { range?: number }).range ?? 0),
    });
    nextTowerId += 1;
    events.emit('tower:built', {
      towerId: tower.id,
      defId: tower.defId,
      siteId: tower.siteId,
      x: tower.x,
      z: tower.z,
    });
  };

  const build = createBuildSystem({
    economy,
    towers,
    sites: BUILD_SITES,
    costOf: (def) => Math.round(resolve('towerCost', def.cost)),
  });

  const match = createMatch(level);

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
    // Place the body on the path at spawn time. Without this a fresh enemy sits at
    // the world origin until the next movement step, and for one frame the towers see
    // a phantom target at (0,0) — which is what made towers waste shots on nothing.
    path.sample(0, pathOffset, pathSample);
    enemy.x = pathSample.x;
    enemy.z = pathSample.z;
    enemy.facing = Math.atan2(pathSample.tx, pathSample.tz);
    nextEnemyId += 1;
    logsSpawned += 1;
    events.emit('enemy:spawned', { enemyId: enemy.id, enemyType: enemy.defId, wave: waves.wave });
    return true;
  };

  const removeEnemy = (enemy: Enemy): void => {
    enemies.release(enemy);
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

  /**
   * End-of-wave gold sweep (docs/02 §8). P3 has no pickups on the ground, so the
   * sweep only finalises the books and reports what the wave paid; the hook exists so
   * P6 can add ground gold without changing the flow.
   */
  const sweepGold = (): number => {
    const swept = 0;
    void waveGoldAtStart;
    return swept;
  };

  /**
   * Awards, charges and recycles every enemy that died this step, whether it was
   * killed by the blade or by a tower shell (one code path, no double counting).
   */
  const collectKills = (): void => {
    enemies.forEachActive((enemy) => {
      if (!enemy.dead && enemy.health <= 0 && enemy.state === 'dying') enemy.dead = true;
      if (!enemy.dead) return;
      const gold = economy.addKillReward(enemy.goldReward);
      kills += 1;
      events.emit('enemy:died', {
        enemyId: enemy.id,
        enemyType: enemy.defId,
        x: enemy.x,
        z: enemy.z,
        gold,
      });
      if (addUltimateCharge(warden, 1)) events.emit('ultimate:charged', { kills });
      warden.kills = kills;
      removeEnemy(enemy);
    });
  };

  const simulation: Simulation = {
    events,
    economy,
    build,
    match,
    towers,
    projectiles,
    levelId: level.id,
    get selectedTowerDefId(): string | null {
      return selectedTowerDefId;
    },
    get previewRange(): { siteId: string; radius: number } | null {
      return previewRange;
    },
    get summary(): {
      kills: number;
      leaked: number;
      goldEarned: number;
      goldLeft: number;
      towers: number;
      wave: number;
      result: MatchResult;
    } {
      let towerCount = 0;
      for (const tower of towers.slots) if (tower.active) towerCount += 1;
      return {
        kills,
        leaked,
        goldEarned: economy.earned,
        goldLeft: economy.gold,
        towers: towerCount,
        wave: match.state.wave,
        result: match.state.result,
      };
    },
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
      const matchState = match.state;
      let towerCount = 0;
      for (const tower of towers.slots) if (tower.active) towerCount += 1;
      return {
        wave: matchState.wave,
        wavePhase: waves.phase,
        activeEnemies: live,
        pendingSpawns: waves.pendingSpawns,
        kills,
        leaked,
        keepHealth: keep.health,
        wardenHealth: warden.health,
        wardenDown: warden.down,
        ultimateCharge: warden.ultimateCharge,
        gold: economy.gold,
        inReach,
        phase: matchState.phase,
        result: matchState.result,
        prepRemaining: matchState.prepRemaining,
        canRush: matchState.canRush,
        speedUp: matchState.speedUp,
        intensity: matchState.intensity,
        combo: economy.combo,
        comboBonus: economy.comboBonus,
        towers: towerCount,
        projectiles: projectiles.activeCount,
        waveGold: economy.gold - waveGoldAtStart,
      };
    },
    step(dt: number, input: WardenMoveInput): void {
      if (!(dt > 0)) return;
      elapsedSeconds += dt;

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

      // ---- match flow: Prep -> Wave -> Result (docs/04 P3 task 5) --------------
      const phaseBefore = match.state.phase;
      match.tick({
        dt,
        enemiesAlive: countLive(),
        pendingSpawns: waves.pendingSpawns,
        keepHealth: keep.health,
        onStartWave: (waveIndex) => {
          waves.beginWave(waveIndex);
          waveGoldAtStart = economy.gold;
          events.emit('wave:started', { wave: waveIndex, intensity: intensityForWave(waveIndex) });
        },
        onResult: (result) => {
          events.emit('match:ended', { result, wave: match.state.wave, kills, gold: economy.gold });
        },
      });
      if (phaseBefore === 'wave' && match.state.phase === 'prep') {
        // End-of-wave: sweep the gold, pay the wave total and breathe for 0.35s.
        const swept = sweepGold();
        events.emit('wave:cleared', {
          wave: match.state.wave,
          gold: economy.gold,
          swept,
          earned: economy.earned,
        });
        economy.resetCombo();
        time.requestSlowMotion(COMBAT_FEEL.waveEndSlowScale, COMBAT_FEEL.waveEndSlowSeconds);
        events.emit('feel:slowMotion', {
          scale: COMBAT_FEEL.waveEndSlowScale,
          seconds: COMBAT_FEEL.waveEndSlowSeconds,
        });
      }

      // ---- spawning (the director only owns WHAT spawns, the FSM owns WHEN) ----
      waves.update(dt, countLive(), (request) =>
        spawnEnemy(request.defId, request.healthMultiplier, request.pathOffset),
      );

      // ---- towers + projectiles ----------------------------------------------
      updateTowers(towers, enemies, dt, (tower, target) => {
        const def = TOWER_REGISTRY.get(tower.defId);
        if (!def) return false;
        // Lobbing predicts where the target WILL be; the bolt aims at where it is.
        const landing = target
          ? def.targeting === 'area'
            ? predictLanding(target, bodyFor(def.id).flightTime, path, pathSample)
            : { x: target.x, z: target.z }
          : { x: tower.x, z: tower.z };
        const projectile = projectiles.acquire();
        launchProjectile(projectile, nextProjectileId, tower, target, landing, def.damageSchool);
        nextProjectileId += 1;
        tower.recoil = 1;
        events.emit('tower:fired', {
          towerId: tower.id,
          defId: tower.defId,
          siteId: tower.siteId,
          x: tower.x,
          z: tower.z,
          targetX: landing.x,
          targetZ: landing.z,
          lobbed: projectile.lobbed,
        });
        return true;
      });

      updateProjectiles(projectiles, enemies, dt, (projectile, hits) => {
        for (const hit of hits) {
          events.emit('enemy:hit', {
            enemyId: hit.enemy.id,
            enemyType: hit.enemy.defId,
            damage: hit.damage,
            x: hit.enemy.x,
            z: hit.enemy.z,
            killing: hit.killing,
          });
        }
        if (projectile.splashRadius > 0) {
          // Ember Mortar leaves a scorch mark where it lands (docs/02 §17).
          events.emit('scorch:mark', {
            x: projectile.targetX,
            z: projectile.targetZ,
            radius: projectile.splashRadius,
            seconds: 3,
          });
          events.emit('feel:shake', { strength: 0.12, seconds: 0.14 });
        }
      });

      // Tower kills take the same path as blade kills: award, charge, recycle.
      collectKills();

      // ---- economy clock ------------------------------------------------------
      economy.update(dt);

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
    undoSale(siteId: string): BuildOutcome {
      const site = BUILD_SITES.find((entry) => entry.id === siteId);
      if (!site) return { kind: 'refused-empty', siteId };
      return build.undoSale({
        site,
        now: elapsedSeconds,
        spawnTower: (tower, def, target) => {
          spawnTowerEntity(tower, def, target);
          events.emit('tower:built', {
            towerId: tower.id,
            defId: def.id,
            siteId: target.id,
            x: target.position.x,
            z: target.position.z,
          });
        },
      });
    },
    tapSite(siteId: string, towerDefId: string | null = null): BuildOutcome {
      const site = BUILD_SITES.find((entry) => entry.id === siteId);
      if (!site) return { kind: 'refused-empty', siteId };
      return build.tapSite({
        site,
        towerDefId: towerDefId ?? simulation.selectedTowerDefId,
        wardenX: warden.x,
        wardenZ: warden.z,
        reach: INTERACT_REACH,
        now: elapsedSeconds,
        spawnTower: spawnTowerEntity,
      });
    },
    rushWave(): number {
      const bonus = match.rush();
      if (bonus > 0) {
        economy.addGold(bonus);
        events.emit('wave:rushed', { gold: bonus });
      }
      return bonus;
    },
    setSpeedUp(enabled: boolean): void {
      match.setSpeedUp(enabled);
      events.emit('speed:changed', { enabled });
    },
    selectTowerDef(defId: string | null): void {
      selectedTowerDefId = defId;
    },
    previewSite(siteId: string | null, defId: string | null = null): void {
      if (!siteId) {
        previewRange = null;
        return;
      }
      const def = TOWER_REGISTRY.get(defId ?? simulation.selectedTowerDefId ?? '');
      const radius = def ? resolve('range', def.range) : 0;
      previewRange = radius > 0 ? { siteId, radius } : null;
    },
    requestDash(): boolean {
      if (!canDash(warden)) return false;
      startDash(warden);
      events.emit('warden:dashed', { x: warden.x, z: warden.z });
      return true;
    },
    startWave(): void {
      // "Skip the wait, start the first wave now."
      //
      // P3 regression this fixes: this used to call `waves.beginFirstWave()`, which
      // ARMS THE DIRECTOR while the match FSM was still in prep. Enemies spawned during
      // a wave the FSM had not started (so `stats.wave` stayed 0 and `activeEnemies`
      // was already > 0), and the wave phase then began a second time. The FSM is the
      // only thing allowed to decide WHEN a wave starts, so we just hand it the cue to
      // open the prep window immediately and let it arm the director.
      match.rush();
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
    /**
     * Full retry reset (docs/04 P3 task 5: "إعادة محاولة تصفر كل شيء").
     *
     * Everything that could carry state across a run is cleared here: enemies,
     * towers, projectiles, gold, combo, wave index, prep clock, result, speed-up,
     * build log, selection and the event bus. A test asserts no residue.
     */
    reset(nextSeed?: number): void {
      enemies.releaseAll();
      towers.releaseAll();
      projectiles.releaseAll();
      grid.clear();
      time.reset();
      waves.reset();
      match.reset();
      economy.reset(startGold);
      build.reset();
      rng = createRng(nextSeed ?? seed);
      kills = 0;
      leaked = 0;
      inReach = 0;
      logsSpawned = 0;
      elapsedSeconds = 0;
      waveGoldAtStart = 0;
      selectedTowerDefId = null;
      previewRange = null;
      nextEnemyId = 1;
      nextTowerId = 1;
      nextProjectileId = 1;
      keepTouched = false;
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
