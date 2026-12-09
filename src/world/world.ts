/** بناء المشهد: التضاريس، المسار، الإضاءة، نقاط البناء، وكاميرا Isometric */

import * as THREE from 'three';
import type { QualityLevel } from '../core/types';

/** مسار الأعداء نحو النواة (إحداثيات أرضية x,z) */
export const PATH_POINTS: [number, number][] = [
  [-48, 24],
  [-30, 24],
  [-30, 6],
  [-12, 6],
  [-12, -16],
  [10, -16],
  [10, -6],
  [6, -2],
  [3.2, 0],
];

export const KEEP_POS = new THREE.Vector3(0, 0, 0);
export const MAP_BOUND = 60;

export interface BuildSpot {
  id: number;
  position: THREE.Vector3;
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  occupied: boolean;
}

function rand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807 + 19) % 2147483647;
    return (s % 10000) / 10000;
  };
}

export class World {
  readonly scene = new THREE.Scene();
  readonly pathVectors: THREE.Vector3[] = PATH_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  readonly buildSpots: BuildSpot[] = [];
  readonly spawnPortal!: THREE.Group;
  readonly keepPlatform!: THREE.Mesh;

  private ashParticles: THREE.Points;
  private ashVel: Float32Array;
  private ashCount: number;
  private portalRing: THREE.Mesh;
  private crystalCore: THREE.Mesh;
  private crystals: THREE.Mesh[] = [];
  private time = 0;

  constructor(quality: QualityLevel) {
    const scene = this.scene;
    scene.background = new THREE.Color(0x0a0d15);
    scene.fog = new THREE.FogExp2(0x0a0d15, 0.013);

    // ——— الإضاءة ———
    const hemi = new THREE.HemisphereLight(0x3a4a7a, 0x0b0d13, 0.65);
    scene.add(hemi);

    const moon = new THREE.DirectionalLight(0xaec6ff, 1.35);
    moon.position.set(35, 55, -25);
    moon.castShadow = quality === 'high';
    if (moon.shadow) {
      moon.shadow.mapSize.set(2048, 2048);
      const cam = moon.shadow.camera;
      cam.left = -70;
      cam.right = 70;
      cam.top = 70;
      cam.bottom = -70;
      cam.near = 1;
      cam.far = 180;
      moon.shadow.bias = -0.0006;
    }
    scene.add(moon);
    scene.add(moon.target);

    // إضاءة دافئة من النواة
    const coreLight = new THREE.PointLight(0xff9a3c, 60, 55, 2);
    coreLight.position.set(0, 5, 0);
    scene.add(coreLight);

    // ——— الأرضية ———
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x141821, roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = quality === 'high';
    ground.name = 'ground';
    scene.add(ground);

    // مدرّجات (منصات) للعمق البصري
    const terraceMat = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.95 });
    const terraces: [number, number, number, number, number][] = [
      [-42, -8, 18, 14, 0.7],
      [-20, -34, 26, 12, 1.0],
      [24, 14, 22, 18, 0.8],
      [34, -26, 16, 14, 1.3],
      [-46, 38, 16, 12, 0.9],
      [16, 34, 24, 14, 0.6],
      [44, 6, 14, 20, 1.1],
      [-8, 34, 14, 10, 0.5],
    ];
    for (const [x, z, w, d, h] of terraces) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), terraceMat);
      t.position.set(x, h / 2, z);
      t.receiveShadow = quality === 'high';
      t.castShadow = quality === 'high';
      scene.add(t);
    }

    // ——— المسار ———
    const pathMat = new THREE.MeshStandardMaterial({
      color: 0x39414f,
      roughness: 0.9,
      emissive: 0x0c1018,
      emissiveIntensity: 0.6,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x55617a,
      emissive: 0x2a3550,
      emissiveIntensity: 0.8,
      roughness: 0.8,
    });
    for (let i = 0; i < this.pathVectors.length - 1; i++) {
      const a = this.pathVectors[i];
      const b = this.pathVectors[i + 1];
      const len = a.distanceTo(b);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const angle = Math.atan2(b.x - a.x, b.z - a.z);

      const seg = new THREE.Mesh(new THREE.PlaneGeometry(6.5, len + 2), pathMat);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = -angle;
      seg.position.set(mid.x, 0.03, mid.z);
      seg.receiveShadow = quality === 'high';
      scene.add(seg);

      // حواف مضيئة خفيفة على جانبَي المسار
      for (const side of [-1, 1]) {
        const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.35, len + 2), edgeMat);
        edge.rotation.x = -Math.PI / 2;
        edge.rotation.z = -angle;
        const off = new THREE.Vector3(Math.cos(angle) * 3.3 * side, 0, -Math.sin(angle) * 3.3 * side);
        edge.position.set(mid.x + off.x, 0.045, mid.z + off.z);
        scene.add(edge);
      }
    }

    // ——— بوابة الظهور ———
    this.spawnPortal = new THREE.Group();
    const [sx, sz] = PATH_POINTS[0];
    this.spawnPortal.position.set(sx, 0, sz);
    const portalDisc = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 32),
      new THREE.MeshStandardMaterial({
        color: 0x12081f,
        emissive: 0x6a2ec9,
        emissiveIntensity: 0.9,
        roughness: 0.6,
      }),
    );
    portalDisc.rotation.x = -Math.PI / 2;
    portalDisc.position.y = 0.05;
    this.spawnPortal.add(portalDisc);
    this.portalRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.4, 0.28, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0x2a1650,
        emissive: 0x9a5cff,
        emissiveIntensity: 1.6,
        roughness: 0.4,
      }),
    );
    this.portalRing.rotation.x = Math.PI / 2;
    this.portalRing.position.y = 0.4;
    this.spawnPortal.add(this.portalRing);
    const portalLight = new THREE.PointLight(0x9a5cff, 35, 30, 2);
    portalLight.position.y = 3;
    this.spawnPortal.add(portalLight);
    scene.add(this.spawnPortal);

    // ——— منصة النواة ———
    this.keepPlatform = new THREE.Mesh(
      new THREE.CylinderGeometry(5.4, 6.2, 1, 10),
      new THREE.MeshStandardMaterial({ color: 0x2b303c, roughness: 0.85, metalness: 0.15 }),
    );
    this.keepPlatform.position.y = 0.5;
    this.keepPlatform.receiveShadow = quality === 'high';
    this.keepPlatform.castShadow = quality === 'high';
    scene.add(this.keepPlatform);

    // حلقة منصة مضيئة
    const keepRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.6, 0.18, 8, 64),
      new THREE.MeshStandardMaterial({ color: 0x4a3f30, emissive: 0xff8a30, emissiveIntensity: 1.4 }),
    );
    keepRing.rotation.x = Math.PI / 2;
    keepRing.position.y = 1.02;
    scene.add(keepRing);

    // جدار محيطي (أقواس)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: 0.9 });
    for (let i = 0; i < 7; i++) {
      const a0 = (i / 7) * Math.PI * 2 + 0.25;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 0.6), wallMat);
      const r = 5.9;
      wall.position.set(Math.cos(a0) * r, 1.0, Math.sin(a0) * r);
      wall.lookAt(0, 1.0, 0);
      wall.castShadow = quality === 'high';
      scene.add(wall);
    }

    // ——— نقاط البناء ———
    const spotDefs: [number, number][] = [
      [-40, 15],
      [-24, 15],
      [-40, 31],
      [-24, -2],
      [-18, 13],
      [-6, 13],
      [-6, -6],
      [-19, -23],
      [3, -23],
      [17, -11],
      [0, 11],
    ];
    const spotGeo = new THREE.CylinderGeometry(1.7, 1.9, 0.35, 8);
    const spotMat = new THREE.MeshStandardMaterial({
      color: 0x2e3542,
      emissive: 0x1a3a55,
      emissiveIntensity: 0.55,
      roughness: 0.8,
    });
    const ringGeo = new THREE.TorusGeometry(2.1, 0.09, 6, 36);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x3d92c9,
      emissive: 0x49b8ff,
      emissiveIntensity: 1.5,
      roughness: 0.5,
    });
    spotDefs.forEach(([x, z], i) => {
      const mesh = new THREE.Mesh(spotGeo, spotMat.clone());
      mesh.position.set(x, 0.17, z);
      mesh.receiveShadow = quality === 'high';
      mesh.name = `spot-${i}`;
      mesh.userData['spotId'] = i;
      const ring = new THREE.Mesh(ringGeo, ringMat.clone());
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, 0.4, z);
      scene.add(mesh, ring);
      this.buildSpots.push({ id: i, position: new THREE.Vector3(x, 0, z), mesh, ring, occupied: false });
    });

    // ——— الزينة: صخور وأشجار ميتة وبلورات ———
    const rng = rand(1337);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x20252f, roughness: 1, flatShading: true });
    for (let i = 0; i < 46; i++) {
      const x = (rng() - 0.5) * 130;
      const z = (rng() - 0.5) * 130;
      if (Math.hypot(x, z) < 10) continue;
      const s = 0.5 + rng() * 1.8;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
      rock.position.set(x, s * 0.35, z);
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rock.castShadow = quality === 'high';
      scene.add(rock);
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x1d1a17, roughness: 1 });
    for (let i = 0; i < 14; i++) {
      const x = (rng() - 0.5) * 120;
      const z = (rng() - 0.5) * 120;
      if (Math.hypot(x, z) < 12) continue;
      const h = 3 + rng() * 3.5;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, h, 5), trunkMat);
      trunk.position.y = h / 2;
      trunk.rotation.z = (rng() - 0.5) * 0.25;
      tree.add(trunk);
      for (let b = 0; b < 3; b++) {
        const bl = 1.2 + rng() * 1.6;
        const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, bl, 4), trunkMat);
        branch.position.set(0, h * (0.5 + rng() * 0.4), 0);
        branch.rotation.z = (0.6 + rng() * 0.6) * (rng() > 0.5 ? 1 : -1);
        branch.rotation.y = rng() * Math.PI * 2;
        branch.translateY(bl / 2);
        tree.add(branch);
      }
      tree.position.set(x, 0, z);
      scene.add(tree);
    }

    const crystalColors = [0x49d8ff, 0xff5ce0, 0x8a6bff];
    for (let i = 0; i < 9; i++) {
      const x = (rng() - 0.5) * 110;
      const z = (rng() - 0.5) * 110;
      if (Math.hypot(x, z) < 9) continue;
      const c = crystalColors[i % crystalColors.length];
      const cr = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.5 + rng() * 0.9, 0),
        new THREE.MeshStandardMaterial({
          color: 0x11131a,
          emissive: c,
          emissiveIntensity: 1.3,
          roughness: 0.3,
        }),
      );
      cr.position.set(x, 0.6 + rng() * 0.5, z);
      cr.rotation.set(rng(), rng() * 3, rng());
      cr.scale.y = 1.6 + rng();
      scene.add(cr);
      this.crystals.push(cr);
    }

    // ——— جسيمات الرماد المتصاعد ———
    this.ashCount = quality === 'low' ? 220 : quality === 'medium' ? 420 : 700;
    const ashGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.ashCount * 3);
    this.ashVel = new Float32Array(this.ashCount * 3);
    for (let i = 0; i < this.ashCount; i++) {
      pos[i * 3] = (rng() - 0.5) * 130;
      pos[i * 3 + 1] = rng() * 24;
      pos[i * 3 + 2] = (rng() - 0.5) * 130;
      this.ashVel[i * 3] = (rng() - 0.5) * 0.4;
      this.ashVel[i * 3 + 1] = 0.3 + rng() * 0.7;
      this.ashVel[i * 3 + 2] = (rng() - 0.5) * 0.4;
    }
    ashGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ashParticles = new THREE.Points(
      ashGeo,
      new THREE.PointsMaterial({
        color: 0x8a93a8,
        size: 0.16,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    );
    scene.add(this.ashParticles);

    // نواة متطايرة تجذب الانتباه (بلورة عائمة فوق المنصة)
    this.crystalCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({
        color: 0x1a1208,
        emissive: 0xff8a2a,
        emissiveIntensity: 1.8,
        roughness: 0.25,
        metalness: 0.3,
      }),
    );
    this.crystalCore.position.set(0, 3.6, 0);
    scene.add(this.crystalCore);

    this.scene.userData['moon'] = moon;
  }

  /** منصة النواة (للتصادم) */
  keepRadius = 5.4;

  update(dt: number): void {
    this.time += dt;
    // حركة الرماد
    const p = this.ashParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = p.array as Float32Array;
    for (let i = 0; i < this.ashCount; i++) {
      arr[i * 3] += this.ashVel[i * 3] * dt;
      arr[i * 3 + 1] += this.ashVel[i * 3 + 1] * dt;
      arr[i * 3 + 2] += this.ashVel[i * 3 + 2] * dt;
      if (arr[i * 3 + 1] > 25) {
        arr[i * 3] = (Math.random() - 0.5) * 130;
        arr[i * 3 + 1] = 0;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 130;
      }
    }
    p.needsUpdate = true;

    // نبض النواة والبلورة
    this.crystalCore.rotation.y += dt * 0.5;
    this.crystalCore.rotation.x += dt * 0.22;
    this.crystalCore.position.y = 3.6 + Math.sin(this.time * 1.4) * 0.25;
    this.portalRing.rotation.z += dt * 0.8;
    for (let i = 0; i < this.crystals.length; i++) {
      this.crystals[i].rotation.y += dt * (0.3 + (i % 3) * 0.12);
    }
  }

  /** وميض عند ظهور عدو */
  pulsePortal(): void {
    const mat = this.portalRing.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 4;
    setTimeout(() => {
      mat.emissiveIntensity = 1.6;
    }, 220);
  }
}

/** كاميرا مائلة (Isometric-style) بتقريب وتحريك واهتزاز */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private target = new THREE.Vector3(0, 1.5, 0);
  private desiredTarget = new THREE.Vector3(0, 1.5, 0);
  private distance = 56;
  private readonly dir = new THREE.Vector3(1, 1.15, 1).normalize();
  private panOffset = new THREE.Vector3();
  private shake = 0;
  private followEnabled = true;
  /** دوران تلقائي بطيء (شاشة القائمة) */
  autoOrbit = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.5, 400);
    this.camera.position.copy(this.target).addScaledVector(this.dir, this.distance);
    this.camera.lookAt(this.target);
  }

  /** تتبع البطل */
  follow(pos: THREE.Vector3): void {
    if (!this.followEnabled) return;
    this.desiredTarget.set(pos.x, 1.5, pos.z);
  }

  setFollow(on: boolean): void {
    this.followEnabled = on;
    if (on) this.panOffset.set(0, 0, 0);
  }

  addShake(amount: number): void {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  handleInput(wheel: number, dragX: number, dragY: number): void {
    if (wheel !== 0) {
      this.distance = THREE.MathUtils.clamp(this.distance * Math.exp(wheel * 0.0011), 26, 95);
    }
    if (dragX !== 0 || dragY !== 0) {
      // تحريك أفقي في مستوى الكاميرا
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
      right.y = 0;
      right.normalize();
      const forward = new THREE.Vector3(-right.z, 0, right.x);
      this.panOffset.addScaledVector(right, -dragX * 0.09);
      this.panOffset.addScaledVector(forward, -dragY * 0.09);
      this.panOffset.x = THREE.MathUtils.clamp(this.panOffset.x, -MAP_BOUND, MAP_BOUND);
      this.panOffset.z = THREE.MathUtils.clamp(this.panOffset.z, -MAP_BOUND, MAP_BOUND);
      this.followEnabled = false;
    }
  }

  update(dt: number): void {
    if (this.autoOrbit) {
      const a = dt * 0.1;
      const nx = this.dir.x * Math.cos(a) - this.dir.z * Math.sin(a);
      const nz = this.dir.x * Math.sin(a) + this.dir.z * Math.cos(a);
      this.dir.x = nx;
      this.dir.z = nz;
    }
    const lerp = 1 - Math.pow(0.0015, dt);
    this.target.lerp(this.desiredTarget.clone().add(this.panOffset), lerp);

    const desiredPos = this.target.clone().addScaledVector(this.dir, this.distance);
    this.camera.position.lerp(desiredPos, lerp);

    if (this.shake > 0.001) {
      const s = this.shake * 0.4;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shake *= Math.pow(0.02, dt);
    }
    this.camera.lookAt(this.target);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
