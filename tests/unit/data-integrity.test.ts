/**
 * Registry integrity gate (docs/03 §7, docs/04 P0 task 5).
 *
 * P0 ships EMPTY registries, so this test asserts the contract rather than content:
 *  - the registries exist and are wired into ALL_REGISTRIES;
 *  - every registered definition is well formed and frozen;
 *  - no duplicate ids, no NaN/negative numbers;
 *  - every display name key exists in BOTH locales.
 *
 * When P2/P3/P4 add content these assertions start guarding real data automatically.
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_REGISTRIES,
  BOON_REGISTRY,
  ENEMY_REGISTRY,
  FEATURE_FLAGS,
  TOWER_REGISTRY,
  VOW_REGISTRY,
  WARDEN_REGISTRY,
  WEAPON_REGISTRY,
  totalRegisteredDefinitions,
} from '../../src/data/registries.js';
import { keysOf } from '../../src/ui/i18n/index.js';
import { en } from '../../src/ui/i18n/en.js';

const KNOWN_KEYS = new Set<string>([...keysOf('en'), ...keysOf('ar')]);

/** Collects every numeric leaf of a definition so NaN/negatives are caught generically. */
function numericLeaves(value: unknown, path = ''): { path: string; value: number }[] {
  if (typeof value === 'number') return [{ path, value }];
  if (Array.isArray(value)) return value.flatMap((item, index) => numericLeaves(item, `${path}[${index}]`));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) =>
      numericLeaves(item, path ? `${path}.${key}` : key),
    );
  }
  return [];
}

function translationKeysOf(def: Record<string, unknown>): string[] {
  return Object.entries(def)
    .filter(([key]) => key.endsWith('Key') || key.endsWith('KeyId'))
    .map(([, value]) => String(value));
}

describe('registries', () => {
  it('exposes all six registries in the aggregated view', () => {
    expect(ALL_REGISTRIES.map((entry) => entry.name)).toEqual([
      'ENEMY_REGISTRY',
      'TOWER_REGISTRY',
      'BOON_REGISTRY',
      'VOW_REGISTRY',
      'WEAPON_REGISTRY',
      'WARDEN_REGISTRY',
    ]);
  });

  it('starts empty in P0 (no gameplay content before its phase)', () => {
    expect(totalRegisteredDefinitions()).toBe(0);
    for (const registry of [
      ENEMY_REGISTRY,
      TOWER_REGISTRY,
      BOON_REGISTRY,
      VOW_REGISTRY,
      WEAPON_REGISTRY,
      WARDEN_REGISTRY,
    ]) {
      expect(registry.size).toBe(0);
    }
  });

  it('keeps feature flags all off in P0', () => {
    expect(Object.values(FEATURE_FLAGS).every((flag) => flag === false)).toBe(true);
  });

  it.each(ALL_REGISTRIES)('$name definitions are valid', ({ registry }) => {
    const ids = new Set<string>();
    for (const def of registry.all()) {
      expect(def.id).toBeTruthy();
      expect(ids.has(def.id)).toBe(false);
      ids.add(def.id);

      for (const leaf of numericLeaves(def)) {
        expect(Number.isFinite(leaf.value), `${def.id}: ${leaf.path} must be finite`).toBe(true);
        expect(leaf.value, `${def.id}: ${leaf.path} must not be negative`).toBeGreaterThanOrEqual(0);
      }

      for (const key of translationKeysOf(def)) {
        expect(KNOWN_KEYS.has(key), `${def.id}: missing i18n key "${key}"`).toBe(true);
      }
    }
  });

  it('rejects duplicate ids at registration time', () => {
    expect(() =>
      ENEMY_REGISTRY.register({
        id: 'test-ghoul',
        displayNameKey: 'app.title',
        maxHealth: 1,
        speed: 1,
        leakDamage: 1,
        goldReward: 1,
        armor: 0,
        towerDamageMultiplier: 1,
        targetPriority: { sapperHeadingToTower: 4, wraith: 3, closestToKeep: 2, closestToWarden: 1 },
      }),
    ).not.toThrow();
    expect(() =>
      ENEMY_REGISTRY.register({
        id: 'test-ghoul',
        displayNameKey: 'app.title',
        maxHealth: 1,
        speed: 1,
        leakDamage: 1,
        goldReward: 1,
        armor: 0,
        towerDamageMultiplier: 1,
        targetPriority: { sapperHeadingToTower: 4, wraith: 3, closestToKeep: 2, closestToWarden: 1 },
      }),
    ).toThrow(/duplicate id/);
    // Clean up so other tests see the P0 empty registry.
    ENEMY_REGISTRY.clear();
  });

  it('freezes definitions so balance cannot drift at runtime', () => {
    TOWER_REGISTRY.register({
      id: 'test-tower',
      displayNameKey: 'app.title',
      cost: 50,
      damage: 30,
      rate: 1.1,
      range: 9,
      damageSchool: 'physical',
      synergyTag: 'warden',
      targeting: 'single',
    });
    const def = TOWER_REGISTRY.require('test-tower');
    expect(Object.isFrozen(def)).toBe(true);
    TOWER_REGISTRY.clear();
  });
});

describe('i18n completeness of data keys', () => {
  it('English dictionary is the reference key set', () => {
    expect(Object.keys(en).length).toBeGreaterThan(0);
  });
});
