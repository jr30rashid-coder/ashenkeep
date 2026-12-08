/**
 * Enemy definitions for P2 (docs/02 §6).
 *
 * Only the two enemies the P2 command allows are shipped: Ghoul and Hound.
 * Brute / Sapper / Wraith / the boss arrive in P4/P6 by appending entries here —
 * no system in src/sim may branch on an id (docs/03 §2 rule 2).
 *
 * Numbers are copied from docs/02 §6 and must not be tuned by memory:
 *   Ghoul  HP 40 · speed 2.0 · leak 4 · gold 4
 *   Hound  HP 25 · speed 4.2 · leak 3 · gold 3
 * Global scaling lives in waveScaling below (docs/02 §6).
 */
import type { EnemyBodyMetrics, EnemyDef } from './types.js';

/**
 * Target-priority weights (docs/03 §4): Sapper > Wraith > closest to keep >
 * closest to the warden. P2 has no towers, so the tower weight is unused but the
 * table is complete so P4 enemies only add data.
 */
const BASE_PRIORITY = Object.freeze({
  sapperHeadingToTower: 4,
  wraith: 3,
  closestToKeep: 2,
  closestToWarden: 1,
});

/**
 * Geometry/hit-range metrics per enemy. Typed by the shared `EnemyBodyMetrics`
 * contract so the renderer never invents its own numbers.
 */
export const ENEMY_BODY: Readonly<Record<string, EnemyBodyMetrics>> = Object.freeze({
  ghoul: { bodyRadius: 0.42, hoverHeight: 0.62, pathOffset: 0.4, attackRange: 2, attackDamagePerSecond: 8 },
  hound: { bodyRadius: 0.38, hoverHeight: 0.45, pathOffset: 0.4, attackRange: 3, attackDamagePerSecond: 6 },
  // Brute (docs/02 §6): a big, slow wall of armour. The radius is what the swarm uses
  // to keep bodies apart, so it is deliberately ~1.5x the Ghoul.
  brute: {
    bodyRadius: 0.72,
    hoverHeight: 0.95,
    pathOffset: 0.4,
    attackRange: 2.2,
    attackDamagePerSecond: 12,
  },
});

/** docs/02 §6: hpMult(w) = 1 + 0.18·(w−1) + 0.01·(w−1)². */
export function healthMultiplierForWave(wave: number): number {
  if (!Number.isFinite(wave) || wave < 1) return 1;
  const w = wave - 1;
  return 1 + 0.18 * w + 0.01 * w * w;
}

export const ENEMY_DEFINITIONS: readonly EnemyDef[] = [
  {
    id: 'ghoul',
    displayNameKey: 'enemy.ghoul',
    maxHealth: 40,
    speed: 2.0,
    leakDamage: 4,
    goldReward: 4,
    armor: 0,
    towerDamageMultiplier: 1,
    targetPriority: BASE_PRIORITY,
    body: ENEMY_BODY['ghoul'],
  },
  {
    id: 'hound',
    displayNameKey: 'enemy.hound',
    maxHealth: 25,
    speed: 4.2,
    leakDamage: 3,
    goldReward: 3,
    armor: 0,
    towerDamageMultiplier: 1,
    targetPriority: BASE_PRIORITY,
    body: ENEMY_BODY['hound'],
  },
  {
    // docs/02 §6: 400 hp, 1.4 u/s, 15 leak damage, flat armour 8, 25 gold.
    // Wave 5 of docs/02 §7 is "Ghoul x10 + Brute x1", so the Brute is REQUIRED for P3's
    // five playable waves to be the waves the document describes.
    id: 'brute',
    displayNameKey: 'enemy.brute',
    maxHealth: 400,
    speed: 1.4,
    leakDamage: 15,
    goldReward: 25,
    armor: 8,
    towerDamageMultiplier: 1,
    targetPriority: BASE_PRIORITY,
    body: ENEMY_BODY['brute'],
  },
];
