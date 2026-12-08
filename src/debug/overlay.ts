/**
 * `?debug` overlay: FPS, draw calls, active enemies, quality, mesh/texture counts
 * (docs/04 P0 task 8).
 *
 * DOM-only, updated at ~4Hz from the render hook so it never shows up in a frame
 * profile. Hidden by default and toggled with the `?debug` query flag.
 *
 * Draw calls come from SceneInstrumentation (the public API); Babylon's raw
 * `engine.drawCalls` array is private and deliberately not touched.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { createI18n, type I18n } from '../ui/i18n/index.js';
import { QUALITY_TIERS } from '../render/quality.js';
import type { QualityLevel } from '../save/schema.js';

export interface DebugStats {
  fps: number;
  drawCalls: number;
  enemies: number;
  qualityLabel: string;
  meshes: number;
  activeMeshes: number;
  textures: number;
  platform: string;
  saveStatus: string;
}

export type DebugStatKey = keyof DebugStats;

export interface DebugOverlay {
  readonly element: HTMLElement;
  readonly visible: boolean;
  toggle(): void;
  update(stats: Partial<DebugStats>): void;
  attach(engine: AbstractEngine, scene: Scene): void;
  /** Registers the handler used by the quality buttons (docs/04 P1 task 3). */
  onQualityRequested(handler: (level: QualityLevel) => void): void;
  dispose(): void;
}

const LABEL_KEYS: Record<DebugStatKey, Parameters<I18n['t']>[0]> = {
  fps: 'debug.fps',
  drawCalls: 'debug.drawCalls',
  enemies: 'debug.enemies',
  qualityLabel: 'debug.quality',
  meshes: 'debug.meshes',
  activeMeshes: 'debug.meshes',
  textures: 'debug.textures',
  platform: 'debug.platform',
  saveStatus: 'debug.save',
};

const STAT_KEYS = Object.keys(LABEL_KEYS) as DebugStatKey[];

export function createDebugOverlay(
  i18n: I18n = createI18n(),
  root: HTMLElement = document.body,
): DebugOverlay {
  const element = document.createElement('aside');
  element.className = 'debug-overlay';
  element.setAttribute('aria-live', 'off');

  const cells = new Map<DebugStatKey, HTMLElement>();

  const title = document.createElement('div');
  title.className = 'debug-overlay__title';
  title.textContent = i18n.t('debug.title');
  element.append(title);

  for (const key of STAT_KEYS) {
    const row = document.createElement('div');
    row.className = 'debug-overlay__row';
    const name = document.createElement('span');
    name.className = 'debug-overlay__name';
    name.textContent =
      key === 'activeMeshes' ? `${i18n.t('debug.meshes')} (active)` : i18n.t(LABEL_KEYS[key]);
    const value = document.createElement('span');
    value.className = 'debug-overlay__value';
    value.textContent = '—';
    row.append(name, value);
    element.append(row);
    cells.set(key, value);
  }

  // ---- quality switch (0..3) ------------------------------------------------
  const qualityRow = document.createElement('div');
  qualityRow.className = 'debug-overlay__quality';
  const qualityButtons: HTMLButtonElement[] = [];
  let qualityHandler: ((level: QualityLevel) => void) | null = null;
  for (const level of [0, 1, 2, 3] as QualityLevel[]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'debug-overlay__quality-button';
    button.textContent = String(level);
    button.title = QUALITY_TIERS[level].label;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      qualityHandler?.(level);
      for (let i = 0; i < qualityButtons.length; i += 1) {
        qualityButtons[i]?.classList.toggle('is-active', i === level);
      }
    });
    qualityButtons.push(button);
    qualityRow.append(button);
  }
  element.append(qualityRow);

  let visible = false;
  element.hidden = true;
  root.append(element);

  let engineRef: AbstractEngine | null = null;
  let sceneRef: Scene | null = null;
  let instrumentation: SceneInstrumentation | null = null;
  let lastPaint = 0;
  let pending: Partial<DebugStats> = {};

  const paint = (): void => {
    const merged: Partial<DebugStats> = { ...pending };
    if (sceneRef) {
      merged.meshes = sceneRef.meshes.length;
      merged.textures = sceneRef.textures.length;
      merged.activeMeshes = sceneRef.getActiveMeshes().length;
    }
    if (instrumentation) merged.drawCalls = instrumentation.drawCallsCounter.current;
    if (engineRef) {
      const scaling = engineRef.getHardwareScalingLevel();
      if (merged.qualityLabel) merged.qualityLabel = `${merged.qualityLabel} · ×${scaling.toFixed(2)}`;
    }
    for (const [key, value] of Object.entries(merged) as [DebugStatKey, string | number][]) {
      const cell = cells.get(key);
      if (!cell) continue;
      cell.textContent = typeof value === 'number' ? value.toFixed(key === 'fps' ? 0 : 1) : String(value);
    }
    pending = {};
  };

  return {
    element,
    get visible(): boolean {
      return visible;
    },
    toggle(): void {
      visible = !visible;
      element.hidden = !visible;
      if (visible) {
        lastPaint = 0;
        paint();
      }
    },
    update(stats: Partial<DebugStats>): void {
      pending = { ...pending, ...stats };
      if (!visible) return;
      const now = performance.now();
      if (now - lastPaint < 250) return;
      lastPaint = now;
      paint();
    },
    attach(engine: AbstractEngine, scene: Scene): void {
      engineRef = engine;
      sceneRef = scene;
      instrumentation?.dispose();
      // drawCallsCounter is always captured by SceneInstrumentation.
      instrumentation = new SceneInstrumentation(scene);
    },
    onQualityRequested(handler: (level: QualityLevel) => void): void {
      qualityHandler = handler;
    },
    dispose(): void {
      instrumentation?.dispose();
      instrumentation = null;
      engineRef = null;
      sceneRef = null;
      element.remove();
    },
  };
}

export function debugEnabled(search: string = window.location.search): boolean {
  return new URLSearchParams(search).has('debug');
}
