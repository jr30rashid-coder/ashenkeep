/**
 * Inverse iso projection: screen point -> point on the floor plane (y = 0).
 *
 * The camera is a fixed-angle isometric rig (docs/02 §13), which makes this closed-form
 * and allocation-free. It is used ONLY for the contextual build tap: a finger lands on
 * the screen, the game asks "which build socket is under that finger?", never the other
 * way around (docs/03 §5: no pointer picking, no per-mesh ray casts).
 */
import { CAMERA_BETA, orthoHalfHeightFor } from './camera.js';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FloorPoint {
  readonly x: number;
  readonly z: number;
}

/**
 * Projects a canvas-relative pixel onto the floor.
 *
 * With an orthographic camera at `beta` elevation the vertical screen axis maps to a
 * shortened depth axis by `cos(beta)`; the horizontal axis is a 45-degree diagonal, so
 * both world axes receive half of the screen X displacement.
 */
export function screenToFloor(
  point: ScreenPoint,
  target: { readonly x: number; readonly z: number },
  isMobile: boolean,
  quality: number,
): FloorPoint {
  const halfHeight = orthoHalfHeightFor(point.width / Math.max(1, point.height), isMobile, quality);
  const aspect = point.width / Math.max(1, point.height);

  // Normalised device offsets from the centre, in ortho units.
  const nx = ((point.x / Math.max(1, point.width)) * 2 - 1) * halfHeight * aspect;
  const ny = (1 - (point.y / Math.max(1, point.height)) * 2) * halfHeight;

  // Undo the isometric yaw (-45 deg) and elevation foreshortening.
  const depth = ny / Math.sin(CAMERA_BETA);
  // screen X = (x - z) / sqrt2, screen depth = (x + z) / sqrt2  -> invert:
  const x = (nx + depth) / Math.SQRT2;
  const z = (depth - nx) / Math.SQRT2;
  return { x: target.x + x, z: target.z + z };
}
