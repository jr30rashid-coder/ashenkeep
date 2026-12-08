/**
 * Unified input layer (docs/02 §12, docs/03 §6).
 *
 * Responsibilities:
 *  - keyboard (WASD/arrows) + floating multi-touch stick;
 *  - rotate the screen-space axis by the camera yaw so "up on screen = up on stick";
 *  - swallow keys that would scroll or trigger browser defaults;
 *  - release EVERY input on blur / hidden tab / orientation change / pause, so no
 *    key or finger is ever stuck after the game regains focus.
 */
import { createJoystick, type Joystick } from './joystick.js';
import { KEY_BINDINGS, SWALLOWED_KEYS, type ActionId } from './actions.js';
import { KEY_TO_SCREEN, combineAxes, facingFromAxis, screenToWorld, type Axis2 } from './movement.js';

export type { Axis2 } from './movement.js';
export type { ActionId } from './actions.js';

export interface InputState {
  /** World-space movement direction, length <= 1. */
  readonly move: Axis2;
  /** Facing derived from the movement direction (radians). */
  readonly facing: number;
  /** Normalized speed 0..1 for animation blending. */
  readonly speed: number;
  /** True while any directional input is held. */
  readonly moving: boolean;
}

export interface InputSystem {
  readonly state: InputState;
  /** Edge-triggered actions consumed by the caller (cleared after read). */
  consumeAction(action: ActionId): boolean;
  /** Register a listener for one-shot actions (dash, nova, ...). */
  onAction(listener: (action: ActionId) => void): () => void;
  /** Releases all held keys/pointers and zeroes the axis. */
  releaseAll(): void;
  /** Shows/hides the on-screen stick (touch devices only). */
  setTouchControlsEnabled(enabled: boolean): void;
  dispose(): void;
}

export interface InputOptions {
  container: HTMLElement;
  /** Enable the floating stick; false on desktop-only sessions. */
  touch: boolean;
  isMobile: boolean;
}

export function createInput(options: InputOptions): InputSystem {
  const pressedKeys = new Set<string>();
  const firedActions = new Set<ActionId>();
  const actionListeners = new Set<(action: ActionId) => void>();

  let state: InputState = { move: { x: 0, z: 0 }, facing: 0, speed: 0, moving: false };
  let stickAxis: Axis2 = { x: 0, z: 0 };
  let lastFacing = 0;
  let touchEnabled = options.touch;

  const joystick: Joystick = createJoystick({
    container: options.container,
    onAxis: (axis) => {
      stickAxis = axis;
      recompute();
    },
  });

  const keyActionByCode = new Map<string, ActionId>();
  for (const binding of KEY_BINDINGS) {
    for (const key of binding.keys) keyActionByCode.set(key, binding.action);
  }

  const emitAction = (action: ActionId): void => {
    firedActions.add(action);
    for (const listener of actionListeners) listener(action);
  };

  function recompute(): void {
    // Keyboard contribution in screen space, then rotated into world space.
    let screenX = 0;
    let screenY = 0;
    for (const code of pressedKeys) {
      const dir = KEY_TO_SCREEN[code];
      if (!dir) continue;
      screenX += dir.x;
      screenY += dir.z;
    }
    const keyboardLength = Math.hypot(screenX, screenY);
    if (keyboardLength > 1) {
      screenX /= keyboardLength;
      screenY /= keyboardLength;
    }

    const keyboardWorld = screenToWorld(screenX, screenY);
    const stickWorld = screenToWorld(stickAxis.x, stickAxis.z);
    const combined = combineAxes(keyboardWorld, stickWorld);

    const speed = Math.min(1, Math.hypot(combined.x, combined.z));
    const moving = speed > 0.02;
    if (moving) lastFacing = facingFromAxis(combined);

    state = { move: combined, facing: lastFacing, speed, moving };
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (SWALLOWED_KEYS.has(event.code)) event.preventDefault();
    const target = event.target;
    if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'))
      return;

    const action = keyActionByCode.get(event.code);
    if (action && !event.repeat) emitAction(action);

    if (KEY_TO_SCREEN[event.code] && !pressedKeys.has(event.code)) {
      pressedKeys.add(event.code);
      recompute();
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (pressedKeys.delete(event.code)) recompute();
  };

  // A lost focus can never leave a key "held": clear everything and zero the axis.
  const releaseAll = (): void => {
    pressedKeys.clear();
    stickAxis = { x: 0, z: 0 };
    joystick.release();
    recompute();
  };

  const onBlur = (): void => releaseAll();
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') releaseAll();
  };
  const onOrientation = (): void => releaseAll();
  const onContextMenu = (event: Event): void => event.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('orientationchange', onOrientation);
  document.addEventListener('visibilitychange', onVisibility);
  // Long-press context menus steal the stick on Android.
  options.container.addEventListener('contextmenu', onContextMenu);

  const applyTouch = (): void => {
    joystick.element.style.display = touchEnabled ? '' : 'none';
  };
  applyTouch();

  return {
    get state(): InputState {
      return state;
    },
    consumeAction(action: ActionId): boolean {
      if (!firedActions.has(action)) return false;
      firedActions.delete(action);
      return true;
    },
    onAction(listener: (action: ActionId) => void): () => void {
      actionListeners.add(listener);
      return () => actionListeners.delete(listener);
    },
    releaseAll,
    setTouchControlsEnabled(enabled: boolean): void {
      touchEnabled = enabled;
      applyTouch();
      if (!enabled) joystick.release();
    },
    dispose(): void {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('orientationchange', onOrientation);
      document.removeEventListener('visibilitychange', onVisibility);
      options.container.removeEventListener('contextmenu', onContextMenu);
      joystick.dispose();
    },
  };
}
