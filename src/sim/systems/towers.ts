/**
 * Tower targeting and firing (docs/02 §5, docs/04 P3 task 2).
 *
 * Rules:
 *  - every tower picks the enemy that is FURTHEST ALONG the path inside its range
 *    ("first in line"), which is what makes placement matter;
 *  - Ballista: straight bolt, single target, 1100 ms cadence;
 *  - Ember Mortar: lobbed shell with predictive aim at the target's future position;
 *    on impact it damages everything in a 2.5u radius.
 *
 * The system never reads an id: the difference between towers is `targeting`,
 * `splashRadius` and `lobbed`, all coming from data.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { Enemy } from '../entities/enemy.js';
import type { Projectile } from '../entities/projectile.js';
import type { Tower } from '../entities/tower.js';
import { bodyFor } from '../entities/tower.js';
import type { Pool } from '../../core/pool.js';
import type { PathGeometry } from '../path.js';
import { angleDelta, wrapAngle } from '../../core/math.js';

export interface FireRequest {
  readonly tower: Tower;
  /** Picked enemy id (0 when the tower must idle). */
  readonly target: Enemy | null;
}

export interface TowerTickResult {
  readonly shots: number;
  readonly aimed: number;
}

/**
 * Picks the enemy the tower should shoot.
 *
 * The rule is a TOWER DEFENCE rule, not a "nearest enemy" rule: shoot the enemy that
 * is furthest along the path, i.e. the one about to reach the keep, and only consider
 * enemies the tower can actually punish.
 *
 * Two windows are used together:
 *  - the shot is only worth it if the target will still be reachable after the
 *    projectile's flight time (a tower that fires at an enemy running out of its
 *    range just wastes shots);
 *  - `range` gates the *decision*, so a target that has already escaped is ignored.
 *
 * All ids behave identically, so this is data-agnostic.
 */
export function pickTowerTarget(tower: Tower, enemies: Pool<Enemy>, flightTime = 0): Enemy | null {
  let best: Enemy | null = null;
  let bestProgress = -Infinity;
  // A small tolerance keeps a target that is *just* leaving in play; the swept hit
  // test still decides whether the bolt connects.
  const reach = tower.range + Math.max(0, flightTime) * 2;

  for (const enemy of enemies.slots) {
    if (!enemy.active || enemy.dead || enemy.leaked) continue;
    const dx = enemy.x - tower.x;
    const dz = enemy.z - tower.z;
    if (dx * dx + dz * dz > reach * reach) continue;
    // "First in line": the one closest to the keep wins.
    if (enemy.pathDistance > bestProgress) {
      bestProgress = enemy.pathDistance;
      best = enemy;
    }
  }
  return best;
}

/**
 * Advances every tower: turns toward its target, fires when ready, and applies the
 * recoil timer. `spawnProjectile` is provided by the caller so the pool lives in one
 * place.
 */
export function updateTowers(
  towers: Pool<Tower>,
  enemies: Pool<Enemy>,
  dt: number,
  spawnProjectile: (tower: Tower, target: Enemy | null) => boolean,
): TowerTickResult {
  let shots = 0;
  let aimed = 0;

  towers.forEachActive((tower) => {
    if (tower.recoil > 0) tower.recoil = Math.max(0, tower.recoil - dt);
    if (tower.disabledTimer > 0) {
      tower.disabledTimer = Math.max(0, tower.disabledTimer - dt);
      tower.cooldown = Math.max(tower.cooldown, 0);
      return;
    }
    if (tower.cooldown > 0) tower.cooldown = Math.max(0, tower.cooldown - dt);

    const target = pickTowerTarget(tower, enemies, bodyFor(tower.defId).flightTime);
    tower.targetId = target?.id ?? 0;
    if (!target) return;

    // Smooth turn so the barrel visibly tracks the enemy.
    const want = Math.atan2(target.x - tower.x, target.z - tower.z);
    tower.facing = wrapAngle(tower.facing + angleDelta(tower.facing, want) * Math.min(1, dt * 12));
    aimed += 1;

    if (tower.cooldown > 0) return;
    if (spawnProjectile(tower, target)) {
      shots += 1;
      tower.cooldown = 1 / Math.max(0.0001, tower.rate * tower.rateScale);
      tower.recoil = 1;
    }
  });

  return { shots, aimed };
}

/**
 * Predictive aim for a lobbed shell: where will the target be after `flightTime`?
 * The enemy keeps its speed along the path, so the landing point is extrapolated and
 * clamped to the path so a shell never lands outside the arena.
 */
export function predictLanding(
  target: Enemy,
  flightTime: number,
  path: PathGeometry,
  sample: { x: number; z: number; tx: number; tz: number },
): { x: number; z: number } {
  const future = Math.min(path.totalLength, target.pathDistance + target.speed * flightTime);
  path.sample(future, target.pathOffset, sample);
  return { x: sample.x, z: sample.z };
}

/** Distance from a point to a segment, used by the bolt hit test (0 alloc). */
export function distanceToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  if (lengthSq === 0) return Math.hypot(px - ax, pz - az);
  const t = Math.min(1, Math.max(0, ((px - ax) * abx + (pz - az) * abz) / lengthSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export interface ProjectileHit {
  readonly enemy: Enemy;
  readonly damage: number;
  readonly killing: boolean;
}

/**
 * Advances every live projectile and resolves impacts.
 *
 * A bolt resolves against the enemy it was aimed at when it reaches it (the pool has
 * no continuous collision, and enemies are 0.4u wide versus a 26u/s bolt: a swept
 * check would be over-engineering for P3).
 * A shell resolves as an AREA hit at its landing point.
 */
export function updateProjectiles(
  projectiles: Pool<Projectile>,
  enemies: Pool<Enemy>,
  dt: number,
  onImpact: (projectile: Projectile, hits: readonly ProjectileHit[]) => void,
): number {
  let impacts = 0;

  projectiles.forEachActive((projectile) => {
    projectile.timeLeft = Math.max(0, projectile.timeLeft - dt);

    // Move the body along its flight path EVERY step. The impact was already decided at
    // launch (a bolt tracks a point, a shell lands where it was predicted to), so this
    // is pure presentation maths — but it must live in the sim, because the renderer
    // only ever reads `x/y/z`. Without it a projectile teleports from the tower to the
    // target on the frame it resolves, which reads as "the mortar fires blanks".
    const progress = projectile.totalTime > 0 ? 1 - projectile.timeLeft / projectile.totalTime : 1;
    projectile.x = projectile.startX + (projectile.targetX - projectile.startX) * progress;
    projectile.z = projectile.startZ + (projectile.targetZ - projectile.startZ) * progress;
    // A lobbed shell arcs; a bolt flies flat.
    projectile.y =
      projectile.startY + (projectile.lobbed ? Math.sin(progress * Math.PI) * projectile.arcHeight : 0);

    if (projectile.timeLeft > 0) return;

    const hits: ProjectileHit[] = [];
    if (projectile.splashRadius > 0) {
      // Area: everything inside the blast, armour still applies per hit.
      const radiusSq = projectile.splashRadius * projectile.splashRadius;
      for (const enemy of enemies.slots) {
        if (!enemy.active || enemy.dead) continue;
        const dx = enemy.x - projectile.targetX;
        const dz = enemy.z - projectile.targetZ;
        if (dx * dx + dz * dz > radiusSq) continue;
        const dealt = Math.max(1, projectile.damage - enemy.armor);
        enemy.health -= dealt;
        enemy.hitFlash = 0.06;
        if (enemy.health <= 0) {
          enemy.health = 0;
          enemy.state = 'dying';
        }
        hits.push({ enemy, damage: dealt, killing: enemy.health <= 0 });
      }
    } else {
      // Single target: the bolt resolves against the enemy it was fired at, provided
      // that enemy is still on the field. This is why a tower only fires at a target
      // it can actually hit (see pickTowerTarget).
      const target = enemies.slots.find(
        (enemy) => enemy.id === projectile.targetId && enemy.active && !enemy.dead,
      );
      if (target) {
        const reachX = target.x;
        const reachZ = target.z;
        // A bolt whose target sprinted far past the flight path simply misses.
        if (
          distanceToSegment(
            reachX,
            reachZ,
            projectile.x,
            projectile.z,
            projectile.targetX,
            projectile.targetZ,
          ) > 2.2
        ) {
          projectiles.release(projectile);
          return;
        }
        const dealt = Math.max(1, projectile.damage - target.armor);
        target.health -= dealt;
        target.hitFlash = 0.06;
        if (target.health <= 0) {
          target.health = 0;
          target.state = 'dying';
        }
        hits.push({ enemy: target, damage: dealt, killing: target.health <= 0 });
      }
    }

    impacts += 1;
    onImpact(projectile, hits);
    projectiles.release(projectile);
  });

  return impacts;
}

/** Launches a projectile from `tower` toward `target`. Returns the new projectile. */
export function launchProjectile(
  projectile: Projectile,
  id: number,
  tower: Tower,
  target: Enemy | null,
  landing: { x: number; z: number },
  school: 'physical' | 'ember' | 'bolt' | 'blade',
): Projectile {
  const body = bodyFor(tower.defId);
  projectile.active = true;
  projectile.id = id;
  projectile.ownerId = tower.id;
  projectile.targetId = target?.id ?? 0;
  projectile.x = tower.x;
  projectile.y = body.pivotHeight;
  projectile.z = tower.z;
  projectile.startX = projectile.x;
  projectile.startY = projectile.y;
  projectile.startZ = projectile.z;
  projectile.targetX = landing.x;
  projectile.targetZ = landing.z;
  projectile.damage = tower.damage * tower.damageScale;
  projectile.splashRadius = body.splashRadius;
  projectile.lobbed = body.lobbed;
  projectile.school = school;

  const dx = landing.x - tower.x;
  const dz = landing.z - tower.z;
  const distance = Math.max(0.0001, Math.hypot(dx, dz));
  projectile.dirX = dx / distance;
  projectile.dirZ = dz / distance;

  if (body.lobbed) {
    projectile.totalTime = body.flightTime;
    projectile.timeLeft = body.flightTime;
    projectile.arcHeight = 1.2 + distance * 0.18;
  } else {
    const flight = distance / Math.max(0.001, body.projectileSpeed);
    projectile.totalTime = flight;
    projectile.timeLeft = flight;
    projectile.arcHeight = 0;
  }
  return projectile;
}
