import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../auth/refreshCoordinator', () => ({
  refreshAccessToken: vi.fn(),
}));

import { refreshAccessToken } from '../auth/refreshCoordinator';
import { attemptStartupRefresh } from '../auth/startupRefresh';
import {
  resetTokenStoreForTests,
  setAccessToken,
  clearAccessToken,
  tokenStore,
} from '../auth/tokenStore';
import type { AuthResponse, CustomerSummary } from '../types';

const refreshMock = vi.mocked(refreshAccessToken);

const defaultCustomer: CustomerSummary = {
  id: 1,
  email: 'test@example.com',
  firstName: 'Test',
  lastName: 'User',
  role: 'Customer',
};

function makeAuthResponse(
  token: string,
  customer: CustomerSummary = defaultCustomer,
): AuthResponse {
  return {
    accessToken: token,
    tokenType: 'Bearer',
    expiresInSeconds: 900,
    customer,
  };
}

describe('attemptStartupRefresh', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
    refreshMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the authenticated customer when the refresh stores a token', async () => {
    refreshMock.mockImplementation(async () => {
      setAccessToken('startup-token');
      return makeAuthResponse('startup-token');
    });

    await expect(attemptStartupRefresh()).resolves.toEqual({
      state: 'authenticated',
      user: defaultCustomer,
    });

    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(tokenStore.get()?.token).toBe('startup-token');
  });

  it('returns the Admin role from the refresh response', async () => {
    const admin: CustomerSummary = {
      ...defaultCustomer,
      email: 'admin@example.com',
      role: 'Admin',
    };

    refreshMock.mockImplementation(async () => {
      setAccessToken('admin-token');
      return makeAuthResponse('admin-token', admin);
    });

    await expect(attemptStartupRefresh()).resolves.toEqual({
      state: 'authenticated',
      user: admin,
    });
  });

  it('returns unauthenticated when a successful refresh leaves no token', async () => {
    refreshMock.mockResolvedValue(makeAuthResponse('not-stored'));

    await expect(attemptStartupRefresh()).resolves.toEqual({
      state: 'unauthenticated',
    });

    expect(tokenStore.get()).toBeNull();
  });

  it('returns unauthenticated when refresh fails without exposing the error', async () => {
    refreshMock.mockRejectedValue(new Error('refresh failed with secret-token'));

    const result = await attemptStartupRefresh();

    expect(result).toEqual({ state: 'unauthenticated' });
    expect(JSON.stringify(result)).not.toContain('secret-token');
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('does not use browser storage or cookies', async () => {
    const storageGet = vi.spyOn(Storage.prototype, 'getItem');
    const storageSet = vi.spyOn(Storage.prototype, 'setItem');
    const storageRemove = vi.spyOn(Storage.prototype, 'removeItem');
    const cookieGet = vi.spyOn(document, 'cookie', 'get');
    const cookieSet = vi.spyOn(document, 'cookie', 'set');
    const idbOpen =
      typeof indexedDB !== 'undefined' ? vi.spyOn(indexedDB, 'open') : null;

    refreshMock.mockImplementation(async () => {
      setAccessToken('storage-safe-token');
      return makeAuthResponse('storage-safe-token');
    });

    await attemptStartupRefresh();

    expect(storageGet).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).not.toHaveBeenCalled();
    expect(cookieGet).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
    if (idbOpen) {
      expect(idbOpen).not.toHaveBeenCalled();
    }
  });

  it('uses the existing refresh coordinator exactly once', async () => {
    refreshMock.mockImplementation(async () => {
      setAccessToken('coordinated-token');
      return makeAuthResponse('coordinated-token');
    });

    await attemptStartupRefresh();

    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('attempts once per call and reflects the store on repeated calls', async () => {
    refreshMock
      .mockImplementationOnce(async () => {
        setAccessToken('first-token');
        return makeAuthResponse('first-token');
      })
      .mockImplementationOnce(async () => {
        clearAccessToken();
        return makeAuthResponse('second-token');
      });

    await expect(attemptStartupRefresh()).resolves.toEqual({
      state: 'authenticated',
      user: defaultCustomer,
    });
    await expect(attemptStartupRefresh()).resolves.toEqual({
      state: 'unauthenticated',
    });

    expect(refreshMock).toHaveBeenCalledTimes(2);
  });

  it('does not expose the access token in the result', async () => {
    refreshMock.mockImplementation(async () => {
      setAccessToken('super-secret-token');
      return makeAuthResponse('super-secret-token');
    });

    const result = await attemptStartupRefresh();

    expect(result).toEqual({
      state: 'authenticated',
      user: defaultCustomer,
    });
    expect(Object.keys(result).sort()).toEqual(['state', 'user']);
    expect(JSON.stringify(result)).not.toContain('super-secret-token');
  });
});
