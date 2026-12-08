/**
 * `?stress=1`: 100 animated ThinInstances in ONE draw call (docs/04 P1 task 7).
 *
 * Purpose is twofold:
 *  - prove the ThinInstance + colour-buffer path that P2 uses for enemies;
 *  - give the adaptive quality controller something real to measure.
 *
 * Positions/orientations are written into a pre-allocated Float32Array every frame
 * (no allocation in the hot path, docs/03 §4).
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { MaterialSet } from '../materials.js';
import { PALETTE } from '../textures.js';
import { applyFlatVertexColor } from '../vertex-colors.js';

export interface StressSwarm {
  readonly mesh: Mesh;
  readonly count: number;
  update(timeSeconds: number): void;
  dispose(): void;
}

export const STRESS_DEFAULT_COUNT = 100;

export function createStressSwarm(
  scene: Scene,
  materials: MaterialSet,
  count = STRESS_DEFAULT_COUNT,
): StressSwarm {
  const template = CreateBox('stressTemplate', { size: 0.8 }, scene);
  applyFlatVertexColor(template, PALETTE.corruption, 0.05);
  template.material = materials.stone;
  template.isPickable = false;

  // Per-instance phases so the swarm does not pulse in lockstep.
  const phases = new Float32Array(count);
  const radii = new Float32Array(count);
  const heights = new Float32Array(count);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    phases[i] = (i / count) * Math.PI * 2;
    radii[i] = 3 + (((i * 37) % 101) / 101) * 13;
    heights[i] = 0.8 + (((i * 53) % 97) / 97) * 2.4;
    speeds[i] = 0.35 + (((i * 29) % 71) / 71) * 0.5;
  }

  const matrices = new Float32Array(count * 16);
  const colors = new Float32Array(count * 4);
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const matrix = new Matrix();
  const axis = new Vector3(0, 1, 0);

  // Seed the buffers BEFORE enabling thin instances.
  for (let i = 0; i < count; i += 1) {
    colors[i * 4] = PALETTE.corruption.r;
    colors[i * 4 + 1] = PALETTE.corruption.g;
    colors[i * 4 + 2] = PALETTE.corruption.b;
    colors[i * 4 + 3] = 1;
  }
  Matrix.Identity().copyToArray(matrices, 0);

  template.thinInstanceSetBuffer('matrix', matrices, 16, false);
  template.thinInstanceSetBuffer('color', colors, 4, true);
  template.thinInstanceCount = count;
  template.freezeWorldMatrix();

  const update = (timeSeconds: number): void => {
    for (let i = 0; i < count; i += 1) {
      const phase = (phases[i] ?? 0) + timeSeconds * (speeds[i] ?? 0.4);
      const radius = radii[i] ?? 6;
      const height = heights[i] ?? 1;
      position.set(Math.cos(phase) * radius, height + Math.sin(phase * 2.3) * 0.35, Math.sin(phase) * radius);
      Quaternion.RotationAxisToRef(axis, phase * 1.7, rotation);
      matrix.copyFrom(Matrix.Compose(scale, rotation, position));
      matrix.copyToArray(matrices, i * 16);

      // Colour pulse doubles as proof that the colour buffer is live.
      const glow = 0.55 + 0.45 * Math.abs(Math.sin(phase * 0.8));
      colors[i * 4] = PALETTE.corruption.r * glow + PALETTE.ember.r * (1 - glow) * 0.25;
      colors[i * 4 + 1] = PALETTE.corruption.g * glow;
      colors[i * 4 + 2] = PALETTE.corruption.b * glow + PALETTE.ember.b * (1 - glow) * 0.15;
    }
    // Push the updated matrix + colour buffers to the GPU in one go.
    template.thinInstanceBufferUpdated('matrix');
    template.thinInstanceBufferUpdated('color');
    void VertexBuffer.ColorKind;
  };

  update(0);

  return {
    mesh: template,
    count,
    update,
    dispose(): void {
      template.dispose();
    },
  };
}

/** Simple flat ground grid for the stress scene so motion is readable. */
export function stressGroundColor(): Color3 {
  return Color3.Lerp(PALETTE.floorSoft, PALETTE.stone, 0.4);
}
