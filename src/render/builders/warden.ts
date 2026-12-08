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
  /** World position (y = 0) — the sim owns this in P2; P1 moves it with input. */
  readonly position: Vector3;
  /** Facing angle in radians (0 = +Z, screen-down-ish on the isometric view). */
  facing: number;
  /** Normalized locomotion 0..1, used to blend idle sway into the walk cycle. */
  speed: number;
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
  applyFakeRimLighting(cloak, { base: PALETTE.stoneDeep, topTint: PALETTE.stone, rim: 0.42, depth: 0.75 });
  cloak.parent = cloakPivot;
  cloak.material = materials.warden;
  meshes.push(cloak);

  // --- hood + head ---------------------------------------------------------
  const hood = CreateSphere('wardenHood', { diameter: 0.68, segments: 6 }, scene);
  hood.position.y = 1.95;
  hood.scaling.set(1, 0.92, 1.06);
  applyFakeRimLighting(hood, { base: PALETTE.stoneDeep, topTint: PALETTE.stoneLight, rim: 0.4 });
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

  const edge = CreateBox('bladeEdge', { width: 0.045, height: 1.05, depth: 0.045 }, scene);
  edge.position.set(0.032, 0.84, 0);
  edge.material = materials.ember;
  edge.parent = armPivot;
  meshes.push(edge);

  // --------------------------------------------------------------- animation
  let stride = 0;
  let lean = 0;

  return {
    root,
    position: root.position,
    facing: 0,
    speed: 0,
    emissiveMaterial: eyeMaterial,
    update(dt: number, timeSeconds: number): void {
      const speed = this.speed;
      stride += dt * (2.2 + speed * 7.5);

      const walkBob = Math.sin(stride * 2) * 0.055 * speed;
      const idleBob = Math.sin(timeSeconds * 1.9) * 0.018;
      root.position.y = walkBob + idleBob;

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
      const swing = Math.sin(stride * 2) * 0.12 * speed;
      shoulders[0]?.rotation.set(swing, 0, 0);
      shoulders[1]?.rotation.set(-swing, 0, 0);

      // Weapon: idle sway while standing, held steady while moving.
      armPivot.rotation.x = -0.28 + Math.sin(stride * 2 + 0.4) * 0.09 * speed;
      armPivot.rotation.z = -0.34 + Math.sin(timeSeconds * 1.3) * 0.035;

      // Eyes breathe, never fully off (docs/02 §13: no flash faster than 3/s).
      const glow = 0.86 + Math.sin(timeSeconds * 2.1) * 0.14;
      eyeMaterial.emissiveColor = PALETTE.emberCore.scale(glow);
    },
    setPosition(x: number, z: number): void {
      root.position.x = x;
      root.position.z = z;
    },
    dispose(): void {
      for (const mesh of meshes) mesh.dispose();
      eyeMaterial.dispose();
      cloakPivot.dispose();
      armPivot.dispose();
      root.dispose();
    },
  };
}
