/**
 * Shader warm-up placeholder (docs/02 §2, docs/03 §5 rule 3).
 *
 * P1 renders one hidden frame with every material and merged mesh so the first
 * combat frame never stutters. In P0 there is a single rotating cube, so this only
 * forces the pipeline state once and yields, keeping boot order stable for P1.
 */
import type { Scene } from '@babylonjs/core/scene.js';

export interface WarmupOptions {
  scene: Scene;
  /** Give the browser a chance to paint between steps (loading-screen progress). */
  onProgress?: (fraction: number) => void;
}

export async function warmupShaders(options: WarmupOptions): Promise<void> {
  const { scene, onProgress } = options;
  onProgress?.(0.6);

  // Warm-up draws the scene with ZERO thin instances (no enemy has spawned yet), so
  // a StandardMaterial that is frozen afterwards keeps a compiled effect WITHOUT the
  // INSTANCESCOLOR define. Clear the compiled effect of every material once the warm
  // frame is done: the next draw happens with thin instances alive and compiles the
  // instanced-colour variant. Without this the enemies render untinted (flat grey) —
  // the exact symptom seen on the phone.
  scene.render();
  for (const material of scene.materials) {
    material.getEffect()?.dispose();
  }

  // Let the loading screen paint before handing control to the main loop.
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else resolve();
  });
  onProgress?.(1);
}
