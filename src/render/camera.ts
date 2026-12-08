/**
 * Locked isometric orthographic camera (docs/02 §1).
 *
 * alpha = -PI/4, beta = 0.9553 rad (35.26° elevation) — a true isometric look.
 * The player never rotates, tilts or zooms: all inputs are cleared.
 *
 * Two behaviours are implemented here because they are pure math and worth testing
 * headlessly (no Babylon value import needed for the helpers):
 *  - smooth follow with a dead zone and arena clamping;
 *  - adaptive ortho size so the keep and the nearest build sites fit on a phone.
 */
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { ARENA, KEEP } from '../data/arena.js';
import { clamp, damp } from '../core/math.js';

/** Normative constants from docs/02 §1. */
export const CAMERA_ALPHA = -Math.PI / 4;
export const CAMERA_BETA = 0.9553;
/** Half-height of the orthographic view on desktop. */
export const DESKTOP_ORTHO_HALF_HEIGHT = 9;
/** Dead zone before the camera starts following (docs/02 §1). */
export const CAMERA_DEAD_ZONE = 1.5;
/** Follow smoothing rate (1/s). */
export const CAMERA_FOLLOW_RATE = 6;

export interface FollowState {
  readonly x: number;
  readonly z: number;
}

/**
 * Advanced follow: moves the target only when the warden leaves the dead zone, then
 * clamps so the view never shows past the arena edge.
 */
export function followTarget(
  current: FollowState,
  warden: FollowState,
  dt: number,
  halfExtent = ARENA.halfExtent,
  deadZone = CAMERA_DEAD_ZONE,
  rate = CAMERA_FOLLOW_RATE,
): FollowState {
  const dx = warden.x - current.x;
  const dz = warden.z - current.z;
  const distance = Math.hypot(dx, dz);

  let goalX = current.x;
  let goalZ = current.z;
  if (distance > deadZone) {
    const overflow = (distance - deadZone) / distance;
    goalX = current.x + dx * overflow;
    goalZ = current.z + dz * overflow;
  }

  // Keep the keep and the plaza centre in frame: clamp to the arena, biased back.
  const limit = Math.max(0, halfExtent - 2);
  goalX = clamp(goalX, -limit, limit);
  goalZ = clamp(goalZ, -limit, limit);

  return {
    x: damp(current.x, goalX, rate, dt),
    z: damp(current.z, goalZ, rate, dt),
  };
}

/**
 * Ortho half-height for the current viewport (docs/02 §1): desktop keeps 9u, phones
 * zoom out just enough to keep the keep plus the nearest build sites visible.
 */
export function orthoHalfHeightFor(aspect: number, isMobile: boolean, quality: number): number {
  if (!isMobile) return DESKTOP_ORTHO_HALF_HEIGHT;
  // Narrow portrait-ish viewports need a taller frustum to keep the same width.
  const widthNeeded = 11.5;
  const heightForWidth = widthNeeded / Math.max(0.6, aspect);
  const base = Math.max(DESKTOP_ORTHO_HALF_HEIGHT - 0.5, Math.min(heightForWidth, 12));
  // Weak devices zoom a touch out instead of dropping resolution further.
  return quality <= 0 ? base + 0.6 : base;
}

export interface IsoCamera {
  readonly camera: ArcRotateCamera;
  /** Smoothly follows the warden; call once per rendered frame. */
  follow(dt: number, warden: { x: number; z: number }): void;
  /** Recomputes the orthographic frustum for the current canvas size. */
  resize(width: number, height: number): void;
  /** Applies a shake offset on top of the target (does not move the goal). */
  shake(strength: number, durationSeconds: number): void;
  /** Advance shake decay; called from follow(). */
  dispose(): void;
  readonly target: FollowState;
}

export function createIsoCamera(scene: Scene, isMobile: boolean, quality: number): IsoCamera {
  const camera = new ArcRotateCamera(
    'isoCamera',
    CAMERA_ALPHA,
    CAMERA_BETA,
    60,
    new Vector3(KEEP.x * 0.35, 0, KEEP.z * 0.35),
    scene,
  );
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  // Locked: no user control at all.
  camera.inputs.clear();
  camera.lowerBetaLimit = CAMERA_BETA;
  camera.upperBetaLimit = CAMERA_BETA;
  camera.lowerAlphaLimit = CAMERA_ALPHA;
  camera.upperAlphaLimit = CAMERA_ALPHA;
  camera.lowerRadiusLimit = 60;
  camera.upperRadiusLimit = 60;
  camera.minZ = 0.1;
  camera.maxZ = 200;

  let target: FollowState = { x: camera.target.x, z: camera.target.z };
  let halfHeight = orthoHalfHeightFor(1.6, isMobile, quality);
  let aspect = 1.6;

  let shakeStrength = 0;
  let shakeTime = 0;
  let shakeDuration = 0;

  const applyFrustum = (): void => {
    camera.orthoTop = halfHeight;
    camera.orthoBottom = -halfHeight;
    camera.orthoLeft = -halfHeight * aspect;
    camera.orthoRight = halfHeight * aspect;
  };

  return {
    camera,
    get target(): FollowState {
      return target;
    },
    follow(dt: number, warden: { x: number; z: number }): void {
      target = followTarget(target, warden, dt);

      // Camera shake: additive on the target position, decays over time.
      let shakeX = 0;
      let shakeZ = 0;
      if (shakeTime > 0 && shakeDuration > 0) {
        shakeTime = Math.max(0, shakeTime - dt);
        const decay = shakeTime / shakeDuration;
        const phase = shakeTime * 90;
        shakeX = Math.sin(phase) * shakeStrength * decay;
        shakeZ = Math.cos(phase * 1.31) * shakeStrength * decay;
      }

      camera.target.x = target.x + shakeX;
      camera.target.z = target.z + shakeZ;
      camera.target.y = 0;
    },
    resize(width: number, height: number): void {
      aspect = width / Math.max(1, height);
      halfHeight = orthoHalfHeightFor(aspect, isMobile, quality);
      applyFrustum();
    },
    shake(strength: number, durationSeconds: number): void {
      shakeStrength = Math.max(shakeStrength, strength);
      shakeDuration = Math.max(0.0001, durationSeconds);
      shakeTime = shakeDuration;
    },
    dispose(): void {
      camera.dispose();
    },
  };
}
