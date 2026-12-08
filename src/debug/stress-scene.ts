/**
 * `?stress=1` scene stub (docs/04 P1 task 7).
 *
 * P0 only parses the flag and reports whether it was requested so P1 can plug the
 * ThinInstance stress test in without changing the boot sequence.
 */
export function stressRequested(search: string = window.location.search): boolean {
  return new URLSearchParams(search).has('stress');
}

export interface StressSceneHandle {
  readonly active: boolean;
  /** Requested instance count parsed from ?stress=N (default 100). */
  readonly count: number;
  dispose(): void;
}

export function createStressScene(enabled: boolean, requested = 100): StressSceneHandle {
  console.info(`[debug] stress scene requested=${String(enabled)} count=${requested} (implemented in P1)`);
  return {
    active: enabled,
    count: requested,
    dispose(): void {
      /* no-op in P0 */
    },
  };
}
