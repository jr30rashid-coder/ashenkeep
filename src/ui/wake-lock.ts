/**
 * Screen Wake Lock (docs/03 §8, docs/04 §4): keep the phone awake while playing.
 *
 * The API is unavailable or rejects on several browsers (Safari, iframes without
 * permission, low battery). Every call is wrapped in try/catch and the lock is
 * re-acquired after the tab becomes visible again, because the browser drops it.
 */
export interface WakeLockHandle {
  request(): Promise<boolean>;
  release(): Promise<void>;
  readonly held: boolean;
  dispose(): void;
}

type SentinelLike = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (t: string, cb: () => void) => void;
};

/** Narrow structural view so we do not depend on lib.dom's version of the API. */
interface WakeLockCapableNavigator {
  wakeLock?: { request(type: 'screen'): Promise<SentinelLike> };
}

export function createWakeLock(): WakeLockHandle {
  let sentinel: SentinelLike | null = null;
  let disposed = false;

  const nav = navigator as unknown as WakeLockCapableNavigator;

  const acquire = async (): Promise<boolean> => {
    if (disposed) return false;
    try {
      if (!nav.wakeLock) return false;
      if (sentinel && !sentinel.released) return true;
      const lock = await nav.wakeLock.request('screen');
      sentinel = lock;
      // The browser releases the lock on its own when the tab is hidden.
      lock.addEventListener?.('release', () => {
        sentinel = null;
      });
      return true;
    } catch {
      // Not fatal: the game plays fine, the screen may dim.
      return false;
    }
  };

  const onVisibility = (): void => {
    if (document.visibilityState === 'visible' && !disposed) void acquire();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    request: acquire,
    async release(): Promise<void> {
      try {
        await sentinel?.release();
      } catch {
        // Ignore: the lock may already be gone.
      }
      sentinel = null;
    },
    get held(): boolean {
      return sentinel !== null && !sentinel.released;
    },
    dispose(): void {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void this.release();
    },
  };
}
