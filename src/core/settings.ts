/** الإعدادات والحفظ (LocalStorage) */

import type { Difficulty, QualityLevel } from './types';

export interface Settings {
  quality: QualityLevel;
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  difficulty: Difficulty;
  cameraShake: boolean;
}

export interface SaveData {
  settings: Settings;
  /** أقصى موجة تم الوصول إليها في الحملة */
  furthestWave: number;
  /** هل فُتحت الصعوبة القاتلة */
  hardUnlocked: boolean;
  /** عدد مرات الفوز */
  victories: number;
}

const KEY = 'ashenkeep_save_v1';

const DEFAULTS: SaveData = {
  settings: {
    quality: 'medium',
    sfxVolume: 0.7,
    musicVolume: 0.5,
    difficulty: 'normal',
    cameraShake: true,
  },
  furthestWave: 0,
  hardUnlocked: false,
  victories: 0,
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...structuredClone(DEFAULTS),
      ...parsed,
      settings: { ...DEFAULTS.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* التخزين ممتلئ أو محظور — نتجاهل */
  }
}
