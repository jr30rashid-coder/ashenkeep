/**
 * EntityMeshFactory — the renderer boundary that keeps mesh construction swappable
 * (docs/03 §9, docs/04 §5).
 *
 * Procedural builders live in src/render/builders and implement this interface. A
 * future glTF pipeline can replace an implementation without touching src/sim.
 */
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';

export interface MeshBuildResult {
  readonly root: AbstractMesh;
  readonly dispose: () => void;
}

export interface EntityMeshFactory {
  /** Stable id of the entity this factory builds (registry id). */
  readonly entityId: string;
  build(scene: Scene): MeshBuildResult;
}
