/**
 * Pure movement math shared by the keyboard and the virtual stick.
 *
 * The isometric camera sits at alpha = -PI/4, so a raw screen-up input must be
 * rotated by -45° to move the warden toward the top of the *screen* (docs/02 §1,
 * the mandatory "screen up = stick up" check).
 *
 * Kept free of DOM so it can be unit tested headlessly.
 */
export interface Axis2 {
  readonly x: number;
  readonly z: number;
}

/** Camera yaw used to rotate screen input into world space. */
export const CAMERA_YAW = -Math.PI / 4;

/**
 * Rotates a normalized screen-space axis (x right, y up) into world XZ.
 *
 * Derivation for a camera placed at angle `alpha` looking at the origin:
 *   view direction d = (-cos a, -sin a)  -> this is "up" on screen
 *   right vector     = (-sin a,  cos a)
 * so world = x * right + y * d.
 *
 * With alpha = -PI/4 (the locked isometric camera) screen-up maps to
 * (-0.707, +0.707): the warden walks away from the viewer up the screen.
 */
export function screenToWorld(x: number, y: number, angle = CAMERA_YAW): Axis2 {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const wx = -x * sin - y * cos;
  const wz = x * cos - y * sin;
  return { x: wx, z: wz };
}

/** Normalizes a stick vector, applying a radial dead zone and a smooth ramp. */
export function applyStickResponse(x: number, y: number, deadZone = 0.16): Axis2 {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadZone) return { x: 0, z: 0 };
  const clamped = Math.min(1, magnitude);
  const scaled = (clamped - deadZone) / (1 - deadZone);
  const length = magnitude === 0 ? 1 : magnitude;
  return { x: (x / length) * scaled, z: (y / length) * scaled };
}

/** Combines keyboard and stick inputs without exceeding unit length. */
export function combineAxes(...axes: Axis2[]): Axis2 {
  let x = 0;
  let z = 0;
  for (const axis of axes) {
    x += axis.x;
    z += axis.z;
  }
  const length = Math.hypot(x, z);
  if (length > 1) {
    x /= length;
    z /= length;
  }
  return { x, z };
}

/** Facing angle from a world direction; 0 means +Z. */
export function facingFromAxis(axis: Axis2): number {
  return Math.atan2(axis.x, axis.z);
}

export const KEY_TO_SCREEN: Readonly<Record<string, Axis2>> = Object.freeze({
  KeyW: { x: 0, z: 1 },
  ArrowUp: { x: 0, z: 1 },
  KeyS: { x: 0, z: -1 },
  ArrowDown: { x: 0, z: -1 },
  KeyA: { x: -1, z: 0 },
  ArrowLeft: { x: -1, z: 0 },
  KeyD: { x: 1, z: 0 },
  ArrowRight: { x: 1, z: 0 },
});
