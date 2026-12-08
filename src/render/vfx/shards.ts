/**
 * Death shards: ember debris on enemy death (docs/02 §13: 8-12 thin-instance shards).
 *
 * One thin-instanced mesh for every shard in flight, one draw call total. The pool is
 * fixed (128 shards) and particles are integrated in JS with a simple ballistic
 * model, written straight into a pre-allocated matrix buffer — no allocation, no
 * Babylon particle system (which would cost its own draw calls and a texture).
 *
 * Quality tiers scale the number of shards per death through `density`.
 */
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';

export interface Shards {
  /** Spawns `count` shards at a world position. */
  burst(x: number, z: number, count: number): void;
  update(dt: number): void;
  /** 0..1 multiplier applied to burst sizes by the quality tier. */
  density: number;
  readonly liveCount: number;
  dispose(): void;
}

const MAX_SHARDS = 128;
const GRAVITY = -9.4;
const LIFETIME = 0.55;

interface ShardState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  spin: number;
  size: number;
}

export function createShards(scene: Scene, material: StandardMaterial): Shards {
  const template = CreateBox('shardTemplate', { size: 0.12 }, scene);
  template.material = material;
  template.isPickable = false;

  const states: ShardState[] = [];
  for (let i = 0; i < MAX_SHARDS; i += 1) {
    states.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, spin: 0, size: 1 });
  }

  const matrices = new Float32Array(MAX_SHARDS * 16);
  template.thinInstanceSetBuffer('matrix', matrices, 16, false);
  template.thinInstanceCount = 0;

  let cursor = 0;
  let liveCount = 0;

  const position = new Vector3();
  const scale = new Vector3(1, 1, 1);
  const rotation = new Quaternion();
  const axis = new Vector3(0, 1, 0);
  const matrix = new Matrix();

  return {
    density: 1,
    get liveCount(): number {
      return liveCount;
    },
    burst(x: number, z: number, count: number): void {
      const total = Math.max(0, Math.min(count, MAX_SHARDS));
      for (let i = 0; i < total; i += 1) {
        const slot = states[cursor];
        cursor = (cursor + 1) % MAX_SHARDS;
        if (!slot) continue;
        if (!slot.active) liveCount += 1;
        const angle = (i / total) * Math.PI * 2 + cursor * 0.37;
        const speed = 2.2 + ((cursor * 13) % 7) * 0.42;
        slot.active = true;
        slot.x = x;
        slot.y = 0.45;
        slot.z = z;
        slot.vx = Math.cos(angle) * speed;
        slot.vz = Math.sin(angle) * speed;
        slot.vy = 3.1 + ((cursor * 29) % 5) * 0.33;
        slot.life = LIFETIME;
        slot.spin = (cursor % 7) * 0.9;
        slot.size = 0.7 + ((cursor * 17) % 5) * 0.12;
      }
    },
    update(dt: number): void {
      if (liveCount === 0) {
        template.thinInstanceCount = 0;
        return;
      }
      let index = 0;
      for (const shard of states) {
        if (!shard.active) continue;
        shard.life -= dt;
        if (shard.life <= 0) {
          shard.active = false;
          liveCount -= 1;
          continue;
        }
        shard.vy += GRAVITY * dt;
        shard.x += shard.vx * dt;
        shard.y += shard.vy * dt;
        shard.z += shard.vz * dt;
        if (shard.y < 0.06) {
          shard.y = 0.06;
          shard.vy *= -0.35;
          shard.vx *= 0.7;
          shard.vz *= 0.7;
        }
        shard.spin += dt * 9;

        const fade = Math.max(0.15, shard.life / LIFETIME);
        position.set(shard.x, shard.y, shard.z);
        const size = shard.size * fade;
        scale.set(size, size, size);
        Quaternion.RotationAxisToRef(axis, shard.spin, rotation);
        matrix.copyFrom(Matrix.Compose(scale, rotation, position));
        matrix.copyToArray(matrices, index * 16);
        index += 1;
      }
      template.thinInstanceCount = index;
      template.thinInstanceBufferUpdated('matrix');
    },
    dispose(): void {
      template.thinInstanceCount = 0;
      template.dispose();
    },
  };
}
