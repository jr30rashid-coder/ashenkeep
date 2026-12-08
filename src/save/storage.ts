/**
 * Save storage with checksum + rolling backup (docs/03 §6).
 *
 * Write path:  new save -> .bak (previous) -> main slot
 * Read path:   main slot (checksum ok) -> .bak (checksum ok) -> defaults
 *
 * The checksum is FNV-1a over a canonical (key-sorted) serialisation, so a
 * hand-edited or truncated payload is detected instead of crashing the game.
 */
import { fnv1aHex } from '../core/math.js';
import {
  SAVE_KEY,
  SAVE_MAGIC,
  SAVE_VERSION,
  createDefaultSave,
  type SaveData,
  type SaveEnvelope,
} from './schema.js';

const BACKUP_SUFFIX = '.bak';

export type LoadStatus = 'ok' | 'recovered' | 'empty' | 'corrupt' | 'migrated';

export interface LoadResult {
  readonly status: LoadStatus;
  readonly data: SaveData;
  /** Human-readable detail for the debug overlay and the report. */
  readonly detail?: string;
}

/** Deterministic JSON: object keys are sorted recursively. */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalStringify(item)}`).join(',')}}`;
}

export function computeChecksum(data: SaveData): string {
  return fnv1aHex(canonicalStringify(data));
}

export function createEnvelope(data: SaveData): SaveEnvelope {
  return {
    magic: SAVE_MAGIC,
    version: SAVE_VERSION,
    checksum: computeChecksum(data),
    data,
  };
}

export function serializeSave(data: SaveData): string {
  return canonicalStringify(createEnvelope(data));
}

export interface ParseResult {
  readonly ok: boolean;
  readonly data?: SaveData;
  readonly reason?: string;
}

/** Validates magic, version, checksum and the minimum shape of the payload. */
export function parseSave(raw: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'unparseable JSON' };
  }
  if (typeof parsed !== 'object' || parsed === null) return { ok: false, reason: 'not an object' };

  const envelope = parsed as Partial<SaveEnvelope>;
  if (envelope.magic !== SAVE_MAGIC) return { ok: false, reason: 'bad magic' };
  if (typeof envelope.version !== 'number') return { ok: false, reason: 'missing version' };
  if (envelope.version > SAVE_VERSION) return { ok: false, reason: `future version ${envelope.version}` };

  const data = envelope.data;
  if (typeof data !== 'object' || data === null) return { ok: false, reason: 'missing data' };
  if (typeof data.createdAt !== 'number' || typeof data.updatedAt !== 'number') {
    return { ok: false, reason: 'bad timestamps' };
  }
  if (typeof data.settings !== 'object' || data.settings === null) {
    return { ok: false, reason: 'missing settings' };
  }
  if (typeof envelope.checksum !== 'string' || envelope.checksum !== computeChecksum(data)) {
    return { ok: false, reason: 'checksum mismatch' };
  }
  return { ok: true, data };
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory store; used by tests and as a fallback when localStorage is blocked. */
export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  get snapshot(): ReadonlyMap<string, string> {
    return this.map;
  }
}

/**
 * Browser localStorage wrapper. Access is wrapped in try/catch because Safari
 * private mode throws on write and some embeds disable storage entirely.
 */
export class LocalStorageStore implements KeyValueStore {
  private readonly fallback = new MemoryStore();

  getItem(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(key) ?? this.fallback.getItem(key);
    } catch {
      return this.fallback.getItem(key);
    }
  }

  setItem(key: string, value: string): void {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      this.fallback.setItem(key, value);
    }
  }

  removeItem(key: string): void {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      this.fallback.removeItem(key);
    }
  }
}

export class SaveStorage {
  private readonly store: KeyValueStore;
  private readonly key: string;

  constructor(store: KeyValueStore, key = SAVE_KEY) {
    this.store = store;
    this.key = key;
  }

  save(data: SaveData): boolean {
    const previous = this.store.getItem(this.key);
    if (previous !== null) this.store.setItem(this.key + BACKUP_SUFFIX, previous);
    try {
      this.store.setItem(this.key, serializeSave(data));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Loads the newest valid save. `migrate` is injected by migrate.ts so the storage
   * layer does not import migration logic in the other direction.
   */
  load(migrate?: (raw: unknown) => SaveData | null): LoadResult {
    const primary = this.store.getItem(this.key);
    if (primary !== null) {
      const parsed = parseSave(primary);
      if (parsed.ok && parsed.data) return { status: 'ok', data: parsed.data };
      // Version mismatch is a migration concern, not corruption.
      if (parsed.reason?.startsWith('future version')) {
        return { status: 'corrupt', data: createDefaultSave(), detail: parsed.reason };
      }
      if (
        parsed.reason === 'checksum mismatch' ||
        parsed.reason === 'bad magic' ||
        parsed.reason === 'unparseable JSON'
      ) {
        const recovered = this.tryBackup();
        if (recovered) return recovered;
      }
      const migrated = this.tryMigrate(primary, migrate);
      if (migrated) return migrated;
    }

    const backup = this.tryBackup();
    if (backup) return backup;
    return { status: 'empty', data: createDefaultSave() };
  }

  private tryMigrate(raw: string, migrate?: (raw: unknown) => SaveData | null): LoadResult | null {
    if (!migrate) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    const migrated = migrate(parsed);
    if (!migrated) return null;
    this.save(migrated);
    return { status: 'migrated', data: migrated, detail: `upgraded to v${migrated.version}` };
  }

  private tryBackup(): LoadResult | null {
    const raw = this.store.getItem(this.key + BACKUP_SUFFIX);
    if (raw === null) return null;
    const parsed = parseSave(raw);
    if (parsed.ok && parsed.data) return { status: 'recovered', data: parsed.data };
    return null;
  }

  clear(): void {
    this.store.removeItem(this.key);
    this.store.removeItem(this.key + BACKUP_SUFFIX);
  }

  get storageKey(): string {
    return this.key;
  }
}
