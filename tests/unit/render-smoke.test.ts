/**
 * Headless render smoke test (NullEngine + jsdom).
 *
 * This is the only way to exercise the Babylon builders without a GPU: it catches
 * real API misuse (bad builder options, thin-instance buffer widths, missing
 * side-effect imports) that a browser-only check would surface as a blank screen.
 *
 * jsdom is loaded dynamically *inside* the jsdom Vitest environment so the default
 * node environment for every other test stays untouched.
 *
 * @vitest-environment jsdom
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import type { SceneBundle } from '../../src/render/scene.js';

/** jsdom lacks the 2D canvas API Babylon's DynamicTexture needs; stub just enough. */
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

let bundle: SceneBundle | null = null;
let NullEngineCtor: typeof NullEngine | null = null;

beforeAll(async () => {
  stubCanvas2D();
  ({ NullEngine: NullEngineCtor } = await import('@babylonjs/core/Engines/nullEngine.js'));
});

describe('render smoke (NullEngine)', () => {
  it('builds the arena, warden, lighting and camera without throwing', async () => {
    expect(NullEngineCtor).not.toBeNull();
    const { createSceneBundle } = await import('../../src/render/scene.js');
    // NullEngineOptions: documented defaults must be supplied explicitly by type.
    if (!NullEngineCtor) throw new Error('NullEngine failed to load');
    const engine = new NullEngineCtor({
      renderWidth: 1280,
      renderHeight: 720,
      textureSize: 512,
      deterministicLockstep: false,
      lockstepMaxSteps: 4,
    });

    bundle = createSceneBundle({
      engine: engine,
      quality: 3,
      isMobile: false,
      stress: true,
      stressCount: 40,
    });

    const built = bundle;
    // The plaza tiles are merged: one floor mesh, not a thousand.
    expect(built.arena.floor.getTotalVertices()).toBeGreaterThan(100);
    // Arena + props + warden + stress template. Twelve individually animatable
    // rune rings are the only intentional per-site meshes; everything else merged.
    expect(built.stats().meshes).toBeLessThan(80);
    // 14 = the P1 set (9) + enemy body + enemy eyes (P2) + scorch decals + range
    // preview (P3). Every material is frozen and shared — including the scorch pool,
    // which uses ONE material for all twelve decals — so this number only changes when
    // a phase adds a real new look.
    expect(built.stats().materials).toBeLessThanOrEqual(14);
  });

  it('keeps one independently animatable rune ring per build site', () => {
    // Two rings per site (outer rune + inner core), never a single merged blob.
    expect(bundle!.arena.buildRunes).toHaveLength(12);
    const siteIds = new Set(
      bundle!.arena.buildRunes
        .map((mesh) => (mesh.metadata as { siteId?: unknown } | null | undefined)?.siteId)
        .filter((id): id is string => typeof id === 'string'),
    );
    expect(siteIds.size).toBe(6);
    expect(bundle!.arena.keepFlame).toBeTruthy();
  });

  it('renders every enemy type as a thin-instance template (two draw calls each)', () => {
    // Body + eyes per type, independent of how many enemies are alive.
    // Ghoul + Hound (P2) and Brute (P3; docs/02 §7 wave 5 needs it).
    expect(bundle!.enemyTemplates).toHaveLength(3);
    const ids = bundle!.enemyTemplates.map((template) => template.id).sort();
    expect(ids).toEqual(['brute', 'ghoul', 'hound']);
    for (const template of bundle!.enemyTemplates) {
      expect(template.body.thinInstanceCount).toBeGreaterThanOrEqual(0);
      expect(template.eyes.thinInstanceCount).toBeGreaterThanOrEqual(0);
      // Greyscale toon bake must exist or instance colour would render flat.
      expect(template.body.getVerticesData('color')).toBeTruthy();
    }
  });

  it('gives the warden a gold ground ring that stays on the floor', () => {
    const warden = bundle!.warden;
    warden.setPosition(3, -2);
    warden.speed = 1;
    for (let i = 0; i < 30; i += 1) warden.update(1 / 60, i / 60);
    // The ring counter-translates the walk bob so it never floats.
    const worldRingY = warden.groundRing.position.y + warden.root.position.y;
    expect(Math.abs(worldRingY)).toBeLessThan(0.06);
  });

  it('bakes toon-quantised colour into the single flat floor mesh', () => {
    const floor = bundle!.arena.floor;
    const colors = floor.getVerticesData('color');
    expect(colors).toBeTruthy();
    // A single ground mesh, not hundreds of tiles.
    expect(bundle!.scene.meshes.filter((mesh) => mesh.name === 'arena.floor')).toHaveLength(1);
  });

  it('animates without throwing and writes finite transforms', () => {
    expect(() => {
      for (let frame = 0; frame < 30; frame += 1) {
        bundle!.warden.update(1 / 60, frame / 60);
        bundle!.arena.update(frame / 60, { x: 0, y: 0, z: 0 });
        bundle!.camera.follow(1 / 60, { x: 2, z: 3 });
        bundle!.stress?.update(frame / 60);
      }
    }).not.toThrow();

    expect(Number.isFinite(bundle!.warden.root.position.x)).toBe(true);
    expect(Number.isFinite(bundle!.camera.camera.orthoTop ?? 1)).toBe(true);
  });

  it('switches quality tiers without rebuilding meshes', () => {
    const before = bundle!.stats().meshes;
    for (const level of [0, 1, 2, 3] as const) {
      expect(() => bundle!.applyQuality(level)).not.toThrow();
    }
    expect(bundle!.stats().meshes).toBe(before);
  });

  it('drives the P2 render path (enemies, shards, damage numbers) without throwing', async () => {
    const { createSimulation } = await import('../../src/sim/simulation.js');
    const { createDamageNumbers } = await import('../../src/render/vfx/damage-numbers.js');
    const sim = createSimulation({ seed: 21 });
    sim.startWave();
    const numbers = createDamageNumbers();

    // 12 s of simulation: wave 1 spawns and the warden engages.
    for (let i = 0; i < 12 * 60; i += 1) {
      sim.step(1 / 60, { moveX: 0, moveZ: 0, speed: 0, facing: 0 });
      bundle!.enemies.update(1 / 60, i / 60, sim.snapshot);
      bundle!.shards.update(1 / 60);
    }
    expect(sim.stats.activeEnemies).toBeGreaterThan(0);

    const burst = sim.stats.activeEnemies;
    bundle!.shards.burst(0, 0, 10);
    bundle!.shards.update(1 / 60);
    expect(bundle!.shards.liveCount).toBeGreaterThan(0);
    expect(burst).toBeGreaterThan(0);

    numbers.spawn(0, 0, 14, false);
    numbers.spawn(1, 1, 28, true);
    expect(numbers.activeCount).toBe(2);
    numbers.clear();
    expect(numbers.activeCount).toBe(0);

    // Quality tiers change the shard budget without rebuilding anything.
    bundle!.applyQuality(0);
    expect(bundle!.shards.density).toBeLessThanOrEqual(0.2);
    bundle!.applyQuality(3);
    expect(bundle!.shards.density).toBe(1);
  });

  it('disposes cleanly', () => {
    expect(() => bundle!.dispose()).not.toThrow();
    bundle = null;
  });
});
