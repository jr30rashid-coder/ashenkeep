/**
 * Action map (docs/02 §12). P1 only needs movement + dash placeholder; combat
 * actions are wired in P2 so the HUD and the bindings can be built against a stable
 * action vocabulary from the start.
 */
export type ActionId = 'dash' | 'nova' | 'ultimate' | 'interact' | 'squire' | 'pause' | 'speedUp';

export interface ActionBinding {
  readonly action: ActionId;
  readonly keys: readonly string[];
  /** Held vs one-shot (edge-triggered). */
  readonly kind: 'press' | 'hold';
}

export const KEY_BINDINGS: readonly ActionBinding[] = [
  { action: 'dash', keys: ['Space'], kind: 'press' },
  { action: 'nova', keys: ['KeyQ'], kind: 'press' },
  { action: 'ultimate', keys: ['KeyR'], kind: 'press' },
  { action: 'interact', keys: ['KeyE'], kind: 'press' },
  { action: 'squire', keys: ['KeyF'], kind: 'press' },
  { action: 'pause', keys: ['Escape'], kind: 'press' },
  { action: 'speedUp', keys: ['ShiftLeft'], kind: 'hold' },
];

/** Keys that must never scroll or trigger browser shortcuts during play. */
export const SWALLOWED_KEYS: ReadonlySet<string> = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
]);
