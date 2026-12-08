/**
 * Warden + weapon definitions (docs/02 §3, docs/02 §17 WeaponDef, docs/03 §9).
 *
 * The blade is data, not code: a future hammer or spear is another WeaponDef entry
 * plus one registry line, with no change to src/sim/systems.
 *
 * Numbers from docs/02 §3:
 *   health 120 · speed 5.5 u/s · revive 6 s at the keep
 *   blade: 100° arc, 2.2u radius, 14 damage, 2.2 hits/s
 *   dash: 4u, 0.25s invulnerable, 4s cooldown
 * Ultimate charge: docs/02 §3 "يكتمل عند ≈ 25 قتلة عادية" (25 kills).
 */
import type { WardenDef, WeaponDef } from './types.js';

export const BLADE: WeaponDef = {
  id: 'blade',
  displayNameKey: 'weapon.blade',
  arcDegrees: 100,
  range: 2.2,
  damage: 14,
  attacksPerSecond: 2.2,
  damageSchool: 'blade',
  synergyTag: 'warden',
};

export const WARDEN: WardenDef = {
  id: 'lastWarden',
  displayNameKey: 'warden.lastWarden',
  maxHealth: 120,
  moveSpeed: 5.5,
  reviveDelaySeconds: 6,
  defaultWeaponId: BLADE.id,
};

export interface DashDef {
  readonly distance: number;
  readonly invulnerableSeconds: number;
  readonly cooldownSeconds: number;
  /** Travel time is derived from distance/speed; kept here so the sim has no magic number. */
  readonly durationSeconds: number;
}

export const DASH: DashDef = Object.freeze({
  distance: 4,
  invulnerableSeconds: 0.25,
  cooldownSeconds: 4,
  durationSeconds: 0.18,
});

/** docs/02 §3: Rekindle (build / sell / repair) works within 3u of the site. */
export const INTERACT_REACH = 3;

/** docs/02 §3: ultimate completes at roughly 25 normal kills. */
export const ULTIMATE_KILLS_TO_CHARGE = 25;

/**
 * Combat feel timings (docs/02 §13). Kept next to the combat data so the sim and
 * the presentation layer read the same values.
 */
export const COMBAT_FEEL = Object.freeze({
  /** Hit-stop on a heavy hit; minimum 150ms between two hit-stops. */
  hitStopSeconds: 0.04,
  hitStopMinIntervalSeconds: 0.15,
  /** Slow motion after an elite kill or the ultimate. */
  eliteSlowScale: 0.3,
  eliteSlowSeconds: 0.6,
  /** End-of-wave slowdown: 0.4x for 0.35s on the last enemy (docs/02 §13, v3.2). */
  waveEndSlowScale: 0.4,
  waveEndSlowSeconds: 0.35,
  /** Knockback impulse applied by a normal blade hit (world units). */
  hitKnockback: 0.3,
  /** Camera shake strengths. */
  hitShake: 0.15,
  hitShakeSeconds: 0.16,
});

/** Danger threshold: below 30% keep health the vignette pulses (docs/02 §13). */
export const KEEP_DANGER_RATIO = 0.3;
