/**
 * Wave director for the P2 combat slice (docs/02 §7).
 *
 * Responsibilities, and nothing more:
 *  - spawn the enemies of a wave definition on their own intervals;
 *  - report when a wave is cleared (last enemy dead) so the loop can slow down;
 *  - advance the wave index, which drives HP scaling.
 *
 * Economics, prep timers, rush bonuses and the FSM of Prep -> Wave -> Result belong
 * to P3 and are deliberately absent here.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { EnemyDef } from '../data/types.js';
import { healthMultiplierForWave } from '../data/enemies.js';
import { FIRST_WAVE_DELAY_SECONDS, P2_PREP_SECONDS, WAVES, type WaveDef } from '../data/waves.js';

export interface SpawnRequest {
  readonly defId: string;
  readonly healthMultiplier: number;
  readonly pathOffset: number;
}

export interface WaveDirector {
  /** 0 while waiting for the first wave, then the live wave index. */
  readonly wave: number;
  readonly phase: 'prep' | 'spawning' | 'clearing';
  /** Seconds left in the current prep window. */
  readonly prepRemaining: number;
  /** Enemies still to be spawned in this wave. */
  readonly pendingSpawns: number;
  beginFirstWave(seconds?: number): void;
  /**
   * Arms an explicit wave index (1-based). P3 drives waves from the match FSM, so the
   * director no longer decides WHEN a wave starts — only what it contains.
   */
  beginWave(index: number): void;
  update(dt: number, aliveEnemies: number, spawn: (request: SpawnRequest) => boolean): void;
  reset(): void;
}

interface GroupRuntime {
  defId: string;
  remaining: number;
  interval: number;
  timer: number;
}

/** Deterministic lateral offsets so two spawns never overlap exactly (docs/02 §6). */
const PATH_OFFSETS = [0.4, -0.4, 0.22, -0.22] as const;

export function createWaveDirector(
  waves: readonly WaveDef[] = WAVES,
  firstWaveDelay = FIRST_WAVE_DELAY_SECONDS,
  prepSeconds = P2_PREP_SECONDS,
): WaveDirector {
  let waveIndex = 0;
  let phase: 'prep' | 'spawning' | 'clearing' = 'prep';
  let prepRemaining = firstWaveDelay;
  let groups: GroupRuntime[] = [];
  let spawnCounter = 0;
  let externallyDriven = false;

  const loadWave = (index: number): void => {
    const def = waves[index];
    if (!def) return;
    groups = def.spawns.map((spawnDef) => ({
      defId: spawnDef.enemyId,
      remaining: spawnDef.count,
      interval: Math.max(0.05, spawnDef.intervalSeconds),
      // A negative offset means "start already spawned that many seconds ago".
      timer: spawnDef.offsetSeconds ?? 0,
    }));
  };

  const pending = (): number => groups.reduce((sum, group) => sum + group.remaining, 0);

  const director: WaveDirector = {
    get wave(): number {
      return waveIndex;
    },
    get phase(): 'prep' | 'spawning' | 'clearing' {
      return phase;
    },
    get prepRemaining(): number {
      return prepRemaining;
    },
    get pendingSpawns(): number {
      return pending();
    },
    beginFirstWave(seconds = 0): void {
      if (waveIndex !== 0 || phase !== 'prep') return;
      prepRemaining = Math.max(0, seconds);
      waveIndex = 1;
      loadWave(0);
      phase = 'spawning';
    },
    beginWave(index: number): void {
      externallyDriven = true;
      const safeIndex = Math.max(1, Math.min(waves.length, Math.floor(index)));
      waveIndex = safeIndex;
      loadWave(safeIndex - 1);
      phase = 'spawning';
      spawnCounter = 0;
    },
    update(dt: number, aliveEnemies: number, spawn: (request: SpawnRequest) => boolean): void {
      if (!(dt > 0)) return;

      if (phase === 'prep') {
        // The match FSM owns the prep clock in P3+; the director only keeps this path
        // for the P2 walkthrough and for tests that drive it directly.
        if (!externallyDriven) {
          prepRemaining = Math.max(0, prepRemaining - dt);
          if (prepRemaining === 0) {
            waveIndex += 1;
            loadWave(waveIndex - 1);
            phase = 'spawning';
          }
        }
        return;
      }

      if (phase === 'spawning') {
        const multiplier = healthMultiplierForWave(waveIndex);
        for (const group of groups) {
          if (group.remaining <= 0) continue;
          group.timer -= dt;
          // Spawn at most one per group per step; intervals are >= 0.05s.
          while (group.timer <= 0 && group.remaining > 0) {
            const offset = PATH_OFFSETS[spawnCounter % PATH_OFFSETS.length] ?? 0;
            const accepted = spawn({
              defId: group.defId,
              healthMultiplier: multiplier,
              pathOffset: offset,
            });
            if (!accepted) {
              // Pool / cap exhausted: try again next step without losing the enemy.
              group.timer = 0.25;
              break;
            }
            spawnCounter += 1;
            group.remaining -= 1;
            group.timer += group.interval;
          }
        }
        if (pending() === 0) phase = 'clearing';
        return;
      }

      // clearing: the caller decides what "cleared" means (P2: start the next prep).
      if (aliveEnemies === 0) {
        phase = 'prep';
        prepRemaining = prepSeconds;
      }
    },
    reset(): void {
      waveIndex = 0;
      phase = 'prep';
      prepRemaining = firstWaveDelay;
      groups = [];
      spawnCounter = 0;
      externallyDriven = false;
    },
  };

  return director;
}

/** Looks a wave definition up by its 1-based index (used by tests and the HUD). */
export function waveDefFor(index: number, waves: readonly WaveDef[] = WAVES): WaveDef | undefined {
  return waves[index - 1];
}

/** Total enemies a wave will spawn — used by the debug overlay. */
export function waveEnemyCount(def: WaveDef): number {
  return def.spawns.reduce((sum, spawn) => sum + spawn.count, 0);
}

/** Type guard used by data tests: every spawn id must exist in the registry. */
export function spawnDefsExist(defs: readonly EnemyDef[], wave: WaveDef): boolean {
  return wave.spawns.every((spawn) => defs.some((def) => def.id === spawn.enemyId));
}
