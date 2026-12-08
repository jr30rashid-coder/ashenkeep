/**
 * LocalPlatform — the only adapter active in P0/P1.
 *
 * Storage is delegated to the save layer's storage implementation so checksums and
 * backups stay in one place. Ads are hard no-ops: there is no SDK and no network.
 */
import type { Platform, PlatformCapabilities, PlatformSavePayload } from './platform.js';

const STORAGE_PREFIX = 'ashenkeep:platform:';

function readRaw(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Private mode / quota exceeded: the save layer will surface the failure.
  }
}

export class LocalPlatform implements Platform {
  readonly capabilities: PlatformCapabilities = Object.freeze({
    id: 'local' as const,
    supportsInterstitialAds: false,
    supportsRewardedAds: false,
    supportsCloudSave: false,
    supportsLeaderboard: false,
  });

  async init(): Promise<void> {
    // Nothing to negotiate locally.
  }

  canShowInterstitial(): boolean {
    return false;
  }

  async showInterstitial(): Promise<void> {
    // No ads locally.
  }

  showRewarded(): Promise<boolean> {
    return Promise.resolve(false);
  }

  readSave(slot: string): string | null {
    return readRaw(`${STORAGE_PREFIX}${slot}`);
  }

  writeSave(payload: PlatformSavePayload): void {
    writeRaw(`${STORAGE_PREFIX}${payload.slot}`, payload.data);
  }
}
