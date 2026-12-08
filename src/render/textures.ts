/**
 * Procedural textures, generated ONCE at boot and reused everywhere (docs/02 §2,
 * docs/03 §5 rule 5). No image files are ever loaded.
 *
 * Two artifacts, both authored in code:
 *  1. `radialGlow` — soft radial additive sprite shared by every light pool, flame
 *                    halo and the warden's ground ring (one DynamicTexture total).
 *  2. `noise`      — subtle value noise backing the tile colour variation.
 *
 * NOTE on the toon ramp: it used to be a 4x1 DynamicTexture assigned as the diffuse
 * map. Because primitives carry 0..1 UVs, every floor tile stretched the ramp into
 * visible diagonal bands. The 3-step ramp therefore moved into VERTEX space
 * (see TOON_STEPS in vertex-colors.ts), which is cheaper, has no UV seam and reads
 * identically at quality 0 and 3.
 */
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';

export interface ProceduralTextures {
  readonly radialGlow: DynamicTexture;
  readonly noise: DynamicTexture;
  /** Disposes every generated texture (call on scene teardown). */
  readonly dispose: () => void;
}

/** Deterministic value noise so the plaza looks identical on every run (and in tests). */
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

export function createProceduralTextures(scene: Scene): ProceduralTextures {
  // ---- 1. Radial glow: single additive sprite for every light pool ----------
  const glowSize = 128;
  const radialGlow = new DynamicTexture('radialGlow', { width: glowSize, height: glowSize }, scene, false);
  const glowContext = radialGlow.getContext();
  const gradient = glowContext.createRadialGradient(
    glowSize / 2,
    glowSize / 2,
    0,
    glowSize / 2,
    glowSize / 2,
    glowSize / 2,
  );
  gradient.addColorStop(0, 'rgba(255, 228, 170, 0.95)');
  gradient.addColorStop(0.35, 'rgba(255, 150, 60, 0.55)');
  gradient.addColorStop(0.7, 'rgba(200, 70, 20, 0.16)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  glowContext.fillStyle = gradient;
  glowContext.fillRect(0, 0, glowSize, glowSize);
  radialGlow.update(false);
  radialGlow.hasAlpha = true;

  // ---- 2. Tile noise: 64x64 grey value noise -------------------------------
  const noiseSize = 64;
  const noise = new DynamicTexture('tileNoise', { width: noiseSize, height: noiseSize }, scene, true);
  const noiseContext = noise.getContext();
  const image = noiseContext.getImageData(0, 0, noiseSize, noiseSize);
  for (let y = 0; y < noiseSize; y += 1) {
    for (let x = 0; x < noiseSize; x += 1) {
      const low = smoothNoise(x / 9, y / 9);
      const high = smoothNoise(x / 2.7, y / 2.7);
      const value = Math.round(255 * (0.72 * low + 0.28 * high));
      const index = (y * noiseSize + x) * 4;
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
  }
  noiseContext.putImageData(image, 0, 0);
  noise.update(false);
  noise.wrapU = Texture.WRAP_ADDRESSMODE;
  noise.wrapV = Texture.WRAP_ADDRESSMODE;

  return {
    radialGlow,
    noise,
    dispose(): void {
      radialGlow.dispose();
      noise.dispose();
    },
  };
}

/** Palette from docs/02 §2 — every colour used by the builders comes from here. */
export const PALETTE = {
  floorDark: Color3.FromHexString('#12101A'),
  floorSoft: Color3.FromHexString('#1B1727'),
  stoneDeep: Color3.FromHexString('#2A2536'),
  stone: Color3.FromHexString('#3B3550'),
  stoneLight: Color3.FromHexString('#54496B'),
  ember: Color3.FromHexString('#FF6A1F'),
  emberBright: Color3.FromHexString('#FFB347'),
  emberCore: Color3.FromHexString('#FFD27A'),
  frost: Color3.FromHexString('#5CE1E6'),
  corruption: Color3.FromHexString('#8B2FC9'),
  danger: Color3.FromHexString('#FF2E63'),
  gold: Color3.FromHexString('#E8C170'),
  text: Color3.FromHexString('#F3EBDD'),
} as const;

/** Deterministic tile colour: noisy stone with a warmer road and cool plaza edges. */
export function tileColorAt(x: number, z: number, onPath: boolean): Color3 {
  const noise = smoothNoise(x * 0.35 + 11.3, z * 0.35 + 4.7);
  const second = smoothNoise(x * 1.1 + 2.2, z * 1.1 + 8.9);
  const mix = 0.5 * (1 - noise) + 0.3 * (1 - second);

  if (onPath) {
    return Color3.Lerp(PALETTE.stoneLight, PALETTE.ember, 0.18 + 0.12 * second);
  }

  const base = Color3.Lerp(PALETTE.floorSoft, PALETTE.stone, 0.35 + 0.45 * mix);
  // Cool violet falloff toward the plaza edge keeps the silhouette readable.
  const edge = Math.min(1, Math.hypot(x, z) / 24);
  return Color3.Lerp(base, PALETTE.corruption, 0.06 * edge);
}
