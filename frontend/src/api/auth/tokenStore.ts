import type { TokenAndVersion } from '../types';

/** In-memory access-token storage. Never persists authentication data. */
export interface AccessTokenStore {
  get(): TokenAndVersion | null;
  set(token: string): void;
  clear(): void;
  /**
   * Monotonic authentication generation. Incremented on every successful set
   * and on every clear, including clearing an already-empty store. Unlike the
   * token version, it also changes when the store becomes empty, so it can
   * detect a logout that races an in-flight refresh.
   */
  getAuthGeneration(): number;
  subscribe(listener: (value: TokenAndVersion | null) => void): () => void;
}

let current: TokenAndVersion | null = null;
let version = 0;
let authGeneration = 0;
const listeners = new Set<(value: TokenAndVersion | null) => void>();

function notify(): void {
  for (const listener of listeners) {
    listener(current);
  }
}

export const tokenStore: AccessTokenStore = {
  get: () => current,

  set: (token: string) => {
    if (!token) {
      return;
    }

    version += 1;
    authGeneration += 1;
    current = { token, version };
    notify();
  },

  clear: () => {
    // Increment even when already empty: a logout during an in-flight refresh
    // must be observable by the refresh completion guard.
    authGeneration += 1;

    if (current !== null) {
      current = null;
      notify();
    }
  },

  getAuthGeneration: () => authGeneration,

  subscribe: (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Test-only reset that preserves monotonic-version semantics during use. */
export function resetTokenStoreForTests(): void {
  current = null;
  version = 0;
  authGeneration = 0;
  listeners.clear();
}

export const getAccessToken = (): TokenAndVersion | null => tokenStore.get();
export const setAccessToken = (token: string): void => tokenStore.set(token);
export const clearAccessToken = (): void => tokenStore.clear();