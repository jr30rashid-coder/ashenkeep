/** الأعداء: المتسلل، المدرع، الطائر، العملاق، والزعيم */

import * as THREE from 'three';
import type { EnemyStats, EnemyType } from '../core/types';
import type { BattleCtx } from '../game/ctx';

export const ENEMY_STATS: Record<EnemyType, EnemyStats> = {
  skulker: { hp: 62, speed: 7.2, keepDps: 24, ash: 12, xp: 8, scale: 1 },
  armored: { hp: 270, speed: 2.9, keepDps: 42, ash: 26, xp: 18, armor: 0.35, attacksTowers: true, scale: 1.3 },
  flyer: { hp: 95, speed: 5.6, keepDps: 28, ash: 18, xp: 12, flying: true, scale: 1 },
  giant: { hp: 950, speed: 2.1, keepDps: 75, ash: 65, xp: 45, armor: 0.2, attacksTowers: true, scale: 1.9 },
  boss: { hp: 4200, speed: 1.9, keepDps: 130, ash: 260, xp: 150, armor: 0.25, scale: 2.7 },
};

export const ENEMY_NAMES: Record<EnemyType, string> = {
  skulker: 'المتسلل',
  armored: 'المدرع',
  flyer: 'الطائر',
  giant: 'العملاق',
  boss: 'حارس الفراغ',
};

interface EnemyVisual {
  root: THREE.Group;
  legs: THREE.Object3D[];
  wings?: THREE.Object3D[];
  glowMats: THREE.MeshStandardMaterial[];
  bodyMats: THREE.MeshStandardMaterial[];
}

function mat(color: number, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness: 0.75, metalness: 0.15 });
}

function buildVisual(type: EnemyType): EnemyVisual {
  const root = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  const glowMats: THREE.MeshStandardMaterial[] = [];
  const bodyMats: THREE.MeshStandardMaterial[] = [];

  const addLeg = (x: number, z: number, h: number, r: number) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.7, h, 5), mat(0x14121c));
    leg.position.set(x, h / 2, z);
    root.add(leg);
    legs.push(leg);
    return leg;
  };

  if (type === 'skulker') {
    const bodyMat = mat(0x241a33, 0x7a3cff, 0.35);
    bodyMats.push(bodyMat);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), bodyMat);
    body.scale.set(1, 1.15, 1.35);
    body.position.y = 1.05;
    root.add(body);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 6), bodyMat);
    head.position.set(0, 1.7, 0.25);
    head.rotation.x = 0.7;
    root.add(head);
    const eyeMat = mat(0x000000, 0xff3ccc, 3);
    glowMats.push(eyeMat);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), eyeMat);
      eye.position.set(0.14 * s, 1.62, 0.52);
      root.add(eye);
    }
    addLeg(-0.24, 0, 0.7, 0.11);
    addLeg(0.24, 0, 0.7, 0.11);
    addLeg(-0.2, -0.3, 0.65, 0.09);
    addLeg(0.2, -0.3, 0.65, 0.09);
  } else if (type === 'armored') {
    const plateMat = mat(0x39404e, 0x11131a, 0.2);
    bodyMats.push(plateMat);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 0.95), plateMat);
    torso.position.y = 1.6;
    root.add(torso);
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), plateMat);
    helmet.position.y = 2.6;
    root.add(helmet);
    const visorMat = mat(0x000000, 0xff4433, 2.2);
    glowMats.push(visorMat);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.1), visorMat);
    visor.position.set(0, 2.6, 0.38);
    root.add(visor);
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, Math.PI / 1.7), plateMat);
      shoulder.position.set(0.85 * s, 2.3, 0);
      root.add(shoulder);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 1.2, 5), mat(0x272c36));
      arm.position.set(0.9 * s, 1.5, 0);
      root.add(arm);
    }
    addLeg(-0.38, 0, 0.9, 0.2);
    addLeg(0.38, 0, 0.9, 0.2);
  } else if (type === 'flyer') {
    const bodyMat = mat(0x1c2433, 0x2f7bff, 0.3);
    bodyMats.push(bodyMat);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), bodyMat);
    body.scale.set(1, 0.8, 1.5);
    root.add(body);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 6), bodyMat);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.95;
    root.add(head);
    const eyeMat = mat(0x000000, 0x66e0ff, 2.6);
    glowMats.push(eyeMat);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), eyeMat);
    eye.position.set(0, 0.1, 1.05);
    root.add(eye);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x2a3348, emissive: 0x1a3a66, emissiveIntensity: 0.4,
      side: THREE.DoubleSide, transparent: true, opacity: 0.92, roughness: 0.6,
    });
    bodyMats.push(wingMat);
    const wings: THREE.Object3D[] = [];
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.3 * s, 0.2, -0.1);
      const wing = new THREE.Mesh(new THREE.CircleGeometry(1.1, 4, 0, Math.PI), wingMat);
      wing.rotation.x = -Math.PI / 2;
      wing.rotation.z = (s * Math.PI) / 2;
      wing.position.x = s * 0.85;
      wing.scale.set(1, 1.6, 1);
      pivot.add(wing);
      root.add(pivot);
      wings.push(pivot);
    }
    return { root, legs, wings, glowMats, bodyMats };
  } else if (type === 'giant') {
    const rockMat = mat(0x2f2a26, 0x3d1f0a, 0.25);
    bodyMats.push(rockMat);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 1.7), rockMat);
    torso.position.y = 3.4;
    torso.rotation.x = 0.08;
    root.add(torso);
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), rockMat);
    head.position.y = 5.3;
    root.add(head);
    const eyeMat = mat(0x000000, 0xff6a00, 2.8);
    glowMats.push(eyeMat);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), eyeMat);
      eye.position.set(0.3 * s, 5.35, 0.72);
      root.add(eye);
    }
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.4, 3.2, 6), rockMat);
      arm.position.set(1.65 * s, 3.3, 0);
      arm.rotation.z = s * 0.22;
      root.add(arm);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockMat);
      fist.position.set(1.95 * s, 1.7, 0);
      root.add(fist);
    }
    addLeg(-0.7, 0, 2.0, 0.42);
    addLeg(0.7, 0, 2.0, 0.42);
  } else {
    // الزعيم: حارس الفراغ
    const bodyMat = mat(0x1a1226, 0x5a1fd0, 0.5);
    bodyMats.push(bodyMat);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.3, 4.4, 8), bodyMat);
    torso.position.y = 4.6;
    root.add(torso);
    const chestMat = mat(0x000000, 0xc44dff, 2.4);
    glowMats.push(chestMat);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), chestMat);
    core.position.set(0, 5.2, 1.35);
    root.add(core);
    const head = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 6), bodyMat);
    head.position.y = 7.6;
    head.rotation.x = Math.PI;
    root.add(head);
    const eyeMat = mat(0x000000, 0xff44ee, 3);
    glowMats.push(eyeMat);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), eyeMat);
    eye.position.set(0, 7.4, 0.75);
    root.add(eye);
    // قرون
    const hornMat = mat(0x0f0c16);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.7, 5), hornMat);
      horn.position.set(0.75 * s, 8.2, 0);
      horn.rotation.z = -s * 0.7;
      root.add(horn);
    }
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.4, 3.8, 6), bodyMat);
      arm.position.set(2.3 * s, 4.6, 0);
      arm.rotation.z = s * 0.3;
      root.add(arm);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 5), hornMat);
      claw.position.set(2.6 * s, 2.5, 0);
      claw.rotation.x = Math.PI;
      root.add(claw);
    }
    addLeg(-1.0, 0, 2.4, 0.55);
    addLeg(1.0, 0, 2.4, 0.55);
  }

  return { root, legs, glowMats, bodyMats };
}

let enemyIdCounter = 0;

export class Enemy {
  readonly id = ++enemyIdCounter;
  readonly type: EnemyType;
  readonly group: THREE.Group;
  readonly flying: boolean;
  readonly attacksTowers: boolean;
  readonly keepDps: number;
  readonly ash: number;
  readonly xp: number;
  readonly armor: number;
  readonly speed: number;
  readonly maxHp: number;
  readonly reach: number;

  hp: number;
  dead = false;
  /** تقدم على المسار (لترتيب الأولوية) */
  progress = 0;

  private wpIndex = 0;
  private slowFactor = 1;
  private slowTimer = 0;
  private burnDps = 0;
  private burnTimer = 0;
  private attackTimer = 0;
  private animT = Math.random() * 10;
  private flash = 0;
  private visuals: EnemyVisual;
  private hpBar: THREE.Group;
  private hpBarFg: THREE.Mesh;
  private hpBarBg: THREE.Mesh;
  private baseY: number;

  constructor(type: EnemyType, spawnPos: THREE.Vector3, hpMul: number, speedMul: number) {
    this.type = type;
    const stats = ENEMY_STATS[type];
    this.maxHp = Math.round(stats.hp * hpMul);
    this.hp = this.maxHp;
    this.speed = stats.speed * speedMul;
    this.keepDps = stats.keepDps;
    this.ash = stats.ash;
    this.xp = stats.xp;
    this.armor = stats.armor ?? 0;
    this.flying = !!stats.flying;
    this.attacksTowers = !!stats.attacksTowers;
    const scale = stats.scale ?? 1;

    this.visuals = buildVisual(type);
    this.group = this.visuals.root;
    this.group.scale.setScalar(scale);
    this.group.position.copy(spawnPos);
    this.group.position.y = this.flying ? 3.4 : 0;
    this.baseY = this.group.position.y;
    this.reach = 3.4 * scale;

    // أشرطة الصحة
    this.hpBar = new THREE.Group();
    const barW = 1.6;
    this.hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(barW, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x331111, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.hpBarFg = new THREE.Mesh(
      new THREE.PlaneGeometry(barW, 0.13),
      new THREE.MeshBasicMaterial({ color: 0x51e07a, depthWrite: false }),
    );
    this.hpBarFg.position.z = 0.01;
    this.hpBar.add(this.hpBarBg, this.hpBarFg);
    this.hpBar.position.y = (type === 'boss' ? 9.5 : type === 'giant' ? 6.4 : type === 'armored' ? 3.3 : 2.4) * scale;
    this.hpBar.visible = false;
    this.group.add(this.hpBar);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  /** هل هو مبطأ حالياً (لضربة البطل المضاعفة) */
  get slowed(): boolean {
    return this.slowTimer > 0;
  }

  applySlow(factor: number, duration: number): void {
    // أقوى إبطاء يفوز
    if (factor < this.slowFactor || this.slowTimer <= 0) {
      this.slowFactor = factor;
    }
    this.slowTimer = Math.max(this.slowTimer, duration);
    // أثر بصري بارد
    for (const m of this.visuals.bodyMats) {
      m.emissive.setHex(0x1a4a8a);
      m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.5);
    }
  }

  applyBurn(dps: number, duration: number): void {
    this.burnDps = Math.max(this.burnDps, dps);
    this.burnTimer = Math.max(this.burnTimer, duration);
  }

  takeDamage(amount: number): number {
    if (this.dead) return 0;
    const reduced = amount * (1 - this.armor);
    this.hp -= reduced;
    this.flash = 0.1;
    this.hpBar.visible = true;
    const ratio = Math.max(0, this.hp / this.maxHp);
    this.hpBarFg.scale.x = ratio;
    this.hpBarFg.position.x = -(1 - ratio) * 0.8;
    (this.hpBarFg.material as THREE.MeshBasicMaterial).color.setHex(
      ratio > 0.55 ? 0x51e07a : ratio > 0.25 ? 0xe0c451 : 0xe05151,
    );
    if (this.hp <= 0) this.dead = true;
    return reduced;
  }

  update(dt: number, ctx: BattleCtx): void {
    if (this.dead) return;
    this.animT += dt;

    // حالة الإبطاء
    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) this.slowFactor = 1;
    }
    // حالة الاحتراق
    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      ctx.damageEnemy(this, this.burnDps * dt);
      if (Math.random() < dt * 8) {
        ctx.fx.burst(this.position.x, this.position.y + 0.8, this.position.z, 0xff7a2a, 2, {
          speed: 1.6, life: 0.5, up: 2.4, gravity: -2,
        });
      }
      if (this.dead) return;
    }

    const speed = this.speed * this.slowFactor;
    const keepDist = Math.hypot(this.position.x - ctx.keepPos.x, this.position.z - ctx.keepPos.z);
    const keepReach = 5.6 + (this.type === 'boss' ? 2 : this.type === 'giant' ? 1 : 0);

    // الهجوم على النواة
    if (keepDist <= keepReach) {
      this.attackKeep(dt, ctx);
      this.animate(dt, 0);
      return;
    }

    // مهاجمة الأبراج (المدرع والعملاق)
    if (this.attacksTowers) {
      let nearest: { t: (typeof ctx.towers)[0]; d: number } | null = null;
      for (const t of ctx.towers) {
        if (t.destroyed) continue;
        const d = this.position.distanceTo(t.position);
        if (d < 6.5 && (!nearest || d < nearest.d)) nearest = { t, d };
      }
      if (nearest) {
        const d = nearest.d;
        if (d > this.reach) {
          this.moveToward(nearest.t.position, dt, speed, true);
        } else {
          this.attackTimer += dt;
          if (this.attackTimer >= (this.type === 'giant' ? 1.4 : 1.0)) {
            this.attackTimer = 0;
            nearest.t.takeDamage(this.type === 'giant' ? 130 : 55);
            ctx.fx.burst(
              nearest.t.position.x, 1.6, nearest.t.position.z,
              0xffaa44, 8, { speed: 4, life: 0.4 },
            );
            ctx.requestSfx('heroHit');
          }
        }
        this.animate(dt, 0);
        return;
      }
    }

    // التتبع على المسار / الطيران المباشر
    if (this.flying) {
      const target = ctx.keepPos;
      const dx = target.x - this.position.x;
      const dz = target.z - this.position.z;
      const d = Math.hypot(dx, dz);
      this.moveToward(target, dt, speed, false);
      this.progress = 1000 - d;
      this.animate(dt, speed);
      return;
    }

    const wps = ctx.pathPoints;
    if (this.wpIndex < wps.length) {
      const wp = wps[this.wpIndex];
      const d = this.moveToward(wp, dt, speed, false);
      this.progress = this.wpIndex * 100 + (100 - Math.min(100, d * 4));
      if (d < 1.0) this.wpIndex++;
    }
    this.animate(dt, speed);
  }

  private attackKeep(dt: number, ctx: BattleCtx): void {
    this.attackTimer += dt;
    const interval = this.type === 'boss' ? 1.6 : 1.0;
    if (this.attackTimer >= interval) {
      this.attackTimer = 0;
      ctx.onKeepAttacked(this.keepDps * interval, this);
    }
  }

  /** يتحرك نحو نقطة؛ يعيد المسافة المتبقية */
  private moveToward(target: THREE.Vector3, dt: number, speed: number, groundOnly: boolean): number {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.001) return 0;
    const step = Math.min(d, speed * dt);
    this.position.x += (dx / d) * step;
    this.position.z += (dz / d) * step;
    // اتجاه الحركة
    const targetAngle = Math.atan2(dx, dz);
    let diff = targetAngle - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, dt * 10);
    if (groundOnly) this.position.y = 0;
    return d - step;
  }

  private animate(dt: number, speed: number): void {
    const moving = speed > 0.01;
    const freq = this.type === 'skulker' ? 14 : this.type === 'boss' ? 4.5 : 7;
    const amp = moving ? Math.min(1, speed / this.speed) : 0;

    // خطوات الأرجل
    for (let i = 0; i < this.visuals.legs.length; i++) {
      const leg = this.visuals.legs[i];
      const phase = i % 2 === 0 ? 0 : Math.PI;
      leg.rotation.x = Math.sin(this.animT * freq + phase) * 0.55 * amp;
    }
    // جناح الطائر
    if (this.visuals.wings) {
      for (let i = 0; i < this.visuals.wings.length; i++) {
        const w = this.visuals.wings[i];
        w.rotation.z = Math.sin(this.animT * 12 + i * Math.PI) * 0.6;
      }
      this.group.position.y = this.baseY + Math.sin(this.animT * 3) * 0.35;
    } else {
      const bobAmp = this.type === 'skulker' ? 0.16 : 0.1;
      this.group.position.y = (this.baseY || 0) + Math.abs(Math.sin(this.animT * freq * 0.5)) * bobAmp * (amp || 0.3);
    }

    // وميض الضرر + تلاشي أثر الجليد
    if (this.flash > 0) {
      this.flash -= dt;
      const f = Math.max(0, this.flash / 0.1);
      for (const m of this.visuals.bodyMats) {
        m.emissive.setRGB(f, f * 0.6, f * 0.3);
        m.emissiveIntensity = 1.4 * f + 0.15;
      }
    } else if (this.slowTimer > 0) {
      const t = Math.min(1, this.slowTimer);
      for (const m of this.visuals.bodyMats) {
        m.emissive.setHex(0x1a4a8a);
        m.emissiveIntensity = 0.35 + t * 0.3;
      }
    } else if (this.burnTimer > 0) {
      for (const m of this.visuals.bodyMats) {
        m.emissive.setHex(0x993300);
        m.emissiveIntensity = 0.45;
      }
    }

    // اهتزاز الزعيم
    if (this.type === 'boss') {
      this.group.rotation.z = Math.sin(this.animT * 2) * 0.03;
    }
  }

  /** تحديث شريط الصحة لواجهة الكاميرا */
  updateBillboard(camera: THREE.Camera): void {
    if (!this.hpBar.visible) return;
    this.hpBar.quaternion.copy(camera.quaternion);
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
