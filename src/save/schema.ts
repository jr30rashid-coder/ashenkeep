/**
 * Save schema v1 (docs/01 §1, docs/03 §6).
 *
 * Rules:
 *  - every save carries `version` so migrate.ts can upgrade it;
 *  - the payload is serialised with sorted keys and a FNV-1a checksum;
 *  - additions are optional fields, never renames, so old saves keep loading.
 *
 * P0 stores only settings and lifetime counters: no gameplay progress exists yet.
 */
export const SAVE_VERSION = 1 as const;
export const SAVE_KEY = 'ashenkeep.save.v1';
export const SAVE_MAGIC = 'ASHENKEEP';

export type Locale = 'ar' | 'en';
export type QualityLevel = 0 | 1 | 2 | 3;

export interface SaveSettings {
  readonly locale: Locale;
  readonly quality: QualityLevel;
  readonly reduceMotion: boolean;
  readonly largerText: boolean;
  readonly soundVolume: number;
  readonly musicVolume: number;
}

export interface SaveData {
  readonly version: typeof SAVE_VERSION;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly settings: SaveSettings;
  /** Lifetime counters; always present so the UI never branches on undefined. */
  readonly lifetime: {
    readonly runsPlayed: number;
    readonly runsWon: number;
    readonly enemiesKilled: number;
    readonly playSeconds: number;
  };
}

export const DEFAULT_SETTINGS: SaveSettings = Object.freeze({
  locale: 'ar',
  quality: 2,
  reduceMotion: false,
  largerText: false,
  soundVolume: 0.8,
  musicVolume: 0.5,
});

/** Envelope written to storage: checksum + payload. */
export interface SaveEnvelope {
  readonly magic: typeof SAVE_MAGIC;
  readonly version: number;
  readonly checksum: string;
  readonly data: SaveData;
}

export function createDefaultSave(now = 0): SaveData {
  return {
    version: SAVE_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS },
    lifetime: { runsPlayed: 0, runsWon: 0, enemiesKilled: 0, playSeconds: 0 },
  };
}

export function isQualityLevel(value: unknown): value is QualityLevel {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export function isLocale(value: unknown): value is Locale {
  return value === 'ar' || value === 'en';
}
