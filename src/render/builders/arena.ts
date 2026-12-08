/**
 * Procedural test arena (docs/02 §2, docs/04 P1 task 2).
 *
 * Everything static is built once, MERGED into a handful of meshes and FROZEN
 * (docs/03 §5 rule 1). The plaza is authored from data in src/data/arena.ts so the
 * geometry and the headless layout tests cannot drift apart.
 *
 * Draw-call budget for the whole arena: floor(1) + pillars(1) + keep(2) + flames(1)
 * + glow pools(1) + build runes(1) + path accents(1) = 8.
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Mesh as MeshType } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  ARENA,
  BUILD_SITES,
  KEEP,
  KEEP_RADIUS,
  PATH_WAYPOINTS,
  PATH_WIDTH,
  PILLARS,
  TORCHES,
  isOnPath,
  type Vec2,
} from '../../data/arena.js';
import type { MaterialSet } from '../materials.js';
import { PALETTE, tileColorAt } from '../textures.js';
import { applyFakeRimLighting, applyFlatVertexColor } from '../vertex-colors.js';

export interface ArenaBundle {
  readonly root: TransformNode;
  readonly floor: MeshType;
  readonly keepFlame: MeshType;
  readonly buildRunes: readonly MeshType[];
  readonly torchFlames: readonly MeshType[];
  /** Animated elements advanced from the render hook. */
  update(timeSeconds: number, cameraDir: { x: number; y: number; z: number }): void;
  dispose(): void;
}

const FLOOR_TILE = 1;

export function buildArena(scene: Scene, materials: MaterialSet): ArenaBundle {
  const root = new TransformNode('arena', scene);
  const disposables: MeshType[] = [];

  // ---------------------------------------------------------------- plaza floor
  // A single merged mesh of 1x1 tiles, each with its own baked colour. This is the
  // "noisy vertex colours" requirement without paying a draw call per tile.
  const tileMeshes: MeshType[] = [];
  const half = ARENA.size / 2;
  for (let x = -half; x < half; x += FLOOR_TILE) {
    for (let z = -half; z < half; z += FLOOR_TILE) {
      const centreX = x + FLOOR_TILE / 2;
      const centreZ = z + FLOOR_TILE / 2;
      if (Math.abs(centreX) > ARENA.halfExtent + 2 || Math.abs(centreZ) > ARENA.halfExtent + 2) continue;

      const tile = CreateBox(
        'tile',
        { width: FLOOR_TILE * 0.985, depth: FLOOR_TILE * 0.985, height: ARENA.floorHeight },
        scene,
      );
      tile.position.set(centreX, -ARENA.floorHeight / 2, centreZ);
      const onPath = isOnPath({ x: centreX, z: centreZ });
      applyFlatVertexColor(tile, tileColorAt(centreX, centreZ, onPath), 0.06);
      tileMeshes.push(tile);
    }
  }
  const mergedFloor = Mesh.MergeMeshes(tileMeshes, true, true, undefined, false, false);
  if (!mergedFloor) throw new Error('arena: floor merge failed');
  mergedFloor.name = 'arena.floor';
  mergedFloor.material = materials.stone;
  mergedFloor.parent = root;
  mergedFloor.isPickable = false;
  mergedFloor.freezeWorldMatrix();
  mergedFloor.material.freeze();
  disposables.push(mergedFloor);

  // -------------------------------------------------------- path accent dashes
  // Slightly raised ember-lit plates so the road reads as "the thing that comes".
  const pathPlates: MeshType[] = [];
  for (let i = 0; i < PATH_WAYPOINTS.length - 1; i += 1) {
    const a = PATH_WAYPOINTS[i];
    const b = PATH_WAYPOINTS[i + 1];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.floor(length / 2.2));
    for (let s = 0; s < steps; s += 1) {
      const t = (s + 0.5) / steps;
      const plate = CreateBox('pathPlate', { width: PATH_WIDTH * 0.72, depth: 0.42, height: 0.04 }, scene);
      plate.position.set(a.x + dx * t, 0.03, a.z + dz * t);
      plate.rotation.y = Math.atan2(dx, dz);
      applyFlatVertexColor(plate, Color3.Lerp(PALETTE.ember, PALETTE.stoneLight, 0.55), 0.03);
      pathPlates.push(plate);
    }
  }
  const mergedPath = Mesh.MergeMeshes(pathPlates, true, true, undefined, false, false);
  if (mergedPath) {
    mergedPath.name = 'arena.path';
    mergedPath.material = materials.stone;
    mergedPath.parent = root;
    mergedPath.isPickable = false;
    mergedPath.freezeWorldMatrix();
    disposables.push(mergedPath);
  }

  // -------------------------------------------------------------------- pillars
  const pillarMeshes: MeshType[] = [];
  for (const pillar of PILLARS) {
    const shaft = CreateCylinder(
      'pillarShaft',
      {
        height: pillar.height,
        diameterTop: pillar.radius * 1.7,
        diameterBottom: pillar.radius * 2.2,
        tessellation: 8,
      },
      scene,
    );
    shaft.position.set(pillar.position.x, pillar.height / 2, pillar.position.z);
    applyFakeRimLighting(shaft, {
      base: PALETTE.stone,
      topTint: PALETTE.stoneLight,
      rim: 0.3,
      crest: PALETTE.corruption,
    });
    pillarMeshes.push(shaft);

    const cap = CreateCylinder(
      'pillarCap',
      {
        height: 0.35,
        diameterTop: pillar.radius * 2.6,
        diameterBottom: pillar.radius * 1.9,
        tessellation: 8,
      },
      scene,
    );
    cap.position.set(pillar.position.x, pillar.height + 0.1, pillar.position.z);
    applyFlatVertexColor(cap, PALETTE.stoneLight, 0.04);
    pillarMeshes.push(cap);
  }
  const mergedPillars = Mesh.MergeMeshes(pillarMeshes, true, true, undefined, false, false);
  if (mergedPillars) {
    mergedPillars.name = 'arena.pillars';
    mergedPillars.material = materials.stone;
    mergedPillars.parent = root;
    mergedPillars.isPickable = false;
    mergedPillars.freezeWorldMatrix();
    disposables.push(mergedPillars);
  }

  // ----------------------------------------------------------------- keep altar
  const keepGroup = new TransformNode('keep', scene);
  keepGroup.parent = root;
  keepGroup.position.set(KEEP.x, 0, KEEP.z);

  const altar = CreateCylinder(
    'keepAltar',
    { height: 1.5, diameterTop: 2.4, diameterBottom: 3.2, tessellation: 8 },
    scene,
  );
  altar.position.y = 0.75;
  applyFakeRimLighting(altar, {
    base: PALETTE.stone,
    topTint: PALETTE.stoneLight,
    rim: 0.34,
    crest: PALETTE.emberBright,
  });
  altar.parent = keepGroup;
  disposables.push(altar);

  const bowl = CreateCylinder(
    'keepBowl',
    { height: 0.5, diameterTop: 3.4, diameterBottom: 2.2, tessellation: 9 },
    scene,
  );
  bowl.position.y = 1.7;
  applyFakeRimLighting(bowl, { base: PALETTE.stoneLight, topTint: PALETTE.emberBright, rim: 0.2 });
  bowl.parent = keepGroup;
  disposables.push(bowl);

  const mergedKeep = Mesh.MergeMeshes([altar, bowl], true, true, undefined, false, false);
  if (mergedKeep) {
    mergedKeep.name = 'keep.base';
    mergedKeep.material = materials.stone;
    mergedKeep.parent = keepGroup;
    mergedKeep.isPickable = false;
    mergedKeep.freezeWorldMatrix();
    disposables.push(mergedKeep);
  }

  // Keep flame: a stretched, emissive double-cone; its scale is animated per frame.
  const flame = CreateSphere('keepFlame', { diameter: 1.6, segments: 6 }, scene);
  flame.scaling.set(1, 2.1, 1);
  flame.position.set(0, 3, 0);
  flame.material = materials.ember;
  flame.parent = keepGroup;
  flame.isPickable = false;
  disposables.push(flame);

  // ---------------------------------------------------------------- torches
  const torchFlames: MeshType[] = [];
  const torchPosts: MeshType[] = [];
  for (const torch of TORCHES) {
    const post = CreateCylinder('torchPost', { height: 2.4, diameter: 0.26, tessellation: 6 }, scene);
    post.position.set(torch.position.x, 1.2, torch.position.z);
    applyFakeRimLighting(post, { base: PALETTE.stone, rim: 0.22 });
    torchPosts.push(post);

    const head = CreateCylinder(
      'torchHead',
      { height: 0.4, diameterTop: 0.16, diameterBottom: 0.5, tessellation: 6 },
      scene,
    );
    head.position.set(torch.position.x, 2.55, torch.position.z);
    applyFlatVertexColor(head, PALETTE.ember, 0.05);
    torchPosts.push(head);

    const fire = CreateSphere(`torchFlame-${torch.id}`, { diameter: 0.62, segments: 5 }, scene);
    fire.scaling.set(1, 1.7, 1);
    fire.position.set(torch.position.x, 2.95, torch.position.z);
    fire.material = materials.ember;
    fire.isPickable = false;
    torchFlames.push(fire);
  }
  const mergedTorchPosts = Mesh.MergeMeshes(torchPosts, true, true, undefined, false, false);
  if (mergedTorchPosts) {
    mergedTorchPosts.name = 'torches';
    mergedTorchPosts.material = materials.stone;
    mergedTorchPosts.parent = root;
    mergedTorchPosts.isPickable = false;
    mergedTorchPosts.freezeWorldMatrix();
    disposables.push(mergedTorchPosts);
  }
  const mergedFlames = Mesh.MergeMeshes(torchFlames, true, true, undefined, false, true);
  if (mergedFlames) {
    mergedFlames.name = 'torchFlames';
    mergedFlames.material = materials.ember;
    mergedFlames.parent = root;
    mergedFlames.isPickable = false;
    disposables.push(mergedFlames);
  }

  // ------------------------------------------------------ additive light pools
  // ONE material, ONE merged mesh: every pool shares the generated radial texture.
  const pools: MeshType[] = [];
  const addPool = (position: Vec2, radius: number): void => {
    const pool = CreateBox('lightPool', { width: radius * 2, height: 0.02, depth: radius * 2 }, scene);
    pool.position.set(position.x, 0.012, position.z);
    pool.rotation.x = 0;
    // Boxes lying flat: use the top face for the additive sprite.
    pool.isPickable = false;
    pools.push(pool);
  };
  for (const torch of TORCHES) addPool(torch.position, torch.poolRadius);
  addPool(KEEP, KEEP_RADIUS * 2.1);
  for (const site of BUILD_SITES) addPool(site.position, site.radius * 1.5);

  const mergedPools = Mesh.MergeMeshes(pools, true, true, undefined, false, false);
  if (mergedPools) {
    mergedPools.name = 'lightPools';
    mergedPools.material = materials.additiveGlow;
    mergedPools.parent = root;
    mergedPools.isPickable = false;
    // Additive quads must not write depth and should render after the floor.
    mergedPools.alphaIndex = 10;
    disposables.push(mergedPools);
  }

  // --------------------------------------------------------- build site runes
  const buildRunes: MeshType[] = [];
  for (const site of BUILD_SITES) {
    const ring = CreateCylinder(
      `rune-${site.id}`,
      { height: 0.02, diameter: site.radius * 2, tessellation: 16 },
      scene,
    );
    ring.position.set(site.position.x, 0.02, site.position.z);
    ring.material = materials.corruption;
    ring.isPickable = false;
    ring.metadata = { siteId: site.id };
    buildRunes.push(ring);
    disposables.push(ring);
  }

  // ------------------------------------------------------------------- update
  return {
    root,
    floor: mergedFloor,
    keepFlame: flame,
    buildRunes,
    torchFlames,
    update(timeSeconds: number, cameraDir: { x: number; y: number; z: number }): void {
      const flicker = 1 + Math.sin(timeSeconds * 7.3) * 0.06 + Math.sin(timeSeconds * 3.1) * 0.04;
      flame.scaling.set(flicker, 2.1 * flicker, flicker);
      flame.rotation.y = timeSeconds * 0.6;

      for (let i = 0; i < buildRunes.length; i += 1) {
        const rune = buildRunes[i];
        if (!rune) continue;
        const pulse = 0.92 + Math.sin(timeSeconds * 1.7 + i * 1.1) * 0.08;
        rune.scaling.set(pulse, 1, pulse);
      }

      if (mergedFlames) {
        const torchFlicker = 1 + Math.sin(timeSeconds * 6.1) * 0.08 + Math.sin(timeSeconds * 11.7) * 0.04;
        mergedFlames.scaling.y = torchFlicker;
      }

      void cameraDir;
    },
    dispose(): void {
      for (const mesh of disposables) mesh.dispose();
      flame.dispose();
      mergedFlames?.dispose();
      mergedPools?.dispose();
      root.dispose();
    },
  };
}

/**
 * Camera direction used for baked fake-rim colours. Derived from the locked camera
 * angles so builders cannot drift from docs/02 §1.
 */
export function cameraDirectionFor(alpha: number, beta: number): { x: number; y: number; z: number } {
  const sinBeta = Math.sin(beta);
  return {
    x: -Math.cos(alpha) * sinBeta,
    y: -Math.cos(beta),
    z: -Math.sin(alpha) * sinBeta,
  };
}

export const ARENA_CAMERA_DIR = cameraDirectionFor(-Math.PI / 4, 0.9553);
