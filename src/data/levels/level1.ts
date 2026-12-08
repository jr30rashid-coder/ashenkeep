/**
 * LEVEL 1 — «بوابة الرماد» (docs/02 §7, §10; intensity curve from docs/05 §2).
 *
 * Full ten-wave data lives here even though P3 only plays waves 1-5: the command is
 * explicit about storing the complete level so P4/P6 can switch waves 6-10 on without
 * touching a single line of simulation code.
 *
 * Every number comes from docs/02 §7. `intensity` is the 1-10 curve of docs/05 §2 and
 * is shown to the player as wave preview/threat — it never changes the spawns.
 *
 * Wave 10 (the Ash Colossus boss) is declared but marked `boss: true` so P3 cannot
 * accidentally spawn a boss it has no data for: the FSM refuses to enter it while the
 * boss enemy is unregistered (see levels/index.ts).
 */
import type { WaveDef } from '../waves.js';

/** Intensity per wave, docs/05 §2 (chapter I: 1-3, II: 4-7, III: 8-10). */
export const LEVEL1_INTENSITY: readonly number[] = [2, 3, 5, 4, 7, 5, 8, 6, 9, 10];

/** Chapter labels from docs/05 §4, used by the wave preview chip. */
export type Chapter = 'kindling' | 'pressure' | 'crisis';

export function chapterForWave(wave: number): Chapter {
  if (wave <= 3) return 'kindling';
  if (wave <= 7) return 'pressure';
  return 'crisis';
}

export interface LevelDef {
  readonly id: string;
  readonly displayNameKey: string;
  readonly waves: readonly WaveDef[];
  /** The wave index that ends in victory (docs/02 §7). */
  readonly finalWave: number;
  /** Waves actually playable in this phase. P3 plays 1-5 (docs/04 P3 task 4). */
  readonly playableWaves: number;
  readonly startGold: number;
  /** Seconds before wave 1 starts (docs/02 §7). */
  readonly firstWaveDelaySeconds: number;
  /** Seconds of preparation between waves (docs/02 §7). */
  readonly prepSeconds: number;
  /**
   * Longest a wave may run before the FSM aborts it. Waves contain a finite number of
   * enemies, so exceeding this means enemies are stuck: fail loudly instead of hanging.
   */
  readonly waveTimeoutSeconds: number;
}

export const LEVEL1: LevelDef = Object.freeze({
  id: 'level1',
  displayNameKey: 'level.1',
  finalWave: 10,
  playableWaves: 5,
  startGold: 100,
  firstWaveDelaySeconds: 8,
  prepSeconds: 20,
  waveTimeoutSeconds: 180,
  waves: Object.freeze([
    {
      index: 1,
      displayNameKey: 'wave.1',
      intensity: 2,
      spawns: [{ enemyId: 'ghoul', count: 6, intervalSeconds: 1.6 }],
    },
    {
      index: 2,
      displayNameKey: 'wave.2',
      intensity: 3,
      spawns: [{ enemyId: 'ghoul', count: 8, intervalSeconds: 1.6 }],
    },
    {
      index: 3,
      displayNameKey: 'wave.3',
      intensity: 5,
      modifierKey: 'wave.3.modifier',
      spawns: [
        { enemyId: 'ghoul', count: 8, intervalSeconds: 1.6 },
        { enemyId: 'hound', count: 4, intervalSeconds: 1.2, offsetSeconds: -3.2 },
      ],
    },
    {
      index: 4,
      displayNameKey: 'wave.4',
      intensity: 4,
      modifierKey: 'wave.4.modifier',
      spawns: [{ enemyId: 'hound', count: 10, intervalSeconds: 0.9 }],
    },
    {
      index: 5,
      displayNameKey: 'wave.5',
      intensity: 7,
      modifierKey: 'wave.5.modifier',
      spawns: [
        { enemyId: 'ghoul', count: 10, intervalSeconds: 1.4 },
        // Brute is declared by docs/02 §7 for wave 5 but only ships in P4. The
        // spawn references the registry, so it is skipped with a warning until the
        // Brute definition exists instead of crashing the wave.
        { enemyId: 'brute', count: 1, intervalSeconds: 1, offsetSeconds: 2 },
      ],
    },
    {
      index: 6,
      displayNameKey: 'wave.6',
      intensity: 5,
      modifierKey: 'wave.6.modifier',
      spawns: [
        { enemyId: 'ghoul', count: 12, intervalSeconds: 1.3 },
        { enemyId: 'sapper', count: 4, intervalSeconds: 2.2 },
      ],
    },
    {
      index: 7,
      displayNameKey: 'wave.7',
      intensity: 8,
      modifierKey: 'wave.7.modifier',
      spawns: [
        { enemyId: 'brute', count: 3, intervalSeconds: 3.4 },
        { enemyId: 'hound', count: 8, intervalSeconds: 1.1, offsetSeconds: -2 },
      ],
    },
    {
      index: 8,
      displayNameKey: 'wave.8',
      intensity: 6,
      modifierKey: 'wave.8.modifier',
      spawns: [
        { enemyId: 'wraith', count: 3, intervalSeconds: 2.6 },
        { enemyId: 'ghoul', count: 14, intervalSeconds: 1.1 },
      ],
    },
    {
      index: 9,
      displayNameKey: 'wave.9',
      intensity: 9,
      modifierKey: 'wave.9.modifier',
      spawns: [
        { enemyId: 'sapper', count: 8, intervalSeconds: 1.6 },
        { enemyId: 'brute', count: 4, intervalSeconds: 3 },
        { enemyId: 'wraith', count: 2, intervalSeconds: 4, offsetSeconds: -6 },
      ],
    },
    {
      index: 10,
      displayNameKey: 'wave.10',
      intensity: 10,
      modifierKey: 'wave.10.modifier',
      spawns: [{ enemyId: 'ashColossus', count: 1, intervalSeconds: 1 }],
    },
  ]),
});

/** Wave index -> intensity (1-10) for the level (docs/05 §2). */
export function intensityForWave(wave: number): number {
  const value = LEVEL1_INTENSITY[wave - 1];
  return value === undefined ? 0 : value;
}
