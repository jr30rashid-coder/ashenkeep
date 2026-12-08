/**
 * Babylon scene bootstrap for P0.
 *
 * Deliberately empty of gameplay: a single rotating cube proves the engine loop,
 * camera, lighting and resize path work end to end (docs/04 P0 task 11).
 *
 * Babylon imports are deep *with* their side effects (docs/03 §1 trap):
 * StandardMaterial registers itself only when its module is imported, and the
 * box builder needs its own registration.
 */
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Camera } from '@babylonjs/core/Cameras/camera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';

// Side-effect registrations required in a production build.
import '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';

export interface SceneBundle {
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  readonly spinTarget: Mesh;
  /** Advances the idle spin; called from the render hook, not the sim. */
  spin(dt: number): void;
  dispose(): void;
}

/** Camera lock values come from docs/02 §1 (isometric, player cannot orbit). */
const CAMERA_ALPHA = -Math.PI / 4;
const CAMERA_BETA = 0.9553;
const ORTHO_HALF_HEIGHT = 9;

export function createSceneBundle(engine: Engine): SceneBundle {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.071, 0.063, 0.102, 1); // #12101A
  scene.ambientColor = new Color3(0.14, 0.12, 0.2);
  // No pointer picking yet; hit tests are geometric (docs/03 §5).
  scene.skipPointerMovePicking = true;

  const camera = new ArcRotateCamera('camera', CAMERA_ALPHA, CAMERA_BETA, 24, Vector3.Zero(), scene);
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  camera.orthoTop = ORTHO_HALF_HEIGHT;
  camera.orthoBottom = -ORTHO_HALF_HEIGHT;
  camera.orthoLeft = -ORTHO_HALF_HEIGHT * (engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
  camera.orthoRight = -camera.orthoLeft;
  // Locked: no user rotation, no zoom, no panning.
  camera.inputs.clear();
  camera.lowerRadiusLimit = camera.radius;
  camera.upperRadiusLimit = camera.radius;

  const hemispheric = new HemisphericLight('fill', new Vector3(0.2, 1, 0.1), scene);
  hemispheric.intensity = 0.45;
  hemispheric.diffuse = new Color3(0.55, 0.58, 0.85);
  hemispheric.groundColor = new Color3(0.08, 0.07, 0.12);

  const key = new DirectionalLight('key', new Vector3(-0.6, -1, -0.4), scene);
  key.intensity = 0.9;
  key.diffuse = new Color3(1, 0.72, 0.45);
  key.position = new Vector3(12, 18, 10);

  const box = CreateBox('probe', { size: 2 }, scene);
  box.position.y = 1;
  const material = new StandardMaterial('probeMat', scene);
  material.diffuseColor = new Color3(0.33, 0.17, 0.79); // corruption violet
  material.emissiveColor = new Color3(0.08, 0.03, 0.14);
  material.specularColor = new Color3(0.2, 0.2, 0.25);
  box.material = material;

  const ground = CreateBox('ground', { width: 24, depth: 24, height: 0.4 }, scene);
  ground.position.y = -0.2;
  const groundMaterial = new StandardMaterial('groundMat', scene);
  groundMaterial.diffuseColor = new Color3(0.1, 0.09, 0.16);
  groundMaterial.specularColor = Color3.Black();
  ground.material = groundMaterial;

  let angle = 0;
  const onResize = (): void => {
    const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
    camera.orthoTop = ORTHO_HALF_HEIGHT;
    camera.orthoBottom = -ORTHO_HALF_HEIGHT;
    camera.orthoLeft = -ORTHO_HALF_HEIGHT * aspect;
    camera.orthoRight = ORTHO_HALF_HEIGHT * aspect;
  };
  engine.onResizeObservable.add(onResize);
  window.addEventListener('resize', onResize);
  onResize();

  return {
    scene,
    camera,
    spinTarget: box,
    spin(dt: number): void {
      angle += dt * 0.6;
      box.rotation.y = angle;
      box.position.y = 1 + Math.sin(angle * 2) * 0.08;
    },
    dispose(): void {
      window.removeEventListener('resize', onResize);
      scene.dispose();
    },
  };
}
