/**
 * Building, selling and refusing (docs/02 §5, docs/04 P3 task 1).
 *
 * The player never presses a permanent "Rekindle" button on a phone: touching a build
 * site is the interaction. This module is the pure decision layer for that touch:
 *
 *   site empty + enough gold + tower chosen -> build
 *   site empty + not enough gold            -> refuse (with the missing amount)
 *   site occupied                          -> sell at 70%          (P3)
 *   site occupied                          -> upgrade in P4
 *
 * Every outcome is a small discriminated result so the renderer can react (shake the
 * site, flash the cost red) without guessing why nothing happened.
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
import type { TowerDef } from '../../data/types.js';
import { TOWER_REGISTRY } from '../../data/registries.js';
import { SELL_REFUND_RATIO } from '../../data/towers.js';
import type { Tower } from '../entities/tower.js';
import type { Economy } from './economy.js';
import type { Pool } from '../../core/pool.js';
import type { BuildSite } from '../../data/arena.js';

export type BuildOutcome =
  | { readonly kind: 'built'; readonly towerId: number; readonly siteId: string; readonly defId: string }
  | { readonly kind: 'sold'; readonly siteId: string; readonly towerId: number; readonly refund: number }
  | {
      readonly kind: 'refused-not-enough-gold';
      readonly siteId: string;
      readonly cost: number;
      readonly missing: number;
    }
  | { readonly kind: 'refused-unknown-tower'; readonly siteId: string; readonly defId: string }
  | { readonly kind: 'refused-occupied'; readonly siteId: string; readonly defId: string }
  | { readonly kind: 'refused-empty'; readonly siteId: string }
  | { readonly kind: 'refused-out-of-range'; readonly siteId: string };

export interface BuildLogEntry {
  readonly action: 'build' | 'sell';
  readonly siteId: string;
  readonly defId: string;
  readonly gold: number;
  readonly at: number;
}

export interface BuildSystem {
  /** Finds the tower on a site, or null. */
  towerOnSite(siteId: string): Tower | null;
  /** Whether the site has a tower (used by the HUD and the range preview). */
  isOccupied(siteId: string): boolean;
  /** Tower cost with the modifier pipeline applied. */
  costOf(defId: string): number;
  /**
   * Contextual tap on a site.
   * `towerDefId` is the tower the build menu had selected; the interaction layer
   * decides whether a radial menu opens first (P5 polish).
   */
  tapSite(input: {
    readonly site: BuildSite;
    readonly towerDefId: string | null;
    readonly wardenX: number;
    readonly wardenZ: number;
    /** Interaction range from docs/02 §3 (Rekindle: <= 3u). */
    readonly reach: number;
    readonly now: number;
    readonly spawnTower: (tower: Tower, def: TowerDef, site: BuildSite) => void;
  }): BuildOutcome;
  /** Sells whatever is on the site (P3's only action on an occupied site). */
  sellSite(input: { readonly site: BuildSite; readonly now: number }): BuildOutcome;
  /**
   * 3-second undo (docs/04 P3 task 3): puts the tower back and takes the refund out of
   * the purse again, at full value — the undo must be a true rewind, not a discount.
   */
  undoSale(input: {
    readonly site: BuildSite;
    readonly now: number;
    readonly spawnTower: (tower: Tower, def: TowerDef, site: BuildSite) => void;
  }): BuildOutcome;
  /** Ordered log of what happened, for the result screen and tests. */
  readonly log: readonly BuildLogEntry[];
  reset(): void;
}

export function createBuildSystem(options: {
  readonly economy: Economy;
  readonly towers: Pool<Tower>;
  readonly sites: readonly BuildSite[];
  readonly costOf?: (def: TowerDef) => number;
}): BuildSystem {
  const { economy, towers, sites } = options;
  const costFor = options.costOf ?? ((def: TowerDef) => def.cost);
  let log: BuildLogEntry[] = [];

  const siteById = new Map<string, BuildSite>();
  for (const site of sites) siteById.set(site.id, site);

  const towerOnSite = (siteId: string): Tower | null => {
    for (const tower of towers.slots) {
      if (tower.active && tower.siteId === siteId) return tower;
    }
    return null;
  };

  const withinReach = (site: BuildSite, wardenX: number, wardenZ: number, reach: number): boolean => {
    // docs/02 §3: Rekindle works within 3u. The site radius is folded in so the
    // player can stand at the rim of a large socket.
    const reachWithSite = reach + site.radius;
    const dx = site.position.x - wardenX;
    const dz = site.position.z - wardenZ;
    return dx * dx + dz * dz <= reachWithSite * reachWithSite;
  };

  const pushLog = (entry: BuildLogEntry): void => {
    log = [...log, entry];
  };

  const api: BuildSystem = {
    towerOnSite,
    isOccupied(siteId: string): boolean {
      return towerOnSite(siteId) !== null;
    },
    costOf(defId: string): number {
      const def = TOWER_REGISTRY.get(defId);
      return def ? costFor(def) : 0;
    },
    tapSite(input): BuildOutcome {
      const { site, towerDefId, wardenX, wardenZ, reach } = input;
      if (!siteById.has(site.id)) return { kind: 'refused-empty', siteId: site.id };
      if (!withinReach(site, wardenX, wardenZ, reach)) {
        return { kind: 'refused-out-of-range', siteId: site.id };
      }

      const existing = towerOnSite(site.id);
      if (existing) {
        // Contextual: tapping an occupied site offers the sale, never silently rebuilds.
        return api.sellSite({ site, now: input.now });
      }

      if (!towerDefId) return { kind: 'refused-empty', siteId: site.id };
      const def = TOWER_REGISTRY.get(towerDefId);
      if (!def) return { kind: 'refused-unknown-tower', siteId: site.id, defId: towerDefId };

      const cost = costFor(def);
      if (!economy.canAfford(cost)) {
        return {
          kind: 'refused-not-enough-gold',
          siteId: site.id,
          cost,
          missing: Math.max(0, cost - economy.gold),
        };
      }
      if (!economy.spend(cost)) {
        return { kind: 'refused-not-enough-gold', siteId: site.id, cost, missing: cost - economy.gold };
      }

      const tower = towers.acquire();
      input.spawnTower(tower, def, site);
      pushLog({ action: 'build', siteId: site.id, defId: def.id, gold: economy.gold, at: input.now });
      return { kind: 'built', towerId: tower.id, siteId: site.id, defId: def.id };
    },
    sellSite(input): BuildOutcome {
      const tower = towerOnSite(input.site.id);
      if (!tower) return { kind: 'refused-occupied', siteId: input.site.id, defId: '' };
      const refund = tower.invested * SELL_REFUND_RATIO;
      economy.refund(tower.invested);
      const defId = tower.defId;
      towers.release(tower);
      pushLog({ action: 'sell', siteId: input.site.id, defId, gold: economy.gold, at: input.now });
      return { kind: 'sold', siteId: input.site.id, towerId: tower.id, refund };
    },
    undoSale(input): BuildOutcome {
      const entry = [...log].reverse().find((row) => row.action === 'sell' && row.siteId === input.site.id);
      if (!entry) return { kind: 'refused-empty', siteId: input.site.id };
      if (api.isOccupied(input.site.id))
        return { kind: 'refused-occupied', siteId: input.site.id, defId: entry.defId };
      const def = TOWER_REGISTRY.get(entry.defId);
      if (!def) return { kind: 'refused-unknown-tower', siteId: input.site.id, defId: entry.defId };
      const refund = def.cost * SELL_REFUND_RATIO;
      if (!economy.spend(refund)) {
        return {
          kind: 'refused-not-enough-gold',
          siteId: input.site.id,
          cost: refund,
          missing: refund - economy.gold,
        };
      }
      const tower = towers.acquire();
      input.spawnTower(tower, def, input.site);
      // The undo is a rewind: drop the sale from the log so a second undo cannot
      // duplicate the tower, and record the build that it restores.
      log = log.filter((row) => row !== entry);
      pushLog({ action: 'build', siteId: input.site.id, defId: def.id, gold: economy.gold, at: input.now });
      return { kind: 'built', towerId: tower.id, siteId: input.site.id, defId: def.id };
    },
    get log(): readonly BuildLogEntry[] {
      return log;
    },
    reset(): void {
      log = [];
    },
  };

  return api;
}
