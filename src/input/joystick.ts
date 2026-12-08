/**
 * Floating multi-touch virtual stick (docs/02 §12: left third of the screen).
 *
 * Behaviour that matters on a phone:
 *  - the stick base appears wherever the thumb lands inside the left third;
 *  - the thumb can leave the ring; the vector is clamped, never lost;
 *  - tracking is per pointerId, so a second finger on the right side can press a
 *    button without stealing the movement input (multi-touch);
 *  - pointercancel / lost capture releases cleanly (no stuck input).
 *
 * Rendering is plain DOM inside #app; the canvas never re-layouts.
 */
import { applyStickResponse, type Axis2 } from './movement.js';

export interface JoystickOptions {
  container: HTMLElement;
  /** Radius in CSS px of the visual ring. */
  radius?: number;
  /** Fraction of the screen width that opens the stick (left third). */
  activationArea?: number;
  onAxis?: (axis: Axis2) => void;
}

export interface Joystick {
  readonly element: HTMLElement;
  readonly axis: Axis2;
  readonly active: boolean;
  /** Releases the pointer and hides the stick; used on pause/blur/orientation. */
  release(): void;
  dispose(): void;
}

export function createJoystick(options: JoystickOptions): Joystick {
  const radius = options.radius ?? 58;
  const activationArea = options.activationArea ?? 1 / 3;

  const element = document.createElement('div');
  element.className = 'joystick';
  element.hidden = true;
  element.setAttribute('aria-hidden', 'true');

  const base = document.createElement('div');
  base.className = 'joystick__base';
  base.style.width = `${radius * 2}px`;
  base.style.height = `${radius * 2}px`;

  const knob = document.createElement('div');
  knob.className = 'joystick__knob';
  knob.style.width = `${radius * 0.84}px`;
  knob.style.height = `${radius * 0.84}px`;
  base.append(knob);
  element.append(base);
  options.container.append(element);

  let pointerId: number | null = null;
  let originX = 0;
  let originY = 0;
  let axis: Axis2 = { x: 0, z: 0 };

  const publish = (next: Axis2): void => {
    axis = next;
    options.onAxis?.(axis);
  };

  const show = (x: number, y: number): void => {
    element.hidden = false;
    element.style.transform = `translate(${x - radius}px, ${y - radius}px)`;
    knob.style.transform = 'translate(0px, 0px)';
  };

  const hide = (): void => {
    element.hidden = true;
    knob.style.transform = 'translate(0px, 0px)';
  };

  const isInActivationArea = (clientX: number): boolean => {
    const width = window.innerWidth;
    // RTL layouts mirror the stick to the right third.
    const rtl = document.documentElement.dir === 'rtl';
    return rtl ? clientX >= width * (1 - activationArea) : clientX <= width * activationArea;
  };

  const surface = options.container;

  const onPointerDown = (event: PointerEvent): void => {
    if (pointerId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!isInActivationArea(event.clientX)) return;
    pointerId = event.pointerId;
    originX = event.clientX;
    originY = event.clientY;
    show(originX, originY);
    surface.setPointerCapture?.(event.pointerId);
    publish({ x: 0, z: 0 });
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    const dx = event.clientX - originX;
    const dy = event.clientY - originY;
    const distance = Math.hypot(dx, dy);
    const limit = radius;
    const ratio = distance > limit ? limit / distance : 1;
    knob.style.transform = `translate(${dx * ratio}px, ${dy * ratio}px)`;

    // Screen up is -y; the movement layer expects +y as "up".
    const screenX = dx / limit;
    const screenY = -dy / limit;
    publish(applyStickResponse(screenX, screenY));
  };

  const releasePointer = (event: PointerEvent): void => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    hide();
    publish({ x: 0, z: 0 });
    if (surface.hasPointerCapture?.(event.pointerId)) surface.releasePointerCapture(event.pointerId);
  };

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', releasePointer);
  surface.addEventListener('pointercancel', releasePointer);
  surface.addEventListener('lostpointercapture', releasePointer);

  return {
    element,
    get axis(): Axis2 {
      return axis;
    },
    get active(): boolean {
      return pointerId !== null;
    },
    release(): void {
      pointerId = null;
      hide();
      publish({ x: 0, z: 0 });
    },
    dispose(): void {
      surface.removeEventListener('pointerdown', onPointerDown);
      surface.removeEventListener('pointermove', onPointerMove);
      surface.removeEventListener('pointerup', releasePointer);
      surface.removeEventListener('pointercancel', releasePointer);
      surface.removeEventListener('lostpointercapture', releasePointer);
      element.remove();
    },
  };
}
