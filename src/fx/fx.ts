/** المؤثرات البصرية: جزيئات، برق، حلقات صدمية، أقواس ضربات */

import * as THREE from 'three';
import type { QualityLevel } from '../core/types';

interface Particle {
  alive: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  r: number; g: number; b: number;
  size: number;
  gravity: number;
}

interface Ring {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  grow: number;
}

interface Bolt {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 3000;

export class Fx {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private posAttr: Float32Array;
  private colAttr: Float32Array;
  private points: THREE.Points;
  private rings: Ring[] = [];
  private bolts: Bolt[] = [];
  private slash: THREE.Mesh;
  private slashLife = 0;
  private multiplier: number;

  constructor(quality: QualityLevel) {
    this.multiplier = quality === 'low' ? 0.35 : quality === 'medium' ? 0.65 : 1;

    const geo = new THREE.BufferGeometry();
    this.posAttr = new Float32Array(MAX_PARTICLES * 3);
    this.colAttr = new Float32Array(MAX_PARTICLES * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.posAttr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colAttr, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.32,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1, r: 1, g: 1, b: 1, size: 1, gravity: 0,
      });
    }

    // قوس الضربة (هلال ضوئي)
    this.slash = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 3.1, 24, 1, 0, Math.PI * 0.85),
      new THREE.MeshBasicMaterial({
        color: 0xffc46b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.slash.visible = false;
    this.group.add(this.slash);
  }

  /** انفجار جزيئات */
  burst(
    x: number, y: number, z: number,
    color: THREE.Color | number,
    count: number,
    opts: { speed?: number; life?: number; up?: number; gravity?: number; spread?: number } = {},
  ): void {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const n = Math.max(1, Math.round(count * this.multiplier));
    const speed = opts.speed ?? 6;
    const life = opts.life ?? 0.7;
    const up = opts.up ?? 2;
    const spread = opts.spread ?? 1;
    let spawned = 0;
    for (const p of this.particles) {
      if (spawned >= n) break;
      if (p.alive) continue;
      p.alive = true;
      p.x = x; p.y = y; p.z = z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.65) * spread;
      p.vx = Math.sin(phi) * Math.cos(theta) * sp;
      p.vz = Math.sin(phi) * Math.sin(theta) * sp;
      p.vy = Math.abs(Math.cos(phi)) * sp * 0.6 + up * Math.random();
      p.life = p.maxLife = life * (0.6 + Math.random() * 0.6);
      const jitter = 0.85 + Math.random() * 0.3;
      p.r = Math.min(1, c.r * jitter);
      p.g = Math.min(1, c.g * jitter);
      p.b = Math.min(1, c.b * jitter);
      p.size = 0.6 + Math.random() * 0.9;
      p.gravity = opts.gravity ?? -6;
      spawned++;
    }
  }

  /** خط برق متعرج بين نقطتين */
  lightning(from: THREE.Vector3, to: THREE.Vector3, color: number, segments = 7): void {
    const pts: THREE.Vector3[] = [];
    const dir = to.clone().sub(from);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = from.clone().addScaledVector(dir, t);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * 1.6;
        p.y += (Math.random() - 0.5) * 1.6;
        p.z += (Math.random() - 0.5) * 1.6;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.group.add(line);
    this.bolts.push({ line, life: 0.28, maxLife: 0.28 });
  }

  /** حلقة صدمية متوسعة */
  ring(x: number, y: number, z: number, color: number, startR = 1, endR = 8, life = 0.55): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.1, 40),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startR);
    this.group.add(mesh);
    this.rings.push({ mesh, life, maxLife: life, grow: endR / startR });
  }

  /** أثر الضربة القريبة */
  showSlash(pos: THREE.Vector3, facing: number): void {
    this.slash.visible = true;
    this.slash.position.copy(pos);
    this.slash.position.y = 1.4;
    this.slash.rotation.set(-Math.PI / 2 + 0.5, 0, 0);
    this.slash.rotation.z = -facing + Math.PI * 0.6;
    this.slashLife = 0.16;
    (this.slash.material as THREE.MeshBasicMaterial).opacity = 0.95;
  }

  update(dt: number): void {
    // جزيئات
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      const i3 = i * 3;
      if (!p.alive) {
        this.posAttr[i3 + 1] = -999;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.posAttr[i3 + 1] = -999;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy = Math.abs(p.vy) * 0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      const fade = Math.min(1, p.life / (p.maxLife * 0.5));
      this.posAttr[i3] = p.x;
      this.posAttr[i3 + 1] = p.y;
      this.posAttr[i3 + 2] = p.z;
      this.colAttr[i3] = p.r * fade;
      this.colAttr[i3 + 1] = p.g * fade;
      this.colAttr[i3 + 2] = p.b * fade;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;

    // حلقات
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.group.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const s = 1 + (r.grow - 1) * t;
      r.mesh.scale.setScalar(s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
    }

    // برق
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.group.remove(b.line);
        b.line.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
        continue;
      }
      (b.line.material as THREE.LineBasicMaterial).opacity = b.life / b.maxLife;
    }

    // قوس الضربة
    if (this.slashLife > 0) {
      this.slashLife -= dt;
      const m = this.slash.material as THREE.MeshBasicMaterial;
      m.opacity = Math.max(0, this.slashLife / 0.16) * 0.95;
      if (this.slashLife <= 0) this.slash.visible = false;
    }
  }
}
