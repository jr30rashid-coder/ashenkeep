/**
 * Match flow: Prep -> Wave -> Result (docs/04 P3 task 5).
 *
 * The FSM owns TIME, not spawns: the wave director still decides what spawns, this
 * module decides when a phase starts, when it ends, and whether the run was won or
 * lost. Keeping them apart is what makes the retry exact (see reset below).
 *
 * Rules from docs/02 §7 and §8:
 *  - wave 1 begins automatically 8s after entering the arena;
 *  - 20s of prep between waves;
 *  - rushing pays the remaining seconds x2 as gold;
 *  - the wave ends when its spawn queue is empty AND no enemy is alive;
 *  - the run ends in victory after the last playable wave, or in defeat when the keep
 *    reaches 0 health.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { LevelDef } from '../data/levels/index.js';
import { rushBonus } from './systems/economy.js';
import { Fsm } from '../core/fsm.js';

export type MatchPhase = 'prep' | 'wave' | 'result';
export type MatchResult = 'victory' | 'defeat' | null;

export interface MatchState {
  readonly phase: MatchPhase;
  readonly wave: number;
  readonly result: MatchResult;
  /** Seconds left in prep (0 during a wave). */
  readonly prepRemaining: number;
  /** True when the player may rush the current prep. */
  readonly canRush: boolean;
  /** 1.5x speed-up flag (docs/04 P3 task 3b). */
  readonly speedUp: boolean;
  /** Intensity 1-10 of the wave that is running or about to run (docs/05 §2). */
  readonly intensity: number;
  /** Seconds the current wave has been running (debug + metrics). */
  readonly waveElapsed: number;
}

export interface MatchTickInput {
  readonly dt: number;
  readonly enemiesAlive: number;
  readonly pendingSpawns: number;
  readonly keepHealth: number;
  /** Called when the wave must be armed in the director. */
  readonly onStartWave: (wave: number) => void;
  /** Called when the run ends. */
  readonly onResult: (result: Exclude<MatchResult, null>) => void;
}

export interface Match {
  readonly state: MatchState;
  /** Advances the clock. */
  tick(input: MatchTickInput): void;
  /** Ends the prep early and pays the documented rush bonus. Returns gold earned. */
  rush(): number;
  setSpeedUp(enabled: boolean): void;
  toggleSpeedUp(): boolean;
  /** Full reset: phase, wave, result, timers, speed and gold bonus. */
  reset(): void;
  /** Marks the run as finished (keep destroyed) from outside the tick. */
  endWith(result: Exclude<MatchResult, null>): void;
}

export const SPEED_UP_SCALE = 1.5;

/** How long a freshly armed wave may report an empty queue before it counts as cleared. */
export const WAVE_ARM_GRACE_SECONDS = 0.35;

export function createMatch(level: LevelDef): Match {
  const fsm = new Fsm<MatchPhase>('prep', {
    prep: ['wave', 'result'],
    wave: ['prep', 'result'],
    result: ['prep'],
  });

  let wave = 0;
  let result: MatchResult = null;
  let prepRemaining = level.firstWaveDelaySeconds;
  let speedUp = false;
  let waveElapsed = 0;
  let intensity = 0;

  /** Single exit for a finished run: sets the result and notifies the owner once. */
  const finish = (next: Exclude<MatchResult, null>, input: MatchTickInput): void => {
    if (fsm.state === 'result') return;
    result = next;
    fsm.transition('result');
    input.onResult(next);
  };

  const api: Match = {
    get state(): MatchState {
      return {
        phase: fsm.state,
        wave,
        result,
        prepRemaining,
        canRush: fsm.state === 'prep' && wave < level.playableWaves,
        speedUp,
        intensity,
        waveElapsed,
      };
    },
    tick(input): void {
      const { dt } = input;
      if (!(dt > 0)) return;

      // The keep falling ends the run from any phase.
      if (fsm.state !== 'result' && input.keepHealth <= 0) {
        finish('defeat', input);
        return;
      }

      if (fsm.state === 'prep') {
        prepRemaining = Math.max(0, prepRemaining - dt);
        if (prepRemaining > 0) return;
        // Prep over: arm the next wave.
        if (wave >= level.playableWaves) {
          finish('victory', input);
          return;
        }
        wave += 1;
        waveElapsed = 0;
        intensity = intensityOf(level, wave);
        fsm.transition('wave');
        input.onStartWave(wave);
        return;
      }

      if (fsm.state === 'wave') {
        waveElapsed += dt;
        // Grace window: the director arms the wave on the tick we enter it, so for a few
        // frames the queue looks empty. Without this the wave would "clear" instantly
        // and the run would sprint through every wave in a single frame.
        const cleared =
          waveElapsed > WAVE_ARM_GRACE_SECONDS && input.pendingSpawns === 0 && input.enemiesAlive === 0;
        const timedOut = waveElapsed > level.waveTimeoutSeconds;
        if (!cleared && !timedOut) return;

        // Victory when the final playable wave is cleared; otherwise back to prep.
        if (wave >= level.playableWaves) {
          finish(cleared ? 'victory' : 'defeat', input);
          return;
        }
        fsm.transition('prep');
        prepRemaining = level.prepSeconds;
        intensity = intensityOf(level, wave + 1);
        waveElapsed = 0;
        return;
      }
    },
    rush(): number {
      if (fsm.state !== 'prep' || wave >= level.playableWaves) return 0;
      const bonus = rushBonus(prepRemaining);
      prepRemaining = 0;
      return bonus;
    },
    setSpeedUp(enabled: boolean): void {
      speedUp = enabled;
    },
    toggleSpeedUp(): boolean {
      speedUp = !speedUp;
      return speedUp;
    },
    reset(): void {
      fsm.reset('prep');
      wave = 0;
      result = null;
      prepRemaining = level.firstWaveDelaySeconds;
      speedUp = false;
      waveElapsed = 0;
      intensity = 0;
    },
    endWith(next: Exclude<MatchResult, null>): void {
      if (fsm.state === 'result') return;
      result = next;
      fsm.transition('result');
    },
  };

  return api;
}

/** Reads the intensity of a wave out of the level's wave list (docs/05 §2). */
function intensityOf(level: LevelDef, waveIndex: number): number {
  const def = level.waves[waveIndex - 1] as { readonly intensity?: number } | undefined;
  if (!def) return 0;
  // The curve lives in docs/05 §2 and is attached per wave. A level that forgets it
  // still reports something monotonic instead of zero.
  return def.intensity ?? waveIndex;
}
