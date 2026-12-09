/** النواة: قلب الحصن */

import * as THREE from 'three';

export class Keep {
  hp = 1000;
  maxHp = 1000;
  shieldTimer = 0;
  private dome: THREE.Mesh;
  private warnLight: THREE.PointLight;
  private flash = 0;

  constructor(scene: THREE.Scene) {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(7.5, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x1a3a55,
        emissive: 0x3aa8ff,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        roughness: 0.3,
      }),
    );
    this.dome.position.y = 0.6;
    this.dome.visible = false;
    scene.add(this.dome);

    this.warnLight = new THREE.PointLight(0xff3344, 0, 30, 2);
    this.warnLight.position.set(0, 6, 0);
    scene.add(this.warnLight);
  }

  activateShield(seconds: number): void {
    this.shieldTimer = Math.max(this.shieldTimer, seconds);
    this.dome.visible = true;
  }

  /** هل تُخصم نسبة من الضرر؟ */
  get shieldFactor(): number {
    return this.shieldTimer > 0 ? 0.4 : 1;
  }

  takeDamage(amount: number): number {
    const actual = amount * this.shieldFactor;
    this.hp = Math.max(0, this.hp - actual);
    this.flash = 0.18;
    return actual;
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  update(dt: number, time: number): void {
    if (this.shieldTimer > 0) {
      this.shieldTimer -= dt;
      const m = this.dome.material as THREE.MeshStandardMaterial;
      m.opacity = 0.16 + Math.sin(time * 6) * 0.05;
      m.emissiveIntensity = 0.8 + Math.sin(time * 6) * 0.25;
      if (this.shieldTimer <= 0) this.dome.visible = false;
    }

    if (this.flash > 0) {
      this.flash -= dt;
      this.warnLight.intensity = 50 * Math.max(0, this.flash / 0.18);
    } else {
      // تحذير أحمر عند انخفاض الصحة
      const ratio = this.hp / this.maxHp;
      this.warnLight.intensity = ratio < 0.3 ? 14 + Math.sin(time * 5) * 8 : 0;
      this.warnLight.color.setHex(ratio < 0.3 ? 0xff3344 : 0xff9a3c);
    }
  }
}
