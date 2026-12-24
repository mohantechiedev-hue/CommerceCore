import { refreshAccessToken } from './refreshCoordinator';
import { tokenStore } from './tokenStore';
import type { AuthResponse, CustomerSummary } from '../types';

/**
 * The result of the one-time startup session restoration.
 *
 * The authenticated variant carries the customer summary from the refresh
 * response so the UI can restore the user's identity (including the role)
 * without decoding or storing the access token.
 */
export type StartupRefreshOutcome =
  | { state: 'authenticated'; user: CustomerSummary }
  | { state: 'unauthenticated' };

/**
 * Attempts one refresh during application startup (for example after a page
 * reload, when the in-memory access token is gone but the HttpOnly refresh
 * cookie may still be valid).
 *
 * Uses the existing single-flight refresh coordinator; no separate refresh
 * mechanism is implemented here. The HttpOnly cookie is never read from
 * JavaScript.
 *
 * The result never contains an access token or raw error details. The access
 * token, when refreshed successfully, lives only in the in-memory tokenStore.
 * A failed refresh is reported as "unauthenticated" so startup can continue
 * safely.
 */
export async function attemptStartupRefresh(): Promise<StartupRefreshOutcome> {
  let response: AuthResponse;

  try {
    response = await refreshAccessToken();
  } catch {
    return { state: 'unauthenticated' };
  }

  const token = tokenStore.get();
  if (!token || !token.token) {
    return { state: 'unauthenticated' };
  }

  return { state: 'authenticated', user: response.customer };
}
