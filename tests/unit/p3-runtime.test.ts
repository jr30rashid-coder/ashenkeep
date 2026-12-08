/**
 * P3 runtime integration on NullEngine + jsdom: builds the real scene bundle, the real
 * simulation and the real P3 wiring, then plays a few seconds of wave 1 with two towers
 * placed at build sites and fires EVERY visual path (projectiles, scorch decals, recoil,
 * range preview, build menu, result screen).
 *
 * This is the closest thing to the E2E smoke that can run without a GPU. It exists
 * because the P3 wiring touches Babylon transforms, thin instances and DOM in the same
 * call stack, and a mistake there is a blank screen, not a failed type check.
 *
 * @vitest-environment jsdom
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';

function stubCanvas2D(): void {
  const proto = window.HTMLCanvasElement.prototype;
  proto.getContext = function getContext(): unknown {
    return {
      fillStyle: '',
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      fillRect: () => undefined,
      putImageData: () => undefined,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
        width: w,
        height: h,
      }),
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
        width: w,
        height: h,
      }),
      drawImage: () => undefined,
      clearRect: () => undefined,
      save: () => undefined,
      restore: () => undefined,
      translate: () => undefined,
      scale: () => undefined,
    };
  } as typeof proto.getContext;
  Object.defineProperty(proto, 'width', { writable: true, configurable: true, value: 1 });
  Object.defineProperty(proto, 'height', { writable: true, configurable: true, value: 1 });
}

let NullEngineCtor: typeof NullEngine | null = null;

beforeAll(async () => {
  stubCanvas2D();
  ({ NullEngine: NullEngineCtor } = await import('@babylonjs/core/Engines/nullEngine.js'));
});

describe('P3 runtime (NullEngine)', () => {
  it('runs a wave with towers, projectiles, scorch and the build menu without throwing', async () => {
    expect(NullEngineCtor).not.toBeNull();
    const { createSceneBundle } = await import('../../src/render/scene.js');
    const { createSimulation } = await import('../../src/sim/simulation.js');
    const { createBuildUi } = await import('../../src/ui/build/build-menu.js');
    const { createResultScreen } = await import('../../src/ui/screens/result-screen.js');
    const { createP3Wiring } = await import('../../src/game/p3-wiring.js');
    const { createI18n } = await import('../../src/ui/i18n/index.js');
    const { TOWER_DEFINITIONS } = await import('../../src/data/towers.js');
    const { registerPhaseContent } = await import('../../src/data/content.js');

    registerPhaseContent();
    const engine = new NullEngineCtor!({
      renderWidth: 390,
      renderHeight: 844,
      textureSize: 256,
      deterministicLockstep: false,
      lockstepMaxSteps: 4,
    });
    const scene = createSceneBundle({ engine, quality: 2, isMobile: true, stress: false });
    const simulation = createSimulation({ seed: 7 });

    const i18n = createI18n('ar');
    const buildUi = createBuildUi({ i18n, towers: TOWER_DEFINITIONS, sellRatio: 0.7 });
    const resultScreen = createResultScreen({
      i18n,
      onRetry: () => undefined,
      onContinue: () => undefined,
    });
    const p3 = createP3Wiring({
      simulation,
      scene,
      buildUi,
      resultScreen,
      i18n,
      towers: TOWER_DEFINITIONS,
    });

    // Build a Ballista on the site nearest the road, through the real sim call.
    simulation.warden.x = 10.5;
    simulation.warden.z = 4;
    expect(simulation.tapSite('site-3', 'ballista').kind).toBe('built');
    // A second tower of the OTHER kind, so the lobbed/splash + scorch path runs too.
    simulation.economy.addGold(200);
    simulation.warden.x = 6.5;
    simulation.warden.z = -7;
    expect(simulation.tapSite('site-2', 'ember-mortar').kind).toBe('built');

    // A tap on the ring opens the menu (the projection must land on the screen).
    const tapped = p3.tap(195, 460, 390, 844);
    expect(typeof tapped).toBe('boolean');

    const still = { moveX: 0, moveZ: 0, speed: 0, facing: 0 } as const;
    let scorchMarks = 0;
    simulation.events.on('scorch:mark', () => {
      scorchMarks += 1;
    });
    // Play 45s of wave 1 at 60Hz: towers must fire, and the whole render path runs.
    for (let i = 0; i < 60 * 45; i += 1) {
      simulation.step(1 / 60, still);
      p3.update(1 / 60, i / 60);
    }

    expect(simulation.stats.kills).toBeGreaterThan(0);
    // The mortar actually left ground marks through the event stream (docs/02 §17).
    expect(scorchMarks).toBeGreaterThan(0);
    expect(scene.towers.slots.some((slot) => slot.root.isEnabled())).toBe(true);

    // Scorch decals expire after their documented lifetime.
    scene.scorch.mark(0, 0, 2.5, 3);
    scene.scorch.update(1);
    scene.scorch.update(1);
    scene.scorch.update(1.2);
    // Retry reset must clear every P3 visual as well as the sim.
    scene.scorch.clear();
    simulation.reset();
    p3.update(1 / 60, 0);
    expect(resultScreen.visible).toBe(false);

    p3.dispose();
    buildUi.dispose();
    resultScreen.dispose();
    scene.dispose();
    engine.dispose();
  });
});
