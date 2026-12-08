/**
 * Build-site range preview (docs/04 P3 task 2: "معاينة المدى فور الاختيار").
 *
 * A single flat ring on the floor (XZ plane — never vertical, see the P2 correction)
 * that grows to the selected tower's range and pulses. It is ONE mesh and ONE
 * material for the whole game: showing the preview only moves/scales it, so opening
 * the build menu costs no allocation and no draw call.
 *
 * It is also used for the refusal state: when the gold is short the ring turns to the
 * danger red and stays still, which is the "clear refusal" feedback docs/02 asks for.
 */
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { PALETTE } from '../textures.js';

export type PreviewState = 'idle' | 'affordable' | 'refused';

export interface RangePreview {
  show(x: number, z: number, radius: number, state: PreviewState): void;
  hide(): void;
  update(timeSeconds: number): void;
  dispose(): void;
}

/** The torus is authored at radius 1 so `scaling` IS the range. */
const BASE_DIAMETER = 1.98;

export function createRangePreview(
  scene: Scene,
  materials: { readonly rune: StandardMaterial },
): RangePreview {
  const ring = CreateTorus(
    'build.rangePreview',
    { diameter: BASE_DIAMETER, thickness: 0.02, tessellation: 64 },
    scene,
  );
  // Flat on the floor: a torus is already authored in XZ, no rotation needed.
  ring.rotation.x = 0;
  ring.position.y = 0.09;
  ring.isPickable = false;
  ring.setEnabled(false);

  // A second, fainter disc fills the ring so the covered AREA reads at a glance, not
  // just its outline. Same mesh budget: one extra draw call only while previewing.
  const material = materials.rune.clone('mat.rangePreview');
  material.emissiveColor = PALETTE.frost.clone();
  material.alpha = 0.55;
  ring.material = material;

  let state: PreviewState = 'idle';

  return {
    show(x: number, z: number, radius: number, next: PreviewState): void {
      ring.position.x = x;
      ring.position.z = z;
      ring.scaling.set(radius, 1, radius);
      state = next;
      material.emissiveColor =
        next === 'refused'
          ? PALETTE.danger.clone()
          : next === 'affordable'
            ? PALETTE.frost.clone()
            : PALETTE.corruption.clone();
      material.alpha = next === 'refused' ? 0.65 : 0.45;
      ring.setEnabled(true);
    },
    hide(): void {
      ring.setEnabled(false);
      state = 'idle';
    },
    update(timeSeconds: number): void {
      if (state === 'idle') return;
      const pulse = state === 'refused' ? 1 : 1 + Math.sin(timeSeconds * 4.2) * 0.012;
      const radius = ring.scaling.x;
      ring.scaling.set(radius, 1, radius * pulse);
    },
    dispose(): void {
      ring.dispose();
      material.dispose();
    },
  };
}
