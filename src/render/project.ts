/**
 * World -> screen projection for the contextual build tap.
 *
 * Uses Babylon's own `Vector3.Project` against the live camera, so the tap targets are
 * ALWAYS where the rings are drawn, even if the camera angle, ortho height or device
 * aspect changes. The inverse (screen -> floor) lives in screen-to-floor.ts and is only
 * used for the "which ring did I tap" proximity test, not for gameplay decisions.
 */
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';

const SCRATCH = new Vector3();
const PROJECTED = new Vector3();

export interface ScreenProjection {
  /** Canvas-relative pixels. */
  readonly x: number;
  readonly y: number;
  /** False when the point is behind the camera (never happens in the iso rig). */
  readonly visible: boolean;
}

export function projectFloorToScreen(
  scene: Scene,
  worldX: number,
  worldZ: number,
  width: number,
  height: number,
): ScreenProjection | null {
  const camera = scene.activeCamera;
  if (!camera) return null;
  const engine = scene.getEngine();
  if (!engine) return null;

  // Babylon's Project writes into the vector it is given (or returns a new one),
  // depending on the overload: the 4-argument form fills `result`.
  const viewport = camera.viewport.toGlobal(width, height);
  SCRATCH.set(worldX, 0, worldZ);
  Vector3.ProjectToRef(SCRATCH, Matrix.IdentityReadOnly, scene.getTransformMatrix(), viewport, PROJECTED);
  return { x: PROJECTED.x, y: PROJECTED.y, visible: PROJECTED.z >= 0 && PROJECTED.z <= 1 };
}
