/**
 * Babylon scene assembly for P1.
 *
 * Builds: procedural textures -> materials -> static arena (merged + frozen) ->
 * warden -> lighting/atmosphere -> stress swarm (optional).
 *
 * Babylon imports are deep *with* their side effects (docs/03 §1 trap):
 * StandardMaterial only registers itself when its module is imported, and every
 * builder needs its own registration module.
 */
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';

// Side-effect registrations required in a production build.
import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import '@babylonjs/core/Layers/thinGlowLayer.js';
import '@babylonjs/core/Layers/effectLayerSceneComponent.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';

import { PALETTE, createProceduralTextures, type ProceduralTextures } from './textures.js';
import { createMaterials, type MaterialSet } from './materials.js';
import { buildArena, type ArenaBundle } from './builders/arena.js';
import { buildWarden, type WardenVisual } from './builders/warden.js';
import { createIsoCamera, type IsoCamera } from './camera.js';
import { createLighting, type LightingRig } from './lighting.js';
import { qualityDescriptor, type QualityDescriptor } from './quality.js';
import { createStressSwarm, type StressSwarm } from './instancing/stress-swarm.js';
import { buildEnemyTemplates, type EnemyTemplate } from './builders/enemies.js';
import { createEnemySwarm, type EnemySwarm } from './instancing/enemy-swarm.js';
import { createShards, type Shards } from './vfx/shards.js';
import { buildTowers, type TowersBundle } from './builders/towers.js';
import {
  createProjectileLayer,
  createScorchLayer,
  type ProjectileLayer,
  type ScorchLayer,
} from './vfx/projectiles.js';
import { createRangePreview, type RangePreview } from './vfx/range-preview.js';
import { BUILD_SITES } from '../data/arena.js';
import { ENEMY_POOL_SIZE } from '../sim/simulation.js';
import type { QualityLevel } from '../save/schema.js';

export interface SceneBundle {
  readonly scene: Scene;
  readonly camera: IsoCamera;
  readonly arena: ArenaBundle;
  readonly warden: WardenVisual;
  readonly lighting: LightingRig;
  readonly materials: MaterialSet;
  readonly textures: ProceduralTextures;
  readonly stress: StressSwarm | null;
  /** Thin-instanced enemy bodies + eyes (P2). */
  readonly enemies: EnemySwarm;
  readonly enemyTemplates: readonly EnemyTemplate[];
  /** Ember shards on enemy death (P2). */
  readonly shards: Shards;
  /** Built towers on the six sockets (P3). */
  readonly towers: TowersBundle;
  /** Thin-instanced bolts and shells (P3). */
  readonly projectiles: ProjectileLayer;
  /** Three-second scorch decals from the Ember Mortar (P3). */
  readonly scorch: ScorchLayer;
  /** Range preview ring for the build menu (P3). */
  readonly rangePreview: RangePreview;
  readonly floorMesh: Mesh;
  /** Switches visual tier without rebuilding meshes. */
  applyQuality(level: QualityLevel): void;
  /** Total meshes/materials/textures; used by the debug overlay and the leak gate. */
  stats(): { meshes: number; materials: number; textures: number; drawCalls: number };
  resize(width: number, height: number): void;
  dispose(): void;
}

export interface SceneOptions {
  engine: Engine;
  quality: QualityLevel;
  isMobile: boolean;
  /** Enable the ?stress=1 swarm. */
  stress: boolean;
  stressCount?: number | undefined;
}

export function createSceneBundle(options: SceneOptions): SceneBundle {
  const scene = new Scene(options.engine);
  scene.clearColor = new Color4(0.071, 0.063, 0.102, 1); // #12101A
  // No pointer picking: build-site hit tests are geometric (docs/03 §5).
  scene.skipPointerMovePicking = true;
  scene.skipPointerDownPicking = true;
  scene.skipPointerUpPicking = true;
  scene.autoClear = true;
  scene.blockMaterialDirtyMechanism = true;

  // A hemispheric light must exist before materials compile, otherwise the first
  // frame is rendered with a null light list and looks black.
  const bootstrap = new HemisphericLight('bootstrap', new Vector3(0, 1, 0), scene);
  bootstrap.intensity = 0.5;

  const textures = createProceduralTextures(scene);
  const materials = createMaterials(scene, { textures, quality: options.quality });
  const arena = buildArena(scene, materials);
  const warden = buildWarden(scene, materials);
  const camera = createIsoCamera(scene, options.isMobile, options.quality);
  const lighting = createLighting(scene, qualityDescriptor(options.quality));

  bootstrap.setEnabled(false);

  const stress = options.stress ? createStressSwarm(scene, materials, options.stressCount) : null;

  // Enemies: two merged templates, thin-instanced (docs/03 §5 rule 2).
  const enemyTemplates = buildEnemyTemplates(scene, materials.enemyBody, materials.enemyEyes);
  const enemies = createEnemySwarm({
    scene,
    templates: enemyTemplates,
    materials: { body: materials.enemyBody, eyes: materials.enemyEyes },
    capacity: ENEMY_POOL_SIZE,
  });
  const shards = createShards(scene, materials.ember);
  const towers = buildTowers(scene, { stone: materials.stone, ember: materials.ember }, BUILD_SITES);
  const projectiles = createProjectileLayer(scene, { ember: materials.ember });
  const scorch = createScorchLayer(scene, { ember: materials.ember });
  const rangePreview = createRangePreview(scene, { rune: materials.rune });

  // Only the warden and the stress swarm cast shadows: the static plaza is merged
  // and frozen, so adding it as a caster would cost a full extra shadow pass.
  if (lighting.shadows) {
    const generator = lighting.shadows;
    for (const child of warden.root.getChildMeshes()) {
      if (child.name.startsWith('wardenGround')) continue; // rings must not cast
      generator.addShadowCaster(child, false);
    }
  }

  let descriptor: QualityDescriptor = qualityDescriptor(options.quality);

  return {
    scene,
    camera,
    arena,
    warden,
    lighting,
    materials,
    textures,
    stress,
    enemies,
    enemyTemplates,
    shards,
    towers,
    projectiles,
    scorch,
    rangePreview,
    floorMesh: arena.floor,
    applyQuality(level: QualityLevel): void {
      descriptor = qualityDescriptor(level);
      lighting.applyQuality(descriptor);
      // Particle budget scales with the tier (docs/03 §5 table).
      shards.density = descriptor.particleMultiplier;
      // Shadows are the only tier-dependent cost left; the toon ramp is baked into
      // vertex colours and therefore identical at every tier.
      const shadowMap = lighting.shadows?.getShadowMap();
      if (shadowMap) shadowMap.refreshRate = descriptor.shadows ? 1 : 0;
    },
    stats(): { meshes: number; materials: number; textures: number; drawCalls: number } {
      return {
        meshes: scene.meshes.length,
        materials: scene.materials.length,
        textures: scene.textures.length,
        // The authoritative draw-call count lives in SceneInstrumentation (debug overlay).
        drawCalls: 0,
      };
    },
    resize(width: number, height: number): void {
      camera.resize(width, height);
    },
    dispose(): void {
      rangePreview.dispose();
      scorch.dispose();
      projectiles.dispose();
      towers.dispose();
      shards.dispose();
      enemies.dispose();
      for (const template of enemyTemplates) template.dispose();
      stress?.dispose();
      warden.dispose();
      arena.dispose();
      lighting.dispose();
      materials.dispose();
      textures.dispose();
      camera.dispose();
      scene.dispose();
      void descriptor;
      void PALETTE;
    },
  };
}
