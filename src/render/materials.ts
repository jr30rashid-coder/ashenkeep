/**
 * Shared material factory.
 *
 * Every material is created once, frozen, and reused. The toon ramp texture is
 * applied as a gradient map so a single mesh reads as three hard light steps
 * (docs/02 §17) while the baked vertex colours carry the fake rim.
 *
 * Deliberately NOT used: GlowLayer emitters rely on `emissiveColor`, so the same
 * material can be a glow source at quality 2-3 and a plain lit surface at 0-1.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ProceduralTextures } from './textures.js';

export interface MaterialSet {
  /** Vertex-coloured stone (floor, pillars, keep). */
  readonly stone: StandardMaterial;
  /** Emissive ember material (torch flames, runes, blade). */
  readonly ember: StandardMaterial;
  /** Corrupted violet (build-site runes at rest, future enemies). */
  readonly corruption: StandardMaterial;
  /** Additive unlit material for light pools and shock rings. */
  readonly additiveGlow: StandardMaterial;
  /** Toon-ramped warden cloth (kept separate so it can be tinted later). */
  readonly warden: StandardMaterial;
  readonly dispose: () => void;
}

export interface MaterialOptions {
  readonly textures: ProceduralTextures;
  /** Quality tier: lower tiers skip the toon ramp to save a texture fetch. */
  readonly quality: number;
}

export function createMaterials(scene: Scene, options: MaterialOptions): MaterialSet {
  const stone = new StandardMaterial('mat.stone', scene);
  stone.diffuseColor = new Color3(1, 1, 1);
  stone.specularColor = new Color3(0.06, 0.05, 0.09);
  stone.specularPower = 32;
  stone.ambientColor = new Color3(0.42, 0.36, 0.55);
  stone.emissiveColor = new Color3(0.035, 0.03, 0.05);
  // Vertex colours carry the baked fake-rim gradient. Babylon enables the colour
  // buffer automatically when a mesh has one; `StandardMaterial` needs no flag.
  if (options.quality >= 2) {
    stone.diffuseTexture = options.textures.toonRamp;
    options.textures.toonRamp.wrapU = Texture.CLAMP_ADDRESSMODE;
    options.textures.toonRamp.wrapV = Texture.CLAMP_ADDRESSMODE;
  }

  const ember = new StandardMaterial('mat.ember', scene);
  ember.diffuseColor = new Color3(0.9, 0.4, 0.15);
  ember.emissiveColor = new Color3(1, 0.55, 0.18);
  ember.specularColor = Color3.Black();
  ember.disableLighting = true;

  const corruption = new StandardMaterial('mat.corruption', scene);
  corruption.diffuseColor = new Color3(0.55, 0.18, 0.8);
  corruption.emissiveColor = new Color3(0.42, 0.09, 0.62);
  corruption.specularColor = Color3.Black();
  corruption.disableLighting = true;
  corruption.alpha = 0.95;

  const additiveGlow = new StandardMaterial('mat.additiveGlow', scene);
  additiveGlow.diffuseTexture = options.textures.radialGlow;
  additiveGlow.opacityTexture = options.textures.radialGlow;
  additiveGlow.emissiveColor = new Color3(1, 0.72, 0.4);
  additiveGlow.diffuseColor = Color3.Black();
  additiveGlow.specularColor = Color3.Black();
  additiveGlow.disableLighting = true;
  additiveGlow.alphaMode = 2; // Engine.ALPHA_ADD
  additiveGlow.backFaceCulling = false;
  additiveGlow.disableDepthWrite = true;

  const warden = new StandardMaterial('mat.warden', scene);
  warden.diffuseColor = new Color3(1, 1, 1);
  warden.specularColor = new Color3(0.12, 0.1, 0.16);
  warden.ambientColor = new Color3(0.5, 0.44, 0.66);
  warden.emissiveColor = new Color3(0.05, 0.035, 0.06);
  if (options.quality >= 2) warden.diffuseTexture = options.textures.toonRamp;

  const set: MaterialSet = {
    stone,
    ember,
    corruption,
    additiveGlow,
    warden,
    dispose(): void {
      stone.dispose();
      ember.dispose();
      corruption.dispose();
      additiveGlow.dispose();
      warden.dispose();
    },
  };

  // Freeze immediately: nothing mutates these materials at runtime.
  for (const material of [stone, ember, corruption, additiveGlow, warden]) {
    material.freeze();
  }
  return set;
}

/** Applies the ember tint used by torches to a cloned material (per-flame variation). */
export function tintEmber(base: StandardMaterial, tint: Color3): StandardMaterial {
  const clone = base.clone(`${base.name}.tint`) as StandardMaterial | null;
  const material = clone ?? base;
  material.emissiveColor = tint;
  material.freeze();
  return material;
}
