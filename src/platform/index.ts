/**
 * Platform selection. P0 resolves to LocalPlatform only; unknown or unapproved ids
 * fall back locally instead of failing the boot.
 */
import { LocalPlatform } from './local.js';
import type { Platform, PlatformId } from './platform.js';

export type { Platform, PlatformCapabilities, PlatformId, PlatformSavePayload } from './platform.js';
export { LocalPlatform } from './local.js';

export function resolvePlatformId(raw: string | undefined): PlatformId {
  if (raw === 'poki' || raw === 'crazygames') return raw;
  return 'local';
}

export async function createPlatform(id: PlatformId = 'local'): Promise<Platform> {
  // Poki/CrazyGames adapters are P8 work; until then everything runs locally.
  const platform: Platform = new LocalPlatform();
  if (id !== 'local') {
    // Reported by the caller (boot) so it shows up in the console during dev.
    console.warn(`[platform] "${id}" adapter not implemented yet; using LocalPlatform.`);
  }
  await platform.init();
  return platform;
}
