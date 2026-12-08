/**
 * Projectiles and scorch marks (docs/02 §5, docs/04 P3 task 2).
 *
 * Projectiles are THIN INSTANCES (docs/03 §5 rule 2): one merged mesh per kind, one
 * matrix buffer updated per frame, so a full board of bolts and mortar shells costs
 * two draw calls regardless of how many are in flight. Bolts lie along their flight
 * direction; shells are rendered as a squat ember ball with a trailing glow.
 *
 * Scorch marks are a small ring buffer of quads lying on the floor (XZ). Each one
 * fades out over three seconds — the ember mortar leaves a mark exactly as long as the
 * fire patch it represents (docs/02 §17), so the ground tells the player where the
 * last shell landed even after the flash is gone.
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { applyFlatVertexColor } from '../vertex-colors.js';
import { PALETTE } from '../textures.js';

export interface ProjectileView {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Height above the ground (0 for bolts skimming the floor). */
  readonly y: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly lobbed: boolean;
}

export interface ProjectileLayer {
  /** Replaces the visible set for this frame. Buffers are reused, never reallocated. */
  set(views: readonly ProjectileView[]): void;
  dispose(): void;
}

export interface ScorchLayer {
  /** Adds one decal; the oldest is recycled when the ring is full. */
  mark(x: number, z: number, radius: number, seconds: number): void;
  update(dt: number): void;
  /** Full retry reset: hides every decal without disposing the pool. */
  clear(): void;
  dispose(): void;
}

const BOLT_CAPACITY = 48;
const SCORCH_CAPACITY = 12;

export function createProjectileLayer(
  scene: Scene,
  materials: { readonly ember: StandardMaterial },
): ProjectileLayer {
  // Bolt: a long thin box lying along +Z, so a single rotation aims it.
  const bolt = CreateBox('projectile.bolt', { width: 0.07, height: 0.07, depth: 0.7 }, scene);
  applyFlatVertexColor(bolt, PALETTE.emberCore);
  bolt.material = materials.ember;
  bolt.isPickable = false;

  // Shell: a small ember ball. Its arc is what sells the mortar, not its shape.
  const shell = CreateSphere('projectile.shell', { diameter: 0.34, segments: 6 }, scene);
  applyFlatVertexColor(shell, PALETTE.emberBright);
  shell.material = materials.ember;
  shell.isPickable = false;

  const boltMatrices = new Float32Array(BOLT_CAPACITY * 16);
  const shellMatrices = new Float32Array(BOLT_CAPACITY * 16);
  bolt.thinInstanceSetBuffer('matrix', boltMatrices, 16, true);
  shell.thinInstanceSetBuffer('matrix', shellMatrices, 16, true);
  bolt.thinInstanceCount = 0;
  shell.thinInstanceCount = 0;

  const scratch: Matrix[] = [];
  for (let i = 0; i < BOLT_CAPACITY; i += 1) scratch.push(Matrix.Identity());

  return {
    set(views: readonly ProjectileView[]): void {
      let bolts = 0;
      let shells = 0;
      for (const view of views) {
        const target = view.lobbed ? shells : bolts;
        if (target >= BOLT_CAPACITY) continue;
        const matrix = scratch[target] ?? Matrix.Identity();
        const yaw = Math.atan2(view.dirX, view.dirZ);
        const q = Quaternion.RotationYawPitchRoll(yaw, view.lobbed ? -0.5 : 0, 0);
        Matrix.ComposeToRef(new Vector3(1, 1, 1), q, new Vector3(view.x, view.y, view.z), matrix);
        matrix.copyToArray(view.lobbed ? shellMatrices : boltMatrices, target * 16);
        if (view.lobbed) shells += 1;
        else bolts += 1;
      }
      bolt.thinInstanceCount = bolts;
      shell.thinInstanceCount = shells;
      bolt.thinInstanceBufferUpdated('matrix');
      shell.thinInstanceBufferUpdated('matrix');
    },
    dispose(): void {
      bolt.dispose();
      shell.dispose();
    },
  };
}

export function createScorchLayer(
  scene: Scene,
  materials: { readonly ember: StandardMaterial },
): ScorchLayer {
  const quads: Mesh[] = [];
  // ONE shared material for every decal. Fading is done by moving the quad slightly
  // under the floor at the end of its life instead of animating alpha — six materials
  // would blow the documented material budget (docs/03 §5 rule 1) for a 3s effect.
  // The pool is small and each decal is short-lived, so the visual difference between
  // a hard cut and a slow fade is a single frame of geometry.
  const scorchMaterial = materials.ember.clone('mat.scorch');
  scorchMaterial.emissiveColor = PALETTE.ember.scale(0.5);
  scorchMaterial.alpha = 0.62;
  for (let i = 0; i < SCORCH_CAPACITY; i += 1) {
    const quad = CreatePlane(`scorch.${i}`, { size: 2, sideOrientation: Mesh.DOUBLESIDE }, scene);
    // Plane lies in XY; rotate flat onto the floor. Negative PI/2 keeps +Z up.
    quad.rotation.x = -Math.PI / 2;
    quad.material = scorchMaterial;
    quad.isPickable = false;
    quad.setEnabled(false);
    quads.push(quad);
  }

  const life = new Float32Array(SCORCH_CAPACITY);
  const total = new Float32Array(SCORCH_CAPACITY);
  const radiusOf = new Float32Array(SCORCH_CAPACITY);
  let cursor = 0;
  let visible = 0;

  return {
    mark(x: number, z: number, radius: number, seconds: number): void {
      const index = cursor % SCORCH_CAPACITY;
      cursor += 1;
      const quad = quads[index];
      if (!quad) return;
      quad.position.set(x, 0.045 + index * 0.001, z);
      quad.scaling.set(radius, radius, 1);
      life[index] = seconds;
      total[index] = seconds;
      radiusOf[index] = radius;
      quad.setEnabled(true);
      visible += 1;
      void visible;
    },
    update(dt: number): void {
      for (let i = 0; i < SCORCH_CAPACITY; i += 1) {
        const remaining = life[i] ?? 0;
        if (remaining <= 0) continue;
        const quad = quads[i];
        if (!quad) continue;
        life[i] = Math.max(0, remaining - dt);
        const duration = total[i] ?? 1;
        const t = duration > 0 ? (life[i] ?? 0) / duration : 0;
        // Shrink into the floor over the last third: reads as "cooling down" and needs
        // no per-decal material.
        const shrink = t < 0.34 ? Math.max(0.001, t / 0.34) : 1;
        const radius = radiusOf[i] ?? 1;
        quad.scaling.set(radius * shrink, radius * shrink, 1);
        if ((life[i] ?? 0) <= 0) quad.setEnabled(false);
      }
    },
    clear(): void {
      for (let i = 0; i < SCORCH_CAPACITY; i += 1) {
        life[i] = 0;
        total[i] = 0;
        quads[i]?.setEnabled(false);
      }
      cursor = 0;
    },
    dispose(): void {
      for (const quad of quads) quad.dispose();
      scorchMaterial.dispose();
    },
  };
}
