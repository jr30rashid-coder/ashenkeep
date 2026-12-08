/**
 * Procedural tower bodies (docs/02 §5, docs/04 P3 task 2).
 *
 * Two silhouettes, deliberately different at a glance on a 6" phone:
 *   Ballista — a squat stone plinth with a horizontal bolt rail and two upright arms;
 *   Ember Mortar — a plinth with a wide, upward-tilted barrel and a glowing throat.
 *
 * Each tower is a small `TransformNode` with two merged children (stone body + ember
 * accents), so a built tower costs TWO draw calls and no per-mesh animation. The pivot
 * (the part that recoils when the tower fires) is a separate child that only ever gets
 * `scaling`/`rotation` touched, which never re-uploads a buffer.
 *
 * All six build sites reuse ONE template pair: towers are instanced by parenting the
 * same merged geometry per site, so a full board is 2 x 6 = 12 draw calls and the
 * geometry exists once in memory.
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { applyFlatVertexColor, applyFakeRimLighting } from '../vertex-colors.js';
import { PALETTE } from '../textures.js';

export interface TowerSlotVisual {
  readonly siteId: string;
  /** Root of the tower; hidden until the site is built on. */
  readonly root: TransformNode;
  /** Recoiling part (barrel/rail). */
  readonly pivot: TransformNode;
  show(defId: string): void;
  hide(): void;
  /** Fired by the render layer: a short recoil + squash. */
  recoil(): void;
  update(dt: number, timeSeconds: number): void;
}

export interface TowersBundle {
  readonly slots: readonly TowerSlotVisual[];
  update(dt: number, timeSeconds: number): void;
  dispose(): void;
}

interface Template {
  readonly body: Mesh;
  readonly accent: Mesh;
  /** Y of the pivot the barrel sits on (docs/02 §5 pivot heights). */
  readonly pivotY: number;
}

const RECOIL_SECONDS = 0.22;

export function buildTowers(
  scene: Scene,
  materials: { readonly stone: StandardMaterial; readonly ember: StandardMaterial },
  sites: readonly { readonly id: string; readonly position: { readonly x: number; readonly z: number } }[],
): TowersBundle {
  // Build templates ONCE, then disable them: they are the geometry source for clones.
  const templates: Record<string, Template> = {
    ballista: buildBallista(scene, materials),
    'ember-mortar': buildMortar(scene, materials),
  };
  for (const template of Object.values(templates)) {
    template.body.setEnabled(false);
    template.accent.setEnabled(false);
  }

  const slots: TowerSlotVisual[] = sites.map((site) => createSlot(scene, site, templates));

  return {
    slots,
    update(dt: number, timeSeconds: number): void {
      for (const slot of slots) slot.update(dt, timeSeconds);
    },
    dispose(): void {
      for (const slot of slots) {
        slot.root.dispose();
      }
      for (const template of Object.values(templates)) {
        template.body.dispose();
        template.accent.dispose();
      }
    },
  };
}

function createSlot(
  scene: Scene,
  site: { readonly id: string; readonly position: { readonly x: number; readonly z: number } },
  templates: Record<string, Template>,
): TowerSlotVisual {
  const root = new TransformNode(`tower.${site.id}`, scene);
  root.position.set(site.position.x, 0, site.position.z);
  root.setEnabled(false);

  let defId: string | null = null;
  let body: Mesh | null = null;
  let accent: Mesh | null = null;
  let pivot: TransformNode | null = null;
  let recoilLeft = 0;

  const clear = (): void => {
    body?.dispose();
    accent?.dispose();
    pivot?.dispose();
    body = null;
    accent = null;
    pivot = null;
  };

  const api: TowerSlotVisual = {
    siteId: site.id,
    root,
    get pivot(): TransformNode {
      // `pivot` is created in show(); the interface exposes a stable placeholder so
      // the camera/render code can read it without a null check.
      return pivot ?? root;
    },
    show(nextDefId: string): void {
      const template = templates[nextDefId];
      if (!template) return;
      if (defId === nextDefId && body) {
        root.setEnabled(true);
        return;
      }
      clear();
      defId = nextDefId;
      body = template.body.clone(`${site.id}.body`, root);
      body.setEnabled(true);
      accent = template.accent.clone(`${site.id}.accent`, root);
      accent.setEnabled(true);
      pivot = new TransformNode(`${site.id}.pivot`, scene);
      pivot.parent = root;
      pivot.position.y = template.pivotY;
      // Attach the visible barrel/rail to the pivot: cloning the body again would
      // double the geometry, so the accent rides the pivot and the body stays flat.
      accent.parent = pivot;
      root.setEnabled(true);
      recoilLeft = 0;
    },
    hide(): void {
      clear();
      defId = null;
      root.setEnabled(false);
    },
    recoil(): void {
      recoilLeft = RECOIL_SECONDS;
    },
    update(dt: number, timeSeconds: number): void {
      if (recoilLeft <= 0) return;
      recoilLeft = Math.max(0, recoilLeft - dt);
      const t = recoilLeft / RECOIL_SECONDS; // 1 -> 0
      // A single ease-out kick: back along -Z and a small squash, no spring.
      const kick = t * t;
      if (pivot) {
        pivot.position.z = -kick * 0.34;
        pivot.rotation.x = kick * 0.12;
      }
      const squash = 1 + Math.sin((1 - t) * Math.PI) * 0.06;
      root.scaling.set(1 / squash, squash, 1 / squash);
      if (recoilLeft === 0 && pivot) {
        pivot.position.z = 0;
        pivot.rotation.x = 0;
        root.scaling.set(1, 1, 1);
      }
      void timeSeconds;
    },
  };

  return api;
}

function buildBallista(
  scene: Scene,
  materials: { readonly stone: StandardMaterial; readonly ember: StandardMaterial },
): Template {
  const bodyParts: Mesh[] = [];
  const accentParts: Mesh[] = [];

  // Plinth: two stacked drums, wider at the base (reads as "built on the rune").
  const base = CreateCylinder(
    'ballistaBase',
    { height: 0.34, diameterTop: 1.5, diameterBottom: 1.9, tessellation: 8 },
    scene,
  );
  base.position.y = 0.17;
  bodyParts.push(base);

  const collar = CreateCylinder(
    'ballistaCollar',
    { height: 0.22, diameterTop: 1.05, diameterBottom: 1.4, tessellation: 8 },
    scene,
  );
  collar.position.y = 0.45;
  bodyParts.push(collar);

  // Bolt rail (the recoiling part) and two upright arms.
  const rail = CreateBox('ballistaRail', { width: 0.36, height: 0.16, depth: 2.5 }, scene);
  rail.position.set(0, 0.08, -0.4);
  accentParts.push(rail);

  for (const side of [-1, 1]) {
    const arm = CreateBox('ballistaArm', { width: 0.13, height: 1.05, depth: 0.22 }, scene);
    arm.position.set(side * 0.62, 0.62, -0.1);
    arm.rotation.z = side * 0.24;
    bodyParts.push(arm);
  }

  // Ember sight: a small glowing ring at the string.
  const sight = CreateTorus('ballistaSight', { diameter: 0.42, thickness: 0.05, tessellation: 12 }, scene);
  sight.rotation.x = Math.PI / 2;
  sight.position.set(0, 0.12, 0.72);
  accentParts.push(sight);

  const body = merge(bodyParts, 'tower.ballista.body', scene);
  applyFakeRimLighting(body, { base: PALETTE.stone, rim: 0.34, depth: 0.6 });
  body.material = materials.stone;

  const accent = merge(accentParts, 'tower.ballista.accent', scene);
  applyFlatVertexColor(accent, PALETTE.emberBright.clone().scale(0.9));
  accent.material = materials.ember;

  return { body, accent, pivotY: 0.52 };
}

function buildMortar(
  scene: Scene,
  materials: { readonly stone: StandardMaterial; readonly ember: StandardMaterial },
): Template {
  const bodyParts: Mesh[] = [];
  const accentParts: Mesh[] = [];

  const base = CreateCylinder(
    'mortarBase',
    { height: 0.3, diameterTop: 1.7, diameterBottom: 2, tessellation: 8 },
    scene,
  );
  base.position.y = 0.15;
  bodyParts.push(base);

  const ring = CreateCylinder(
    'mortarRing',
    { height: 0.2, diameterTop: 1.25, diameterBottom: 1.5, tessellation: 8 },
    scene,
  );
  ring.position.y = 0.4;
  bodyParts.push(ring);

  // The barrel: tilted, wide-mouthed, and the part that kicks on fire.
  const barrel = CreateCylinder(
    'mortarBarrel',
    { height: 1.5, diameterTop: 0.82, diameterBottom: 0.56, tessellation: 10 },
    scene,
  );
  barrel.position.set(0, 0.55, 0);
  barrel.rotation.x = 0.42;
  accentParts.push(barrel);

  // Throat glow: a short emissive ring inside the mouth.
  const throat = CreateCylinder(
    'mortarThroat',
    { height: 0.1, diameterTop: 0.62, diameterBottom: 0.62, tessellation: 10 },
    scene,
  );
  throat.position.set(0, 1.28, -0.3);
  throat.rotation.x = 0.42;
  accentParts.push(throat);

  // Powder barrel + brace: the silhouette cue that says "this one lobs".
  const brace = CreateBox('mortarBrace', { width: 0.24, height: 0.8, depth: 0.24 }, scene);
  brace.position.set(0.58, 0.5, 0.34);
  brace.rotation.z = -0.3;
  bodyParts.push(brace);

  const body = merge(bodyParts, 'tower.mortar.body', scene);
  applyFakeRimLighting(body, { base: PALETTE.stone, rim: 0.34, depth: 0.6 });
  body.material = materials.stone;

  const accent = merge(accentParts, 'tower.mortar.accent', scene);
  applyFlatVertexColor(accent, PALETTE.corruption.clone().scale(0.85));
  accent.material = materials.ember;

  return { body, accent, pivotY: 0.3 };
}

function merge(parts: Mesh[], name: string, scene: Scene): Mesh {
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
  if (!merged) throw new Error(`Failed to merge "${name}"`);
  merged.name = name;
  merged.isPickable = false;
  merged.parent = null;
  void scene;
  return merged;
}
