/** الأبراج الدفاعية: القنص، اللهب، الصقيع، العاصفة — 3 مستويات لكل برج */

import * as THREE from 'three';
import type { TowerLevel, TowerStats, TowerType } from '../core/types';
import type { BattleCtx } from '../game/ctx';

export interface TowerDef {
  type: TowerType;
  name: string;
  desc: string;
  color: number;
  levels: TowerLevel[];
}

export const TOWER_DEFS: Record<TowerType, TowerDef> = {
  sniper: {
    type: 'sniper',
    name: 'برج القنص',
    desc: 'ضرر مرتفع ضد هدف فردي، مدى بعيد جداً.',
    color: 0xff5340,
    levels: [
      { cost: 80, damage: 46, range: 26, cooldown: 1.6, hp: 200 },
      { cost: 60, damage: 78, range: 28.5, cooldown: 1.4, hp: 260 },
      { cost: 95, damage: 120, range: 31, cooldown: 1.15, hp: 330 },
    ],
  },
  flame: {
    type: 'flame',
    name: 'برج اللهب',
    desc: 'مخروط لهيب يحرق المجموعات باستمرار.',
    color: 0xff8a2a,
    levels: [
      { cost: 100, damage: 20, range: 12.5, cooldown: 0, hp: 210 },
      { cost: 75, damage: 33, range: 13.5, cooldown: 0, hp: 270 },
      { cost: 110, damage: 50, range: 15, cooldown: 0, hp: 340 },
    ],
  },
  frost: {
    type: 'frost',
    name: 'برج الصقيع',
    desc: 'نبضات تُبطئ الأعداء وتسحقهم قليلاً.',
    color: 0x49d8ff,
    levels: [
      { cost: 70, damage: 9, range: 14, cooldown: 2.0, hp: 190, slowFactor: 0.55, slowDuration: 2.5 },
      { cost: 55, damage: 14, range: 15.5, cooldown: 1.8, hp: 250, slowFactor: 0.45, slowDuration: 3 },
      { cost: 85, damage: 22, range: 17, cooldown: 1.6, hp: 320, slowFactor: 0.35, slowDuration: 3.5 },
    ],
  },
  storm: {
    type: 'storm',
    name: 'برج العاصفة',
    desc: 'برق ينتقل بين عدة أعداء.',
    color: 0xb44dff,
    levels: [
      { cost: 120, damage: 26, range: 20, cooldown: 1.9, hp: 200, chains: 3 },
      { cost: 90, damage: 42, range: 21.5, cooldown: 1.7, hp: 260, chains: 3 },
      { cost: 130, damage: 64, range: 23, cooldown: 1.5, hp: 330, chains: 4 },
    ],
  },
};

export const TOWER_ORDER: TowerType[] = ['sniper', 'flame', 'frost', 'storm'];

export class Tower {
  readonly type: TowerType;
  readonly def: TowerDef;
  level = 1;
  hp: number;
  destroyed = false;
  readonly group = new THREE.Group();
  /** كم رماداً أُنفق (للبيع) */
  invested: number;

  private cooldown = 0;
  private aim: THREE.Group;
  private muzzle: THREE.Object3D;
  private flashTimer = 0;
  private flashMat: THREE.MeshStandardMaterial;
  private floatT = Math.random() * 10;
  private hpBar: THREE.Group;
  private hpBarFg: THREE.Mesh;
  private levelPips: THREE.Mesh[] = [];
  private beam: THREE.Mesh;
  private beamMat: THREE.MeshBasicMaterial;

  constructor(type: TowerType, spotPos: THREE.Vector3) {
    this.type = type;
    this.def = TOWER_DEFS[type];
    const lv = this.def.levels[0];
    this.hp = lv.hp;
    this.invested = lv.cost;

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x333a47, roughness: 0.7, metalness: 0.35 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x1c1f27, emissive: this.def.color, emissiveIntensity: 0.85, roughness: 0.45,
    });
    this.flashMat = accentMat;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.6, 1.6, 8), baseMat);
    base.position.y = 0.8;
    base.castShadow = true;
    this.group.add(base);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.25, 8), accentMat);
    plate.position.y = 1.65;
    this.group.add(plate);

    this.aim = new THREE.Group();
    this.aim.position.y = 2.0;
    this.group.add(this.aim);

    // رأس مميز لكل نوع
    if (type === 'sniper') {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 1.0), baseMat);
      this.aim.add(head);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 2.4, 8), accentMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.z = 1.5;
      this.aim.add(barrel);
      const scope = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), accentMat);
      scope.position.set(0, 0.4, 0.2);
      this.aim.add(scope);
      this.muzzle = new THREE.Object3D();
      this.muzzle.position.set(0, 0, 2.7);
      this.aim.add(this.muzzle);
      // خط تصويب رفيع
      this.beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1, 5),
        new THREE.MeshBasicMaterial({ color: 0xff5340, transparent: true, opacity: 0, depthWrite: false }),
      );
      this.beam.rotation.x = Math.PI / 2;
      this.beam.visible = false;
      this.group.add(this.beam);
      this.beamMat = this.beam.material as THREE.MeshBasicMaterial;
    } else if (type === 'flame') {
      const tank = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), accentMat);
      tank.position.y = 0.35;
      this.aim.add(tank);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 1.1, 8), baseMat);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.z = 0.85;
      this.aim.add(nozzle);
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), accentMat);
      ember.position.z = 1.45;
      this.aim.add(ember);
      this.muzzle = new THREE.Object3D();
      this.muzzle.position.set(0, 0, 1.6);
      this.aim.add(this.muzzle);
      this.beam = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 11, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff7a1a, transparent: true, opacity: 0,
          side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }),
      );
      this.beam.rotation.x = -Math.PI / 2;
      this.beam.position.z = 5.5;
      this.beam.visible = false;
      this.aim.add(this.beam);
      this.beamMat = this.beam.material as THREE.MeshBasicMaterial;
    } else if (type === 'frost') {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 1.2, 6), baseMat);
      pillar.position.y = 0.6;
      this.aim.add(pillar);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), accentMat);
      crystal.position.y = 1.5;
      crystal.name = 'crystal';
      this.aim.add(crystal);
      this.muzzle = new THREE.Object3D();
      this.muzzle.position.set(0, 1.5, 0);
      this.aim.add(this.muzzle);
      this.beam = new THREE.Mesh(
        new THREE.RingGeometry(0.9, 1.1, 40),
        new THREE.MeshBasicMaterial({
          color: 0x49d8ff, transparent: true, opacity: 0,
          side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }),
      );
      this.beam.rotation.x = -Math.PI / 2;
      this.beam.visible = false;
      this.group.add(this.beam);
      this.beamMat = this.beam.material as THREE.MeshBasicMaterial;
    } else {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 1.3, 6), baseMat);
      pillar.position.y = 0.65;
      this.aim.add(pillar);
      for (let i = 0; i < 3; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.1, 0.08, 6, 20), accentMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.y = 1.2 + i * 0.32;
        this.aim.add(coil);
      }
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), accentMat);
      orb.position.y = 2.3;
      this.aim.add(orb);
      this.muzzle = new THREE.Object3D();
      this.muzzle.position.set(0, 2.3, 0);
      this.aim.add(this.muzzle);
      this.beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 1, 5),
        new THREE.MeshBasicMaterial({ color: 0xb44dff, transparent: true, opacity: 0, depthWrite: false }),
      );
      this.beam.visible = false;
      this.group.add(this.beam);
      this.beamMat = this.beam.material as THREE.MeshBasicMaterial;
    }

    // شريط صحة البرج
    this.hpBar = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x331111, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.hpBarFg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x51e07a, depthWrite: false }),
    );
    this.hpBarFg.position.z = 0.01;
    this.hpBar.add(bg, this.hpBarFg);
    this.hpBar.position.y = 4.4;
    this.hpBar.visible = false;
    this.group.add(this.hpBar);

    this.group.position.copy(spotPos);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get stats(): TowerStats {
    return this.def.levels[this.level - 1];
  }

  get maxHp(): number {
    return this.def.levels[this.level - 1].hp;
  }

  get upgradeCost(): number | null {
    return this.level < 3 ? this.def.levels[this.level].cost : null;
  }

  /** قيمة البيع الحالية (60%) */
  get sellValue(): number {
    return Math.round(this.invested * 0.6);
  }

  /** مدى الإسهام في aura البطل:1.25 إذا كان البطل قريباً */
  rateMultiplier(heroNear: boolean): number {
    return heroNear ? 1.3 : 1;
  }

  upgrade(): boolean {
    const cost = this.upgradeCost;
    if (cost === null) return false;
    this.level++;
    this.invested += cost;
    this.hp = this.maxHp;
    this.hpBar.visible = false;
    // مؤشرات المستوى
    const pipMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a12, emissive: 0xffd070, emissiveIntensity: 1.6, roughness: 0.4,
    });
    const pip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), pipMat);
    const angle = (this.levelPips.length / 3) * Math.PI * 2 + 0.5;
    pip.position.set(Math.cos(angle) * 1.45, 1.75, Math.sin(angle) * 1.45);
    this.group.add(pip);
    this.levelPips.push(pip);
    // تكبير الطبقات العليا قليلاً
    this.aim.scale.multiplyScalar(1.12);
    this.flashTimer = 0.4;
    return true;
  }

  takeDamage(amount: number): void {
    if (this.destroyed) return;
    this.hp -= amount;
    this.hpBar.visible = true;
    const ratio = Math.max(0, this.hp / this.maxHp);
    this.hpBarFg.scale.x = ratio;
    this.hpBarFg.position.x = -(1 - ratio) * 0.97;
    (this.hpBarFg.material as THREE.MeshBasicMaterial).color.setHex(
      ratio > 0.5 ? 0x51e07a : ratio > 0.25 ? 0xe0c451 : 0xe05151,
    );
    if (this.hp <= 0) this.destroyed = true;
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
    if (this.hp >= this.maxHp) this.hpBar.visible = false;
  }

  update(dt: number, ctx: BattleCtx, heroNear: boolean): void {
    if (this.destroyed) return;
    this.floatT += dt;
    this.cooldown -= dt * this.rateMultiplier(heroNear);
    if (this.flashTimer > 0) this.flashTimer -= dt;

    // وميض عند الترقية
    this.flashMat.emissiveIntensity = this.flashTimer > 0
      ? 0.85 + this.flashTimer * 3
      : 0.85 + Math.sin(this.floatT * 3) * 0.15;

    // بلورة الصقيع تدور
    if (this.type === 'frost') {
      const crystal = this.aim.getObjectByName('crystal');
      if (crystal) {
        crystal.rotation.y += dt * 1.4;
        crystal.position.y = 1.5 + Math.sin(this.floatT * 2) * 0.12;
      }
    }

    const stats = this.stats;
    const range = stats.range;

    // ——— الاستهداف والإطلاق ———
    if (this.type === 'flame') {
      this.updateFlame(dt, ctx, range, stats.damage);
      return;
    }

    // اختيار الهدف: الأقرب للأهم (الأعلى تقدماً)
    let target: import('./enemy').Enemy | null = null;
    let bestScore = -Infinity;
    for (const e of ctx.enemies) {
      if (e.dead) continue;
      const d = this.position.distanceTo(e.position);
      if (d > range) continue;
      const score = e.progress - d * 2;
      if (score > bestScore) {
        bestScore = score;
        target = e;
      }
    }

    // أشعة التصويب (برج القنص)
    if (this.type === 'sniper') {
      if (target) {
        this.aim.lookAt(target.position.x, target.position.y + 1.2, target.position.z);
      }
      this.beam.visible = false;
    }

    if (!target) {
      // ارتخاء: عودة لزاوية الراحة
      this.aim.rotation.x *= Math.pow(0.05, dt);
      this.beamMat.opacity = 0;
      return;
    }

    const muzzlePos = new THREE.Vector3();
    this.muzzle.getWorldPosition(muzzlePos);

    if (this.cooldown > 0) return;
    this.cooldown = stats.cooldown;

    if (this.type === 'sniper') {
      ctx.spawnProjectile(muzzlePos, target, stats.damage, 0xff5340, 55);
      ctx.requestSfx('shotSniper');
      ctx.fx.burst(muzzlePos.x, muzzlePos.y, muzzlePos.z, 0xff5340, 5, { speed: 3, life: 0.2 });
      this.flashTimer = 0.12;
    } else if (this.type === 'frost') {
      ctx.applySlow(target, stats.slowFactor ?? 0.55, stats.slowDuration ?? 2.5);
      // نبضة على كل الأعداء في المدى
      for (const e of ctx.enemies) {
        if (e.dead) continue;
        if (this.position.distanceTo(e.position) <= range) {
          ctx.damageEnemy(e, stats.damage);
          ctx.applySlow(e, stats.slowFactor ?? 0.55, stats.slowDuration ?? 2.5);
        }
      }
      ctx.requestSfx('frost');
      this.beam.visible = true;
      this.beam.scale.setScalar(range * 0.55);
      this.beamMat.opacity = 0.75;
      ctx.fx.burst(muzzlePos.x, muzzlePos.y, muzzlePos.z, 0x49d8ff, 12, { speed: 5, life: 0.6, up: 2 });
    } else if (this.type === 'storm') {
      ctx.chainLightning(this.position.clone().setY(3.4), target, stats.damage, stats.chains ?? 3);
      ctx.requestSfx('storm');
      this.flashTimer = 0.15;
      ctx.fx.burst(muzzlePos.x, muzzlePos.y, muzzlePos.z, 0xb44dff, 8, { speed: 5, life: 0.35 });
    }
  }

  /** برج اللهب: مخروط مستمر */
  private updateFlame(dt: number, ctx: BattleCtx, range: number, dps: number): void {
    const stats = this.stats;
    let best: import('./enemy').Enemy | null = null;
    let bestScore = -Infinity;
    for (const e of ctx.enemies) {
      if (e.dead) continue;
      const d = this.position.distanceTo(e.position);
      if (d > range) continue;
      const score = e.progress - d * 2;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (best) {
      this.aim.lookAt(best.position.x, best.position.y + 0.8, best.position.z);
      this.beam.visible = true;
      this.beamMat.opacity = 0.4 + Math.sin(ctx.time * 22) * 0.1;

      // تطبيق الضرر على من في المخروط
      const dir = new THREE.Vector3().subVectors(best.position, this.position).setY(0).normalize();
      for (const e of ctx.enemies) {
        if (e.dead) continue;
        const to = new THREE.Vector3().subVectors(e.position, this.position).setY(0);
        const d = to.length();
        if (d > range || d < 0.001) continue;
        to.normalize();
        if (to.dot(dir) < 0.55) continue; // زاوية ~57°
        ctx.damageEnemy(e, dps * dt);
        ctx.applyBurn(e, dps * 0.35, 3);
      }
      if (Math.random() < dt * 14) {
        const mp = new THREE.Vector3();
        this.muzzle.getWorldPosition(mp);
        ctx.fx.burst(mp.x, mp.y, mp.z, 0xff7a1a, 3, { speed: 3.5, life: 0.4, gravity: -1 });
      }
      if (this.cooldown <= 0) {
        this.cooldown = 0.5;
        ctx.requestSfx('flame');
      }
    } else {
      this.beamMat.opacity = 0;
      this.beam.visible = false;
      this.aim.rotation.x *= Math.pow(0.05, dt);
    }
    void stats;
  }

  updateBillboard(camera: THREE.Camera): void {
    if (this.hpBar.visible) this.hpBar.quaternion.copy(camera.quaternion);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else if (m) m.dispose();
    });
  }
}
