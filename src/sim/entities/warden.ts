/**
 * Warden entity state (docs/02 §3).
 *
 * The warden is a single instance (no pool): one mutable struct with the combat
 * timers the systems need. Movement is applied by the systems, presentation only
 * reads the result.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import { DASH, ULTIMATE_KILLS_TO_CHARGE, WARDEN } from '../../data/warden.js';

export interface Warden {
  x: number;
  z: number;
  /** Facing in radians (0 = +Z). */
  facing: number;
  health: number;
  maxHealth: number;
  /** Normalized locomotion 0..1 for animation blending. */
  speed: number;
  /** Seconds until the next automatic attack is allowed. */
  attackCooldown: number;
  /** Seconds of the current swing animation (the hit is applied at its start). */
  swingTimer: number;
  /** Seconds of dash movement left. */
  dashTimer: number;
  /** Seconds of dash cooldown left. */
  dashCooldown: number;
  /** Seconds of invulnerability left (dash + post-revive). */
  invulnerableTimer: number;
  /** Seconds dead / until revive. */
  downTimer: number;
  /** True while health is 0 and the keep is rekindling the warden. */
  down: boolean;
  /** Ultimate progress 0..1 (docs/02 §3: ~25 kills). */
  ultimateCharge: number;
  /** Enemies killed this run — the P2 stand-in for the ultimate meter. */
  kills: number;
  /** Direction the last hit came from; presentation uses it for the recoil lean. */
  lastHitFacing: number;
}

export function createWarden(x: number, z: number): Warden {
  return {
    x,
    z,
    facing: 0,
    health: WARDEN.maxHealth,
    maxHealth: WARDEN.maxHealth,
    speed: 0,
    // Slight first delay so the very first frame cannot attack before the arena fades in.
    attackCooldown: 0.2,
    swingTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    invulnerableTimer: 0,
    downTimer: 0,
    down: false,
    ultimateCharge: 0,
    kills: 0,
    lastHitFacing: 0,
  };
}

/** Adds ultimate charge for kills; returns true when the meter just completed. */
export function addUltimateCharge(warden: Warden, kills: number): boolean {
  if (kills <= 0) return false;
  const wasFull = warden.ultimateCharge >= 1;
  warden.ultimateCharge = Math.min(1, warden.ultimateCharge + kills / ULTIMATE_KILLS_TO_CHARGE);
  return !wasFull && warden.ultimateCharge >= 1;
}

export function isDashing(warden: Warden): boolean {
  return warden.dashTimer > 0;
}

export function canDash(warden: Warden): boolean {
  return !warden.down && warden.dashCooldown <= 0 && warden.dashTimer <= 0;
}

export function startDash(warden: Warden): void {
  warden.dashTimer = DASH.durationSeconds;
  warden.dashCooldown = DASH.cooldownSeconds;
  warden.invulnerableTimer = Math.max(warden.invulnerableTimer, DASH.invulnerableSeconds);
}
