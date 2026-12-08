/**
 * Simulation -> presentation feedback bridge (docs/02 §13 "Juice").
 *
 * Subscribes to the simulation's typed events and turns them into the effects the
 * player actually feels. Keeping this in one place means the simulation never knows
 * that a screen shake exists, and the effects can be balanced without touching sim.
 *
 * Everything here is rate-limited by construction:
 *  - hit-stop is limited inside the time controller (>=150ms apart);
 *  - damage numbers come from a 40-slot pool;
 *  - shards come from a fixed 128-shard pool scaled by the quality tier;
 *  - "reduce motion" (docs/02 §13 safety rule) drops shake and slows flashes.
 */
import type { SceneBundle } from './scene.js';
import type { DamageNumbers } from './vfx/damage-numbers.js';
import type { Simulation } from '../sim/simulation.js';
import type { Sfx } from '../audio/sfx.js';

export interface CombatFeedbackOptions {
  readonly simulation: Simulation;
  readonly sceneBundle: SceneBundle;
  readonly damageNumbers: DamageNumbers;
  readonly sfx: Sfx | null;
  readonly reduceMotion: boolean;
}

export interface CombatFeedback {
  /** Advances presentation-side decay that is not owned by a system. */
  update(dt: number): void;
  readonly disposed: boolean;
  dispose(): void;
}

/** Shards per death at quality 3 (docs/02 §13: 8-12), scaled by the tier. */
const SHARDS_PER_DEATH = 10;
const HURT_DECAY = 3.4;

export function createCombatFeedback(options: CombatFeedbackOptions): CombatFeedback {
  const { simulation, sceneBundle, damageNumbers, sfx } = options;
  const motionScale = options.reduceMotion ? 0.25 : 1;
  const unsubscribers: (() => void)[] = [];
  let disposed = false;

  const on = simulation.events.on.bind(simulation.events);

  unsubscribers.push(
    on('enemy:hit', (payload) => {
      damageNumbers.spawn(payload.x, payload.z, payload.damage, payload.killing);
      sfx?.play(payload.killing ? 'kill' : 'hit', payload.killing ? 1.1 : 0.9);
      sceneBundle.warden.swing = 1;
    }),
  );

  unsubscribers.push(
    on('enemy:died', (payload) => {
      const count = Math.max(2, Math.round(SHARDS_PER_DEATH * sceneBundle.shards.density));
      sceneBundle.shards.burst(payload.x, payload.z, count);
      sceneBundle.camera.shake(0.08 * motionScale, 0.1);
    }),
  );

  unsubscribers.push(
    on('enemy:leaked', () => {
      sfx?.play('leak', 0.9);
      sceneBundle.camera.shake(0.16 * motionScale, 0.18);
    }),
  );

  unsubscribers.push(
    on('warden:swing', () => {
      sceneBundle.warden.swing = 1;
    }),
  );

  unsubscribers.push(
    on('warden:hit', () => {
      sceneBundle.warden.hurt = 1;
      sfx?.play('wardenHurt', 0.7);
    }),
  );

  unsubscribers.push(
    on('warden:dashed', () => {
      sceneBundle.warden.dashing = true;
      sfx?.play('dash', 1);
      sceneBundle.camera.shake(0.1 * motionScale, 0.12);
    }),
  );

  unsubscribers.push(
    on('warden:downed', () => {
      sceneBundle.warden.down = true;
      sfx?.play('wardenDown', 1);
      sceneBundle.camera.shake(0.3 * motionScale, 0.4);
    }),
  );

  unsubscribers.push(
    on('warden:revived', () => {
      sceneBundle.warden.down = false;
      sfx?.play('wardenRevive', 1);
    }),
  );

  unsubscribers.push(
    on('wave:started', () => {
      sfx?.play('waveStart', 0.8);
    }),
  );

  unsubscribers.push(
    on('ultimate:charged', () => {
      sfx?.play('ultimateReady', 0.9);
    }),
  );

  return {
    get disposed(): boolean {
      return disposed;
    },
    update(dt: number): void {
      const warden = sceneBundle.warden;
      if (warden.swing > 0) warden.swing = Math.max(0, warden.swing - dt / 0.18);
      if (warden.hurt > 0) warden.hurt = Math.max(0, warden.hurt - dt * HURT_DECAY);
      if (warden.dashing && !(simulation.warden.dashTimer > 0)) warden.dashing = false;
      warden.down = simulation.warden.down;
      // Target ring follows the simulation's chosen target (docs/02 §2).
      const target = simulation.target;
      warden.targetRingVisible = target !== null && !target.dead;
      // The ring sits under the TARGET, in the warden's local space (parent = root).
      if (target) warden.targetRing.position.y = 0.03 - warden.root.position.y;
      if (target)
        warden.targetRing.position.set(target.x - warden.position.x, 0.03, target.z - warden.position.z);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const unsubscribe of unsubscribers) unsubscribe();
      unsubscribers.length = 0;
    },
  };
}
