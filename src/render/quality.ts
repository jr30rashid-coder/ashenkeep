/**
 * Quality tiers (docs/03 §5 table).
 *
 * P0 only stores the tier and applies the hardware scaling level; glow, shadows and
 * particle multipliers are consumed in P1+. Keeping the descriptor here means P1
 * reads one table instead of scattering numbers.
 */
import type { QualityLevel } from '../save/schema.js';

export interface QualityDescriptor {
  readonly level: QualityLevel;
  readonly label: string;
  readonly hardwareScaling: number;
  readonly glow: boolean;
  readonly bloom: boolean;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly particleMultiplier: number;
  readonly grain: boolean;
  readonly maxEnemies: number;
}

export const QUALITY_TIERS: Readonly<Record<QualityLevel, QualityDescriptor>> = Object.freeze({
  0: {
    level: 0,
    label: 'Minimum',
    hardwareScaling: 2,
    glow: false,
    bloom: false,
    shadows: false,
    shadowMapSize: 0,
    particleMultiplier: 0.2,
    grain: false,
    maxEnemies: 40,
  },
  1: {
    level: 1,
    label: 'Low',
    hardwareScaling: 1.5,
    glow: false,
    bloom: false,
    shadows: false,
    shadowMapSize: 0,
    particleMultiplier: 0.4,
    grain: false,
    maxEnemies: 60,
  },
  2: {
    level: 2,
    label: 'Medium',
    hardwareScaling: 1.25,
    glow: true,
    bloom: false,
    shadows: false,
    shadowMapSize: 0,
    particleMultiplier: 0.7,
    grain: false,
    maxEnemies: 90,
  },
  3: {
    level: 3,
    label: 'High',
    hardwareScaling: 1,
    glow: true,
    bloom: true,
    shadows: true,
    shadowMapSize: 1024,
    particleMultiplier: 1,
    grain: true,
    maxEnemies: 120,
  },
});

export function qualityDescriptor(level: QualityLevel): QualityDescriptor {
  return QUALITY_TIERS[level];
}

/**
 * Picks a starting tier from the device profile. The adaptive controller that
 * downgrades at runtime ships with P1 (docs/04 P1 task 7).
 */
export function defaultQualityFor(isMobile: boolean, hardwareConcurrency: number): QualityLevel {
  if (!isMobile) return hardwareConcurrency >= 8 ? 3 : 2;
  return hardwareConcurrency >= 8 ? 1 : 0;
}
