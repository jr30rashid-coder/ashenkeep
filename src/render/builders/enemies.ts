/**
 * Procedural enemy templates (docs/02 §2.1, §6).
 *
 * One merged body mesh per enemy TYPE, rendered as thin instances: Ghoul and Hound
 * each cost two draw calls (body + glowing eyes) for the entire wave, no matter how
 * many are alive (docs/03 §5 rule 2).
 *
 * The body template bakes GREYSCALE toon bands, and the per-instance colour buffer
 * supplies the corruption tint, the 60ms hit flash and the health-driven dimming.
 * The eye template is emissive and always bright, so the "reading rule" of docs/02 §2
 * (enemies = glowing red eyes) survives even at quality 0.
 *
 * Silhouettes are deliberately different at 0.9u on a 6" phone:
 *   Ghoul — hunched body, two long reaching arms (reads as "leaning");
 *   Hound — low horizontal body, four legs, a tail (reads as "running").
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { applyGreyscaleToonLighting } from '../vertex-colors.js';
import { PALETTE } from '../textures.js';

export interface EnemyTemplate {
  readonly id: string;
  /** Merged body, thin-instanced at runtime. */
  readonly body: Mesh;
  /** Merged glowing eyes, thin-instanced with the same matrices. */
  readonly eyes: Mesh;
  readonly dispose: () => void;
}

/** Corruption tint per enemy type (docs/02 §2 palette: violet body, red eyes). */
export const ENEMY_TINTS: Readonly<Record<string, Color3>> = Object.freeze({
  ghoul: PALETTE.corruption.clone(),
  hound: Color3.FromHexString('#6E27A6'),
  // The Brute is the darkest of the three: at 400 hp it must read as "the heavy one"
  // from its colour alone, on top of its much larger silhouette.
  brute: Color3.FromHexString('#4A1B70'),
});

export function buildEnemyTemplates(
  scene: Scene,
  bodyMaterial: StandardMaterial,
  eyeMaterial: StandardMaterial,
): EnemyTemplate[] {
  // Order matters: it must match the ENEMY_REGISTRY order, because the snapshot carries
  // a type INDEX and the swarm buckets thin instances by it.
  return [
    buildGhoul(scene, bodyMaterial, eyeMaterial),
    buildHound(scene, bodyMaterial, eyeMaterial),
    buildBrute(scene, bodyMaterial, eyeMaterial),
  ];
}

function mergeInto(
  parts: Mesh[],
  name: string,
  material: StandardMaterial,
  toon: boolean,
  tint?: Color3,
): Mesh {
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
  if (!merged) throw new Error(`Failed to merge "${name}"`);
  merged.name = name;
  // Bake AFTER merging so the gradient is normalised over the whole silhouette, and
  // bake the corruption tint into it so the violet body never depends on the
  // instanced-colour define being present (see applyGreyscaleToonLighting).
  if (toon) applyGreyscaleToonLighting(merged, { rim: 0.5, depth: 0.55, tint });
  merged.material = material;
  merged.isPickable = false;
  return merged;
}

function buildGhoul(
  scene: Scene,
  bodyMaterial: StandardMaterial,
  eyeMaterial: StandardMaterial,
): EnemyTemplate {
  const parts: Mesh[] = [];

  // Hunched body: a sphere squashed forward and tilted.
  const body = CreateSphere('ghoulBody', { diameter: 0.62, segments: 6 }, scene);
  body.scaling.set(1, 0.9, 1.15);
  body.position.y = 0.62;
  body.rotation.x = -0.22;
  parts.push(body);

  // Two long arms reaching forward: the silhouette that says "reaching for you".
  for (const side of [-1, 1]) {
    const arm = CreateBox('ghoulArm', { width: 0.11, height: 0.11, depth: 0.62 }, scene);
    arm.position.set(0.26 * side, 0.66, 0.34);
    arm.rotation.x = 0.34;
    arm.rotation.y = 0.16 * side;
    parts.push(arm);
  }

  // Two short legs.
  for (const side of [-1, 1]) {
    const leg = CreateBox('ghoulLeg', { width: 0.12, height: 0.42, depth: 0.12 }, scene);
    leg.position.set(0.15 * side, 0.21, -0.04);
    parts.push(leg);
  }

  const eyeParts: Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = CreateBox('ghoulEye', { width: 0.12, height: 0.055, depth: 0.05 }, scene);
    eye.position.set(0.09 * side, 0.75, 0.29);
    eyeParts.push(eye);
  }

  return {
    id: 'ghoul',
    body: mergeInto(parts, 'enemy.template.ghoul', bodyMaterial, true, ENEMY_TINTS['ghoul']),
    eyes: mergeInto(eyeParts, 'enemy.template.ghoul.eyes', eyeMaterial, false),
    dispose(): void {
      this.body.dispose();
      this.eyes.dispose();
    },
  };
}

function buildHound(
  scene: Scene,
  bodyMaterial: StandardMaterial,
  eyeMaterial: StandardMaterial,
): EnemyTemplate {
  const parts: Mesh[] = [];

  // Low, long horizontal body.
  const body = CreateBox('houndBody', { width: 0.42, height: 0.34, depth: 0.86 }, scene);
  body.position.y = 0.44;
  parts.push(body);

  // Head pushed forward and down.
  const head = CreateBox('houndHead', { width: 0.32, height: 0.3, depth: 0.36 }, scene);
  head.position.set(0, 0.5, 0.56);
  head.rotation.x = 0.18;
  parts.push(head);

  // Four legs.
  for (const side of [-1, 1]) {
    for (const front of [1, -1]) {
      const leg = CreateBox('houndLeg', { width: 0.1, height: 0.4, depth: 0.1 }, scene);
      leg.position.set(0.17 * side, 0.2, 0.28 * front);
      parts.push(leg);
    }
  }

  // Tail.
  const tail = CreateBox('houndTail', { width: 0.08, height: 0.08, depth: 0.44 }, scene);
  tail.position.set(0, 0.52, -0.6);
  tail.rotation.x = -0.42;
  parts.push(tail);

  const eyeParts: Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = CreateBox('houndEye', { width: 0.09, height: 0.045, depth: 0.045 }, scene);
    eye.position.set(0.08 * side, 0.58, 0.73);
    eyeParts.push(eye);
  }

  return {
    id: 'hound',
    body: mergeInto(parts, 'enemy.template.hound', bodyMaterial, true, ENEMY_TINTS['hound']),
    eyes: mergeInto(eyeParts, 'enemy.template.hound.eyes', eyeMaterial, false),
    dispose(): void {
      this.body.dispose();
      this.eyes.dispose();
    },
  };
}

/**
 * Brute (docs/02 §6): a tall boxy body with stone shoulder plates and two fists.
 * Deliberately ~2x the Ghoul's height so it is unmistakable at 0.9u on a phone, and
 * mostly box geometry so the silhouette stays crisp without extra tessellation.
 */
function buildBrute(
  scene: Scene,
  bodyMaterial: StandardMaterial,
  eyeMaterial: StandardMaterial,
): EnemyTemplate {
  const parts: Mesh[] = [];

  const torso = CreateBox('bruteTorso', { width: 0.95, height: 0.8, depth: 0.62 }, scene);
  torso.position.y = 1.02;
  parts.push(torso);

  const hips = CreateBox('bruteHips', { width: 0.66, height: 0.36, depth: 0.5 }, scene);
  hips.position.y = 0.5;
  parts.push(hips);

  const head = CreateBox('bruteHead', { width: 0.4, height: 0.36, depth: 0.4 }, scene);
  head.position.set(0, 1.6, 0.06);
  parts.push(head);

  // Shoulder plates: the armour read, flat and wide.
  for (const side of [-1, 1]) {
    const plate = CreateBox('brutePlate', { width: 0.42, height: 0.12, depth: 0.62 }, scene);
    plate.position.set(0.56 * side, 1.38, 0);
    plate.rotation.z = side * 0.18;
    parts.push(plate);

    const fist = CreateBox('bruteFist', { width: 0.3, height: 0.3, depth: 0.3 }, scene);
    fist.position.set(0.62 * side, 0.74, 0.18);
    parts.push(fist);
  }

  for (const side of [-1, 1]) {
    const leg = CreateBox('bruteLeg', { width: 0.26, height: 0.5, depth: 0.26 }, scene);
    leg.position.set(0.24 * side, 0.25, 0);
    parts.push(leg);
  }

  const eyeParts: Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = CreateBox('bruteEye', { width: 0.11, height: 0.055, depth: 0.045 }, scene);
    eye.position.set(0.11 * side, 1.63, 0.27);
    eyeParts.push(eye);
  }
  // A third, central eye slit marks it as an elite without needing a health-bar check.
  const crown = CreateBox('bruteCrown', { width: 0.26, height: 0.05, depth: 0.045 }, scene);
  crown.position.set(0, 1.72, 0.27);
  eyeParts.push(crown);

  return {
    id: 'brute',
    body: mergeInto(parts, 'enemy.template.brute', bodyMaterial, true, ENEMY_TINTS['brute']),
    eyes: mergeInto(eyeParts, 'enemy.template.brute.eyes', eyeMaterial, false),
    dispose(): void {
      this.body.dispose();
      this.eyes.dispose();
    },
  };
}
