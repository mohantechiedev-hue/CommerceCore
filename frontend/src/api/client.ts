import axios, {
  AxiosHeaders,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { getApiBaseUrl, getApiTimeoutMs, AUTH_PATHS } from './config';
import { isNormalizedApiError, normalizeError } from './errors';
import { tokenStore } from './auth/tokenStore';
import { refreshAccessToken } from './auth/refreshCoordinator';
import type { NormalizedApiError } from './types';

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** Version of the access token attached when this request was sent. */
    tokenVersion?: number;
    /** Set before any 401 recovery so an original request is retried at most once. */
    _authRetry?: boolean;
  }
}

/** Request configuration with the auth interceptor metadata fields. */
export type ApiRequestConfig = AxiosRequestConfig;

export function setRequestHeaders(config: InternalAxiosRequestConfig): InternalAxiosRequestConfig {
  const headers = AxiosHeaders.from(config.headers);
  headers.set('Accept', 'application/json');

  const token = tokenStore.get();
  if (token) {
    headers.set('Authorization', `Bearer ${token.token}`);
    config.tokenVersion = token.version;
  } else {
    headers.delete('Authorization');
    delete config.tokenVersion;
  }

  config.headers = headers;
  return config;
}

/** Centralized Axios instance for all frontend API requests. */
export const apiClient: AxiosInstance = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: getApiTimeoutMs(),
  withCredentials: true,
  headers: new AxiosHeaders({ Accept: 'application/json' }),
});

apiClient.interceptors.request.use(setRequestHeaders);

/** Avoid normalizing an error that is already a NormalizedApiError. */
function toNormalizedError(error: unknown): NormalizedApiError {
  if (isNormalizedApiError(error)) {
    return error;
  }
  return normalizeError(error);
}

/** Terminal error conversion used for non-recoverable responses. */
export function normalizeResponseError(error: unknown): Promise<never> {
  return Promise.reject(toNormalizedError(error));
}

/**
 * Auth endpoints must surface their own 401 instead of triggering token
 * recovery. The refresh endpoint uses a separate client, but it is included
 * here defensively so a refresh 401 can never recurse through this interceptor.
 */
function isNonRecoverableAuthRequest(url?: string): boolean {
  if (!url) {
    return false;
  }
  return (
    url.includes(AUTH_PATHS.login) ||
    url.includes(AUTH_PATHS.register) ||
    url.includes(AUTH_PATHS.logout) ||
    url.includes(AUTH_PATHS.refresh)
  );
}

/**
 * Response interceptor that recovers from a 401 by retrying the original
 * request once with the newest in-memory access token.
 *
 * - Stale 401 (a newer token already exists): retry immediately, no refresh.
 * - Genuine expiry (token version still matches): refresh once via the
 *   single-flight coordinator, then retry.
 * - Already retried, no token, or an auth endpoint: reject as unauthorized.
 */
export async function handleResponseError(error: unknown): Promise<AxiosResponse> {
  if (!axios.isAxiosError(error)) {
    return normalizeResponseError(error);
  }

  const status = error.response?.status;
  const config = error.config;

  if (status !== 401 || !config) {
    return normalizeResponseError(error);
  }

  // Never retry twice, and never recover auth endpoints.
  if (config._authRetry || isNonRecoverableAuthRequest(config.url)) {
    return normalizeResponseError(error);
  }

  // A request without token metadata never carried an access token.
  if (typeof config.tokenVersion !== 'number') {
    return normalizeResponseError(error);
  }

  const current = tokenStore.get();

  // No current token: do not retry with stale credentials or restore an old one.
  if (!current) {
    return normalizeResponseError(error);
  }

  // Mark before recovery so a repeated 401 can never loop.
  config._authRetry = true;

  // Stale 401: a newer token already exists. Retry with it; do not refresh.
  if (config.tokenVersion < current.version) {
    return apiClient.request(config);
  }

  // Genuine expiry: refresh once (single-flight), then retry with the new token.
  try {
    await refreshAccessToken();
  } catch (refreshError) {
    return normalizeResponseError(refreshError);
  }

  // If refresh left no token, do not retry with stale credentials.
  if (!tokenStore.get()) {
    return normalizeResponseError(error);
  }

  return apiClient.request(config);
}

apiClient.interceptors.response.use(
  (response) => response,
  handleResponseError,
);

export default apiClient;
