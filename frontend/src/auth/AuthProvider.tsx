import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import {
  login as loginRequest,
  register as registerRequest,
  logout as logoutRequest,
} from '../api/auth/authApi';
import { refreshAccessToken } from '../api/auth/refreshCoordinator';
import { tokenStore } from '../api/auth/tokenStore';
import type {
  AuthResponse,
  CustomerSummary,
  LoginRequest,
  LogoutResult,
  RegisterRequest,
} from '../api/types';
import { AuthContext, type AuthContextValue } from './useAuth';

export interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Owns the frontend authentication state.
 *
 * The access token itself is never copied into React state: the in-memory
 * token store remains the single source of truth. This provider only caches the
 * customer summary and mirrors whether a token currently exists.
 *
 * A successful login, register, or refresh already writes the token to the
 * store through the API client. The provider listens to the store so that a
 * token disappearing (logout, failed refresh, external clear) also clears the
 * cached customer.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<CustomerSummary | null>(null);
  const [hasToken, setHasToken] = useState<boolean>(
    () => tokenStore.get() !== null,
  );

  // Count every in-flight authentication operation instead of tracking a
  // single boolean. isLoading stays true while at least one operation is
  // active, so an operation that finishes early cannot end the loading state
  // for another operation that is still running.
  const [activeOperations, setActiveOperations] = useState(0);
  const isLoading = activeOperations > 0;

  const beginOperation = useCallback(() => {
    setActiveOperations((count) => count + 1);
  }, []);

  const endOperation = useCallback(() => {
    // Clamp at zero so a defensive extra call can never make the count
    // negative and hide genuinely active operations.
    setActiveOperations((count) => (count > 0 ? count - 1 : 0));
  }, []);

  useEffect(() => {
    const unsubscribe = tokenStore.subscribe((value) => {
      setHasToken(value !== null);

      // If the authoritative store no longer has a token, there is no session
      // to describe, so drop the cached customer as well.
      if (value === null) {
        setUser(null);
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const login = useCallback(
    async (request: LoginRequest): Promise<AuthResponse> => {
      beginOperation();

      try {
        const response = await loginRequest(request);
        setUser(response.customer);
        return response;
      } finally {
        endOperation();
      }
    },
    [beginOperation, endOperation],
  );

  const register = useCallback(
    async (request: RegisterRequest): Promise<AuthResponse> => {
      beginOperation();

      try {
        const response = await registerRequest(request);
        setUser(response.customer);
        return response;
      } finally {
        endOperation();
      }
    },
    [beginOperation, endOperation],
  );

  const logout = useCallback(async (): Promise<LogoutResult> => {
    beginOperation();

    try {
      return await logoutRequest();
    } finally {
      // The API layer clears the token even when backend revocation fails.
      // Clearing the cached customer here guarantees the UI never stays
      // authenticated after the user asked to sign out.
      setUser(null);
      endOperation();
    }
  }, [beginOperation, endOperation]);

  const restoreSession = useCallback(
    (restored: CustomerSummary | null): void => {
      setUser(restored);
    },
    [],
  );

  const refreshSession = useCallback(async (): Promise<AuthResponse> => {
    beginOperation();

    try {
      // Capture the auth generation before the request. A successful refresh
      // stores exactly one token, so the generation must advance by exactly one.
      // Any other change means a concurrent login or logout happened while the
      // refresh was in flight.
      const generationAtStart = tokenStore.getAuthGeneration();

      const response = await refreshAccessToken();

      const token = tokenStore.get();
      const generationNow = tokenStore.getAuthGeneration();

      // Only adopt the response when the store currently holds exactly the token
      // this refresh produced. This rejects a stale response that lost a race to
      // a newer login, and it rejects any response after a logout (no token).
      const refreshStoredCurrentToken =
        generationNow === generationAtStart + 1 &&
        token !== null &&
        token.token === response.accessToken;

      if (refreshStoredCurrentToken) {
        setUser(response.customer);
      }

      return response;
    } finally {
      endOperation();
    }
  }, [beginOperation, endOperation]);

  const isAuthenticated = hasToken;

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated,
      isLoading,
      login,
      register,
      logout,
      restoreSession,
      refreshSession,
    }),
    [
      user,
      isAuthenticated,
      isLoading,
      login,
      register,
      logout,
      restoreSession,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
