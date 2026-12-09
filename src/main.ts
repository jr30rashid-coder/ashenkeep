/**
 * Entry point.
 *
 * Boot order (docs/02 §15): capabilities -> engine -> scene -> warm-up -> loop.
 *
 * P2 scope: the fixed-step simulation owns the warden, the enemies, the automatic
 * attack and the wave director; this file only bridges input -> sim -> scene.
 * No towers, gold, boons or squire yet (P3/P4).
 */
import './ui/styles/base.css';
import './ui/styles/hud.css';
import { detectCapabilities } from './boot/capabilities.js';
import { createErrorHandler } from './boot/error-handler.js';
import { createLoadingScreen } from './boot/loading-screen.js';
import { warmupShaders } from './boot/warmup.js';
import { GameLoop, bindAutoPause } from './core/loop.js';
import { WARDEN_SPAWN } from './data/arena.js';
import { createSimulation, type Simulation } from './sim/simulation.js';
import { SPEED_UP_SCALE } from './sim/match.js';
import { ENEMY_BODY } from './data/enemies.js';
import { createSfx } from './audio/sfx.js';
import { createDamageOverlay } from './render/vfx/damage-overlay.js';
import { createCombatFeedback } from './render/combat-feedback.js';
import { createCombatHud } from './ui/hud/combat-hud.js';
import { createBuildUi } from './ui/build/build-menu.js';
import { createResultScreen } from './ui/screens/result-screen.js';
import { createP3Wiring } from './game/p3-wiring.js';
import { TOWER_DEFINITIONS } from './data/towers.js';
import { SELL_REFUND_RATIO } from './data/towers.js';
import { registerPhaseContent } from './data/content.js';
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

/** Enemy cap per device (docs/02 §7: 60 phones / 120 desktop). */
const MOBILE_ENEMY_CAP = 60;
const DESKTOP_ENEMY_CAP = 120;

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
  // P3: the fps/quality chips are a debug readout and Nova is a launchable skill that P3
  // forbids. Both were sitting on gameplay space, so they are opt-in now: ?debug shows the
  // chips again (the debug overlay owns diagnosis from P3 on). Dash stays — it is real.
  hud.setDiagnosticsVisible(debugEnabled());
  hud.setNovaVisible(false);

  // ----------------------------------------------------------- P2 sim + feedback
  const combatHud = createCombatHud({
    i18n,
    onToggleSpeed: () => simulation.setSpeedUp(!simulation.stats.speedUp),
    onRush: () => {
      simulation.rushWave();
    },
  });
  const damageOverlay = createDamageOverlay(appRoot);
  const sfx = createSfx();
  sfx.setVolume(save.settings.soundVolume);

  // Browsers only allow audio after a gesture: unlock on the first one, once.
  const unlockAudio = (): void => {
    sfx.unlock();
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio, { once: false });
  window.addEventListener('keydown', unlockAudio, { once: false });

  const simulation: Simulation = createSimulation({
    seed: 0x5eed,
    enemyCap: capabilities.isMobile ? MOBILE_ENEMY_CAP : DESKTOP_ENEMY_CAP,
  });
  const heights = new Map<string, number>();
  for (const [id, body] of Object.entries(ENEMY_BODY)) heights.set(id, body.hoverHeight);
  sceneBundle.enemies.setHoverHeights(heights);

  const feedback = createCombatFeedback({
    simulation,
    sceneBundle,
    damageNumbers: damageOverlay.numbers,
    sfx,
    reduceMotion: save.settings.reduceMotion,
  });

  // ------------------------------------------------------------- P3 build + result
  registerPhaseContent();
  const buildUi = createBuildUi({
    i18n,
    towers: TOWER_DEFINITIONS,
    sellRatio: SELL_REFUND_RATIO,
  });
  const resultScreen = createResultScreen({
    i18n,
    onRetry: () => {
      simulation.reset();
      resultScreen.hide();
      buildUi.close();
      for (const slot of sceneBundle.towers.slots) slot.hide();
      sceneBundle.rangePreview.hide();
      sceneBundle.scorch.clear();
    },
    onContinue: () => {
      // P3 has nowhere to go yet: keeping the panel up is honest, P5 owns the hub.
      console.info('[p3] continue is a no-op until the hub exists (P5)');
    },
  });
  const p3 = createP3Wiring({
    simulation,
    scene: sceneBundle,
    buildUi,
    resultScreen,
    i18n,
    towers: TOWER_DEFINITIONS,
    onOutcome: (outcome) => {
      if (outcome.kind === 'built') sfx.play('build');
      if (outcome.kind === 'sold') sfx.play('sell');
      if (outcome.kind === 'refused-not-enough-gold') sfx.play('refuse');
    },
  });

  // Taps: the canvas is the game surface, so a tap that is not on a ring falls through
  // to the stick (the input layer handles movement; this only owns the build tap).
  const onBuildTap = (event: PointerEvent): void => {
    if (event.pointerType === 'keyboard') return;
    // The combat strip is pointer-events:none so it never steals a tap, but its one
    // interactive control (speed / rush) lives inside it. A tap on the strip must never
    // reach through it and open a build menu for a ring that happens to be underneath.
    const target = event.target;
    if (target instanceof Element && target.closest('.combat-hud')) return;
    const rect = appRoot.getBoundingClientRect();
    const consumed = p3.tap(
      event.clientX - rect.left,
      event.clientY - rect.top,
      rect.width,
      rect.height,
    );
    if (consumed) event.preventDefault();
  };
  appRoot.addEventListener('pointerdown', onBuildTap);

  // Scorch decals come straight from the simulation's event stream.
  simulation.events.on('scorch:mark', (mark) => {
    sceneBundle.scorch.mark(mark.x, mark.z, mark.radius, mark.seconds);
  });
  simulation.events.on('tower:fired', (shot) => {
    sceneBundle.towers.slots.find((slot) => slot.siteId === shot.siteId)?.recoil();
  });

  const resizeOverlay = (): void => {
    // Render width/height are already in backing-store pixels; the 2D layer works in
    // CSS pixels and applies the DPR transform itself.
    const scale = Math.max(1, engineBundle.engine.getHardwareScalingLevel());
    damageOverlay.resize(
      engineBundle.engine.getRenderWidth() / scale,
      engineBundle.engine.getRenderHeight() / scale,
      capabilities.devicePixelRatio,
    );
  };
  resizeOverlay();

  input.onAction((action) => {
    if (action === 'dash') simulation.requestDash();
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
    resizeOverlay();
  };

  overlay.onQualityRequested((level) => {
    adaptPending = false;
    applyQuality(level);
    console.info(`[quality] manual override -> ${level}`);
  });

  // ------------------------------------------------------------- simulation loop
  let timeSeconds = 0;
  let hudTick = 0;

  const loop = new GameLoop({
    isMobile: capabilities.isMobile,
    timeScale: 1,
    hooks: {
      update: (dt) => {
        timeSeconds += dt;

        const { state } = input;
        // ×1.5 speed (docs/02 §8) is a time-scale on the simulation only; the renderer
        // and camera keep running at wall-clock speed so the game never looks jerky.
        simulation.step(dt * (simulation.stats.speedUp ? SPEED_UP_SCALE : 1), {
          moveX: state.move.x,
          moveZ: state.move.z,
          speed: state.moving ? 1 : 0,
          facing: state.facing,
        });
        feedback.update(dt);

        const warden = simulation.warden;
        sceneBundle.warden.setPosition(warden.x, warden.z);
        sceneBundle.warden.facing = warden.facing;
        sceneBundle.warden.speed = warden.speed;
        sceneBundle.warden.update(dt, timeSeconds);

        sceneBundle.arena.update(timeSeconds, sceneBundle.camera.camera.position);
        sceneBundle.stress?.update(timeSeconds);
        sceneBundle.shards.update(dt);
        sceneBundle.enemies.update(dt, timeSeconds, simulation.snapshot);
        p3.update(dt, timeSeconds);
      },
      render: (alpha) => {
        const warden = simulation.warden;
        sceneBundle.camera.follow(1 / 60, warden);
        sceneBundle.lighting.updatePointLightFocus(warden.x, warden.z);
        sceneBundle.scene.render();
        damageOverlay.render(1 / 60, {
          width: 0,
          height: 0,
          halfHeight: sceneBundle.camera.camera.orthoTop ?? 9,
          centerX: sceneBundle.camera.camera.target.x,
          centerZ: sceneBundle.camera.camera.target.z,
        });
        // The HUD updates at ~10Hz; the sim runs at 60Hz.
        hudTick += 1;
        if (hudTick % 6 === 0) {
          const stats = simulation.stats;
          // The match FSM owns the prep clock in P3; the director's copy is only a
          // fallback for the P2-style self-driven mode.
          combatHud.update(stats, stats.prepRemaining, p3.nextWaveLabel(stats));
        }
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
          const simStats = simulation.stats;
          overlay.update({
            fps,
            enemies: simStats.activeEnemies,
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
      resizeOverlay();
    }, 220);
  });

  applyQuality(quality);
  loop.start();
  // docs/02 §7: wave 1 starts automatically 8 s after entering the arena.
  simulation.startWave();
  void wakeLock.request();

  loading.setProgress(1);
  setTimeout(() => loading.hide(), 120);

  // Debug/test surface: read-only introspection, no gameplay state.
  Object.defineProperty(window, '__ASHENKEEP__', {
    value: Object.freeze({
      version: '0.0.0',
      phase: 'P3',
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
      warden: () => ({ x: simulation.warden.x, z: simulation.warden.z }),
      setQuality: (level: QualityLevel) => applyQuality(level),
      // P2 introspection for E2E and the debug overlay (read-only).
      sim: () => ({ ...simulation.stats }),
      dash: () => simulation.requestDash(),
      // P3 introspection / driving surface (read-mostly; the taps go through the sim).
      gold: () => simulation.economy.gold,
      towers: () => simulation.stats.towers,
      tapSite: (siteId: string, defId: string) => simulation.tapSite(siteId, defId).kind,
      rushWave: () => simulation.rushWave(),
      undoSale: (siteId: string) => simulation.undoSale(siteId).kind,
      reset: () => simulation.reset(),
      damageNumbersActive: () => damageOverlay.numbers.activeCount,
    }),
    configurable: false,
    writable: false,
  });

  window.addEventListener('pagehide', () => {
    localeBinding.dispose();
    feedback.dispose();
    damageOverlay.dispose();
    combatHud.dispose();
    appRoot.removeEventListener('pointerdown', onBuildTap);
    p3.dispose();
    buildUi.dispose();
    resultScreen.dispose();
    sfx.dispose();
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
