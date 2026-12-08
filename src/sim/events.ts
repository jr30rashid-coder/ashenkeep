/**
 * Typed simulation events (docs/04 P2 task 1: "أحداث مكتوبة").
 *
 * The simulation publishes facts; the presentation layer subscribes. Nothing in
 * src/sim imports a listener, and nothing is emitted per frame that a consumer
 * could have polled instead (only discrete gameplay facts).
 *
 * Payloads are plain numbers so they can be logged for deterministic replay.
 */
export interface SimEvents extends Record<string, unknown> {
  /** The player-facing hit landed on an enemy. */
  'enemy:hit': {
    readonly enemyId: number;
    readonly enemyType: string;
    readonly damage: number;
    readonly x: number;
    readonly z: number;
    /** True for the killing blow. */
    readonly killing: boolean;
  };
  'enemy:died': {
    readonly enemyId: number;
    readonly enemyType: string;
    readonly x: number;
    readonly z: number;
    readonly gold: number;
  };
  'enemy:leaked': {
    readonly enemyId: number;
    readonly enemyType: string;
    readonly leakDamage: number;
    readonly keepHealth: number;
  };
  'enemy:spawned': {
    readonly enemyId: number;
    readonly enemyType: string;
    readonly wave: number;
  };
  'warden:hit': {
    readonly damage: number;
    /** Facing the blow came from, so the recoil can lean away from it. */
    readonly fromFacing: number;
    readonly health: number;
  };
  'warden:dashed': { readonly x: number; readonly z: number };
  'warden:downed': { readonly reviveInSeconds: number };
  'warden:revived': { readonly x: number; readonly z: number };
  'warden:swing': { readonly facing: number; readonly hits: number };
  'ultimate:charged': { readonly kills: number };
  'wave:started': { readonly wave: number; readonly intensity: number };
  'wave:cleared': {
    readonly wave: number;
    readonly gold: number;
    /** Ground gold collected by the sweep (0 in P3). */
    readonly swept: number;
    readonly earned: number;
  };
  'wave:rushed': { readonly gold: number };
  'speed:changed': { readonly enabled: boolean };
  'match:ended': {
    readonly result: 'victory' | 'defeat';
    readonly wave: number;
    readonly kills: number;
    readonly gold: number;
  };
  'tower:built': {
    readonly towerId: number;
    readonly defId: string;
    readonly siteId: string;
    readonly x: number;
    readonly z: number;
  };
  'tower:fired': {
    readonly towerId: number;
    readonly defId: string;
    readonly siteId: string;
    readonly x: number;
    readonly z: number;
    readonly targetX: number;
    readonly targetZ: number;
    readonly lobbed: boolean;
  };
  'tower:sold': { readonly towerId: number; readonly siteId: string; readonly refund: number };
  /** Ember Mortar ground scorch (docs/02 §17): 3s decal at the blast point. */
  'scorch:mark': {
    readonly x: number;
    readonly z: number;
    readonly radius: number;
    readonly seconds: number;
  };
  'build:refused': {
    readonly siteId: string;
    readonly reason: 'not-enough-gold' | 'out-of-range' | 'unknown-tower';
    readonly missing: number;
  };
  'keep:damaged': { readonly health: number; readonly maxHealth: number };
  'keep:destroyed': { readonly wave: number };
}

/** Presentation-only effects the sim asks for (hit-stop, shake, slow-mo). */
export interface SimFeelEvents extends Record<string, unknown> {
  'feel:hitStop': { readonly seconds: number };
  'feel:shake': { readonly strength: number; readonly seconds: number };
  'feel:slowMotion': { readonly scale: number; readonly seconds: number };
}
