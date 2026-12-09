/** تعريف الموجات العشر للمرحلة الأولى: «مدرجات الرماد» */

import type { Difficulty, WaveDef } from '../core/types';

export const WAVES: WaveDef[] = [
  {
    banner: 'الموجة 1 — أولى المراقبين',
    groups: [{ type: 'skulker', count: 6, delay: 2, interval: 1.1 }],
  },
  {
    banner: 'الموجة 2 — مدرعون بين المتسللين',
    groups: [
      { type: 'skulker', count: 7, delay: 2, interval: 1.0 },
      { type: 'armored', count: 2, delay: 8, interval: 3 },
    ],
  },
  {
    banner: 'الموجة 3 — أجنحة في السماء',
    groups: [
      { type: 'skulker', count: 8, delay: 2, interval: 0.9 },
      { type: 'armored', count: 3, delay: 7, interval: 2.6 },
      { type: 'flyer', count: 3, delay: 12, interval: 2.2 },
    ],
  },
  {
    banner: 'الموجة 4 — زحف مكثف',
    groups: [
      { type: 'skulker', count: 12, delay: 2, interval: 0.75 },
      { type: 'armored', count: 4, delay: 8, interval: 2.4 },
      { type: 'flyer', count: 4, delay: 13, interval: 1.9 },
    ],
  },
  {
    banner: 'الموجة 5 — العملاق يشق الطريق',
    groups: [
      { type: 'giant', count: 1, delay: 4, interval: 1 },
      { type: 'skulker', count: 10, delay: 8, interval: 0.8 },
      { type: 'armored', count: 4, delay: 14, interval: 2.2 },
    ],
  },
  {
    banner: 'الموجة 6 — تحالف الظلال',
    groups: [
      { type: 'skulker', count: 14, delay: 2, interval: 0.7 },
      { type: 'armored', count: 6, delay: 7, interval: 2.0 },
      { type: 'flyer', count: 6, delay: 13, interval: 1.6 },
    ],
  },
  {
    banner: 'الموجة 7 — ثقل المشاة',
    groups: [
      { type: 'skulker', count: 16, delay: 2, interval: 0.65 },
      { type: 'armored', count: 8, delay: 7, interval: 1.8 },
      { type: 'flyer', count: 8, delay: 14, interval: 1.5 },
      { type: 'giant', count: 1, delay: 20, interval: 1 },
    ],
  },
  {
    banner: 'الموجة 8 — جحافل كاملة',
    groups: [
      { type: 'skulker', count: 18, delay: 2, interval: 0.6 },
      { type: 'armored', count: 8, delay: 6, interval: 1.7 },
      { type: 'flyer', count: 10, delay: 12, interval: 1.3 },
      { type: 'giant', count: 2, delay: 19, interval: 6 },
    ],
  },
  {
    banner: 'الموجة 9 — الحصار الأعظم',
    groups: [
      { type: 'skulker', count: 20, delay: 2, interval: 0.55 },
      { type: 'armored', count: 10, delay: 5, interval: 1.6 },
      { type: 'flyer', count: 12, delay: 11, interval: 1.2 },
      { type: 'giant', count: 2, delay: 18, interval: 5 },
    ],
  },
  {
    banner: 'الموجة 10 — حارس الفراغ',
    boss: true,
    groups: [
      { type: 'boss', count: 1, delay: 5, interval: 1 },
      { type: 'skulker', count: 10, delay: 10, interval: 2.2 },
      { type: 'armored', count: 4, delay: 16, interval: 4 },
      { type: 'flyer', count: 6, delay: 22, interval: 2.5 },
    ],
  },
];

export interface DifficultyMods {
  hpMul: number;
  dmgMul: number;
  ashMul: number;
}

export const DIFFICULTY_MODS: Record<Difficulty, DifficultyMods> = {
  easy: { hpMul: 0.8, dmgMul: 0.9, ashMul: 1.25 },
  normal: { hpMul: 1, dmgMul: 1, ashMul: 1 },
  hard: { hpMul: 1.35, dmgMul: 1.2, ashMul: 0.95 },
};

/** تصاعد صحة الأعداء عبر الموجات */
export function waveHpMul(wave: number): number {
  return 1 + 0.17 * (wave - 1);
}

export function waveSpeedMul(wave: number): number {
  return 1 + 0.015 * (wave - 1);
}
