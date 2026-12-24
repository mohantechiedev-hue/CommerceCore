import { attemptStartupRefresh } from '../api/auth/startupRefresh';
import type { StartupRefreshOutcome } from '../api/auth/startupRefresh';

/**
 * Shared, app-lifetime startup promise.
 *
 * React StrictMode replays effects in development: it runs an effect, cleans it
 * up, and runs it again. Caching the promise here guarantees the backend
 * refresh request is made at most once, even when StartupGate mounts, cleans
 * up, and mounts again.
 *
 * The promise is intentionally retained after it settles. Startup restoration
 * is a once-per-app-lifetime concern, not something to retry on every render.
 */
let startupPromise: Promise<StartupRefreshOutcome> | null = null;

/**
 * Start the one-time startup session restoration, or return the promise that
 * is already in flight.
 */
export function initializeAuth(): Promise<StartupRefreshOutcome> {
  if (startupPromise === null) {
    try {
      startupPromise = attemptStartupRefresh();
    } catch (error) {
      // A synchronous throw is converted into a rejection so callers always
      // receive a promise they can await and handle.
      startupPromise = Promise.reject(error);
    }
  }

  return startupPromise;
}

/** Test-only reset so each test starts with a fresh startup promise. */
export function resetStartupInitializationForTests(): void {
  startupPromise = null;
}
