import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import axios, { AxiosHeaders, type AxiosError, type AxiosResponse } from 'axios';
import { apiClient } from '../client';
import { register, login, refresh, logout, refreshClient } from '../auth/authApi';
import { resetTokenStoreForTests, setAccessToken, clearAccessToken, tokenStore } from '../auth/tokenStore';
import { resetRefreshForTests } from '../auth/refreshCoordinator';
import type { RegisterRequest, LoginRequest, AuthResponse, ApiProblemDetails } from '../types';

function makeResponse<T>(status: number, data: T): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders(), url: '' },
  };
}

function makeAxiosError<T = unknown>(
  message: string,
  code: string,
  response?: AxiosResponse<T>
): AxiosError<T> {
  return new axios.AxiosError(message, code, undefined, undefined, response);
}

function makeAuthResponse(token: string): AuthResponse {
  return {
    accessToken: token,
    tokenType: 'Bearer',
    expiresInSeconds: 900,
    customer: { id: 1, email: 'test@example.com', firstName: 'Test', lastName: 'User', role: 'Customer' },
  };
}

describe('authApi', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
    resetRefreshForTests();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('register', () => {
    it('stores access token on successful registration', async () => {
      const response = makeAuthResponse('new-access-token');

      vi.spyOn(apiClient, 'post').mockResolvedValue(makeResponse(201, response));

      const request: RegisterRequest = {
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        password: 'password123',
      };

      const result = await register(request);

      expect(result.accessToken).toBe('new-access-token');
      expect(tokenStore.get()?.token).toBe('new-access-token');
      expect(tokenStore.get()?.version).toBe(1);
    });

    it('does not store token on registration failure', async () => {
      const problem: ApiProblemDetails = {
        title: 'Conflict',
        status: 409,
        detail: 'Email already exists.',
      };

      vi.spyOn(apiClient, 'post').mockRejectedValue(makeAxiosError('Conflict', 'ERR_BAD_REQUEST', makeResponse(409, problem)));

      const request: RegisterRequest = {
        email: 'existing@example.com',
        firstName: 'Test',
        lastName: 'User',
        password: 'password123',
      };

      await expect(register(request)).rejects.toMatchObject({ kind: 'conflict' });
      expect(tokenStore.get()).toBeNull();
    });
  });

  describe('login', () => {
    it('stores access token on successful login', async () => {
      const response = makeAuthResponse('login-access-token');

      vi.spyOn(apiClient, 'post').mockResolvedValue(makeResponse(200, response));

      const request: LoginRequest = {
        email: 'test@example.com',
        password: 'password123',
      };

      const result = await login(request);

      expect(result.accessToken).toBe('login-access-token');
      expect(tokenStore.get()?.token).toBe('login-access-token');
      expect(tokenStore.get()?.version).toBe(1);
    });

    it('does not store token on login failure', async () => {
      const problem: ApiProblemDetails = {
        title: 'Unauthorized',
        status: 401,
        detail: 'Invalid credentials.',
      };

      vi.spyOn(apiClient, 'post').mockRejectedValue(makeAxiosError('Unauthorized', 'ERR_BAD_REQUEST', makeResponse(401, problem)));

      const request: LoginRequest = {
        email: 'test@example.com',
        password: 'wrongpassword',
      };

      await expect(login(request)).rejects.toMatchObject({ kind: 'unauthorized' });
      expect(tokenStore.get()).toBeNull();
    });
  });

  describe('refresh', () => {
    it('uses withCredentials from defaults and CSRF header', async () => {
      const response = makeAuthResponse('refreshed-access-token');

      const postSpy = vi.spyOn(refreshClient, 'post').mockResolvedValue(makeResponse(200, response));

      setAccessToken('old-token');

      await refresh();

      expect(postSpy).toHaveBeenCalledWith(
        '/auth/refresh',
        null,
        expect.objectContaining({
          headers: expect.objectContaining({ 'X-CSRF-Protection': '1' }),
        })
      );
      expect(refreshClient.defaults.withCredentials).toBe(true);
    });

    it('stores newly returned access token', async () => {
      const response = makeAuthResponse('refreshed-access-token');

      vi.spyOn(refreshClient, 'post').mockResolvedValue(makeResponse(200, response));

      setAccessToken('old-token');
      const generationBefore = tokenStore.getAuthGeneration();
      await refresh();

      expect(tokenStore.get()?.token).toBe('refreshed-access-token');
      expect(tokenStore.get()?.version).toBe(2);
      expect(tokenStore.getAuthGeneration()).toBe(generationBefore + 1);
    });

    it('does not overwrite a newer token stored while refresh is in flight', async () => {
      let resolveRefresh!: (value: AxiosResponse<AuthResponse>) => void;
      const pending = new Promise<AxiosResponse<AuthResponse>>((resolve) => {
        resolveRefresh = resolve;
      });
      vi.spyOn(refreshClient, 'post').mockReturnValue(pending);
      vi.spyOn(apiClient, 'post').mockResolvedValue(
        makeResponse(200, makeAuthResponse('login-token')),
      );

      // Advance the store to version 5.
      for (let i = 0; i < 5; i += 1) {
        setAccessToken(`token-${i + 1}`);
      }
      expect(tokenStore.get()?.version).toBe(5);

      const refreshPromise = refresh();

      // Simulate a successful login storing a newer token (version 6).
      await login({ email: 'test@example.com', password: 'password123' });
      expect(tokenStore.get()?.version).toBe(6);
      const generationAfterLogin = tokenStore.getAuthGeneration();

      resolveRefresh(makeResponse(200, makeAuthResponse('older-refresh-token')));

      const result = await refreshPromise;

      expect(result.accessToken).toBe('older-refresh-token');
      expect(tokenStore.get()?.token).toBe('login-token');
      expect(tokenStore.get()?.version).toBe(6);
      expect(tokenStore.getAuthGeneration()).toBe(generationAfterLogin);
    });

    it('does not restore a token after logout when refresh started with an empty store', async () => {
      let resolveRefresh!: (value: AxiosResponse<AuthResponse>) => void;
      const pending = new Promise<AxiosResponse<AuthResponse>>((resolve) => {
        resolveRefresh = resolve;
      });
      vi.spyOn(refreshClient, 'post').mockReturnValue(pending);
      vi.spyOn(apiClient, 'post').mockResolvedValue(makeResponse(204, undefined));

      expect(tokenStore.get()).toBeNull();
      const generationBefore = tokenStore.getAuthGeneration();

      const refreshPromise = refresh();

      await logout();
      expect(tokenStore.get()).toBeNull();
      expect(tokenStore.getAuthGeneration()).toBe(generationBefore + 1);

      resolveRefresh(makeResponse(200, makeAuthResponse('late-refresh-token')));

      const result = await refreshPromise;

      expect(result.accessToken).toBe('late-refresh-token');
      expect(tokenStore.get()).toBeNull();
      expect(tokenStore.getAuthGeneration()).toBe(generationBefore + 1);
    });

    it('does not restore a token after logout while refresh is in flight', async () => {
      let resolveRefresh!: (value: AxiosResponse<AuthResponse>) => void;
      const pending = new Promise<AxiosResponse<AuthResponse>>((resolve) => {
        resolveRefresh = resolve;
      });
      vi.spyOn(refreshClient, 'post').mockReturnValue(pending);
      vi.spyOn(apiClient, 'post').mockResolvedValue(makeResponse(204, undefined));

      setAccessToken('token-before-refresh');
      expect(tokenStore.get()?.version).toBe(1);

      const refreshPromise = refresh();

      await logout();
      expect(tokenStore.get()).toBeNull();
      const generationAfterLogout = tokenStore.getAuthGeneration();

      resolveRefresh(makeResponse(200, makeAuthResponse('refreshed-token')));

      const result = await refreshPromise;

      expect(result.accessToken).toBe('refreshed-token');
      expect(tokenStore.get()).toBeNull();
      expect(tokenStore.getAuthGeneration()).toBe(generationAfterLogout);
    });

    it('rejects with normalized error on refresh failure', async () => {
      const problem: ApiProblemDetails = {
        title: 'Unauthorized',
        status: 401,
        detail: 'Refresh token expired.',
      };

      vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('Unauthorized', 'ERR_BAD_REQUEST', makeResponse(401, problem)));

      setAccessToken('old-token');

      await expect(refresh()).rejects.toMatchObject({ kind: 'unauthorized' });
    });
  });

  describe('logout', () => {
    it('clears token and returns backendSucceeded: true on success', async () => {
      vi.spyOn(apiClient, 'post').mockResolvedValue(makeResponse(204, undefined));

      setAccessToken('token-to-clear');

      const result = await logout();

      expect(result).toEqual({ backendSucceeded: true });
      expect(tokenStore.get()).toBeNull();
    });

    it('clears token and returns backendSucceeded: false on failure', async () => {
      const problem: ApiProblemDetails = {
        title: 'Forbidden',
        status: 403,
        detail: 'CSRF validation failed.',
      };

      vi.spyOn(apiClient, 'post').mockRejectedValue(makeAxiosError('Forbidden', 'ERR_BAD_REQUEST', makeResponse(403, problem)));

      setAccessToken('token-to-clear');

      const result = await logout();

      expect(result).toEqual({ backendSucceeded: false });
      expect(tokenStore.get()).toBeNull();
    });

    it('uses CSRF header on logout request', async () => {
      const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue(makeResponse(204, undefined));

      setAccessToken('token');

      await logout();

      expect(postSpy).toHaveBeenCalledWith(
        '/auth/logout',
        null,
        expect.objectContaining({
          headers: expect.objectContaining({ 'X-CSRF-Protection': '1' }),
        })
      );
    });
  });

  describe('no HttpOnly cookie access', () => {
    it('never reads document.cookie', () => {
      const cookieSpy = vi.spyOn(document, 'cookie', 'get');

      setAccessToken('test');
      clearAccessToken();

      expect(cookieSpy).not.toHaveBeenCalled();
    });

    it('never writes document.cookie', () => {
      const cookieSpy = vi.spyOn(document, 'cookie', 'set');

      setAccessToken('test');
      clearAccessToken();

      expect(cookieSpy).not.toHaveBeenCalled();
    });
  });
});