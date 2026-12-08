/**
 * Fixed-timestep accumulator (docs/03 §3).
 *
 * Simulation runs at a fixed 1/60s. The renderer is free to run at any rate; the
 * accumulator reports how many fixed steps to take and the leftover fraction
 * (alpha) for interpolation. Bounded by maxStepsPerFrame so a stalled tab cannot
 * trigger a spiral of death.
 */
export const FIXED_DT = 1 / 60;
export const MAX_STEPS_PER_FRAME = 5;

export class FixedStepper {
  private accumulator = 0;
  private readonly step: number;
  private readonly maxSteps: number;

  constructor(step = FIXED_DT, maxSteps = MAX_STEPS_PER_FRAME) {
    if (!(step > 0)) throw new Error('FixedStepper step must be > 0');
    this.step = step;
    this.maxSteps = maxSteps;
  }

  /** Seconds per simulation step. */
  get stepSize(): number {
    return this.step;
  }

  /** Feeds elapsed real time and returns the number of steps to simulate. */
  advance(elapsedSeconds: number): number {
    if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
    // Clamp the incoming delta: after a tab switch we simulate at most maxSteps.
    const capped = Math.min(elapsedSeconds, this.step * this.maxSteps);
    this.accumulator += capped;
    let steps = 0;
    while (this.accumulator >= this.step && steps < this.maxSteps) {
      this.accumulator -= this.step;
      steps += 1;
    }
    if (steps === this.maxSteps) this.accumulator = 0;
    return steps;
  }

  /** Un-consumed time as a 0..1 fraction of a step, for render interpolation. */
  get alpha(): number {
    return this.accumulator / this.step;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
