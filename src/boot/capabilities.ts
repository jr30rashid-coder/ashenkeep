/**
 * Runtime capability probe. WebGL2 is the hard requirement (docs/03 §1): no WebGPU,
 * no WebGL1 fallback.
 *
 * Probing creates a throwaway context and immediately loses it, so we do not hold a
 * second GPU context alongside the one Babylon creates.
 */
export interface Capabilities {
  readonly webgl2: boolean;
  readonly isMobile: boolean;
  readonly devicePixelRatio: number;
  readonly touch: boolean;
  readonly hardwareConcurrency: number;
  /** Best-effort pointer type; informational only. */
  readonly coarsePointer: boolean;
}

export function detectCapabilities(win: Window = window, nav: Navigator = navigator): Capabilities {
  return {
    webgl2: probeWebGL2(),
    isMobile: detectMobile(nav),
    devicePixelRatio: win.devicePixelRatio || 1,
    touch: 'ontouchstart' in win || (nav.maxTouchPoints ?? 0) > 0,
    hardwareConcurrency: nav.hardwareConcurrency ?? 4,
    coarsePointer: win.matchMedia?.('(pointer: coarse)').matches ?? false,
  };
}

export function probeWebGL2(canvasFactory?: () => HTMLCanvasElement): boolean {
  try {
    const canvas = canvasFactory?.() ?? document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    // Release the context immediately; Babylon will create its own.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function detectMobile(nav: Navigator): boolean {
  const ua = nav.userAgent ?? '';
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua);
  // iPadOS 13+ reports a desktop UA; touch points disambiguate it.
  const iPadOs = /Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
  return mobileUa || iPadOs;
}

/**
 * Hardware scaling level for a quality tier (docs/03 §5): lower tiers render at a
 * larger scaling value, trading resolution for fill rate.
 */
export function hardwareScalingFor(quality: number, devicePixelRatio: number): number {
  const caps: Record<number, number> = { 0: 2, 1: 1.5, 2: 1.25, 3: 1 };
  const cap = caps[quality] ?? 1.25;
  const deviceCap = Math.min(devicePixelRatio, quality >= 3 ? 2 : 1.5);
  return cap / deviceCap;
}
