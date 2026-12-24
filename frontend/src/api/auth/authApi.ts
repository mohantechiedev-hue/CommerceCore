import axios, { AxiosHeaders, type AxiosInstance } from 'axios';
import { apiClient } from '../client';
import { tokenStore } from './tokenStore';
import { normalizeError } from '../errors';
import { getApiBaseUrl, getApiTimeoutMs, AUTH_PATHS, CSRF_HEADER, CSRF_HEADER_VALUE } from '../config';
import type { RegisterRequest, LoginRequest, AuthResponse, LogoutResult } from '../types';

/** Separate Axios instance for refresh requests to avoid interceptor recursion. */
function createRefreshClient(): AxiosInstance {
  return axios.create({
    baseURL: getApiBaseUrl(),
    timeout: getApiTimeoutMs(),
    withCredentials: true,
    headers: new AxiosHeaders({ Accept: 'application/json' }),
  });
}

export const refreshClient = createRefreshClient();

/**
 * Register a new customer.
 * Stores the returned access token in memory on success.
 */
export async function register(request: RegisterRequest): Promise<AuthResponse> {
  try {
    const response = await apiClient.post<AuthResponse>(AUTH_PATHS.register, request);
    const { accessToken } = response.data;
    tokenStore.set(accessToken);
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Log in an existing customer.
 * Stores the returned access token in memory on success.
 */
export async function login(request: LoginRequest): Promise<AuthResponse> {
  try {
    const response = await apiClient.post<AuthResponse>(AUTH_PATHS.login, request);
    const { accessToken } = response.data;
    tokenStore.set(accessToken);
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Refresh the access token using the HttpOnly refresh cookie.
 * Requires CSRF header. Uses a separate Axios instance to avoid
 * passing through the normal 401 response interceptor.
 * Stores the newly returned access token in memory on success.
 */
export async function refresh(): Promise<AuthResponse> {
  // Capture the authentication generation, not the token version. The
  // generation also advances when the store is cleared, so a logout during the
  // refresh is detected even when the refresh started with an empty store.
  const generationAtStart = tokenStore.getAuthGeneration();

  try {
    const response = await refreshClient.post<AuthResponse>(AUTH_PATHS.refresh, null, {
      headers: new AxiosHeaders({ [CSRF_HEADER]: CSRF_HEADER_VALUE }),
    });
    const { accessToken } = response.data;

    const currentGeneration = tokenStore.getAuthGeneration();
    if (currentGeneration === generationAtStart) {
      tokenStore.set(accessToken);
    }

    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Log out the current customer.
 * Revokes the refresh token on the backend and clears the in-memory
 * access token regardless of whether the backend request succeeds.
 * Returns whether the backend revocation succeeded.
 */
export async function logout(): Promise<LogoutResult> {
  try {
    await apiClient.post(AUTH_PATHS.logout, null, {
      headers: new AxiosHeaders({ [CSRF_HEADER]: CSRF_HEADER_VALUE }),
    });
    return { backendSucceeded: true };
  } catch {
    return { backendSucceeded: false };
  } finally {
    tokenStore.clear();
  }
}