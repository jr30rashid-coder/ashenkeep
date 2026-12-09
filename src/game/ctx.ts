/** واجهة سياق المعركة — تربط الكيانات باللعبة دون دوران مستدير */

import type * as THREE from 'three';
import type { EnemyType } from '../core/types';
import type { SfxName } from '../audio/audio';
import type { Fx } from '../fx/fx';
import type { Enemy } from '../entities/enemy';
import type { Tower } from '../entities/tower';
import type { Hero } from '../entities/hero';

export interface BattleCtx {
  readonly time: number;
  readonly camera: THREE.Camera;
  readonly fx: Fx;
  readonly keepPos: THREE.Vector3;
  readonly pathPoints: THREE.Vector3[];
  enemies: Enemy[];
  towers: Tower[];
  hero: Hero;

  /** تطبيق ضرر على عدو (مع الدروع والتجنيد) */
  damageEnemy(e: Enemy, amount: number): void;
  /** إطلاق قذيفة مطاردة */
  spawnProjectile(from: THREE.Vector3, target: Enemy, damage: number, color: number, speed: number): void;
  /** برق ينتقل بين الأهداف */
  chainLightning(from: THREE.Vector3, first: Enemy, damage: number, chains: number): void;
  applySlow(e: Enemy, factor: number, duration: number): void;
  applyBurn(e: Enemy, dps: number, duration: number): void;
  /** استدعاء عدو جديد (زعيم يستدعي إسناده) */
  spawnEnemy(type: EnemyType, at?: THREE.Vector3): Enemy | null;
  /** درع مؤقت على النواة والبطل */
  notifyShield(seconds: number): void;
  /** عدو يهاجم النواة */
  onKeepAttacked(amount: number, attacker: Enemy): void;
  requestSfx(name: SfxName): void;
  addShake(amount: number): void;
}
