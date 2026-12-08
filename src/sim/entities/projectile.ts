/**
 * Projectile entity (docs/02 §5, docs/04 P3 task 2).
 *
 * Two behaviours share one struct, chosen by DATA (`lobbed`), never by id:
 *  - Ballista bolt: travels straight to the target's current position, hits the first
 *    enemy it reaches (single target, 30 damage, fast).
 *  - Ember Mortar shell: lobbed, PREDICTS where the target will be after the flight
 *    time, and explodes for area damage in a 2.5u radius.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
export interface Projectile {
  active: boolean;
  id: number;
  /** Owning tower id (for the recoil + the debug overlay). */
  ownerId: number;
  /** Enemy this shell is aimed at; 0 for a shell that already lost its target. */
  targetId: number;
  /** Current position (interpolated every step from `start` to the impact point). */
  x: number;
  y: number;
  z: number;
  /** Launch position, kept so the interpolation never accumulates float drift. */
  startX: number;
  startY: number;
  startZ: number;
  /** Landing/impact position, fixed at launch so a lobbed shell always lands. */
  targetX: number;
  targetZ: number;
  /** Unit direction for a straight bolt. */
  dirX: number;
  dirZ: number;
  /** Remaining flight time in seconds. */
  timeLeft: number;
  /** Total flight time, so presentation can interpolate the arc. */
  totalTime: number;
  damage: number;
  splashRadius: number;
  lobbed: boolean;
  /** Damage school, used for the elemental interactions of docs/05 §3.3. */
  school: 'physical' | 'ember' | 'bolt' | 'blade';
  /** Height of the arc apex for a lobbed shell (presentation reads it). */
  arcHeight: number;
}

export function createProjectile(): Projectile {
  return {
    active: false,
    id: 0,
    ownerId: 0,
    targetId: 0,
    x: 0,
    y: 0,
    z: 0,
    startX: 0,
    startY: 0,
    startZ: 0,
    targetX: 0,
    targetZ: 0,
    dirX: 0,
    dirZ: 1,
    timeLeft: 0,
    totalTime: 0,
    damage: 0,
    splashRadius: 0,
    lobbed: false,
    school: 'physical',
    arcHeight: 0,
  };
}
