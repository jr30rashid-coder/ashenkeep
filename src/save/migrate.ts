/**
 * Save migrations (docs/03 §6).
 *
 * v1 is the first schema, so the only job today is to normalise a v1 payload
 * (fill in missing optional fields) and reject anything from the future. When v2
 * lands, add a `MIGRATIONS[1]` step; the chain below applies them in order.
 */
import { DEFAULT_SETTINGS, SAVE_VERSION, isLocale, isQualityLevel, type SaveData } from './schema.js';

type RawSave = Record<string, unknown>;

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Upgrades v0/unknown payloads to the v1 shape without discarding known fields. */
function normaliseToV1(raw: RawSave): SaveData {
  const settingsRaw = (raw['settings'] ?? {}) as RawSave;
  const lifetimeRaw = (raw['lifetime'] ?? {}) as RawSave;
  const now = numberOr(raw['updatedAt'], 0);

  return {
    version: SAVE_VERSION,
    createdAt: numberOr(raw['createdAt'], now),
    updatedAt: now,
    settings: {
      locale: isLocale(settingsRaw['locale']) ? settingsRaw['locale'] : DEFAULT_SETTINGS.locale,
      quality: isQualityLevel(settingsRaw['quality']) ? settingsRaw['quality'] : DEFAULT_SETTINGS.quality,
      reduceMotion:
        typeof settingsRaw['reduceMotion'] === 'boolean'
          ? settingsRaw['reduceMotion']
          : DEFAULT_SETTINGS.reduceMotion,
      largerText:
        typeof settingsRaw['largerText'] === 'boolean'
          ? settingsRaw['largerText']
          : DEFAULT_SETTINGS.largerText,
      soundVolume: clamp01(settingsRaw['soundVolume'], DEFAULT_SETTINGS.soundVolume),
      musicVolume: clamp01(settingsRaw['musicVolume'], DEFAULT_SETTINGS.musicVolume),
    },
    lifetime: {
      runsPlayed: numberOr(lifetimeRaw['runsPlayed'], 0),
      runsWon: numberOr(lifetimeRaw['runsWon'], 0),
      enemiesKilled: numberOr(lifetimeRaw['enemiesKilled'], 0),
      playSeconds: numberOr(lifetimeRaw['playSeconds'], 0),
    },
  };
}

/** Migration table: source version -> upgrade function. */
const MIGRATIONS: Readonly<Record<number, (raw: RawSave) => RawSave>> = Object.freeze({
  // 1: (raw) => ({ ...raw, version: 2, newField: default })  // future v2 example
});

/**
 * Accepts an unknown parsed payload and returns a valid v1 SaveData, or null when
 * the payload is unusable (future version, wrong shape).
 */
export function migrateSave(input: unknown): SaveData | null {
  if (typeof input !== 'object' || input === null) return null;

  const candidate = input as RawSave;
  // Accept both an envelope ({ magic, data }) and a bare payload.
  const payload = (candidate['data'] ?? candidate) as RawSave;
  const versionRaw = payload['version'] ?? candidate['version'] ?? 0;
  let version = typeof versionRaw === 'number' && Number.isFinite(versionRaw) ? versionRaw : 0;

  if (version > SAVE_VERSION) return null;

  let working: RawSave = payload;
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) break;
    working = step(working);
    version = numberOr(working['version'], version + 1);
  }

  return normaliseToV1(working);
}
