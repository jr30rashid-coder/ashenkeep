/**
 * Pure core primitives: RNG determinism, pool, spatial hash, fixed step, FSM, math, events.
 */
import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed } from '../../src/core/rng.js';
import { Pool, type Poolable } from '../../src/core/pool.js';
import { SpatialHash } from '../../src/core/spatial-hash.js';
import { FIXED_DT, FixedStepper } from '../../src/core/fixed-step.js';
import { Fsm } from '../../src/core/fsm.js';
import { EventBus } from '../../src/core/events.js';
import { Registry } from '../../src/core/registry.js';
import {
  angleDelta,
  clamp,
  damp,
  fnv1aHex,
  isFiniteNumber,
  rotate2D,
  wrapAngle,
} from '../../src/core/math.js';

describe('rng', () => {
  it('is deterministic for a given seed', () => {
    const a = createRng(1234);
    const b = createRng(1234);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('produces different streams for different seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('stays inside [0, 1) and respects int bounds', () => {
    const rng = createRng(99);
    for (let i = 0; i < 500; i += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const int = rng.int(3, 7);
      expect(int).toBeGreaterThanOrEqual(3);
      expect(int).toBeLessThanOrEqual(7);
    }
  });

  it('derives stable independent sub-seeds', () => {
    expect(deriveSeed(7, 1)).toBe(deriveSeed(7, 1));
    expect(deriveSeed(7, 1)).not.toBe(deriveSeed(7, 2));
  });

  it('counts draws so replays can be checked', () => {
    const rng = createRng(5);
    rng.next();
    rng.next();
    expect(rng.draws).toBe(2);
  });
});

interface Bullet extends Poolable {
  id: number;
}

describe('pool', () => {
  it('reuses released slots without growing', () => {
    let created = 0;
    const pool = new Pool<Bullet>(() => {
      created += 1;
      return { active: false, id: created };
    }, 2);
    const a = pool.acquire();
    const b = pool.acquire();
    expect(pool.activeCount).toBe(2);
    pool.release(a);
    const c = pool.acquire();
    expect(c).toBe(a);
    expect(created).toBe(2);
    expect(b.active).toBe(true);
  });

  it('grows only when exhausted', () => {
    let created = 0;
    const pool = new Pool<Bullet>(() => {
      created += 1;
      return { active: false, id: created };
    }, 1);
    pool.acquire();
    pool.acquire();
    expect(pool.capacity).toBe(2);
  });

  it('releaseAll keeps capacity and clears liveness', () => {
    const pool = new Pool<Bullet>(() => ({ active: false, id: 0 }), 3);
    pool.acquire();
    pool.acquire();
    pool.releaseAll();
    expect(pool.activeCount).toBe(0);
    expect(pool.capacity).toBe(3);
  });

  it('iterates only active items', () => {
    const pool = new Pool<Bullet>(() => ({ active: false, id: 0 }), 3);
    const a = pool.acquire();
    pool.acquire();
    pool.release(a);
    let seen = 0;
    pool.forEachActive(() => {
      seen += 1;
    });
    expect(seen).toBe(1);
  });
});

describe('spatial hash', () => {
  it('finds candidates within the queried radius', () => {
    const hash = new SpatialHash<{ x: number; z: number; id: string }>(2);
    const near = { x: 0, z: 0, id: 'near' };
    const far = { x: 40, z: 40, id: 'far' };
    hash.rebuild([near, far]);
    expect(hash.itemCount).toBe(2);
    const found = hash.query(0, 0, 3);
    expect(found.map((item) => item.id)).toContain('near');
    expect(found.map((item) => item.id)).not.toContain('far');
  });

  it('clears buckets on rebuild', () => {
    const hash = new SpatialHash<{ x: number; z: number }>(2);
    hash.rebuild([{ x: 1, z: 1 }]);
    hash.rebuild([]);
    expect(hash.itemCount).toBe(0);
  });

  it('rejects a non-positive cell size', () => {
    expect(() => new SpatialHash(0)).toThrow();
  });
});

describe('fixed stepper', () => {
  it('runs one step per 1/60s of accumulated time', () => {
    const stepper = new FixedStepper();
    expect(stepper.advance(FIXED_DT)).toBe(1);
    expect(stepper.advance(FIXED_DT * 0.4)).toBe(0);
    expect(stepper.advance(FIXED_DT * 0.6)).toBe(1);
  });

  it('caps catch-up steps so a stalled tab cannot spiral', () => {
    const stepper = new FixedStepper(FIXED_DT, 5);
    expect(stepper.advance(10)).toBe(5);
    expect(stepper.alpha).toBe(0);
  });

  it('ignores non-positive or non-finite deltas', () => {
    const stepper = new FixedStepper();
    expect(stepper.advance(0)).toBe(0);
    expect(stepper.advance(-1)).toBe(0);
    expect(stepper.advance(Number.NaN)).toBe(0);
  });

  it('reports an interpolation alpha in 0..1', () => {
    const stepper = new FixedStepper();
    stepper.advance(FIXED_DT * 0.5);
    expect(stepper.alpha).toBeGreaterThan(0);
    expect(stepper.alpha).toBeLessThan(1);
  });
});

describe('fsm', () => {
  it('only allows declared transitions', () => {
    const fsm = new Fsm<'prep' | 'wave' | 'result'>('prep', {
      prep: ['wave'],
      wave: ['result'],
      result: ['prep'],
    });
    expect(fsm.transition('result')).toBe(false);
    expect(fsm.transition('wave')).toBe(true);
    expect(fsm.state).toBe('wave');
    expect(fsm.transition('prep')).toBe(false);
  });

  it('allows everything when no guards are given, except self-transitions', () => {
    const fsm = new Fsm<'a' | 'b'>('a');
    expect(fsm.transition('a')).toBe(false);
    expect(fsm.transition('b')).toBe(true);
  });

  it('fires onEnter with previous state', () => {
    const fsm = new Fsm<'a' | 'b'>('a');
    const seen: string[] = [];
    fsm.setOnEnter((next, prev) => seen.push(`${prev}->${next}`));
    fsm.transition('b');
    expect(seen).toEqual(['a->b']);
  });
});

describe('events', () => {
  type Payloads = { hit: { damage: number }; death: { id: string } };

  it('delivers typed payloads and supports unsubscribe', () => {
    const bus = new EventBus<Payloads>();
    const received: number[] = [];
    const off = bus.on('hit', (payload) => received.push(payload.damage));
    bus.emit('hit', { damage: 14 });
    expect(received).toEqual([14]);
    off();
    bus.emit('hit', { damage: 1 });
    expect(received).toEqual([14]);
    expect(bus.listenerCount('hit')).toBe(0);
  });

  it('is a no-op when nobody listens', () => {
    const bus = new EventBus<Payloads>();
    expect(() => bus.emit('death', { id: 'x' })).not.toThrow();
  });
});

describe('registry', () => {
  it('registers, requires and filters definitions', () => {
    const registry = new Registry<{ id: string; cost: number }>('TEST');
    registry.registerMany([
      { id: 'a', cost: 10 },
      { id: 'b', cost: 20 },
    ]);
    expect(registry.size).toBe(2);
    expect(registry.require('a').cost).toBe(10);
    expect(registry.get('missing')).toBeUndefined();
    expect(() => registry.require('missing')).toThrow(/unknown id/);
    expect(registry.filter((def) => def.cost > 10).map((def) => def.id)).toEqual(['b']);
    expect(Object.isFrozen(registry.require('a'))).toBe(true);
  });
});

describe('math', () => {
  it('clamps and lerps', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(damp(0, 10, 10, 0.1)).toBeGreaterThan(0);
    expect(damp(0, 10, 10, 0.1)).toBeLessThan(10);
  });

  it('wraps angles into (-PI, PI]', () => {
    // Range is (-PI, PI]: 3*PI normalises to PI, not -PI.
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 6);
    expect(wrapAngle(-Math.PI * 3)).toBeCloseTo(Math.PI, 6);
    expect(angleDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('rotates the input vector by the camera angle (isometric 45deg)', () => {
    // Up on the stick (0, 1) rotated by +45deg must stay a unit vector and move both axes.
    const [x, z] = rotate2D(0, 1, Math.PI / 4);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 6);
    expect(x).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(z).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('guards NaN and hashes deterministically (FNV-1a)', () => {
    expect(isFiniteNumber(Number.NaN)).toBe(false);
    expect(isFiniteNumber(3)).toBe(true);
    expect(fnv1aHex('ashenkeep')).toBe(fnv1aHex('ashenkeep'));
    expect(fnv1aHex('ashenkeep')).toHaveLength(8);
    expect(fnv1aHex('ashenkeep')).not.toBe(fnv1aHex('ashenkeeq'));
  });
});
