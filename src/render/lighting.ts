/**
 * Lighting + atmosphere stack (docs/02 §2).
 *
 *  - one cool HemisphericLight (fill);
 *  - one warm DirectionalLight (key), left/top;
 *  - at most THREE PointLights, budgeted to the torch slots closest to the action;
 *  - a single GlowLayer above quality 1;
 *  - exponential fog in the floor colour to sink the plaza edge.
 *
 * Everything is optional at runtime: `applyQuality` switches layers on and off
 * without rebuilding meshes, so a quality drop is instantaneous and free.
 */
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { ThinGlowLayer } from '@babylonjs/core/Layers/thinGlowLayer.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { QualityDescriptor } from './quality.js';
import { PALETTE } from './textures.js';
import { TORCHES } from '../data/arena.js';

export interface LightingRig {
  readonly hemispheric: HemisphericLight;
  readonly key: DirectionalLight;
  readonly pointLights: readonly PointLight[];
  readonly glow: ThinGlowLayer;
  /** Present only when the tier enables shadows (quality 3). */
  readonly shadows: ShadowGenerator | null;
  applyQuality(descriptor: QualityDescriptor): void;
  /** Keeps the three point lights on the torches nearest to the warden. */
  updatePointLightFocus(x: number, z: number): void;
  dispose(): void;
}

const MAX_POINT_LIGHTS = 3;

export function createLighting(scene: Scene, descriptor: QualityDescriptor): LightingRig {
  // ---- fill: cool, low intensity, never creates a hotspot -------------------
  const hemispheric = new HemisphericLight('light.fill', new Vector3(0.25, 1, 0.15), scene);
  hemispheric.intensity = 0.5;
  hemispheric.diffuse = new Color3(0.52, 0.56, 0.84);
  hemispheric.groundColor = new Color3(0.1, 0.08, 0.16);
  hemispheric.specular = new Color3(0.05, 0.05, 0.08);

  // ---- key: warm, from the left/top ---------------------------------------
  const key = new DirectionalLight('light.key', new Vector3(-0.55, -1, -0.42), scene);
  key.intensity = 1.05;
  key.diffuse = new Color3(1, 0.74, 0.48);
  key.specular = new Color3(0.2, 0.16, 0.12);
  key.position = new Vector3(14, 22, 12);

  // ---- torch lights: a fixed pool of 3, repositioned as the warden moves ---
  const pointLights: PointLight[] = [];
  for (let i = 0; i < MAX_POINT_LIGHTS; i += 1) {
    const light = new PointLight(`light.torch.${i}`, new Vector3(0, 3, 0), scene);
    light.diffuse = PALETTE.emberBright.clone();
    light.specular = PALETTE.ember.clone();
    light.intensity = 1.35;
    light.range = 11;
    light.shadowEnabled = false;
    pointLights.push(light);
  }

  // ---- shadows (quality 3 only) ------------------------------------------
  // A soft directional shadow under the warden. Bias/normalBias are tuned for an
  // ORTHOGRAPHIC camera: ortho has no perspective divide, so the default bias
  // over-shifts and produces acne / peter-panning. These values stayed clean
  // against the flat plaza with no self-shadow banding.
  const shadowGenerator = new ShadowGenerator(1024, key);
  shadowGenerator.usePercentageCloserFiltering = true;
  shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
  shadowGenerator.bias = 0.004;
  shadowGenerator.normalBias = 0.035;
  shadowGenerator.darkness = 0.42;
  shadowGenerator.transparencyShadow = false;

  // ---- glow ---------------------------------------------------------------
  // ThinGlowLayer: same look, no EffectLayer post-process pipeline (saves ~25 kB).
  const glow = new ThinGlowLayer('glow', scene);
  glow.intensity = 0.62;

  // ---- fog ---------------------------------------------------------------
  scene.fogMode = 2; // Scene.FOGMODE_EXP2
  scene.fogColor = PALETTE.floorDark.clone();
  scene.fogDensity = 0.014;

  let current = descriptor;
  const applyQuality = (next: QualityDescriptor): void => {
    current = next;

    hemispheric.intensity = next.level === 0 ? 0.62 : next.level === 1 ? 0.58 : 0.5;
    key.intensity = next.level === 0 ? 0.9 : next.level === 1 ? 0.98 : 1.05;

    glow.intensity = next.level >= 3 ? 0.72 : next.level >= 2 ? 0.58 : 0;

    // Shadows only exist on the top tier; below that the flat fog + vertex baking
    // carries the depth (docs/03 §5 table). Disabling the light's shadow generator
    // skips the shadow-map pass entirely rather than rendering an empty map.
    key.shadowEnabled = next.shadows;

    const lightsAllowed = next.glow ? MAX_POINT_LIGHTS : next.level >= 1 ? 2 : 1;
    for (let i = 0; i < pointLights.length; i += 1) {
      const light = pointLights[i];
      if (!light) continue;
      light.setEnabled(i < lightsAllowed);
      light.intensity = next.level >= 2 ? 1.35 : 1.05;
    }

    scene.fogDensity = next.level >= 2 ? 0.014 : 0.01;

    // Layer enable/disable is a single flag: no shader recompiles.
    glow.isEnabled = next.glow;
  };

  applyQuality(descriptor);

  return {
    hemispheric,
    key,
    pointLights,
    glow,
    shadows: shadowGenerator,
    applyQuality(next: QualityDescriptor): void {
      applyQuality(next);
    },
    updatePointLightFocus(x: number, z: number): void {
      // Pick the nearest torch slots (stable, small n: no allocation concerns here,
      // this runs once per frame on 6 items).
      const ranked = TORCHES.map((torch) => ({
        torch,
        distance:
          (torch.position.x - x) * (torch.position.x - x) + (torch.position.z - z) * (torch.position.z - z),
      })).sort((a, b) => a.distance - b.distance);

      for (let i = 0; i < pointLights.length; i += 1) {
        const light = pointLights[i];
        const entry = ranked[i];
        if (!light || !entry) continue;
        light.position.set(entry.torch.position.x, 2.9, entry.torch.position.z);
      }
      void current;
    },
    dispose(): void {
      shadowGenerator.dispose();
      glow.dispose();
      for (const light of pointLights) light.dispose();
      key.dispose();
      hemispheric.dispose();
    },
  };
}
