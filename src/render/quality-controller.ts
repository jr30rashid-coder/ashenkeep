/**
 * Adaptive quality controller (docs/02 §1, docs/03 §5).
 *
 * Watches a smoothed frame-time over a rolling window and steps the quality tier
 * down when the device cannot hold the target. Stepping UP is deliberately slow and
 * one-way-per-window so the game never oscillates between tiers mid-fight.
 *
 * Pure logic (no Babylon/DOM) so it is unit tested.
 */
import type { QualityLevel } from '../save/schema.js';

export interface QualityControllerOptions {
  /** Tier the session starts at (from settings or device profile). */
  initial: QualityLevel;
  /** Target frame time in ms (16.67 for 60 FPS, 33.3 for 30 FPS). */
  targetFrameMs?: number;
  /** How long we must stay above target before dropping a tier (ms). */
  sampleWindowMs?: number;
  /** Allow stepping back up when there is headroom for a long time (ms). */
  upgradeWindowMs?: number;
  /** Reference clock; injectable so tests are deterministic. */
  now?: () => number;
}

export interface QualityDecision {
  readonly level: QualityLevel;
  readonly reason: 'steady' | 'downgrade' | 'upgrade';
}

export class QualityController {
  private level: QualityLevel;
  private readonly targetFrameMs: number;
  private readonly sampleWindowMs: number;
  private readonly upgradeWindowMs: number;
  private readonly now: () => number;

  private windowStart: number;
  private windowSamples = 0;
  private windowTotalMs = 0;
  /** Consecutive fast windows, accumulated in milliseconds (survives window resets). */
  private fastStreakMs = 0;
  private lastDecision: QualityDecision;

  constructor(options: QualityControllerOptions) {
    this.level = options.initial;
    this.targetFrameMs = options.targetFrameMs ?? 1000 / 60;
    this.sampleWindowMs = options.sampleWindowMs ?? 2000;
    this.upgradeWindowMs = options.upgradeWindowMs ?? 8000;
    this.now = options.now ?? (() => performance.now());
    this.windowStart = this.now();
    this.lastDecision = { level: this.level, reason: 'steady' };
  }

  get current(): QualityLevel {
    return this.level;
  }

  get decision(): QualityDecision {
    return this.lastDecision;
  }

  /** Forgets the current window (call after a tab switch so a stall is not counted). */
  reset(): void {
    this.windowStart = this.now();
    this.windowSamples = 0;
    this.windowTotalMs = 0;
    this.fastStreakMs = 0;
  }

  /** Feeds one frame's duration; returns the (possibly changed) tier. */
  sample(frameMs: number): QualityDecision {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return this.lastDecision;

    this.windowSamples += 1;
    this.windowTotalMs += frameMs;

    const elapsed = this.now() - this.windowStart;
    if (this.windowSamples < 30 || elapsed < this.sampleWindowMs) return this.lastDecision;

    const average = this.windowTotalMs / this.windowSamples;
    this.windowSamples = 0;
    this.windowTotalMs = 0;
    this.windowStart = this.now();

    // Downgrade: clearly slower than target.
    if (average > this.targetFrameMs * 1.35 && this.level > 0) {
      this.level = (this.level - 1) as QualityLevel;
      this.fastStreakMs = 0;
      this.lastDecision = { level: this.level, reason: 'downgrade' };
      return this.lastDecision;
    }

    // Track sustained headroom across windows; a single slow window resets it.
    const fast = average < this.targetFrameMs * 0.72;
    this.fastStreakMs = fast ? this.fastStreakMs + elapsed : 0;

    if (fast && this.level < 3 && this.fastStreakMs >= this.upgradeWindowMs) {
      this.level = (this.level + 1) as QualityLevel;
      this.fastStreakMs = 0;
      this.lastDecision = { level: this.level, reason: 'upgrade' };
      return this.lastDecision;
    }

    this.lastDecision = { level: this.level, reason: 'steady' };
    return this.lastDecision;
  }
}
