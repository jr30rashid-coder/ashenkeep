/**
 * Registers the P2 content into the registries (docs/03 §2 rule 2).
 *
 * Every phase adds data here instead of branching inside src/sim/systems. The
 * registries are frozen definitions, validated by tests/unit/data-integrity.test.ts.
 *
 * Registration is idempotent so hot-reload and tests can call it repeatedly.
 */
import { ENEMY_REGISTRY, TOWER_REGISTRY, WARDEN_REGISTRY, WEAPON_REGISTRY } from './registries.js';
import { ENEMY_DEFINITIONS } from './enemies.js';
import { TOWER_DEFINITIONS } from './towers.js';
import { BLADE, WARDEN } from './warden.js';

export function registerPhaseContent(): void {
  if (!WEAPON_REGISTRY.has(BLADE.id)) WEAPON_REGISTRY.register(BLADE);
  if (!WARDEN_REGISTRY.has(WARDEN.id)) WARDEN_REGISTRY.register(WARDEN);
  for (const enemy of ENEMY_DEFINITIONS) {
    if (!ENEMY_REGISTRY.has(enemy.id)) ENEMY_REGISTRY.register(enemy);
  }
  for (const tower of TOWER_DEFINITIONS) {
    if (!TOWER_REGISTRY.has(tower.id)) TOWER_REGISTRY.register(tower);
  }
}
