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
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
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
import { applyFakeRimLighting, applyFlatVertexColor, quantiseToToonStep } from '../vertex-colors.js';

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

export function buildArena(scene: Scene, materials: MaterialSet): ArenaBundle {
  const root = new TransformNode('arena', scene);
  const disposables: MeshType[] = [];

  // ---------------------------------------------------------------- plaza floor
  // ONE flat ground with a dense grid so the baked per-vertex colour can carry the
  // soft noise gradient. Merging hundreds of 1x1 boxes produced coplanar seams and
  // stretched UVs, which read as diagonal striping on a phone; a single subdivided
  // ground plane has neither.
  const FLOOR_SEGMENTS = 88;
  const plaza = CreateGround(
    'arena.floor',
    { width: ARENA.size, height: ARENA.size, subdivisions: FLOOR_SEGMENTS },
    scene,
  );
  plaza.position.y = 0.012;
  applyFloorVertexColors(plaza, FLOOR_SEGMENTS);
  plaza.material = materials.stone;
  plaza.parent = root;
  plaza.isPickable = false;
  plaza.receiveShadows = true;
  plaza.freezeWorldMatrix();
  disposables.push(plaza);

  // A thin stone rim frames the plaza and hides the ground plane's hard edge.
  const rimSegments: MeshType[] = [];
  const rimHalf = ARENA.halfExtent + 1.4;
  for (const [dx, dz, width, depth] of [
    [0, -rimHalf, rimHalf * 2 + 1.2, 1.2],
    [0, rimHalf, rimHalf * 2 + 1.2, 1.2],
    [-rimHalf, 0, 1.2, rimHalf * 2 + 1.2],
    [rimHalf, 0, 1.2, rimHalf * 2 + 1.2],
  ] as const) {
    const block = CreateBox('plazaRim', { width, depth, height: 0.9 }, scene);
    block.position.set(dx, 0.45, dz);
    applyFlatVertexColor(block, PALETTE.stoneDeep, 0.04);
    rimSegments.push(block);
  }
  const mergedRim = Mesh.MergeMeshes(rimSegments, true, true, undefined, false, false);
  if (mergedRim) {
    mergedRim.name = 'arena.rim';
    mergedRim.material = materials.stone;
    mergedRim.parent = root;
    mergedRim.isPickable = false;
    mergedRim.receiveShadows = true;
    mergedRim.freezeWorldMatrix();
    disposables.push(mergedRim);
  }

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

  // Keep flame: a layered flame, not a squashed sphere.
  //   outer shell = orange cone (#FF6A1F), inner core = bright yellow cone (#FFD27A),
  //   plus an additive halo quad so it still glows when GlowLayer is off (quality 0).
  const flameGroup = new TransformNode('keepFlameGroup', scene);
  flameGroup.parent = keepGroup;
  flameGroup.position.set(0, 2.1, 0);

  const shell = CreateCylinder(
    'keepFlameShell',
    { height: 2.9, diameterTop: 0.05, diameterBottom: 1.5, tessellation: 8, cap: 1 },
    scene,
  );
  shell.position.y = 1.45;
  shell.material = materials.flameShell;
  shell.parent = flameGroup;
  shell.isPickable = false;

  const core = CreateCylinder(
    'keepFlameCore',
    { height: 1.9, diameterTop: 0.03, diameterBottom: 0.72, tessellation: 7, cap: 1 },
    scene,
  );
  core.position.y = 1.05;
  core.material = materials.flameCore;
  core.parent = flameGroup;
  core.isPickable = false;

  const keepHalo = CreateBox('keepHalo', { width: 6.4, height: 0.02, depth: 6.4 }, scene);
  keepHalo.position.set(KEEP.x, 0.03, KEEP.z);
  keepHalo.material = materials.additiveGlow;
  keepHalo.isPickable = false;
  keepHalo.alphaIndex = 12;
  keepHalo.parent = root;
  disposables.push(keepHalo);

  // The altar must read as a lit stone structure, so it gets its own emissive rim
  // stones around the bowl instead of relying on the flame alone.
  const altarRunes: MeshType[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const stone = CreateBox('altarRune', { width: 0.28, height: 0.1, depth: 0.52 }, scene);
    stone.position.set(Math.cos(angle) * 1.42, 1.86, Math.sin(angle) * 1.42);
    stone.rotation.y = -angle;
    stone.material = materials.ember;
    stone.parent = keepGroup;
    stone.isPickable = false;
    altarRunes.push(stone);
  }

  // ---------------------------------------------------------------- torches
  // Each torch gets a two-layer flame (orange shell + yellow core). They share two
  // materials and are merged per layer, so a dozen flames still cost 2 draw calls.
  const torchFlames: MeshType[] = [];
  const shellFlames: MeshType[] = [];
  const coreFlames: MeshType[] = [];
  const torchPosts: MeshType[] = [];
  for (const torch of TORCHES) {
    const post = CreateCylinder('torchPost', { height: 2.4, diameter: 0.26, tessellation: 6 }, scene);
    post.position.set(torch.position.x, 1.2, torch.position.z);
    applyFakeRimLighting(post, { base: PALETTE.stone, rim: 0.22, toon: false });
    torchPosts.push(post);

    const head = CreateCylinder(
      'torchHead',
      { height: 0.4, diameterTop: 0.16, diameterBottom: 0.5, tessellation: 6 },
      scene,
    );
    head.position.set(torch.position.x, 2.55, torch.position.z);
    applyFlatVertexColor(head, PALETTE.ember, 0.05);
    torchPosts.push(head);

    const shellFlame = CreateCylinder(
      `torchFlameShell-${torch.id}`,
      { height: 1.1, diameterTop: 0.02, diameterBottom: 0.5, tessellation: 6, cap: 1 },
      scene,
    );
    shellFlame.position.set(torch.position.x, 3.05, torch.position.z);
    shellFlame.material = materials.flameShell;
    shellFlame.isPickable = false;
    shellFlames.push(shellFlame);

    const coreFlame = CreateCylinder(
      `torchFlameCore-${torch.id}`,
      { height: 0.66, diameterTop: 0.01, diameterBottom: 0.24, tessellation: 5, cap: 1 },
      scene,
    );
    coreFlame.position.set(torch.position.x, 2.92, torch.position.z);
    coreFlame.material = materials.flameCore;
    coreFlame.isPickable = false;
    coreFlames.push(coreFlame);
    torchFlames.push(shellFlame);

    // Ember sparks: three tiny emissive boxes per torch, merged with the core group.
    for (let i = 0; i < 3; i += 1) {
      const spark = CreateBox('emberSpark', { width: 0.06, height: 0.06, depth: 0.06 }, scene);
      const angle = (i / 3) * Math.PI * 2 + TORCHES.indexOf(torch);
      spark.position.set(
        torch.position.x + Math.cos(angle) * 0.22,
        3.4 + i * 0.22,
        torch.position.z + Math.sin(angle) * 0.22,
      );
      spark.material = materials.flameCore;
      spark.isPickable = false;
      coreFlames.push(spark);
    }
  }
  const mergedTorchPosts = Mesh.MergeMeshes(torchPosts, true, true, undefined, false, false);
  if (mergedTorchPosts) {
    mergedTorchPosts.name = 'torches';
    mergedTorchPosts.material = materials.stone;
    mergedTorchPosts.parent = root;
    mergedTorchPosts.isPickable = false;
    mergedTorchPosts.receiveShadows = true;
    mergedTorchPosts.freezeWorldMatrix();
    disposables.push(mergedTorchPosts);
  }
  const mergedShells = Mesh.MergeMeshes(shellFlames, true, true, undefined, false, true);
  if (mergedShells) {
    mergedShells.name = 'torchFlameShells';
    mergedShells.material = materials.flameShell;
    mergedShells.parent = root;
    mergedShells.isPickable = false;
    mergedShells.alphaIndex = 6;
    disposables.push(mergedShells);
  }
  const mergedCores = Mesh.MergeMeshes(coreFlames, true, true, undefined, false, true);
  if (mergedCores) {
    mergedCores.name = 'torchFlameCores';
    mergedCores.material = materials.flameCore;
    mergedCores.parent = root;
    mergedCores.isPickable = false;
    mergedCores.alphaIndex = 7;
    disposables.push(mergedCores);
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
  // A solid disc read as a purple puddle. Instead: a low stone ring (torus) with a
  // glowing rune ring floating just inside it, so the site reads as "socket", not
  // "paint". Both stay merged per group: stone rings in one mesh, rune rings in one.
  const stoneRings: MeshType[] = [];
  const runeRings: MeshType[] = [];
  const buildRunes: MeshType[] = [];
  for (const site of BUILD_SITES) {
    const torus = CreateTorus(
      `siteRing-${site.id}`,
      { diameter: site.radius * 2, thickness: 0.26, tessellation: 20 },
      scene,
    );
    torus.position.set(site.position.x, 0.16, site.position.z);
    // CreateTorus already lies in the XZ plane; rotating it 90° stood the ring up
    // on edge like an arch (the bug seen in the phone screenshots).
    torus.rotation.x = 0;
    applyFakeRimLighting(torus, {
      base: PALETTE.stoneLight,
      topTint: PALETTE.stone,
      rim: 0.28,
      toon: false,
    });
    stoneRings.push(torus);

    // Hollow rune ring: a thinner torus with an emissive material, floated inside.
    const rune = CreateTorus(
      `rune-${site.id}`,
      { diameter: site.radius * 1.62, thickness: 0.055, tessellation: 22 },
      scene,
    );
    rune.position.set(site.position.x, 0.075, site.position.z);
    // Flat on the floor (XZ), never bolted to a wall: towers are built on top.
    rune.rotation.x = 0;
    rune.material = materials.rune;
    rune.isPickable = false;
    rune.metadata = { siteId: site.id };
    runeRings.push(rune);

    // Second, inner ring: the hollow core that pulses when a tower can be built.
    const inner = CreateTorus(
      `runeInner-${site.id}`,
      { diameter: site.radius * 0.66, thickness: 0.045, tessellation: 18 },
      scene,
    );
    inner.position.set(site.position.x, 0.075, site.position.z);
    inner.rotation.x = 0;
    inner.material = materials.rune;
    inner.isPickable = false;
    runeRings.push(inner);
  }

  const mergedStoneRings = Mesh.MergeMeshes(stoneRings, true, true, undefined, false, false);
  if (mergedStoneRings) {
    mergedStoneRings.name = 'arena.siteRings';
    mergedStoneRings.material = materials.stone;
    mergedStoneRings.parent = root;
    mergedStoneRings.isPickable = false;
    mergedStoneRings.receiveShadows = true;
    mergedStoneRings.freezeWorldMatrix();
    disposables.push(mergedStoneRings);
  }

  // Rune rings stay as individual meshes on purpose: each site must be able to
  // pulse independently (and, in P3, to show a range preview for its own tower).
  // They share ONE material, so the cost is draw calls only, not shader switches.
  for (const rune of runeRings) {
    rune.parent = root;
    rune.alphaIndex = 5;
    disposables.push(rune);
    buildRunes.push(rune);
  }

  // ------------------------------------------------------------------- update
  return {
    root,
    floor: plaza,
    keepFlame: shell,
    buildRunes,
    torchFlames,
    update(timeSeconds: number, cameraDir: { x: number; y: number; z: number }): void {
      // Layered flame: the shell breathes slower and wider than the bright core, so
      // the two cones never move in lockstep (that is what reads as "fire").
      const shellFlicker = 1 + Math.sin(timeSeconds * 7.3) * 0.07 + Math.sin(timeSeconds * 3.1) * 0.05;
      const coreFlicker = 1 + Math.sin(timeSeconds * 9.7 + 1.1) * 0.1 + Math.sin(timeSeconds * 4.3) * 0.04;
      flameGroup.rotation.y = timeSeconds * 0.45;
      shell.scaling.set(shellFlicker, shellFlicker, shellFlicker);
      core.scaling.set(coreFlicker * 0.95, coreFlicker * 1.08, coreFlicker * 0.95);
      core.rotation.y = -timeSeconds * 0.8;

      // Torch flames share their merged meshes; scaling Y only keeps them anchored.
      if (mergedShells) {
        mergedShells.scaling.y = 1 + Math.sin(timeSeconds * 6.1) * 0.09 + Math.sin(timeSeconds * 11.7) * 0.04;
      }
      if (mergedCores) {
        mergedCores.scaling.y = 1 + Math.sin(timeSeconds * 8.3 + 0.6) * 0.12;
      }

      for (const rune of buildRunes) {
        const pulse = 0.97 + Math.sin(timeSeconds * 1.7) * 0.03;
        rune.scaling.set(pulse, 1, pulse);
      }

      void cameraDir;
    },
    dispose(): void {
      for (const mesh of disposables) mesh.dispose();
      flameGroup.dispose();
      root.dispose();
    },
  };
}

/**
 * Bakes the plaza colour into the ground's vertex colours.
 *
 * Requirements: soft noisy variation on the TOP surface only (a ground plane has no
 * other surface), no per-tile seams, and toon-quantised luminance so the plaza reads
 * as three flat bands exactly like the props. Elevation stays perfectly flat — any
 * height jitter would reintroduce z-fighting and moire under the isometric camera.
 */
function applyFloorVertexColors(ground: MeshType, subdivisions: number): void {
  const positions = ground.getVerticesData('position');
  const normals = ground.getVerticesData('normal');
  if (!positions) return;

  const count = positions.length / 3;
  const colors = new Float32Array(count * 4);
  const step = (ARENA.size / subdivisions) * 0.35;

  for (let i = 0; i < count; i += 1) {
    const p = i * 3;
    const x = positions[p] ?? 0;
    const z = positions[p + 2] ?? 0;
    const ny = normals ? Math.abs(normals[p + 1] ?? 1) : 1;

    const onPath = isOnPath({ x, z });
    const base = tileColorAt(x * step * 0.08, z * step * 0.08, onPath);

    // Distance falloff: the plaza darkens toward the rim, which frames the play space.
    const edge = Math.min(1, Math.hypot(x, z) / (ARENA.halfExtent * 1.12));
    const shade = quantiseToToonStep(0.92 - edge * 0.34) * (ny > 0.5 ? 1 : 0.6);

    colors[i * 4] = Math.min(1, base.r * shade);
    colors[i * 4 + 1] = Math.min(1, base.g * shade);
    colors[i * 4 + 2] = Math.min(1, base.b * shade);
    colors[i * 4 + 3] = 1;
  }

  ground.setVerticesData('color', colors, false, 4);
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
