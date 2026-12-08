/**
 * Economy (docs/02 §8).
 *
 * Rules implemented here, exactly as written:
 *  - starting gold 100;
 *  - kill rewards come from the enemy definition (Ghoul 4, Hound 3, ...);
 *  - COMBO: consecutive kills no more than 2s apart. At 10 kills the reward is +25%,
 *    at 25 kills +50% (the tier is not cumulative: 25 replaces 10);
 *  - end of wave: the remaining gold is "swept" automatically. P3 has no gold pickups
 *    on the ground, so the sweep is a no-op that still fires the event, which is what
 *    the HUD and the end-of-wave summary read;
 *  - rush bonus: finishing the prep window early pays secondsLeft x 2;
 *  - sell refunds 70% of what was actually spent (docs/02 §5).
 *
 * Pure: no Babylon, no DOM (docs/03 §2 rule 1).
 */
/** Combo window from docs/02 §8. */
export const COMBO_WINDOW_SECONDS = 2;
/** Combo thresholds and their gold multipliers. */
export const COMBO_TIERS: readonly { readonly kills: number; readonly bonus: number }[] = Object.freeze([
  { kills: 10, bonus: 0.25 },
  { kills: 25, bonus: 0.5 },
]);
/** Rush bonus paid per remaining second of prep (docs/02 §7). */
export const RUSH_GOLD_PER_SECOND = 2;
/** Sell refund ratio (docs/02 §5). */
export const SELL_REFUND_RATIO = 0.7;

export interface Economy {
  /** Spendable gold. */
  readonly gold: number;
  /** Gold earned this run (lifetime for the HUD summary). */
  readonly earned: number;
  /** Live combo counter (kills inside the 2s window). */
  readonly combo: number;
  /** Current combo bonus multiplier delta (0, 0.25, 0.5). */
  readonly comboBonus: number;
  /** Seconds left before the combo window closes. */
  readonly comboRemaining: number;
  /** Adds kill gold, applying the live combo bonus. Returns the amount credited. */
  addKillReward(baseGold: number): number;
  /** Adds gold from any other source (sweep, rush). Returns the amount credited. */
  addGold(amount: number): number;
  /** True when the player can afford `cost`; never mutates. */
  canAfford(cost: number): boolean;
  /** Deducts `cost` and returns true, or returns false and changes nothing. */
  spend(cost: number): boolean;
  /** Refunds a sale at the documented 70%. Returns the refund. */
  refund(invested: number): number;
  /** Advances the combo window. */
  update(dt: number): void;
  /** Clears the combo (called at end of wave / on retry). */
  resetCombo(): void;
  /** Full reset: back to the starting gold with no combo. */
  reset(startGold: number): void;
}

export function createEconomy(startGold: number): Economy {
  let gold = Math.max(0, Math.floor(startGold));
  let earned = 0;
  let combo = 0;
  let comboRemaining = 0;
  let comboBonus = 0;

  const comboBonusFor = (kills: number): number => {
    let bonus = 0;
    for (const tier of COMBO_TIERS) {
      if (kills >= tier.kills) bonus = tier.bonus;
    }
    return bonus;
  };

  const credit = (amount: number): number => {
    if (!(amount > 0)) return 0;
    const value = Math.max(0, amount);
    gold += value;
    earned += value;
    return value;
  };

  return {
    get gold(): number {
      return gold;
    },
    get earned(): number {
      return earned;
    },
    get combo(): number {
      return combo;
    },
    get comboBonus(): number {
      return comboBonus;
    },
    get comboRemaining(): number {
      return comboRemaining;
    },
    addKillReward(baseGold: number): number {
      if (!(baseGold > 0)) return 0;
      combo += 1;
      comboRemaining = COMBO_WINDOW_SECONDS;
      comboBonus = comboBonusFor(combo);
      const reward = baseGold * (1 + comboBonus);
      return credit(reward);
    },
    addGold(amount: number): number {
      return credit(amount);
    },
    canAfford(cost: number): boolean {
      return Number.isFinite(cost) && cost >= 0 && gold >= cost;
    },
    spend(cost: number): boolean {
      if (!Number.isFinite(cost) || cost < 0) return false;
      if (gold < cost) return false;
      gold -= cost;
      return true;
    },
    refund(invested: number): number {
      if (!(invested > 0)) return 0;
      return credit(invested * SELL_REFUND_RATIO);
    },
    update(dt: number): void {
      if (!(dt > 0)) return;
      if (comboRemaining > 0) {
        comboRemaining = Math.max(0, comboRemaining - dt);
        if (comboRemaining === 0) {
          combo = 0;
          comboBonus = 0;
        }
      }
    },
    resetCombo(): void {
      combo = 0;
      comboBonus = 0;
      comboRemaining = 0;
    },
    reset(nextStartGold: number): void {
      gold = Math.max(0, Math.floor(nextStartGold));
      earned = 0;
      combo = 0;
      comboBonus = 0;
      comboRemaining = 0;
    },
  };
}

/** Gold awarded for a rush, given the seconds left in prep (docs/02 §7). */
export function rushBonus(secondsLeft: number): number {
  if (!(secondsLeft > 0)) return 0;
  return Math.floor(secondsLeft) * RUSH_GOLD_PER_SECOND;
}
