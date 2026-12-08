/**
 * Procedural Warden (docs/02 §2.1, §3).
 *
 * Anatomy, all from primitives, no skeleton:
 *   tapered cylinder body · conical cloak · hood · two pauldrons · blade with an
 *   emissive edge · two emissive eyes.
 *
 * Animation is pure sine math driven by a normalized speed and a stride phase
 * (walk bob, lean into movement, cloak sway, blade sway). Nothing here allocates
 * per frame: all transforms are written onto existing nodes.
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { MaterialSet } from '../materials.js';
import { PALETTE } from '../textures.js';
import { applyFakeRimLighting, applyFlatVertexColor } from '../vertex-colors.js';

export interface WardenVisual {
  readonly root: TransformNode;
  /** Additive gold ring on the floor: allies get a gold ring, enemies a violet bar
   *  (docs/02 §2 "reading rule"), and it must be visible at quality 0. */
  readonly groundRing: Mesh;
  /** Ring under the enemy currently targeted by the automatic attack. */
  readonly targetRing: Mesh;
  /** World position (y = 0) — the sim owns this in P2; P1 moves it with input. */
  readonly position: Vector3;
  /** Facing angle in radians (0 = +Z, screen-down-ish on the isometric view). */
  facing: number;
  /** Normalized locomotion 0..1, used to blend idle sway into the walk cycle. */
  speed: number;
  /** 0..1 progress of the current swing; 0 when idle (drives the blade arc). */
  swing: number;
  /** True while dashing: the body stretches forward (docs/02 §13). */
  dashing: boolean;
  /** True while down: the warden slumps and the eyes dim. */
  down: boolean;
  /** 0..1 red tint of the body after a hit (decays in the caller). */
  hurt: number;
  /** Set by the renderer when a target is in range: the ground ring brightens. */
  targetRingVisible: boolean;
  /** Eyes / blade emissive material so a future hit-flash can pulse it. */
  readonly emissiveMaterial: StandardMaterial;
  update(dt: number, timeSeconds: number): void;
  setPosition(x: number, z: number): void;
  dispose(): void;
}

export function buildWarden(scene: Scene, materials: MaterialSet): WardenVisual {
  const root = new TransformNode('warden', scene);
  root.position.set(0, 0, 8);

  const meshes: Mesh[] = [];
  const ringMeshes: Mesh[] = [];

  // --- body: tapered cylinder, wider at the shoulders -----------------------
  const body = CreateCylinder(
    'wardenBody',
    { height: 1.3, diameterTop: 0.78, diameterBottom: 0.5, tessellation: 8 },
    scene,
  );
  body.position.y = 1.15;
  applyFakeRimLighting(body, {
    base: PALETTE.stone,
    topTint: PALETTE.stoneLight,
    rim: 0.34,
    crest: PALETTE.emberBright,
  });
  body.parent = root;
  body.material = materials.warden;
  meshes.push(body);

  // --- cloak: an open cone, kept as its own node so it can sway -------------
  const cloakPivot = new TransformNode('cloakPivot', scene);
  cloakPivot.parent = root;
  cloakPivot.position.y = 1.5;
  const cloak = CreateCylinder(
    'wardenCloak',
    { height: 1.5, diameterTop: 0.52, diameterBottom: 1.35, tessellation: 9 },
    scene,
  );
  cloak.position.y = -0.72;
  // The cloak is the silhouette that carries the warden at quality 0: deep base,
  // strong rim, no toon banding so the edge stays a clean continuous line.
  applyFakeRimLighting(cloak, {
    base: PALETTE.stoneDeep,
    topTint: PALETTE.stoneLight,
    rim: 0.95,
    depth: 0.85,
    toon: false,
  });
  cloak.parent = cloakPivot;
  cloak.material = materials.warden;
  meshes.push(cloak);

  // --- hood + head ---------------------------------------------------------
  const hood = CreateSphere('wardenHood', { diameter: 0.68, segments: 6 }, scene);
  hood.position.y = 1.95;
  hood.scaling.set(1, 0.92, 1.06);
  applyFakeRimLighting(hood, { base: PALETTE.stoneDeep, topTint: PALETTE.stoneLight, rim: 0.8, toon: false });
  hood.parent = root;
  hood.material = materials.warden;
  meshes.push(hood);

  // --- eyes: emissive, the only bright thing on the silhouette -------------
  const eyeMaterial = materials.ember.clone('mat.wardenEyes');
  eyeMaterial.emissiveColor = PALETTE.emberCore.clone();
  eyeMaterial.diffuseColor = Color3.Black();
  eyeMaterial.freeze();
  for (const side of [-1, 1]) {
    const eye = CreateBox('wardenEye', { width: 0.1, height: 0.05, depth: 0.04 }, scene);
    eye.position.set(0.14 * side, 1.97, 0.31);
    eye.material = eyeMaterial;
    eye.parent = root;
    meshes.push(eye);
  }

  // --- pauldrons -----------------------------------------------------------
  const shoulders: Mesh[] = [];
  for (const side of [-1, 1]) {
    const pauldron = CreateSphere('wardenPauldron', { diameter: 0.46, segments: 5 }, scene);
    pauldron.position.set(0.44 * side, 1.68, 0);
    pauldron.scaling.set(1.1, 0.72, 1.1);
    applyFakeRimLighting(pauldron, { base: PALETTE.stoneLight, topTint: PALETTE.emberBright, rim: 0.3 });
    pauldron.parent = root;
    pauldron.material = materials.warden;
    shoulders.push(pauldron);
    meshes.push(pauldron);
  }

  // --- blade: pivots at the right hand, emissive edge ----------------------
  const armPivot = new TransformNode('weaponPivot', scene);
  armPivot.parent = root;
  armPivot.position.set(0.5, 1.5, 0.1);

  const grip = CreateCylinder('bladeGrip', { height: 0.3, diameter: 0.1, tessellation: 5 }, scene);
  grip.position.y = 0.1;
  grip.material = materials.warden;
  grip.parent = armPivot;
  meshes.push(grip);

  const blade = CreateBox('blade', { width: 0.1, height: 1.15, depth: 0.035 }, scene);
  blade.position.y = 0.86;
  applyFlatVertexColor(blade, PALETTE.stoneLight, 0.05);
  blade.material = materials.warden;
  blade.parent = armPivot;
  meshes.push(blade);

  // Wider, brighter edge so the weapon separates from the dark floor.
  const edge = CreateBox('bladeEdge', { width: 0.075, height: 1.12, depth: 0.06 }, scene);
  edge.position.set(0.045, 0.84, 0);
  edge.material = materials.ember;
  edge.parent = armPivot;
  meshes.push(edge);

  // ------------------------------------------------- gold ground ring (ally mark)
  // Torus lying flat, additive gold, parented to the ROOT but with its Y pinned to
  // the floor on every frame so the walk bob never lifts the ring off the ground.
  const ring = CreateTorus('wardenGroundRing', { diameter: 2.5, thickness: 0.085, tessellation: 36 }, scene);
  // Torus geometry is authored in XZ: no rotation keeps the ally ring on the floor.
  ring.rotation.x = 0;
  ring.position.y = 0.035;
  ring.material = materials.goldRing;
  ring.isPickable = false;
  ring.parent = root;
  ringMeshes.push(ring);

  // A wider, fainter halo sells the ring at quality 0 without any glow layer.
  const halo = CreateTorus('wardenGroundHalo', { diameter: 2.9, thickness: 0.05, tessellation: 36 }, scene);
  halo.rotation.x = 0;
  halo.position.y = 0.02;
  halo.material = materials.goldRing;
  halo.isPickable = false;
  halo.parent = root;
  ringMeshes.push(halo);

  // --------------------------------------------------- target ring (docs/02 §2)
  // The enemy the warden is attacking gets a thinner, cooler ring so the ally ring
  // (gold) and the target ring never read as the same thing.
  const targetRing = CreateTorus(
    'wardenTargetRing',
    { diameter: 1.75, thickness: 0.05, tessellation: 28 },
    scene,
  );
  targetRing.rotation.x = 0;
  targetRing.position.y = 0.03;
  targetRing.material = materials.ember;
  targetRing.isPickable = false;
  targetRing.isVisible = false;
  targetRing.parent = root;
  ringMeshes.push(targetRing);

  // --------------------------------------------------------------- animation
  let stride = 0;
  let lean = 0;

  return {
    root,
    groundRing: ring,
    targetRing,
    position: root.position,
    facing: 0,
    speed: 0,
    swing: 0,
    dashing: false,
    down: false,
    hurt: 0,
    targetRingVisible: false,
    emissiveMaterial: eyeMaterial,
    update(dt: number, timeSeconds: number): void {
      const speed = this.speed;
      stride += dt * (2.2 + speed * 7.5);

      const walkBob = Math.sin(stride * 2) * 0.055 * speed;
      const idleBob = Math.sin(timeSeconds * 1.9) * 0.018;
      // Down: the whole silhouette sinks into the floor instead of disappearing.
      const downSink = this.down ? -0.42 : 0;
      root.position.y = walkBob + idleBob + downSink;
      // Counter the parent bob so the ring stays glued to the floor.
      ring.position.y = 0.035 - root.position.y;
      halo.position.y = 0.02 - root.position.y;
      const ringPulse = 1 + Math.sin(timeSeconds * 2.2) * 0.025;
      ring.scaling.set(ringPulse, ringPulse, 1);

      // Lean into the movement direction, springy so it feels alive.
      const targetLean = speed * 0.16;
      lean += (targetLean - lean) * Math.min(1, dt * 8);
      body.rotation.x = lean * Math.cos(this.facing) * -1;
      body.rotation.z = lean * Math.sin(this.facing);
      cloakPivot.rotation.x = lean * Math.cos(this.facing) * -0.8;

      // Cloak sway: trailing behind the movement plus a slow breeze.
      cloak.rotation.x = 0.05 + speed * 0.24 + Math.sin(timeSeconds * 2.3) * 0.03;
      cloak.rotation.z = Math.sin(timeSeconds * 1.5 + 0.7) * 0.05;

      // Shoulder counter-rotation gives the walk a readable cadence.
      const shoulderSwing = Math.sin(stride * 2) * 0.12 * speed;
      shoulders[0]?.rotation.set(shoulderSwing, 0, 0);
      shoulders[1]?.rotation.set(-shoulderSwing, 0, 0);

      // Weapon: idle sway while standing, held steady while moving.
      // A swing sweeps the blade through a 100° arc in 0.18s — same angle the
      // simulation uses, so the hit you see is the hit you deal.
      const swingPhase = Math.max(0, Math.min(1, this.swing));
      const swingArc = Math.sin(swingPhase * Math.PI) * 1.75;
      armPivot.rotation.x = -0.28 + Math.sin(stride * 2 + 0.4) * 0.09 * speed - swingArc * 0.55;
      armPivot.rotation.z = -0.34 + Math.sin(timeSeconds * 1.3) * 0.035 + swingArc * 0.5;

      // Dash: stretch along the facing and tilt forward (docs/02 §13 squash/stretch).
      const dashStretch = this.dashing ? 1.18 : 1;
      body.scaling.set(this.dashing ? 0.86 : 1, this.dashing ? 0.94 : 1, dashStretch);
      cloak.scaling.set(this.dashing ? 0.9 : 1, this.dashing ? 0.88 : 1, this.dashing ? 1.22 : 1);

      // Down / hurt: the eyes fade, the ring dims, the silhouette leans.
      const hurtPulse = this.hurt > 0 ? 1 + this.hurt * 0.5 : 1;
      ring.isVisible = !this.down;
      halo.isVisible = this.down ? false : true;

      // Target ring: shows on the enemy being hit, at floor level, so the player can
      // read WHO the automatic attack chose (docs/02 §2).
      targetRing.isVisible = this.targetRingVisible && !this.down;
      if (targetRing.isVisible) {
        const pulse = 1 + Math.sin(timeSeconds * 6) * 0.06;
        targetRing.scaling.set(pulse, 1, pulse);
      }
      void hurtPulse;

      // Eyes breathe, never fully off (docs/02 §13: no flash faster than 3/s).
      // When down they collapse to a dying ember so the state is unmistakable.
      const glow = this.down ? 0.22 : 0.86 + Math.sin(timeSeconds * 2.1) * 0.14;
      eyeMaterial.emissiveColor = PALETTE.emberCore.scale(glow);
    },
    setPosition(x: number, z: number): void {
      root.position.x = x;
      root.position.z = z;
    },
    dispose(): void {
      for (const mesh of ringMeshes) mesh.dispose();
      for (const mesh of meshes) mesh.dispose();
      eyeMaterial.dispose();
      cloakPivot.dispose();
      armPivot.dispose();
      root.dispose();
    },
  };
}
