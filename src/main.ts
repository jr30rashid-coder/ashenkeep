/**
 * Entry point.
 *
 * Boot order (docs/02 §15): capabilities -> engine -> scene -> warm-up -> loop.
 * P0 renders one rotating cube only. No gameplay logic, no content, no SDK.
 */
import './ui/styles/base.css';
import { detectCapabilities } from './boot/capabilities.js';
import { createErrorHandler } from './boot/error-handler.js';
import { createLoadingScreen } from './boot/loading-screen.js';
import { warmupShaders } from './boot/warmup.js';
import { GameLoop, bindAutoPause } from './core/loop.js';
import { createDebugOverlay, debugEnabled } from './debug/overlay.js';
import { createStressScene, stressRequested } from './debug/stress-scene.js';
import { createEngineBundle } from './render/engine.js';
import { defaultQualityFor, qualityDescriptor } from './render/quality.js';
import { createSceneBundle } from './render/scene.js';
import { createPlatform, resolvePlatformId } from './platform/index.js';
import { SaveStorage, LocalStorageStore } from './save/storage.js';
import { migrateSave } from './save/migrate.js';
import { createDefaultSave, type SaveData } from './save/schema.js';
import { applyLocaleToDocument, createI18n } from './ui/i18n/index.js';

async function boot(): Promise<void> {
  const errors = createErrorHandler();
  const capabilities = detectCapabilities();

  const saveStorage = new SaveStorage(new LocalStorageStore());
  const loaded = saveStorage.load(migrateSave);
  const save: SaveData = loaded.data ?? createDefaultSave();

  const i18n = createI18n(save.settings.locale);
  applyLocaleToDocument(i18n.locale);
  // Language is a persisted setting: mirror it to <html dir/lang> and to the save.
  const unsubscribeLocale = i18n.onChange((locale) => {
    applyLocaleToDocument(locale);
    const next: SaveData = {
      ...saveStorage.load(migrateSave).data,
      settings: { ...save.settings, locale },
      updatedAt: Date.now(),
    };
    saveStorage.save(next);
  });

  const loading = createLoadingScreen(i18n);
  loading.setProgress(0.1);

  if (!capabilities.webgl2) {
    loading.destroy();
    errors.show(i18n.t('boot.webglMissing.body'), i18n.t('boot.webglMissing.title'));
    return;
  }

  const quality =
    save.settings.quality ?? defaultQualityFor(capabilities.isMobile, capabilities.hardwareConcurrency);
  const platformId = resolvePlatformId(import.meta.env['VITE_PLATFORM'] as string | undefined);
  const platform = await createPlatform(platformId);
  loading.setProgress(0.25);

  const canvas = document.getElementById('render-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('#render-canvas is missing from index.html');
  }

  const engineBundle = createEngineBundle({
    canvas,
    quality,
    devicePixelRatio: capabilities.devicePixelRatio,
    onContextLost: () => {
      console.warn('[engine] context lost; the loop keeps running and Babylon will restore it.');
    },
    onContextRestored: () => {
      engineBundle.resize();
    },
  });
  loading.setProgress(0.4);

  const sceneBundle = createSceneBundle(engineBundle.engine);
  loading.setProgress(0.5);

  await warmupShaders({
    scene: sceneBundle.scene,
    onProgress: (fraction) => loading.setProgress(0.5 + fraction * 0.4),
  });

  const overlay = createDebugOverlay(i18n);
  overlay.attach(engineBundle.engine, sceneBundle.scene);
  if (debugEnabled()) overlay.toggle();
  const stress = createStressScene(stressRequested());

  const loop = new GameLoop({
    isMobile: capabilities.isMobile,
    timeScale: 1,
    hooks: {
      update: (dt) => {
        // P0: no simulation yet. The fixed step exists so P2 can fill it in.
        sceneBundle.spin(dt);
      },
      render: () => {
        sceneBundle.scene.render();
      },
      onFrameStats: (fps) => {
        if (!overlay.visible) return;
        overlay.update({
          fps,
          enemies: 0,
          qualityLabel: qualityDescriptor(quality).label,
          meshes: sceneBundle.scene.meshes.length,
          activeMeshes: sceneBundle.scene.getActiveMeshes().length,
          textures: sceneBundle.scene.textures.length,
          platform: platform.capabilities.id,
          saveStatus: loaded.status,
        });
      },
    },
  });

  const unbind = bindAutoPause(loop);
  loop.start();

  loading.setProgress(1);
  setTimeout(() => loading.hide(), 120);

  // Debug/test surface: read-only introspection, no gameplay state.
  Object.defineProperty(window, '__ASHENKEEP__', {
    value: Object.freeze({
      version: '0.0.0',
      phase: 'P0',
      save: loaded.status,
      platform: platform.capabilities.id,
      quality: qualityDescriptor(quality).level,
      stress: stress.active,
      i18n,
      isMobile: capabilities.isMobile,
      get fps(): number {
        return 0;
      },
    }),
    configurable: false,
    writable: false,
  });

  window.addEventListener('pagehide', () => {
    unsubscribeLocale();
    unbind();
    loop.stop();
    sceneBundle.dispose();
    engineBundle.dispose();
    overlay.dispose();
    loading.destroy();
  });
}

boot().catch((error: unknown) => {
  console.error('[boot] fatal', error);
  createErrorHandler().show(error, 'boot');
});
