/**
 * Frame loop: owns the clock, the fixed simulation steps and the mobile frame cap.
 *
 * Rules that come from the docs:
 *  - simulation at 1/60 with at most 5 catch-up steps per frame (docs/03 §3);
 *  - on mobile the *render* is capped to ~60 FPS even on 120Hz panels to avoid
 *    battery drain and thermal throttling (docs/02 §1, docs/03 §3);
 *  - auto-pause on blur / hidden tab (docs/03 §3).
 *
 * This module is engine-agnostic on purpose: no Babylon import.
 */
import { FixedStepper } from './fixed-step.js';

export interface LoopHooks {
  /** Called once per fixed simulation step, always with the fixed dt. */
  update(dt: number): void;
  /** Called when a frame should be presented; `alpha` is the interpolation fraction. */
  render(alpha: number): void;
  /** Called once per presented frame with smoothed FPS. */
  onFrameStats?(fps: number, framesPerSecondCap: number): void;
}

export interface LoopOptions {
  hooks: LoopHooks;
  /** Mobile cap in FPS; 60 by default (docs/01 §1). */
  targetFps?: number;
  /** General time scale for the simulation (hit-stop, slow motion, x1.5 speed-up). */
  timeScale?: number;
  isMobile?: boolean;
}

export class GameLoop {
  private readonly hooks: LoopHooks;
  private readonly stepper = new FixedStepper();
  private readonly isMobile: boolean;
  private readonly targetFps: number;
  private readonly minFrameMs: number;

  private rafId = 0;
  private lastTime = 0;
  private running = false;
  private paused = false;
  private fpsSmoothing = 60;
  private _timeScale = 1;

  constructor(options: LoopOptions) {
    this.hooks = options.hooks;
    this.isMobile = options.isMobile ?? false;
    this.targetFps = options.targetFps ?? 60;
    this._timeScale = options.timeScale ?? 1;
    // Only enforce the render cap where it matters (high refresh mobile panels).
    this.minFrameMs = this.isMobile ? 1000 / this.targetFps - 1 : 0;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get timeScale(): number {
    return this._timeScale;
  }

  set timeScale(value: number) {
    this._timeScale = Number.isFinite(value) ? Math.max(0, value) : 1;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.lastTime = 0;
    this.stepper.reset();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  /** Pauses simulation *and* presentation (menus, ads, tab hidden). */
  pause(): void {
    this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    // Drop the time spent paused so the sim does not fast-forward on resume.
    this.lastTime = 0;
    this.stepper.reset();
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);

    if (this.lastTime === 0) {
      this.lastTime = now;
      return;
    }

    const frameMs = now - this.lastTime;

    // Mobile render cap: skip presentation but keep accumulating sim time.
    if (this.minFrameMs > 0 && frameMs < this.minFrameMs) {
      return;
    }

    this.lastTime = now;
    if (frameMs > 0) {
      const instantFps = 1000 / frameMs;
      this.fpsSmoothing += (instantFps - this.fpsSmoothing) * 0.08;
    }

    if (this.paused) return;

    const elapsedSeconds = (frameMs / 1000) * this._timeScale;
    const steps = this.stepper.advance(elapsedSeconds);
    for (let i = 0; i < steps; i += 1) this.hooks.update(this.stepper.stepSize);
    this.hooks.render(this.stepper.alpha);
    this.hooks.onFrameStats?.(this.fpsSmoothing, this.targetFps);
  };
}

/**
 * Wires visibility/blur to the loop so the game never keeps simulating while the
 * player cannot see it (docs/03 §3, docs/04 P5).
 */
export function bindAutoPause(loop: GameLoop, target: Window = window): () => void {
  const pause = (): void => loop.pause();
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') loop.pause();
  };
  target.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    target.removeEventListener('blur', pause);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
