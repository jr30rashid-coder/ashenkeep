/**
 * P3 interaction glue: turns taps, sim events and the simulation state into the build
 * menu, the range preview, the scorch decals, the projectiles and the result screen.
 *
 * Kept out of main.ts on purpose: main.ts owns the frame loop and the engine, this file
 * owns the P3 feature wiring, and it is constructed with plain callbacks so it stays
 * testable in jsdom (no engine, no canvas).
 */
import type { Simulation } from '../sim/simulation.js';
import type { SimulationStats } from '../sim/simulation.js';
import type { BuildUi } from '../ui/build/build-menu.js';
import type { ResultScreen } from '../ui/screens/result-screen.js';
import type { BuildOutcome } from '../sim/systems/build.js';
import type { I18n } from '../ui/i18n/index.js';
import type { TranslationKey } from '../ui/i18n/en.js';
import type { SceneBundle } from '../render/scene.js';
import { BUILD_SITES } from '../data/arena.js';
import { LEVEL1 } from '../data/levels/index.js';
import type { TowerDef } from '../data/types.js';
import type { Projectile } from '../sim/entities/projectile.js';
import type { ProjectileView } from '../render/vfx/projectiles.js';
import { projectFloorToScreen } from '../render/project.js';

export interface P3WiringOptions {
  readonly simulation: Simulation;
  readonly scene: SceneBundle;
  readonly buildUi: BuildUi;
  readonly resultScreen: ResultScreen;
  readonly i18n: I18n;
  readonly towers: readonly TowerDef[];
  /** Called when the player builds, sells or undoes — used for sfx and haptics. */
  readonly onOutcome?: ((outcome: BuildOutcome) => void) | undefined;
}

export interface P3Wiring {
  /** Advances every per-frame visual that is not part of the scene's own update. */
  update(dt: number, timeSeconds: number): void;
  /** Handles a tap in canvas pixels; returns true when the tap was consumed. */
  tap(screenX: number, screenY: number, width: number, height: number): boolean;
  /** Label of the wave that is about to arrive (HUD preview line). */
  nextWaveLabel(stats: SimulationStats): string;
  dispose(): void;
}

export function createP3Wiring(options: P3WiringOptions): P3Wiring {
  const { simulation, scene, buildUi, resultScreen, i18n } = options;

  // --------------------------------------------------------------------- builds
  const applyOutcome = (outcome: BuildOutcome): void => {
    options.onOutcome?.(outcome);
    switch (outcome.kind) {
      case 'built':
        scene.towers.slots.find((slot) => slot.siteId === outcome.siteId)?.show(outcome.defId);
        buildUi.close();
        break;
      case 'sold':
        scene.towers.slots.find((slot) => slot.siteId === outcome.siteId)?.hide();
        buildUi.showUndo(outcome.siteId, Math.round(outcome.refund));
        buildUi.close();
        break;
      case 'refused-not-enough-gold': {
        // Clear refusal: the ring turns red under the site and the menu stays open.
        const site = BUILD_SITES.find((entry) => entry.id === outcome.siteId);
        if (site) scene.rangePreview.show(site.position.x, site.position.z, 3, 'refused');
        break;
      }
      default:
        break;
    }
  };

  buildUi.bind({
    onPreview: (siteId, defId) => {
      const site = BUILD_SITES.find((entry) => entry.id === siteId);
      const def = options.towers.find((entry) => entry.id === defId);
      if (!site || !def) return;
      simulation.selectTowerDef(defId);
      const affordable = simulation.economy.canAfford(def.cost);
      scene.rangePreview.show(
        site.position.x,
        site.position.z,
        def.range,
        affordable ? 'affordable' : 'refused',
      );
    },
    onConfirm: (siteId, defId) => {
      const outcome = simulation.tapSite(siteId, defId);
      applyOutcome(outcome);
      if (outcome.kind !== 'built') {
        // Keep the menu open on a refusal so the player can pick the cheaper tower.
        const site = BUILD_SITES.find((entry) => entry.id === siteId);
        if (site) scene.rangePreview.show(site.position.x, site.position.z, 3, 'refused');
        buildUi.refresh(simulation.economy.gold);
        return;
      }
      scene.rangePreview.hide();
      simulation.selectTowerDef(null);
    },
    onSell: (siteId) => {
      const outcome = simulation.tapSite(siteId, null);
      applyOutcome(outcome);
      scene.rangePreview.hide();
    },
    onUndoSell: (siteId) => {
      const outcome = simulation.undoSale(siteId);
      if (outcome.kind === 'built') {
        scene.towers.slots.find((slot) => slot.siteId === siteId)?.show(outcome.defId);
      }
      options.onOutcome?.(outcome);
    },
    onClose: () => {
      scene.rangePreview.hide();
      simulation.selectTowerDef(null);
    },
  });

  // -------------------------------------------------------------------- tapping
  let lastResult: string | null = null;
  let builtTowers = 0;

  const tap = (screenX: number, screenY: number, width: number, height: number): boolean => {
    if (resultScreen.visible) return false;
    if (buildUi.isOpen) {
      // Taps outside the radial menu close it; the menu's own buttons stop propagation
      // by consuming the pointerdown before it reaches the canvas.
      buildUi.close();
      return true;
    }

    // Find the nearest build ring under the finger. 64 px is ~1.1 cm on a 6" phone:
    // generous enough for a thumb, tight enough that two rings never overlap.
    let bestId: string | null = null;
    let bestDistance = 64;
    for (const site of BUILD_SITES) {
      const projected = projectFloorToScreen(scene.scene, site.position.x, site.position.z, width, height);
      if (!projected || !projected.visible) continue;
      const distance = Math.hypot(projected.x - screenX, projected.y - screenY);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestId = site.id;
      }
    }
    if (!bestId) return false;

    const site = BUILD_SITES.find((entry) => entry.id === bestId);
    if (!site) return false;
    const dx = site.position.x - simulation.warden.x;
    const dz = site.position.z - simulation.warden.z;
    const inReach = Math.hypot(dx, dz) <= 3 + site.radius;
    if (!inReach) {
      // Out of reach: no menu, just the refusal ring so the rule is legible.
      scene.rangePreview.show(site.position.x, site.position.z, 3, 'refused');
      return true;
    }

    const occupied = simulation.build.towerOnSite(bestId);
    buildUi.setAnchor(bestId, screenX, screenY);
    buildUi.open(bestId);
    buildUi.refresh(simulation.economy.gold);
    buildUi.setBuilt(bestId, occupied?.defId ?? null, (occupied?.invested ?? 0) * 0.7);
    scene.rangePreview.show(site.position.x, site.position.z, 3, 'idle');
    return true;
  };

  const nextWaveLabel = (stats: SimulationStats): string => {
    if (stats.phase !== 'prep') return '';
    const next = stats.wave + 1;
    const def = LEVEL1.waves[next - 1];
    if (!def) return '';
    return i18n.t('hud.nextWave', {
      name: i18n.t(def.displayNameKey as TranslationKey),
      intensity: stats.intensity || 0,
    });
  };

  /** Keeps the open menu's prices honest as gold flows in/out. */
  const syncMenu = (): void => {
    if (!buildUi.isOpen || !buildUi.openSiteId) return;
    buildUi.refresh(simulation.economy.gold);
    const occupied = simulation.build.towerOnSite(buildUi.openSiteId);
    buildUi.setBuilt(buildUi.openSiteId, occupied?.defId ?? null, (occupied?.invested ?? 0) * 0.7);
  };

  return {
    tap,
    nextWaveLabel,
    update(dt: number, timeSeconds: number): void {
      syncMenu();
      scene.towers.update(dt, timeSeconds);
      scene.projectiles.set(simulation.projectiles.slots.filter((p) => p.active).map(projectileView));
      scene.rangePreview.update(timeSeconds);
      scene.scorch.update(dt);
      buildUi.update(dt);

      // Towers spin up / recoil directly from the event stream: the sim never knows
      // what a mesh is, and the renderer never guesses when a shot happened.
      const result = simulation.stats.result;
      if (result !== lastResult) {
        lastResult = result;
        if (result) {
          resultScreen.show({
            result,
            wave: simulation.stats.wave,
            kills: simulation.stats.kills,
            gold: simulation.economy.gold,
          });
        } else {
          resultScreen.hide();
        }
      }
      const towerCount = simulation.stats.towers;
      if (towerCount !== builtTowers) {
        builtTowers = towerCount;
        for (const slot of scene.towers.slots) {
          const tower = simulation.towers.slots.find((entry) => entry.active && entry.siteId === slot.siteId);
          if (tower) slot.show(tower.defId);
          else slot.hide();
        }
      }
    },
    dispose(): void {
      lastResult = null;
    },
  };
}

function projectileView(projectile: Projectile): ProjectileView {
  return {
    id: projectile.id,
    x: projectile.x,
    z: projectile.z,
    // Presentation arc: the sim tracks the flat landing; the render layer draws the
    // lob so the mortar visibly clears the towers.
    y:
      projectile.lobbed && projectile.totalTime > 0
        ? projectile.y +
          Math.sin((1 - projectile.timeLeft / projectile.totalTime) * Math.PI) * projectile.arcHeight
        : projectile.y,
    dirX: projectile.dirX,
    dirZ: projectile.dirZ,
    lobbed: projectile.lobbed,
  };
}
