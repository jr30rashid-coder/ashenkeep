/**
 * Platform Adapter interface (docs/01 §1, docs/03 §6, docs/04 §5).
 *
 * P0 ships LocalPlatform only. Poki/CrazyGames adapters arrive in P8 behind
 * VITE_PLATFORM. No SDK is loaded, imported or activated before the owner approves
 * P8 — the optional cloud/leaderboard hooks below stay unimplemented on purpose.
 */
export type PlatformId = 'local' | 'poki' | 'crazygames';

export interface PlatformCapabilities {
  readonly id: PlatformId;
  readonly supportsInterstitialAds: boolean;
  readonly supportsRewardedAds: boolean;
  readonly supportsCloudSave: boolean;
  readonly supportsLeaderboard: boolean;
}

export interface PlatformSavePayload {
  readonly slot: string;
  readonly data: string;
}

export interface Platform {
  readonly capabilities: PlatformCapabilities;

  /** Called once after boot, before the main menu. Must never block on network. */
  init(): Promise<void>;

  /** True when a mid-session interstitial is permitted (between phases only). */
  canShowInterstitial(): boolean;

  /** Ads are only ever shown between rounds, never during combat (docs/01 §1). */
  showInterstitial(): Promise<void>;

  /** Optional rewarded ad; resolves false when the player declines or none is available. */
  showRewarded(): Promise<boolean>;

  /** Local mirror hooks the game layer owns; the adapter decides where they land. */
  readSave(slot: string): string | null;
  writeSave(payload: PlatformSavePayload): void;

  /**
   * Optional cloud sync (docs/04 §5). Undefined on platforms without support, so
   * call sites must feature-check instead of assuming a backend exists.
   */
  syncCloudSave?(payload: PlatformSavePayload): Promise<void>;

  /** Optional score submission (docs/04 §5); undefined until a platform supports it. */
  submitScore?(boardId: string, score: number): Promise<void>;
}
