/**
 * Save schema, checksum, backup recovery and migration (docs/04 P0 task 7).
 */
import { describe, expect, it } from 'vitest';
import {
  SaveStorage,
  MemoryStore,
  canonicalStringify,
  computeChecksum,
  createEnvelope,
  parseSave,
  serializeSave,
} from '../../src/save/storage.js';
import { createDefaultSave, SAVE_KEY, SAVE_VERSION, type SaveData } from '../../src/save/schema.js';
import { migrateSave } from '../../src/save/migrate.js';

function withProgress(mutate: (save: SaveData) => SaveData): SaveData {
  return mutate(createDefaultSave(1000));
}

describe('save serialisation', () => {
  it('is deterministic regardless of key insertion order', () => {
    const a = { b: 1, a: 2, nested: { z: 1, y: 2 } };
    const b = { nested: { y: 2, z: 1 }, a: 2, b: 1 };
    expect(canonicalStringify(a)).toBe(canonicalStringify(b));
  });

  it('round-trips through envelope + parse', () => {
    const save = createDefaultSave(42);
    const parsed = parseSave(serializeSave(save));
    expect(parsed.ok).toBe(true);
    expect(parsed.data).toEqual(save);
  });

  it('produces a stable checksum for identical data', () => {
    const save = createDefaultSave(7);
    expect(computeChecksum(save)).toBe(computeChecksum(createDefaultSave(7)));
    expect(createEnvelope(save).checksum).toBe(computeChecksum(save));
  });

  it('detects tampering', () => {
    const save = createDefaultSave(1);
    const envelope = JSON.parse(serializeSave(save)) as Record<string, unknown>;
    const data = envelope['data'] as Record<string, unknown>;
    // Tamper with the payload AFTER the checksum was computed.
    data['lifetime'] = { runsPlayed: 999999, runsWon: 0, enemiesKilled: 0, playSeconds: 0 };
    const result = parseSave(JSON.stringify(envelope));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('checksum mismatch');
  });

  it('rejects garbage, bad magic and future versions', () => {
    expect(parseSave('not json').reason).toBe('unparseable JSON');
    expect(parseSave(JSON.stringify({ magic: 'OTHER', version: 1 })).reason).toBe('bad magic');

    const future = createDefaultSave(0);
    const envelope = {
      magic: 'ASHENKEEP',
      version: SAVE_VERSION + 5,
      checksum: computeChecksum(future),
      data: future,
    };
    expect(parseSave(JSON.stringify(envelope)).reason).toBe(`future version ${SAVE_VERSION + 5}`);
  });
});

describe('save storage', () => {
  it('returns defaults when nothing is stored', () => {
    const storage = new SaveStorage(new MemoryStore());
    const result = storage.load(migrateSave);
    expect(result.status).toBe('empty');
    expect(result.data.version).toBe(SAVE_VERSION);
  });

  it('saves and loads the primary slot', () => {
    const store = new MemoryStore();
    const storage = new SaveStorage(store);
    const save = withProgress((base) => ({ ...base, lifetime: { ...base.lifetime, runsPlayed: 3 } }));
    expect(storage.save(save)).toBe(true);
    const result = storage.load(migrateSave);
    expect(result.status).toBe('ok');
    expect(result.data.lifetime.runsPlayed).toBe(3);
  });

  it('keeps the previous save as a backup of the same slot', () => {
    const store = new MemoryStore();
    const storage = new SaveStorage(store);
    storage.save(withProgress((base) => ({ ...base, lifetime: { ...base.lifetime, runsPlayed: 1 } })));
    storage.save(withProgress((base) => ({ ...base, lifetime: { ...base.lifetime, runsPlayed: 2 } })));
    expect(store.getItem(`${SAVE_KEY}.bak`)).not.toBeNull();
    // Backup still holds run #1.
    const backupParsed = parseSave(store.getItem(`${SAVE_KEY}.bak`) ?? '');
    expect(backupParsed.data?.lifetime.runsPlayed).toBe(1);
  });

  it('recovers from a corrupted primary using the backup', () => {
    const store = new MemoryStore();
    const storage = new SaveStorage(store);
    storage.save(withProgress((base) => ({ ...base, lifetime: { ...base.lifetime, runsPlayed: 4 } })));
    storage.save(withProgress((base) => ({ ...base, lifetime: { ...base.lifetime, runsPlayed: 5 } })));
    // Corrupt the stored slot but keep a plausible shape so only the checksum fails.
    const corrupted = JSON.parse(store.getItem(SAVE_KEY) ?? '{}') as Record<string, unknown>;
    corrupted['checksum'] = 'deadbeef';
    store.setItem(SAVE_KEY, JSON.stringify(corrupted));
    const result = storage.load(migrateSave);
    expect(result.status).toBe('recovered');
    expect(result.data.lifetime.runsPlayed).toBe(4);
  });

  it('clears both slots', () => {
    const store = new MemoryStore();
    const storage = new SaveStorage(store);
    storage.save(createDefaultSave(0));
    storage.clear();
    expect(store.getItem(SAVE_KEY)).toBeNull();
    expect(store.getItem(`${SAVE_KEY}.bak`)).toBeNull();
  });
});

describe('migrations', () => {
  it('normalises a partial v1 payload and fills defaults', () => {
    const migrated = migrateSave({
      magic: 'ASHENKEEP',
      version: 1,
      data: { version: 1, createdAt: 5, updatedAt: 9, settings: { locale: 'en', quality: 9 } },
    });
    expect(migrated).not.toBeNull();
    expect(migrated?.settings.locale).toBe('en');
    expect(migrated?.settings.quality).toBe(2); // invalid tier falls back to default
    expect(migrated?.settings.soundVolume).toBeCloseTo(0.8, 5);
    expect(migrated?.lifetime.runsPlayed).toBe(0);
  });

  it('clamps volumes into 0..1', () => {
    const migrated = migrateSave({ version: 1, settings: { soundVolume: 8, musicVolume: -3 } });
    expect(migrated?.settings.soundVolume).toBe(1);
    expect(migrated?.settings.musicVolume).toBe(0);
  });

  it('refuses payloads from a future version', () => {
    expect(migrateSave({ version: SAVE_VERSION + 1, data: {} })).toBeNull();
    expect(migrateSave('nope')).toBeNull();
  });

  it('migrates on load and rewrites the slot', () => {
    const store = new MemoryStore();
    const storage = new SaveStorage(store);
    // A v3.0-era payload: envelope without checksum, bare settings.
    store.setItem(
      SAVE_KEY,
      JSON.stringify({ magic: 'ASHENKEEP', version: 0, data: { version: 0, settings: {} } }),
    );
    const result = storage.load(migrateSave);
    expect(result.status).toBe('migrated');
    expect(result.data.version).toBe(SAVE_VERSION);
    const rewritten = parseSave(store.getItem(SAVE_KEY) ?? '');
    expect(rewritten.ok).toBe(true);
  });
});
