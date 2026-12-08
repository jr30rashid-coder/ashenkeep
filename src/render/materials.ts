/**
 * Shared material factory.
 *
 * Every material is created once, frozen, and reused. No material samples a ramp
 * texture: the 3-step toon ramp lives in the vertex colours (vertex-colors.ts),
 * which avoids per-tile UV stretching and keeps quality 0 identical to quality 3.
 *
 * Emissive materials double as glow sources: the ThinGlowLayer picks up
 * `emissiveColor`, so the same material reads as a lit surface at quality 0-1.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ProceduralTextures } from './textures.js';

export interface MaterialSet {
  /** Vertex-coloured stone (floor, pillars, keep). */
  readonly stone: StandardMaterial;
  /** Emissive ember material (torch flames, runes, blade). */
  readonly ember: StandardMaterial;
  /** Corrupted violet (future enemies, hazard markers). */
  readonly corruption: StandardMaterial;
  /** Rune glow: hollow cyan-violet ring around a build site. */
  readonly rune: StandardMaterial;
  /** Flame shell: orange, semi-transparent, additive so it stays bright at tier 0. */
  readonly flameShell: StandardMaterial;
  /** Flame core: near-white ember, fully emissive. */
  readonly flameCore: StandardMaterial;
  /** Additive gold ring under the warden (docs/02 §2 ally marker). */
  readonly goldRing: StandardMaterial;
  /** Additive unlit material for light pools and shock rings. */
  readonly additiveGlow: StandardMaterial;
  /** Toon-ramped warden cloth (kept separate so it can be tinted later). */
  readonly warden: StandardMaterial;
  /**
   * Enemy bodies: vertex colours are greyscale toon bands, the per-instance colour
   * buffer supplies the corruption tint, hit flash and death dimming.
   */
  readonly enemyBody: StandardMaterial;
  /** Enemy eyes: emissive danger red, never tinted, so the "reading rule" holds. */
  readonly enemyEyes: StandardMaterial;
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
  // Vertex colours carry the baked fake-rim gradient and the 3-step ramp.
  // Babylon enables the colour buffer automatically when a mesh has one.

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

  const rune = new StandardMaterial('mat.rune', scene);
  rune.diffuseColor = new Color3(0.35, 0.75, 0.9);
  rune.emissiveColor = new Color3(0.45, 0.85, 1);
  rune.specularColor = Color3.Black();
  rune.disableLighting = true;
  rune.alpha = 0.9;

  const flameShell = new StandardMaterial('mat.flameShell', scene);
  flameShell.diffuseColor = Color3.Black();
  flameShell.emissiveColor = new Color3(1, 0.416, 0.122); // #FF6A1F
  flameShell.specularColor = Color3.Black();
  flameShell.disableLighting = true;
  flameShell.alpha = 0.72;
  flameShell.backFaceCulling = false;

  const flameCore = new StandardMaterial('mat.flameCore', scene);
  flameCore.diffuseColor = Color3.Black();
  flameCore.emissiveColor = new Color3(1, 0.824, 0.478); // #FFD27A
  flameCore.specularColor = Color3.Black();
  flameCore.disableLighting = true;

  const goldRing = new StandardMaterial('mat.goldRing', scene);
  goldRing.diffuseColor = Color3.Black();
  goldRing.emissiveColor = new Color3(0.91, 0.76, 0.44); // #E8C170
  goldRing.specularColor = Color3.Black();
  goldRing.disableLighting = true;
  goldRing.alpha = 0.55;
  goldRing.alphaMode = 2; // Engine.ALPHA_ADD
  goldRing.disableDepthWrite = true;
  goldRing.backFaceCulling = false;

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

  const enemyBody = new StandardMaterial('mat.enemyBody', scene);
  // White diffuse so the greyscale vertex colours x instance colour land unmodified.
  enemyBody.diffuseColor = new Color3(1, 1, 1);
  enemyBody.specularColor = new Color3(0.08, 0.05, 0.12);
  enemyBody.emissiveColor = new Color3(0.05, 0.015, 0.07);
  enemyBody.ambientColor = new Color3(0.3, 0.2, 0.4);

  const enemyEyes = new StandardMaterial('mat.enemyEyes', scene);
  enemyEyes.diffuseColor = Color3.Black();
  enemyEyes.emissiveColor = new Color3(1, 0.18, 0.39); // #FF2E63 danger
  enemyEyes.specularColor = Color3.Black();
  enemyEyes.disableLighting = true;

  const set: MaterialSet = {
    stone,
    ember,
    corruption,
    rune,
    flameShell,
    flameCore,
    goldRing,
    additiveGlow,
    warden,
    enemyBody,
    enemyEyes,
    dispose(): void {
      stone.dispose();
      ember.dispose();
      corruption.dispose();
      rune.dispose();
      flameShell.dispose();
      flameCore.dispose();
      goldRing.dispose();
      additiveGlow.dispose();
      warden.dispose();
      enemyBody.dispose();
      enemyEyes.dispose();
    },
  };

  // Freeze immediately: nothing mutates these materials at runtime.
  for (const material of [
    stone,
    ember,
    corruption,
    rune,
    flameShell,
    flameCore,
    goldRing,
    additiveGlow,
    warden,
    enemyBody,
    enemyEyes,
  ]) {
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
