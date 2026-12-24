import { refresh } from './authApi';
import { tokenStore } from './tokenStore';
import { normalizeError } from '../errors';
import type { AuthResponse, NormalizedApiError } from '../types';

/** Internal state for single-flight refresh coordination. */
let refreshPromise: Promise<AuthResponse> | null = null;

/**
 * Initiates or returns the in-flight refresh operation.
 * Multiple concurrent callers will share the same refresh request.
 * On success, the new access token is stored in tokenStore by refresh().
 * On HTTP 401 failure, tokenStore is cleared only if no newer token replaced it;
 * other failures preserve it and all waiters are rejected.
 * The promise is always reset in finally so future refreshes are possible.
 */
export async function refreshAccessToken(): Promise<AuthResponse> {
  if (refreshPromise) {
    return refreshPromise;
  }

  // Remember which token this refresh started from. A terminal 401 may only
  // clear the store if no newer login/refresh replaced that token meanwhile.
  const versionAtStart = tokenStore.get()?.version ?? null;

  refreshPromise = (async () => {
    try {
      const result = await refresh();
      return result;
    } catch (error) {
      // The error from refresh() is already a NormalizedApiError.
      // If it's an AxiosError (unexpected), normalize it; otherwise use as-is.
      const normalized: NormalizedApiError =
        typeof error === 'object' && error !== null && 'kind' in error
          ? (error as NormalizedApiError)
          : normalizeError(error);
      if (normalized.kind === 'unauthorized') {
        const currentVersion = tokenStore.get()?.version ?? null;
        if (currentVersion === versionAtStart) {
          tokenStore.clear();
        }
      }
      throw error;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/** Test-only reset of the coordinator state. */
export function resetRefreshForTests(): void {
  refreshPromise = null;
}
