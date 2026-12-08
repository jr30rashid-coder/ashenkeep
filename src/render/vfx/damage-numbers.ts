/**
 * Floating damage numbers on ONE Canvas 2D overlay (docs/02 §13, docs/03 §5 rule 4).
 *
 * Why a canvas and not DOM text: a DOM node per hit would thrash layout on a phone.
 * This layer draws up to 40 numbers in a single pass, from a pre-allocated pool, and
 * it never allocates during a frame.
 *
 * Positioning: the simulation is 3D but the camera is a locked orthographic view, so
 * world (x, z) maps to the screen with a fixed diagonal projection — no matrix
 * inverse per number, and the numbers stay glued to the enemy.
 */
import { PALETTE } from '../textures.js';

export interface DamageNumbers {
  /** Pushes one number. Silently drops the oldest when the pool is full. */
  spawn(x: number, z: number, amount: number, critical?: boolean): void;
  /** Projects and draws every live number; call once per rendered frame. */
  render(ctx: CanvasRenderingContext2D, dt: number, view: DamageView): void;
  readonly activeCount: number;
  clear(): void;
}

export interface DamageView {
  /** Canvas size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Ortho half-height of the current camera (docs/02 §1). */
  readonly halfHeight: number;
  /** Camera target in world space. */
  readonly centerX: number;
  readonly centerZ: number;
}

/** Projection constants of the locked isometric camera (alpha = -PI/4). */
const ISO_COS = Math.cos(Math.PI / 4);
const ISO_SIN = Math.sin(Math.PI / 4);
/** Vertical squash of the ground plane in screen space (beta = 0.9553). */
const ISO_FLATTEN = Math.sin(0.9553) / Math.SQRT2;

interface FloatingNumber {
  active: boolean;
  x: number;
  z: number;
  /** Screen-space vertical offset in world units, grows as the number rises. */
  lift: number;
  life: number;
  maxLife: number;
  amount: number;
  critical: boolean;
  drift: number;
}

export const MAX_DAMAGE_NUMBERS = 40;
const NUMBER_LIFE_SECONDS = 0.75;
const RISE_PER_SECOND = 1.35;

export function createDamageNumbers(): DamageNumbers {
  const pool: FloatingNumber[] = [];
  for (let i = 0; i < MAX_DAMAGE_NUMBERS; i += 1) {
    pool.push({
      active: false,
      x: 0,
      z: 0,
      lift: 0,
      life: 0,
      maxLife: NUMBER_LIFE_SECONDS,
      amount: 0,
      critical: false,
      drift: 0,
    });
  }

  let cursor = 0;
  let activeCount = 0;

  const normalColor = PALETTE.text.toHexString();
  const criticalColor = PALETTE.emberCore.toHexString();

  return {
    get activeCount(): number {
      return activeCount;
    },
    spawn(x: number, z: number, amount: number, critical = false): void {
      // Round-robin: a full pool recycles the oldest slot instead of allocating.
      const slot = pool[cursor];
      cursor = (cursor + 1) % MAX_DAMAGE_NUMBERS;
      if (!slot) return;
      if (!slot.active) activeCount += 1;
      slot.active = true;
      slot.x = x;
      slot.z = z;
      slot.lift = 0;
      slot.life = NUMBER_LIFE_SECONDS;
      slot.maxLife = NUMBER_LIFE_SECONDS;
      slot.amount = Math.max(1, Math.round(amount));
      slot.critical = critical;
      // Deterministic-ish horizontal drift so stacked hits do not overlap exactly.
      slot.drift = ((cursor * 37) % 11) / 11 - 0.5;
    },
    render(ctx: CanvasRenderingContext2D, dt: number, view: DamageView): void {
      if (activeCount === 0) return;

      const pixelsPerWorld = view.height / (view.halfHeight * 2);
      const centerX = view.width / 2;
      const centerY = view.height / 2;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      for (const number of pool) {
        if (!number.active) continue;
        number.life -= dt;
        if (number.life <= 0) {
          number.active = false;
          activeCount -= 1;
          continue;
        }
        number.lift += RISE_PER_SECOND * dt;

        // Isometric ground projection: screen X follows (x - z), screen Y (x + z).
        const worldX = number.x - view.centerX;
        const worldZ = number.z - view.centerZ;
        const screenX = centerX + (worldX - worldZ) * ISO_COS * pixelsPerWorld + number.drift * 6;
        const screenY =
          centerY + (worldX + worldZ) * ISO_SIN * ISO_FLATTEN * pixelsPerWorld - number.lift * pixelsPerWorld;

        const alpha = Math.min(1, number.life / (number.maxLife * 0.55));
        const size = number.critical ? 22 : 17;
        ctx.globalAlpha = alpha;
        ctx.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(10, 8, 14, 0.85)';
        ctx.strokeText(String(number.amount), screenX, screenY);
        ctx.fillStyle = number.critical ? criticalColor : normalColor;
        ctx.fillText(String(number.amount), screenX, screenY);
      }
      ctx.globalAlpha = 1;
    },
    clear(): void {
      for (const number of pool) number.active = false;
      activeCount = 0;
      cursor = 0;
    },
  };
}
