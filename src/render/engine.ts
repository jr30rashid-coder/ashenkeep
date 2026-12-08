/**
 * Babylon Engine wrapper: context creation, hardware scaling, context-loss handling.
 *
 * Engine options follow docs/03 §5 exactly (stencil off, no drawing-buffer preserve,
 * high-performance preference).
 */
import { Engine } from '@babylonjs/core/Engines/engine.js';
import '@babylonjs/core/Engines/Extensions/engine.query.js';
import { hardwareScalingFor } from '../boot/capabilities.js';
import type { QualityLevel } from '../save/schema.js';

export interface EngineBundle {
  readonly engine: Engine;
  applyQuality(level: QualityLevel): void;
  resize(): void;
  dispose(): void;
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  quality: QualityLevel;
  devicePixelRatio: number;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export function createEngineBundle(options: EngineOptions): EngineBundle {
  const engine = new Engine(options.canvas, false, {
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: false,
    antialias: true,
    adaptToDeviceRatio: false,
    failIfMajorPerformanceCaveat: false,
  });

  const applyQuality = (level: QualityLevel): void => {
    engine.setHardwareScalingLevel(hardwareScalingFor(level, options.devicePixelRatio));
  };
  applyQuality(options.quality);

  if (options.onContextLost) engine.onContextLostObservable.add(options.onContextLost);
  if (options.onContextRestored) engine.onContextRestoredObservable.add(options.onContextRestored);

  return {
    engine,
    applyQuality,
    resize(): void {
      engine.resize();
    },
    dispose(): void {
      engine.dispose();
    },
  };
}
