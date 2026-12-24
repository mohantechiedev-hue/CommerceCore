import { createContext, useContext } from 'react';

import type {
  AuthResponse,
  CustomerSummary,
  LoginRequest,
  LogoutResult,
  RegisterRequest,
} from '../api/types';

/**
 * The public authentication surface.
 *
 * There are deliberately no raw state setters here. Application code can only
 * trigger the named actions, so authentication state cannot be changed by
 * accident from an arbitrary component.
 */
export interface AuthContextValue {
  /** The signed-in customer, or null when no session is active. */
  user: CustomerSummary | null;
  /** Always derived from the authoritative in-memory token store. */
  isAuthenticated: boolean;
  /** True while an authentication operation is running. */
  isLoading: boolean;
  /** Log in and store the returned access token in memory. */
  login: (request: LoginRequest) => Promise<AuthResponse>;
  /** Register a customer and store the returned access token in memory. */
  register: (request: RegisterRequest) => Promise<AuthResponse>;
  /** Revoke the session. Frontend state is cleared even if the backend fails. */
  logout: () => Promise<LogoutResult>;
  /**
   * Apply the customer restored by startup session restoration.
   * This is the only initialization action; it is not a generic setter.
   */
  restoreSession: (user: CustomerSummary | null) => void;
  /**
   * Refresh the access token through the single-flight coordinator.
   * It never calls the raw auth API refresh function directly.
   */
  refreshSession: () => Promise<AuthResponse>;
}

/**
 * Kept in this module (rather than in the provider file) so the provider file
 * exports only a React component. That keeps Fast Refresh reliable.
 */
export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);

/**
 * Read the authentication context. Throws a clear error when used outside an
 * AuthProvider, which is almost always a wiring mistake.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }

  return context;
}
