/**
 * Time control: hit-stop and slow motion (docs/03 §3, docs/02 §13).
 *
 * The simulation runs on a fixed 1/60 step, so time effects are applied by SKIPPING
 * simulation steps for hit-stop and by scaling the accumulator for slow motion.
 * That keeps replay determinism: only the number of executed steps changes.
 *
 * Rules from the docs:
 *  - hit-stop lasts 40ms with at least 150ms between two hit-stops;
 *  - elite kill / ultimate: 0.3x for 0.6s;
 *  - end of wave: 0.4x for 0.35s on the last enemy.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import { COMBAT_FEEL } from '../data/warden.js';

export interface TimeControl {
  /** Multiplier applied to incoming real time before the fixed stepper (0..1). */
  readonly scale: number;
  /** True while a hit-stop is active (simulation frozen, presentation still runs). */
  readonly frozen: boolean;
  /** Fraction 0..1 of the slow motion currently running, for post-FX. */
  readonly effectStrength: number;
  requestHitStop(seconds?: number): boolean;
  requestSlowMotion(scale: number, seconds: number): void;
  update(realDt: number): void;
  reset(): void;
}

export function createTimeControl(): TimeControl {
  let frozenFor = 0;
  let sinceHitStop: number = COMBAT_FEEL.hitStopMinIntervalSeconds;
  let slowScale = 1;
  let slowFor = 0;
  let slowTotal = 0;

  const api: TimeControl = {
    get scale(): number {
      const base = slowFor > 0 ? slowScale : 1;
      return frozenFor > 0 ? 0 : base;
    },
    get frozen(): boolean {
      return frozenFor > 0;
    },
    get effectStrength(): number {
      return slowFor > 0 && slowTotal > 0 ? Math.min(1, slowFor / slowTotal) : 0;
    },
    requestHitStop(seconds = COMBAT_FEEL.hitStopSeconds): boolean {
      // Rate limit: a pack of simultaneous hits must not chain into a freeze.
      if (sinceHitStop < COMBAT_FEEL.hitStopMinIntervalSeconds) return false;
      sinceHitStop = 0;
      frozenFor = Math.max(frozenFor, seconds);
      return true;
    },
    requestSlowMotion(scale: number, seconds: number): void {
      const safeScale = Math.min(1, Math.max(0.05, scale));
      const safeSeconds = Math.max(0, seconds);
      if (safeSeconds === 0) return;
      // The stronger (lower) scale wins; durations do not stack.
      slowScale = slowFor > 0 ? Math.min(slowScale, safeScale) : safeScale;
      slowFor = Math.max(slowFor, safeSeconds);
      slowTotal = Math.max(slowTotal, safeSeconds);
    },
    update(realDt: number): void {
      if (!(realDt > 0)) return;
      sinceHitStop += realDt;
      if (frozenFor > 0) frozenFor = Math.max(0, frozenFor - realDt);
      if (slowFor > 0) {
        slowFor = Math.max(0, slowFor - realDt);
        if (slowFor === 0) {
          slowScale = 1;
          slowTotal = 0;
        }
      }
    },
    reset(): void {
      frozenFor = 0;
      sinceHitStop = COMBAT_FEEL.hitStopMinIntervalSeconds;
      slowScale = 1;
      slowFor = 0;
      slowTotal = 0;
    },
  };

  return api;
}
