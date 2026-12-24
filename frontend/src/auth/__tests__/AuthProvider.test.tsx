import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('../../api/auth/authApi', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/auth/refreshCoordinator', () => ({
  refreshAccessToken: vi.fn(),
}));

import {
  login as loginRequest,
  register as registerRequest,
  logout as logoutRequest,
} from '../../api/auth/authApi';
import { refreshAccessToken } from '../../api/auth/refreshCoordinator';
import { tokenStore, resetTokenStoreForTests } from '../../api/auth/tokenStore';
import { AuthProvider } from '../AuthProvider';
import { useAuth } from '../useAuth';
import type {
  AuthResponse,
  CustomerSummary,
  NormalizedApiError,
} from '../../api/types';

const loginMock = vi.mocked(loginRequest);
const registerMock = vi.mocked(registerRequest);
const logoutMock = vi.mocked(logoutRequest);
const refreshAccessTokenMock = vi.mocked(refreshAccessToken);

function makeCustomer(overrides: Partial<CustomerSummary> = {}): CustomerSummary {
  return {
    id: 1,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'Customer',
    ...overrides,
  };
}

function makeAuthResponse(
  token: string,
  customer: CustomerSummary = makeCustomer(),
): AuthResponse {
  return {
    accessToken: token,
    tokenType: 'Bearer',
    expiresInSeconds: 900,
    customer,
  };
}

function makeNormalizedError(
  overrides: Partial<NormalizedApiError> = {},
): NormalizedApiError {
  return {
    kind: 'unauthorized',
    status: 401,
    detail: 'Invalid credentials.',
    isRetryable: false,
    ...overrides,
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

function renderAuth() {
  return renderHook(() => useAuth(), { wrapper });
}

/** A promise whose settlement is controlled by the test. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  resetTokenStoreForTests();
  loginMock.mockReset();
  registerMock.mockReset();
  logoutMock.mockReset();
  refreshAccessTokenMock.mockReset();
});

describe('AuthProvider', () => {
  it('starts unauthenticated', () => {
    const { result } = renderAuth();

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it('does not expose a raw refresh function', () => {
    const { result } = renderAuth();

    expect('refresh' in result.current).toBe(false);
  });

  it('stores the user after a successful login', async () => {
    const customer = makeCustomer();
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('login-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });

    const { result } = renderAuth();

    await act(async () => {
      await result.current.login({
        email: customer.email,
        password: 'password123',
      });
    });

    expect(result.current.user).toEqual(customer);
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(tokenStore.get()?.token).toBe('login-token');
  });

  it('leaves the user unauthenticated when login fails', async () => {
    const error = makeNormalizedError();
    loginMock.mockRejectedValue(error);

    const { result } = renderAuth();

    await act(async () => {
      await expect(
        result.current.login({ email: 'ada@example.com', password: 'wrong' }),
      ).rejects.toBe(error);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps isLoading true until every overlapping operation finishes', async () => {
    const loginPending = deferred<AuthResponse>();
    const refreshPending = deferred<AuthResponse>();
    loginMock.mockReturnValue(loginPending.promise);
    refreshAccessTokenMock.mockReturnValue(refreshPending.promise);

    const { result } = renderAuth();

    let loginPromise!: Promise<AuthResponse>;
    let refreshPromise!: Promise<AuthResponse>;
    act(() => {
      loginPromise = result.current.login({
        email: 'ada@example.com',
        password: 'password123',
      });
      refreshPromise = result.current.refreshSession();
    });

    expect(result.current.isLoading).toBe(true);

    // The login finishes first while the refresh is still pending. Loading must
    // stay true because one operation is still in flight.
    await act(async () => {
      loginPending.resolve(makeAuthResponse('login-token'));
      await loginPromise;
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      refreshPending.resolve(makeAuthResponse('refresh-token'));
      await refreshPromise;
    });
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps isLoading true when an overlapping operation rejects while another is pending', async () => {
    const loginPending = deferred<AuthResponse>();
    const refreshPending = deferred<AuthResponse>();
    loginMock.mockReturnValue(loginPending.promise);
    refreshAccessTokenMock.mockReturnValue(refreshPending.promise);
    const error = makeNormalizedError();

    const { result } = renderAuth();

    let loginPromise!: Promise<AuthResponse>;
    let refreshPromise!: Promise<AuthResponse>;
    act(() => {
      loginPromise = result.current.login({
        email: 'ada@example.com',
        password: 'wrong',
      });
      refreshPromise = result.current.refreshSession();
    });
    expect(result.current.isLoading).toBe(true);

    // The rejected operation must decrement the count without ending the
    // loading state for the operation that is still running.
    await act(async () => {
      loginPending.reject(error);
      await expect(loginPromise).rejects.toBe(error);
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      refreshPending.resolve(makeAuthResponse('refresh-token'));
      await refreshPromise;
    });
    expect(result.current.isLoading).toBe(false);
  });

  it('counts overlapping operations of the same kind', async () => {
    const first = deferred<AuthResponse>();
    const second = deferred<AuthResponse>();
    loginMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderAuth();

    let firstPromise!: Promise<AuthResponse>;
    let secondPromise!: Promise<AuthResponse>;
    act(() => {
      firstPromise = result.current.login({
        email: 'first@example.com',
        password: 'password123',
      });
      secondPromise = result.current.login({
        email: 'second@example.com',
        password: 'password123',
      });
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      first.resolve(makeAuthResponse('first-token'));
      await firstPromise;
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      second.resolve(makeAuthResponse('second-token'));
      await secondPromise;
    });
    expect(result.current.isLoading).toBe(false);
  });

  it('stores the user after a successful registration', async () => {
    const customer = makeCustomer({ id: 7, email: 'new@example.com' });
    registerMock.mockImplementation(async () => {
      const response = makeAuthResponse('register-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });

    const { result } = renderAuth();

    await act(async () => {
      await result.current.register({
        email: customer.email,
        firstName: customer.firstName,
        lastName: customer.lastName,
        password: 'a-long-password',
      });
    });

    expect(result.current.user).toEqual(customer);
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });

  it('clears the user after a successful logout', async () => {
    const customer = makeCustomer();
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('login-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: true };
    });

    const { result } = renderAuth();

    await act(async () => {
      await result.current.login({
        email: customer.email,
        password: 'password123',
      });
    });
    expect(result.current.isAuthenticated).toBe(true);

    await act(async () => {
      const outcome = await result.current.logout();
      expect(outcome).toEqual({ backendSucceeded: true });
    });

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it('clears the user even when the backend logout fails', async () => {
    const customer = makeCustomer();
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('login-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });
    // Mirrors the real authApi.logout: the token is cleared in a finally block
    // even though the backend revocation did not succeed.
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: false };
    });

    const { result } = renderAuth();

    await act(async () => {
      await result.current.login({
        email: customer.email,
        password: 'password123',
      });
    });

    await act(async () => {
      const outcome = await result.current.logout();
      expect(outcome).toEqual({ backendSucceeded: false });
    });

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('clears the user when the token store is cleared externally', async () => {
    const customer = makeCustomer();
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('login-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });

    const { result } = renderAuth();

    await act(async () => {
      await result.current.login({
        email: customer.email,
        password: 'password123',
      });
    });
    expect(result.current.user).toEqual(customer);

    act(() => {
      tokenStore.clear();
    });

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('restores a session from a customer summary', () => {
    const customer = makeCustomer({ role: 'Admin', email: 'admin@example.com' });
    tokenStore.set('restored-token');

    const { result } = renderAuth();

    act(() => {
      result.current.restoreSession(customer);
    });

    expect(result.current.user).toEqual(customer);
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('clears the restored session when restoreSession receives null', () => {
    const customer = makeCustomer();
    tokenStore.set('restored-token');

    const { result } = renderAuth();

    act(() => {
      result.current.restoreSession(customer);
    });
    expect(result.current.user).toEqual(customer);

    act(() => {
      result.current.restoreSession(null);
    });

    expect(result.current.user).toBeNull();
  });

  it('delegates refreshSession to the single-flight coordinator', async () => {
    const pending = deferred<AuthResponse>();
    refreshAccessTokenMock.mockReturnValue(pending.promise);

    const { result } = renderAuth();

    let refreshPromise!: Promise<AuthResponse>;
    act(() => {
      refreshPromise = result.current.refreshSession();
    });

    expect(refreshAccessTokenMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(makeAuthResponse('refreshed-token'));
      await refreshPromise;
    });
  });

  it('updates the user after a normal successful refresh', async () => {
    const customer = makeCustomer({ email: 'refreshed@example.com' });
    refreshAccessTokenMock.mockImplementation(async () => {
      const response = makeAuthResponse('refreshed-token', customer);
      // Mimic the real refresh(): the new token is stored in memory.
      tokenStore.set(response.accessToken);
      return response;
    });

    const { result } = renderAuth();

    await act(async () => {
      await result.current.refreshSession();
    });

    expect(result.current.user).toEqual(customer);
    expect(result.current.isAuthenticated).toBe(true);
    expect(tokenStore.get()?.token).toBe('refreshed-token');
  });

  it('does not let a stale refresh overwrite a newer login', async () => {
    const pending = deferred<AuthResponse>();
    refreshAccessTokenMock.mockReturnValue(pending.promise);

    const oldCustomer = makeCustomer({ id: 1, email: 'old@example.com' });
    const newCustomer = makeCustomer({ id: 2, email: 'new@example.com' });
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('login-token', newCustomer);
      tokenStore.set(response.accessToken);
      return response;
    });

    const { result } = renderAuth();

    let refreshPromise!: Promise<AuthResponse>;
    act(() => {
      refreshPromise = result.current.refreshSession();
    });

    // A newer login lands while the refresh request is still in flight.
    await act(async () => {
      await result.current.login({
        email: newCustomer.email,
        password: 'password123',
      });
    });
    expect(result.current.user).toEqual(newCustomer);

    await act(async () => {
      pending.resolve(makeAuthResponse('refresh-token', oldCustomer));
      await refreshPromise;
    });

    expect(result.current.user).toEqual(newCustomer);
    expect(tokenStore.get()?.token).toBe('login-token');
  });

  it('does not restore the user after logout while refresh is in flight', async () => {
    const pending = deferred<AuthResponse>();
    refreshAccessTokenMock.mockReturnValue(pending.promise);

    const customer = makeCustomer();
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('login-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: true };
    });

    const { result } = renderAuth();

    let refreshPromise!: Promise<AuthResponse>;
    act(() => {
      refreshPromise = result.current.refreshSession();
    });

    await act(async () => {
      await result.current.login({
        email: customer.email,
        password: 'password123',
      });
    });
    expect(result.current.user).toEqual(customer);

    await act(async () => {
      await result.current.logout();
    });
    expect(result.current.user).toBeNull();

    await act(async () => {
      pending.resolve(makeAuthResponse('late-refresh-token', customer));
      await refreshPromise;
    });

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(tokenStore.get()).toBeNull();
  });
});

describe('useAuth', () => {
  it('throws when used outside an AuthProvider', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    expect(() => renderHook(() => useAuth())).toThrow(
      /useAuth must be used within an AuthProvider/,
    );

    consoleError.mockRestore();
  });
});
