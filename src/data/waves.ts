/**
 * Wave table for the P2 combat slice (docs/02 §7).
 *
 * P2 has no waves/towers/economy in the HUD sense — it ships the *combat loop* with
 * a continuous stream so the fight can be felt for a minute. The first four waves
 * are transcribed verbatim from docs/02 §7 so P3 can switch the same data on:
 *
 *   1  Ghoul ×6                    —
 *   2  Ghoul ×8                    —
 *   3  Ghoul ×8 + Hound ×4         speed: hounds first
 *   4  Hound ×10                   swarm
 *
 * Waves 5-10 land in P3/P4; this file is the single place they will be added.
 */
import type { Vec2 } from './arena.js';

export interface WaveSpawn {
  readonly enemyId: string;
  /** How many of this enemy the wave contains. */
  readonly count: number;
  /** Seconds between two spawns of this enemy. */
  readonly intervalSeconds: number;
  /**
   * Extra head start in seconds. A NEGATIVE value spawns this group earlier, which
   * is how "hounds first" is expressed for wave 3 without special-casing an id.
   */
  readonly offsetSeconds?: number;
}

export interface WaveDef {
  readonly index: number;
  readonly displayNameKey: string;
  readonly spawns: readonly WaveSpawn[];
  /** Declared modifier (docs/02 §7): shown to the player before the wave starts. */
  readonly modifierKey?: string;
}

export const WAVES: readonly WaveDef[] = [
  {
    index: 1,
    displayNameKey: 'wave.1',
    spawns: [{ enemyId: 'ghoul', count: 6, intervalSeconds: 1.6 }],
  },
  {
    index: 2,
    displayNameKey: 'wave.2',
    spawns: [{ enemyId: 'ghoul', count: 8, intervalSeconds: 1.6 }],
  },
  {
    index: 3,
    displayNameKey: 'wave.3',
    modifierKey: 'wave.3.modifier',
    spawns: [
      { enemyId: 'ghoul', count: 8, intervalSeconds: 1.6 },
      { enemyId: 'hound', count: 4, intervalSeconds: 1.2, offsetSeconds: -3.2 },
    ],
  },
  {
    index: 4,
    displayNameKey: 'wave.4',
    modifierKey: 'wave.4.modifier',
    spawns: [{ enemyId: 'hound', count: 10, intervalSeconds: 0.9 }],
  },
];

export const FIRST_WAVE_DELAY_SECONDS = 8;

/**
 * P2 uses a continuous combat stream: waves 1..4 loop with a short breather so the
 * player can feel the loop without P3's economy. The wave index still advances, so
 * HP scaling (docs/02 §6) keeps biting.
 */
export const P2_WAVE_LOOP = true as const;
export const P2_PREP_SECONDS = 20;
/** Where enemies come from and where they are heading (docs/02 §6 path). */
export const SPAWN_POINT: Vec2 = { x: 0, z: -19 };
export const KEEP_ENTRY: Vec2 = { x: 0, z: 15.5 };
