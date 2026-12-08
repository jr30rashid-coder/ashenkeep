/**
 * Minimal finite state machine used for match flow (Prep -> Wave -> Result,
 * docs/04 P3). No allocation on transition; guards return a boolean.
 */
export type StateGuards<S extends string> = Partial<Record<S, readonly S[]>>;

export class Fsm<S extends string> {
  private current: S;
  private readonly guards: StateGuards<S>;
  private onEnter?: (next: S, prev: S) => void;

  constructor(initial: S, guards: StateGuards<S> = {}) {
    this.current = initial;
    this.guards = guards;
  }

  get state(): S {
    return this.current;
  }

  /** Registers a single enter-observer (the sim keeps one; presentation polls state). */
  setOnEnter(handler: (next: S, prev: S) => void): void {
    this.onEnter = handler;
  }

  canTransition(next: S): boolean {
    if (next === this.current) return false;
    const allowed = this.guards[this.current];
    return allowed === undefined ? true : allowed.includes(next);
  }

  transition(next: S): boolean {
    if (!this.canTransition(next)) return false;
    const prev = this.current;
    this.current = next;
    this.onEnter?.(next, prev);
    return true;
  }

  reset(initial: S): void {
    this.current = initial;
  }
}
