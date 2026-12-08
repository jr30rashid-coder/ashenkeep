/**
 * Owns the single 2D canvas the damage numbers are drawn on (docs/03 §5 rule 4).
 *
 * The canvas sits above the WebGL canvas, is pointer-transparent, and is resized
 * with the renderer. Nothing else touches it, so there is never a second 2D context
 * competing for the compositor.
 */
import { createDamageNumbers, type DamageNumbers, type DamageView } from './damage-numbers.js';

export interface DamageOverlay {
  readonly canvas: HTMLCanvasElement;
  readonly numbers: DamageNumbers;
  /** Resizes the backing store for the device pixel ratio. */
  resize(width: number, height: number, dpr: number): void;
  /** Draws and advances every live number. */
  render(dt: number, view: DamageView): void;
  dispose(): void;
}

export function createDamageOverlay(container: HTMLElement): DamageOverlay {
  const canvas = document.createElement('canvas');
  canvas.className = 'damage-overlay';
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);
  const context = canvas.getContext('2d');

  const numbers = createDamageNumbers();
  let cssWidth = 1;
  let cssHeight = 1;

  return {
    canvas,
    numbers,
    resize(width: number, height: number, dpr: number): void {
      cssWidth = Math.max(1, width);
      cssHeight = Math.max(1, height);
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    render(dt: number, view: DamageView): void {
      if (!context) return;
      context.clearRect(0, 0, cssWidth, cssHeight);
      numbers.render(context, dt, { ...view, width: cssWidth, height: cssHeight });
    },
    dispose(): void {
      numbers.clear();
      canvas.remove();
    },
  };
}
