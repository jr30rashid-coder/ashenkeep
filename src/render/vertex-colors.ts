/**
 * Fake baked lighting via vertex colours (docs/02 §2 rule 4).
 *
 * The visual identity must survive with GlowLayer, shadows and post-FX switched off
 * on weak phones. We therefore bake two cheap gradients into every static mesh:
 *
 *  - top-down gradient: upward-facing roofs are lighter, undersides darker;
 *  - rim gradient: vertices facing away from the camera get lifted slightly so the
 *    silhouette stays readable against the dark floor.
 *
 * The result is also multiplied against the toon ramp material, so quality 0 and
 * quality 3 share one silhouette.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { PALETTE } from './textures.js';

export interface FakeRimOptions {
  /** Base albedo for the whole mesh. */
  readonly base: Color3;
  /** How strongly the top-down gradient darkens the bottom (0..1). */
  readonly depth?: number;
  /** Camera direction in world space (normalised) used for the rim term. */
  readonly cameraDirection?: { x: number; y: number; z: number };
  /** Rim strength (0..1). */
  readonly rim?: number;
  /** Optional vertical gradient tint applied to the top of the mesh. */
  readonly topTint?: Color3;
  /** Optional emissive-looking boost for the very top vertices (windows, runes). */
  readonly crest?: Color3;
  /** World-space Y of the mesh origin, so the gradient is anchored to the ground. */
  readonly originY?: number;
  /** Height of the mesh for gradient normalisation. */
  readonly height?: number;
}

const DEFAULT_CAMERA_DIR = { x: -0.577, y: -0.577, z: -0.577 };

/**
 * Writes a `color` vertex buffer on the mesh. Positions and normals are read once;
 * the mesh should be merged and frozen afterwards (docs/03 §5 rule 1).
 */
export function applyFakeRimLighting(mesh: Mesh, options: FakeRimOptions): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!positions) return;

  const count = positions.length / 3;
  const colors = new Float32Array(count * 4);

  const { base } = options;
  const depth = options.depth ?? 0.55;
  const rimStrength = options.rim ?? 0.28;
  const camera = options.cameraDirection ?? DEFAULT_CAMERA_DIR;
  const top = options.topTint ?? base;
  const crest = options.crest;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < positions.length; i += 3) {
    const y = positions[i] ?? 0;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.0001, maxY - minY);

  for (let i = 0; i < count; i += 1) {
    const p = i * 3;
    const px = positions[p] ?? 0;
    const py = positions[p + 1] ?? 0;
    const pz = positions[p + 2] ?? 0;

    const nx = normals ? (normals[p] ?? 0) : 0;
    const ny = normals ? (normals[p + 1] ?? 1) : 1;
    const nz = normals ? (normals[p + 2] ?? 0) : 0;

    // 0 at the bottom of the mesh, 1 at the top.
    const heightRatio = Math.min(1, Math.max(0, (py - minY) / span));

    // Facing away from the light/camera => rim lift.
    const facing = nx * camera.x + ny * camera.y + nz * camera.z;
    const rim = Math.max(0, -facing) * rimStrength;

    // Warm the top faces, cool the flanks, that is the whole "glow without bloom" trick.
    const up = Math.max(0, ny);
    const lit = 0.62 + 0.38 * heightRatio + 0.35 * up * heightRatio;

    const tinted = Color3.Lerp(base, top, heightRatio * 0.85);
    let r = tinted.r * lit * (1 - depth * 0.25 * (1 - heightRatio));
    let g = tinted.g * lit * (1 - depth * 0.25 * (1 - heightRatio));
    let b = tinted.b * lit * (1 - depth * 0.25 * (1 - heightRatio));

    // Rim: push toward a cold violet so silhouettes separate from the floor.
    r += PALETTE.corruption.r * rim * 0.6;
    g += PALETTE.corruption.g * rim * 0.6;
    b += PALETTE.corruption.b * rim * 0.6;

    // Crest: the very top edge catches ember light.
    if (crest) {
      const crestWeight = Math.max(0, heightRatio - 0.82) / 0.18;
      r += crest.r * crestWeight * 0.55;
      g += crest.g * crestWeight * 0.55;
      b += crest.b * crestWeight * 0.55;
    }

    colors[i * 4] = Math.min(1, r);
    colors[i * 4 + 1] = Math.min(1, g);
    colors[i * 4 + 2] = Math.min(1, b);
    colors[i * 4 + 3] = 1;

    void px;
    void pz;
  }

  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
}

/** Flat per-vertex colouring (single tone), used for merged props and debris. */
export function applyFlatVertexColor(mesh: Mesh, color: Color3, jitter = 0): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) return;
  const count = positions.length / 3;
  const colors = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    const p = i * 3;
    const noise =
      jitter === 0 ? 0 : Math.sin((positions[p] ?? 0) * 12.9898 + (positions[p + 2] ?? 0) * 78.233);
    const shade = 1 + noise * jitter;
    colors[i * 4] = Math.min(1, color.r * shade);
    colors[i * 4 + 1] = Math.min(1, color.g * shade);
    colors[i * 4 + 2] = Math.min(1, color.b * shade);
    colors[i * 4 + 3] = 1;
  }
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
}
