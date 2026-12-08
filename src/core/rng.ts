/**
 * Deterministic, seedable PRNG (mulberry32).
 *
 * Simulation must be reproducible from a seed so a bug report can be replayed
 * exactly (docs/03 §3, §8). Never use Math.random inside src/sim.
 */
export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Uniform float in [min, max). */
  range(min: number, max: number): number;
  /** True with the given probability (0..1). */
  chance(probability: number): boolean;
  /** Picks one element; returns undefined only for an empty list. */
  pick<T>(items: readonly T[]): T | undefined;
  /** Current internal state, for save/replay snapshots. */
  readonly state: number;
  /** Number of draws made so far (useful in deterministic replay assertions). */
  readonly draws: number;
}

const UINT32_MAX_PLUS_ONE = 4_294_967_296;

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  let draws = 0;

  const next = (): number => {
    draws += 1;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_MAX_PLUS_ONE;
  };

  return {
    next,
    int(min: number, max: number): number {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    range(min: number, max: number): number {
      return min + next() * (max - min);
    },
    chance(probability: number): boolean {
      return next() < probability;
    },
    pick<T>(items: readonly T[]): T | undefined {
      if (items.length === 0) return undefined;
      return items[Math.floor(next() * items.length)];
    },
    get state(): number {
      return state;
    },
    get draws(): number {
      return draws;
    },
  };
}

/** Derives a stable sub-seed so independent systems do not share draw streams. */
export function deriveSeed(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}
