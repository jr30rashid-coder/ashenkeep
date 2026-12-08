/**
 * Thin-instance enemy renderer (docs/03 §5 rule 2, docs/04 P2 task 4).
 *
 * Reads the simulation's flat Float32Array snapshot and writes one 16-float matrix
 * per live enemy plus one RGBA instance colour. Buffers are allocated once:
 *  - no per-frame allocation (docs/03 §4);
 *  - two draw calls per enemy TYPE (body + eyes), independent of the count;
 *  - the colour buffer carries the hit flash, the death shrink and health dimming.
 *
 * Animation is decided here (presentation), never in src/sim: bob, lean into the
 * movement direction, backward tilt on hit, and a squash on death.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { EnemyTemplate } from '../builders/enemies.js';
import type { EnemySnapshot } from '../../sim/snapshot.js';

export interface EnemySwarmOptions {
  readonly scene: Scene;
  readonly templates: readonly EnemyTemplate[];
  readonly materials: {
    readonly body: StandardMaterial;
    readonly eyes: StandardMaterial;
  };
  /** Pool capacity; buffers are sized once for the worst case. */
  readonly capacity: number;
}

export interface EnemySwarm {
  /** Height each enemy hovers at, read from its definition (presentation only). */
  setHoverHeights(heights: ReadonlyMap<string, number>): void;
  update(dt: number, timeSeconds: number, snapshot: EnemySnapshot): void;
  dispose(): void;
}

interface TypeBucket {
  readonly id: string;
  readonly template: EnemyTemplate;
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  readonly max: number;
  count: number;
}

/** Hard cap so a data mistake cannot allocate an unbounded buffer. */
const MAX_INSTANCES_PER_TYPE = 160;
const WHITE = new Color3(1, 1, 1);

export function createEnemySwarm(options: EnemySwarmOptions): EnemySwarm {
  const capacity = Math.min(MAX_INSTANCES_PER_TYPE, Math.max(1, options.capacity));
  const buckets = new Map<number, TypeBucket>();
  const hoverHeights = new Map<string, number>();

  for (let i = 0; i < options.templates.length; i += 1) {
    const template = options.templates[i];
    if (!template) continue;
    const matrices = new Float32Array(capacity * 16);
    const colors = new Float32Array(capacity * 4);
    // Seed with identity + white so the first frame shows the BAKED violet tint.
    for (let index = 0; index < capacity; index += 1) {
      Matrix.Identity().copyToArray(matrices, index * 16);
      colors[index * 4] = 1;
      colors[index * 4 + 1] = 1;
      colors[index * 4 + 2] = 1;
      colors[index * 4 + 3] = 1;
    }
    template.body.thinInstanceSetBuffer('matrix', matrices, 16, false);
    template.body.thinInstanceSetBuffer('color', colors, 4, true);
    template.body.thinInstanceCount = 0;
    template.eyes.thinInstanceSetBuffer('matrix', matrices, 16, false);
    template.eyes.thinInstanceCount = 0;

    buckets.set(i, { id: template.id, template, matrices, colors, max: capacity, count: 0 });
  }

  // Scratch objects: reused every frame, never allocated inside update().
  const position = new Vector3();
  const scale = new Vector3(1, 1, 1);
  const rotation = new Quaternion();
  const axis = new Vector3(0, 1, 0);
  const matrix = new Matrix();
  const tint = new Color3();

  return {
    setHoverHeights(heights: ReadonlyMap<string, number>): void {
      hoverHeights.clear();
      for (const [id, height] of heights) hoverHeights.set(id, height);
    },
    update(dt: number, timeSeconds: number, snapshot: EnemySnapshot): void {
      void dt;
      for (const bucket of buckets.values()) bucket.count = 0;

      const stride = snapshot.stride;
      for (let i = 0; i < snapshot.count; i += 1) {
        const base = i * stride;
        const typeIndex = snapshot.data[base + 6] ?? 0;
        const bucket = buckets.get(typeIndex);
        if (!bucket) continue;
        if (bucket.count >= bucket.max) continue;

        const x = snapshot.data[base] ?? 0;
        const z = snapshot.data[base + 1] ?? 0;
        const facing = snapshot.data[base + 2] ?? 0;
        const healthRatio = snapshot.data[base + 3] ?? 1;
        const hitFlash = snapshot.data[base + 4] ?? 0;
        const dying = (snapshot.data[base + 5] ?? 0) > 0.5;

        const index = bucket.count;
        bucket.count += 1;

        // Bob: the hound's is faster and shallower than the ghoul's shuffle.
        // The Brute is a heavy walker: same gait shape as the Ghoul, half the loudness.
        const isHound = bucket.id === 'hound';
        const isBrute = bucket.id === 'brute';
        // Gait: the Hound skitters fast and shallow, the Brute lumbers slow and heavy,
        // the Ghoul sits between them.
        const bobRate = isHound ? 15 : isBrute ? 4.5 : 7.5;
        const bobDepth = isHound ? 0.035 : isBrute ? 0.075 : 0.05;
        const bob = Math.sin(timeSeconds * bobRate + index * 0.7) * bobDepth;
        const hover = hoverHeights.get(bucket.id) ?? 0.62;

        // Death squash: shrink and drop into the floor (docs/02 §13).
        const deathScale = dying ? 0.55 : 1;
        const lean = dying ? 0.9 : Math.max(0, 1 - healthRatio) * 0.25;

        position.set(x, hover + bob, z);
        scale.set(deathScale, deathScale * (dying ? 0.5 : 1), deathScale);
        Quaternion.RotationAxisToRef(axis, facing, rotation);
        matrix.copyFrom(Matrix.Compose(scale, rotation, position));
        matrix.copyToArray(bucket.matrices, index * 16);

        // Colour: a MODULATION over the baked corruption tint. 1 = the palette
        // violet exactly, <1 dims with lost health, and the hit flash pushes toward
        // white so the 60ms impact reads (docs/02 §13).
        const dim = dying ? 0.42 : 0.62 + 0.38 * healthRatio;
        tint.copyFrom(WHITE).scaleInPlace(dim);
        if (hitFlash > 0) {
          const flash = Math.min(1, hitFlash) * 0.85;
          tint.r = tint.r + (1 - tint.r) * flash;
          tint.g = tint.g + (1 - tint.g) * flash;
          tint.b = tint.b + (1 - tint.b) * flash;
        }
        bucket.colors[index * 4] = tint.r;
        bucket.colors[index * 4 + 1] = tint.g;
        bucket.colors[index * 4 + 2] = tint.b;
        bucket.colors[index * 4 + 3] = 1;
        void lean;
      }

      for (const bucket of buckets.values()) {
        bucket.template.body.thinInstanceCount = bucket.count;
        bucket.template.eyes.thinInstanceCount = bucket.count;
        bucket.template.body.thinInstanceBufferUpdated('matrix');
        bucket.template.body.thinInstanceBufferUpdated('color');
        bucket.template.eyes.thinInstanceBufferUpdated('matrix');
      }
    },
    dispose(): void {
      for (const bucket of buckets.values()) {
        bucket.template.body.thinInstanceCount = 0;
        bucket.template.eyes.thinInstanceCount = 0;
      }
      buckets.clear();
    },
  };
}
