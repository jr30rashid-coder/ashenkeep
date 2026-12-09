/** البطل: الحارس الأخير — حركة، قتال مباشر، أربع مهارات */

import * as THREE from 'three';
import type { Input } from '../core/input';
import type { BattleCtx } from '../game/ctx';

export interface AbilityState {
  id: 'blast' | 'shield' | 'dash' | 'strike';
  key: string;
  name: string;
  cd: number;
  remaining: number;
}

const ABILITY_META: { id: AbilityState['id']; key: string; name: string; cd: number }[] = [
  { id: 'strike', key: 'LMB', name: 'ضربة الطاقة', cd: 0.75 },
  { id: 'dash', key: 'Shift', name: 'اندفاع الحارس', cd: 4.5 },
  { id: 'shield', key: 'E', name: 'درع النواة', cd: 30 },
  { id: 'blast', key: 'Q', name: 'انفجار الرماد', cd: 20 },
];

export class Hero {
  readonly group = new THREE.Group();
  hp = 320;
  maxHp = 320;
  level = 1;
  xp = 0;
  xpNext = 60;
  dead = false;
  respawnTimer = 0;
  /** aura دعم: يرفع سرعة إطلاق الأبراج داخله */
  auraRadius = 9;

  readonly abilities: AbilityState[] = ABILITY_META.map((a) => ({
    ...a, remaining: 0,
  }));

  private speed = 9.5;
  private facing = 0;
  private attackAnim = 0;
  private moveTarget: THREE.Vector3 | null = null;
  private sinceDamaged = 99;
  private dashTime = 0;
  private dashDir = new THREE.Vector3();
  private armPivot: THREE.Group;
  private swordGlow: THREE.MeshStandardMaterial;
  private shieldMesh: THREE.Mesh;
  private auraMesh: THREE.Mesh;
  private legs: THREE.Object3D[] = [];
  private walkT = 0;
  private baseDmg = 36;

  constructor(scene: THREE.Scene) {
    const steel = new THREE.MeshStandardMaterial({ color: 0x2c3442, roughness: 0.55, metalness: 0.55 });
    const trim = new THREE.MeshStandardMaterial({
      color: 0x3a2a16, emissive: 0xff8a2a, emissiveIntensity: 0.7, roughness: 0.5, metalness: 0.4,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x171b22, roughness: 0.8 });

    // الجسم
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.9, 6, 12), steel);
    torso.position.y = 1.55;
    torso.castShadow = true;
    this.group.add(torso);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.09, 8, 20), trim);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.15;
    this.group.add(belt);

    // الدرع الصدري المتوهج
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x1a1208, emissive: 0xffa040, emissiveIntensity: 2, roughness: 0.3,
    });
    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), coreMat);
    chestCore.position.set(0, 1.7, 0.42);
    this.group.add(chestCore);

    // الرأس والخوذة
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), steel);
    head.position.y = 2.55;
    head.castShadow = true;
    this.group.add(head);
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x000000, emissive: 0xffb050, emissiveIntensity: 2.4, roughness: 0.3,
    });
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.12), visorMat);
    visor.position.set(0, 2.58, 0.3);
    this.group.add(visor);
    // ريشة علوية
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 5), trim);
    plume.position.set(0, 3.0, -0.05);
    plume.rotation.x = -0.4;
    this.group.add(plume);

    // كتفان
    for (const s of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.8), steel);
      pad.position.set(0.62 * s, 2.05, 0);
      this.group.add(pad);
    }

    // أرجل
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.6, 4, 8), dark);
      leg.position.set(0.24 * s, 0.5, 0);
      this.group.add(leg);
      this.legs.push(leg);
    }

    // ذراع السيف
    this.armPivot = new THREE.Group();
    this.armPivot.position.set(0.6, 2.0, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 4, 8), steel);
    arm.position.y = -0.35;
    this.armPivot.add(arm);
    this.swordGlow = new THREE.MeshStandardMaterial({
      color: 0x777f90, emissive: 0xffc46b, emissiveIntensity: 1.1, roughness: 0.25, metalness: 0.8,
    });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.5, 0.05), this.swordGlow);
    blade.position.y = -1.35;
    this.armPivot.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.12), trim);
    guard.position.y = -0.68;
    this.armPivot.add(guard);
    this.armPivot.rotation.z = 0.35;
    this.group.add(this.armPivot);

    // هالة الدرع
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x1a3a55, emissive: 0x3aa8ff, emissiveIntensity: 1.1,
        transparent: true, opacity: 0.25, depthWrite: false, roughness: 0.3,
      }),
    );
    this.shieldMesh.position.y = 1.5;
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    // aura دعم
    this.auraMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffb050, transparent: true, opacity: 0.5,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.auraMesh.rotation.x = -Math.PI / 2;
    this.auraMesh.position.y = 0.08;
    this.auraMesh.scale.setScalar(this.auraRadius);
    this.group.add(this.auraMesh);

    this.group.position.set(8, 0, 6);
    scene.add(this.group);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get strikeDamage(): number {
    return this.baseDmg * (1 + 0.14 * (this.level - 1));
  }

  private ability(id: AbilityState['id']): AbilityState {
    return this.abilities.find((a) => a.id === id)!;
  }

  isShielded(): boolean {
    return this.ability('shield').remaining > 0;
  }

  takeDamage(amount: number): void {
    if (this.dead) return;
    const reduced = this.isShielded() ? amount * 0.4 : amount;
    this.hp -= reduced;
    this.sinceDamaged = 0;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.respawnTimer = 6;
    }
  }

  addXp(amount: number): boolean {
    this.xp += amount;
    if (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.xpNext = Math.round(this.xpNext * 1.45);
      this.maxHp += 32;
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.45);
      this.auraRadius += 0.5;
      this.auraMesh.scale.setScalar(this.auraRadius);
      return true;
    }
    return false;
  }

  /** تحريك يدوي (WASD) أو أمر بالضغط */
  setMoveOrder(p: THREE.Vector3): void {
    this.moveTarget = p.clone();
  }

  update(dt: number, input: Input, ctx: BattleCtx, aimPoint: THREE.Vector3 | null): void {
    // تجدد المهارات
    for (const a of this.abilities) {
      if (a.remaining > 0) a.remaining = Math.max(0, a.remaining - dt);
    }

    // إعادة الظهور
    if (this.dead) {
      this.respawnTimer -= dt;
      this.group.visible = false;
      if (this.respawnTimer <= 0) {
        this.dead = false;
        this.hp = this.maxHp;
        this.group.position.set(ctx.keepPos.x + 6, 0, ctx.keepPos.z + 4);
        this.group.visible = true;
        ctx.fx.burst(this.position.x, 1.5, this.position.z, 0xffa040, 30, { speed: 7, life: 0.9 });
        ctx.requestSfx('levelUp');
      }
      return;
    }
    this.group.visible = true;

    this.sinceDamaged += dt;

    // ——— الحركة ———
    const manual = input.moveVector;
    let vx = manual.x;
    let vz = manual.z;
    if (vx === 0 && vz === 0) {
      if (this.moveTarget) {
        const dx = this.moveTarget.x - this.position.x;
        const dz = this.moveTarget.z - this.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.35) {
          this.moveTarget = null;
        } else {
          vx = dx / d;
          vz = dz / d;
        }
      }
    } else {
      this.moveTarget = null; // WASD يلغى أمر الفأرة
    }

    // الاندفاع
    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.position.addScaledVector(this.dashDir, 38 * dt);
      if (Math.random() < 0.6) {
        ctx.fx.burst(this.position.x, 1.2, this.position.z, 0xffc46b, 3, { speed: 2, life: 0.35, up: 1 });
      }
    } else if (vx !== 0 || vz !== 0) {
      this.position.x += vx * this.speed * dt;
      this.position.z += vz * this.speed * dt;
      this.walkT += dt;
      const targetAngle = Math.atan2(vx, vz);
      this.facing = this.lerpAngle(this.facing, targetAngle, Math.min(1, dt * 12));
    }

    // حدود الخريطة ومنصة النواة
    const bd = 57;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -bd, bd);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -bd, bd);
    const kdx = this.position.x - ctx.keepPos.x;
    const kdz = this.position.z - ctx.keepPos.z;
    const kd = Math.hypot(kdx, kdz);
    const minKeep = 3.4;
    if (kd < minKeep && kd > 0.001) {
      this.position.x = ctx.keepPos.x + (kdx / kd) * minKeep;
      this.position.z = ctx.keepPos.z + (kdz / kd) * minKeep;
    }

    // الاتجاه نحو المؤشر
    if (aimPoint) {
      const ax = aimPoint.x - this.position.x;
      const az = aimPoint.z - this.position.z;
      if (Math.hypot(ax, az) > 0.4) {
        this.facing = this.lerpAngle(this.facing, Math.atan2(ax, az), Math.min(1, dt * 14));
      }
    }
    this.group.rotation.y = this.facing;

    // ——— الهجوم والمهارات ———
    const strike = this.ability('strike');
    if ((input.leftClicked && strike.remaining <= 0) || input.wasPressed('KeyF')) {
      this.doStrike(ctx, aimPoint);
    }
    if (input.wasPressed('KeyQ')) this.doBlast(ctx);
    if (input.wasPressed('KeyE')) this.doShield(ctx);
    if (input.wasPressed('ShiftLeft') || input.wasPressed('ShiftRight')) this.doDash(ctx, vx, vz);

    // التعافي
    if (this.sinceDamaged > 5 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 4 * dt);
    }

    // ——— الرسوم المتحركة ———
    if (this.attackAnim > 0) {
      this.attackAnim -= dt;
      const t = 1 - Math.max(0, this.attackAnim) / 0.22;
      this.armPivot.rotation.x = -Math.sin(t * Math.PI) * 2.1;
      this.swordGlow.emissiveIntensity = 1.1 + Math.sin(t * Math.PI) * 2.4;
    } else {
      this.armPivot.rotation.x *= Math.pow(0.001, dt);
      this.armPivot.rotation.z = 0.35 + Math.sin(this.walkT * 8) * 0.12;
      this.swordGlow.emissiveIntensity = 1.1;
    }
    const moving = vx !== 0 || vz !== 0;
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      leg.rotation.x = moving ? Math.sin(this.walkT * 9 + i * Math.PI) * 0.6 : leg.rotation.x * Math.pow(0.01, dt);
    }
    if (moving) this.group.position.y = Math.abs(Math.sin(this.walkT * 9)) * 0.08;
    else this.group.position.y = 0;

    // الدرع
    const shieldAb = this.ability('shield');
    this.shieldMesh.visible = shieldAb.remaining > 0;
    if (this.shieldMesh.visible) {
      const m = this.shieldMesh.material as THREE.MeshStandardMaterial;
      m.opacity = 0.18 + Math.sin(ctx.time * 7) * 0.07;
    }

    // aura
    const auraMat = this.auraMesh.material as THREE.MeshBasicMaterial;
    auraMat.opacity = 0.3 + Math.sin(ctx.time * 2.4) * 0.14;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  /** ضربة الطاقة: قوس أمام البطل */
  private doStrike(ctx: BattleCtx, aimPoint: THREE.Vector3 | null): void {
    const ab = this.ability('strike');
    ab.remaining = ab.cd;
    this.attackAnim = 0.22;

    if (aimPoint) {
      const ax = aimPoint.x - this.position.x;
      const az = aimPoint.z - this.position.z;
      if (Math.hypot(ax, az) > 0.4) this.facing = Math.atan2(ax, az);
    }

    ctx.fx.showSlash(this.position, this.facing);
    ctx.requestSfx('heroSlash');

    const range = 4.8;
    const arc = Math.PI * 0.62;
    let hits = 0;
    for (const e of ctx.enemies) {
      if (e.dead) continue;
      const dx = e.position.x - this.position.x;
      const dz = e.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d > range + (e.type === 'giant' || e.type === 'boss' ? 1.4 : 0)) continue;
      const ang = Math.atan2(dx, dz);
      let diff = ang - this.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > arc) continue;
      // ضرر مضاعف على الأهداف المبطأة/المجمدة
      const bonus = e.slowed ? 1.5 : 1;
      ctx.damageEnemy(e, this.strikeDamage * bonus);
      ctx.fx.burst(e.position.x, e.position.y + 1, e.position.z, 0xffc46b, 6, { speed: 4, life: 0.4 });
      hits++;
    }
    if (hits > 0) ctx.requestSfx('heroHit');
  }

  /** انفجار الرماد: دفع وضرر في دائرة */
  private doBlast(ctx: BattleCtx): void {
    const ab = this.ability('blast');
    if (ab.remaining > 0) return;
    ab.remaining = ab.cd;
    ctx.requestSfx('abilityBlast');
    ctx.addShake(0.5);
    ctx.fx.ring(this.position.x, 0.3, this.position.z, 0xffa040, 1, 12, 0.6);
    ctx.fx.burst(this.position.x, 1.4, this.position.z, 0xffa040, 46, { speed: 12, life: 0.8, up: 3 });
    for (const e of ctx.enemies) {
      if (e.dead) continue;
      const dx = e.position.x - this.position.x;
      const dz = e.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 9.5) continue;
      ctx.damageEnemy(e, 95 + this.level * 8);
      // دفع
      if (d > 0.01) {
        const push = e.type === 'boss' ? 0.8 : e.type === 'giant' ? 1.6 : 3.2;
        e.position.x += (dx / d) * push;
        e.position.z += (dz / d) * push;
      }
    }
  }

  /** درع النواة */
  private doShield(ctx: BattleCtx): void {
    const ab = this.ability('shield');
    if (ab.remaining > 0) return;
    ab.remaining = ab.cd;
    ctx.requestSfx('abilityShield');
    ctx.notifyShield(6);
    ctx.fx.ring(ctx.keepPos.x, 1.2, ctx.keepPos.z, 0x3aa8ff, 2, 10, 0.7);
    ctx.fx.burst(ctx.keepPos.x, 3, ctx.keepPos.z, 0x3aa8ff, 24, { speed: 6, life: 0.8, up: 4 });
  }

  /** اندفاع الحارس */
  private doDash(ctx: BattleCtx, vx: number, vz: number): void {
    const ab = this.ability('dash');
    if (ab.remaining > 0) return;
    ab.remaining = ab.cd;
    let dx = vx;
    let dz = vz;
    if (dx === 0 && dz === 0) {
      dx = Math.sin(this.facing);
      dz = Math.cos(this.facing);
    }
    this.dashDir.set(dx, 0, dz).normalize();
    this.dashTime = 0.17;
    ctx.requestSfx('dash');
    ctx.fx.burst(this.position.x, 1, this.position.z, 0xffc46b, 14, { speed: 5, life: 0.4 });
  }
}
