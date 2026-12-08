/**
 * English UI strings. Every key here must exist in ar.ts (tests/unit/i18n.test.ts).
 * No hard-coded player-facing text belongs anywhere else (docs/01 §1).
 */
export const en = {
  'app.title': 'ASHENKEEP: THE LAST WARDEN',
  'app.subtitle': 'The last warden holds the gate.',
  'boot.loading': 'Kindling the keep…',
  'boot.loadingHint': 'Tip: your attack is automatic — where you stand is what matters.',
  'boot.webglMissing.title': 'This device cannot run the game',
  'boot.webglMissing.body':
    'ASHENKEEP needs WebGL2. Try updating your browser, or open the game on another device.',
  'boot.webglMissing.retry': 'Try again',
  'error.title': 'Something broke',
  'error.body': 'The keep survived. Reload to continue — your progress is saved.',
  'error.reload': 'Reload',
  'error.details': 'Technical details',
  'quality.label': 'Graphics quality',
  'quality.0': 'Minimum',
  'quality.1': 'Low',
  'quality.2': 'Medium',
  'quality.3': 'High',
  'debug.title': 'Debug',
  'debug.fps': 'FPS',
  'debug.drawCalls': 'Draw calls',
  'debug.enemies': 'Enemies',
  'debug.quality': 'Quality',
  'debug.meshes': 'Meshes',
  'debug.textures': 'Textures',
  'debug.save': 'Save',
  'debug.platform': 'Platform',
  'menu.play': 'Play',
  'menu.settings': 'Settings',
  'menu.language': 'Language',
  'hud.dash': 'Dash',
  'hud.nova': 'Nova',
  'common.close': 'Close',
  'common.back': 'Back',
  'common.on': 'On',
  'common.off': 'Off',
} as const;

export type TranslationKey = keyof typeof en;
