/**
 * Entry point.
 *
 * Boot order (docs/02 §15): capabilities -> engine -> scene -> warm-up -> loop.
 *
 * P1 scope: the arena, the warden, the locked isometric camera, unified input,
 * adaptive quality and the debug overlay. No enemies, no combat, no towers.
 */
import './ui/styles/base.css';
import './ui/styles/hud.css';
import { detectCapabilities } from './boot/capabilities.js';
import { createErrorHandler } from './boot/error-handler.js';
import { createLoadingScreen } from './boot/loading-screen.js';
import { warmupShaders } from './boot/warmup.js';
import { GameLoop, bindAutoPause } from './core/loop.js';
import { clampToArena, WARDEN_SPAWN } from './data/arena.js';
import { createDebugOverlay, debugEnabled } from './debug/overlay.js';
import { createInput } from './input/index.js';
import { createEngineBundle } from './render/engine.js';
import { QualityController } from './render/quality-controller.js';
import { qualityDescriptor } from './render/quality.js';
import { createSceneBundle } from './render/scene.js';
import { createPlatform, resolvePlatformId } from './platform/index.js';
import { SaveStorage, LocalStorageStore } from './save/storage.js';
import { migrateSave } from './save/migrate.js';
import { createDefaultSave, type QualityLevel, type SaveData } from './save/schema.js';
import { createP1Hud } from './ui/hud/p1-hud.js';
import { createWakeLock } from './ui/wake-lock.js';
import { createI18n } from './ui/i18n/index.js';
import { bindLocaleToDocument } from './ui/locale-binding.js';

/** Warden speed for the P1 control proof (docs/02 §3: 5.5 u/s). */
const WARDEN_SPEED = 5.5;

async function boot(): Promise<void> {
  const errors = createErrorHandler();
  const capabilities = detectCapabilities();

  const saveStorage = new SaveStorage(new LocalStorageStore());
  const loaded = saveStorage.load(migrateSave);
  const save: SaveData = loaded.data ?? createDefaultSave();

  const i18n = createI18n(save.settings.locale);
  // Language is a persisted setting: switch locale -> <html dir/lang> + save file.
  const localeBinding = bindLocaleToDocument({
    i18n,
    onLocaleChanged: (locale) => {
      const current: SaveData = {
        ...saveStorage.load(migrateSave).data,
        settings: { ...save.settings, locale },
        updatedAt: Date.now(),
      };
      saveStorage.save(current);
    },
  });

  const loading = createLoadingScreen(i18n);
  loading.setProgress(0.1);

  if (!capabilities.webgl2) {
    loading.destroy();
    errors.show(i18n.t('boot.webglMissing.body'), i18n.t('boot.webglMissing.title'));
    return;
  }

  let quality: QualityLevel = save.settings.quality;
  const platformId = resolvePlatformId(import.meta.env['VITE_PLATFORM'] as string | undefined);
  const platform = await createPlatform(platformId);
  loading.setProgress(0.2);

  const canvas = document.getElementById('render-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('#render-canvas is missing from index.html');
  }
  const appRoot = document.getElementById('app') ?? document.body;

  const engineBundle = createEngineBundle({
    canvas,
    quality,
    devicePixelRatio: capabilities.devicePixelRatio,
    onContextLost: () => {
      console.warn('[engine] context lost; waiting for the browser to restore it.');
    },
    onContextRestored: () => {
      engineBundle.resize();
    },
  });
  loading.setProgress(0.35);

  const urlParams = new URLSearchParams(window.location.search);
  const stressEnabled = urlParams.has('stress');
  const stressCount = Number.parseInt(urlParams.get('stress') ?? '', 10);

  const sceneBundle = createSceneBundle({
    engine: engineBundle.engine,
    quality,
    isMobile: capabilities.isMobile,
    stress: stressEnabled,
    stressCount: Number.isFinite(stressCount) && stressCount > 0 ? stressCount : undefined,
  });
  loading.setProgress(0.5);

  sceneBundle.warden.setPosition(WARDEN_SPAWN.x, WARDEN_SPAWN.z);
  sceneBundle.resize(engineBundle.engine.getRenderWidth(), engineBundle.engine.getRenderHeight());
  sceneBundle.camera.follow(1, { x: WARDEN_SPAWN.x, z: WARDEN_SPAWN.z });

  await warmupShaders({
    scene: sceneBundle.scene,
    onProgress: (fraction) => loading.setProgress(0.5 + fraction * 0.35),
  });

  // ---------------------------------------------------------------- UI + input
  const hud = createP1Hud({ i18n });
  hud.setQualityLabel(qualityDescriptor(quality).label);

  const overlay = createDebugOverlay(i18n);
  overlay.attach(engineBundle.engine, sceneBundle.scene);
  if (debugEnabled()) overlay.toggle();

  const wakeLock = createWakeLock();

  const input = createInput({
    container: appRoot,
    touch: capabilities.touch,
    isMobile: capabilities.isMobile,
  });
  hud.setTouchVisible(capabilities.touch);

  input.onAction((action) => {
    if (action === 'dash') sceneBundle.camera.shake(0.18, 0.16);
    if (action === 'nova') sceneBundle.camera.shake(0.3, 0.3);
    if (action === 'pause') input.releaseAll();
  });

  // -------------------------------------------------- quality: manual + adaptive
  const qualityController = new QualityController({ initial: quality });
  let adaptPending = false;

  const applyQuality = (level: QualityLevel): void => {
    quality = level;
    engineBundle.applyQuality(level);
    sceneBundle.applyQuality(level);
    hud.setQualityLabel(qualityDescriptor(level).label);
    sceneBundle.resize(engineBundle.engine.getRenderWidth(), engineBundle.engine.getRenderHeight());
  };

  overlay.onQualityRequested((level) => {
    adaptPending = false;
    applyQuality(level);
    console.info(`[quality] manual override -> ${level}`);
  });

  // ------------------------------------------------------------- movement state
  const wardenPosition = { x: WARDEN_SPAWN.x, z: WARDEN_SPAWN.z };
  let timeSeconds = 0;

  const loop = new GameLoop({
    isMobile: capabilities.isMobile,
    timeScale: 1,
    hooks: {
      update: (dt) => {
        timeSeconds += dt;

        const { state } = input;
        if (state.moving) {
          const next = clampToArena(
            {
              x: wardenPosition.x + state.move.x * WARDEN_SPEED * dt,
              z: wardenPosition.z + state.move.z * WARDEN_SPEED * dt,
            },
            0.9,
          );
          wardenPosition.x = next.x;
          wardenPosition.z = next.z;
        }

        sceneBundle.warden.setPosition(wardenPosition.x, wardenPosition.z);
        sceneBundle.warden.facing = state.facing;
        sceneBundle.warden.speed = state.speed;
        sceneBundle.warden.update(dt, timeSeconds);

        sceneBundle.arena.update(timeSeconds, sceneBundle.camera.camera.position);
        sceneBundle.stress?.update(timeSeconds);
      },
      render: (alpha) => {
        sceneBundle.camera.follow(1 / 60, wardenPosition);
        sceneBundle.lighting.updatePointLightFocus(wardenPosition.x, wardenPosition.z);
        sceneBundle.scene.render();
        void alpha;
      },
      onFrameStats: (fps, cap) => {
        hud.setFps(fps);

        if (!adaptPending) {
          const decision = qualityController.sample(1000 / Math.max(1, fps));
          if (decision.reason === 'downgrade' && decision.level !== quality) {
            applyQuality(decision.level);
            console.info(`[quality] adaptive downgrade -> ${decision.level}`);
          } else if (decision.reason === 'upgrade' && decision.level !== quality) {
            applyQuality(decision.level);
            console.info(`[quality] adaptive upgrade -> ${decision.level}`);
          }
        }

        if (overlay.visible) {
          const stats = sceneBundle.stats();
          overlay.update({
            fps,
            enemies: 0,
            qualityLabel: `${qualityDescriptor(quality).label} (cap ${cap})`,
            meshes: stats.meshes,
            activeMeshes: sceneBundle.scene.getActiveMeshes().length,
            textures: stats.textures,
            platform: platform.capabilities.id,
            saveStatus: loaded.status,
          });
        }
      },
    },
  });

  // Pause everything (and drop the wake lock) when the player cannot see the game.
  const unbindAutoPause = bindAutoPause(loop);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      input.releaseAll();
      qualityController.reset();
      void wakeLock.release();
    } else if (!loop.isPaused) {
      void wakeLock.request();
    }
  });

  // Orientation changes invalidate the stick origin and the ortho frustum.
  window.addEventListener('orientationchange', () => {
    input.releaseAll();
    setTimeout(() => {
      engineBundle.resize();
      sceneBundle.resize(engineBundle.engine.getRenderWidth(), engineBundle.engine.getRenderHeight());
    }, 220);
  });

  applyQuality(quality);
  loop.start();
  void wakeLock.request();

  loading.setProgress(1);
  setTimeout(() => loading.hide(), 120);

  // Debug/test surface: read-only introspection, no gameplay state.
  Object.defineProperty(window, '__ASHENKEEP__', {
    value: Object.freeze({
      version: '0.0.0',
      phase: 'P1',
      save: loaded.status,
      platform: platform.capabilities.id,
      quality: qualityDescriptor(quality).level,
      stress: stressEnabled,
      i18n: {
        // A live getter, not a snapshot: tests read this right after setLocale().
        get locale() {
          return i18n.locale;
        },
        setLocale: (locale: 'ar' | 'en') => i18n.setLocale(locale),
        t: (key: Parameters<typeof i18n.t>[0]) => i18n.t(key),
      },
      isMobile: capabilities.isMobile,
      warden: () => ({ x: wardenPosition.x, z: wardenPosition.z }),
      setQuality: (level: QualityLevel) => applyQuality(level),
    }),
    configurable: false,
    writable: false,
  });

  window.addEventListener('pagehide', () => {
    localeBinding.dispose();
    unbindAutoPause();
    wakeLock.dispose();
    loop.stop();
    input.dispose();
    hud.dispose();
    overlay.dispose();
    sceneBundle.dispose();
    engineBundle.dispose();
    loading.destroy();
  });
}

boot().catch((error: unknown) => {
  console.error('[boot] fatal', error);
  createErrorHandler().show(error, 'boot');
});
