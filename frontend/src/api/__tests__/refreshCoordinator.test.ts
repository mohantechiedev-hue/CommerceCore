import { describe, it, expect, beforeEach, vi } from 'vitest';
import axios, { AxiosHeaders, type AxiosError, type AxiosResponse } from 'axios';
import { refreshAccessToken, resetRefreshForTests } from '../auth/refreshCoordinator';
import { refresh, refreshClient } from '../auth/authApi';
import { tokenStore, resetTokenStoreForTests, setAccessToken } from '../auth/tokenStore';
import type { AuthResponse, ApiProblemDetails } from '../types';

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

function makeProblemDetails(status: number, title: string, detail: string): ApiProblemDetails {
  return { title, status, detail };
}

describe('refreshCoordinator', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
    resetRefreshForTests();
  });

  it('sends exactly one backend request for concurrent callers', async () => {
    const response = makeAuthResponse('refreshed-token');
    const postSpy = vi.spyOn(refreshClient, 'post').mockResolvedValue(makeResponse(200, response));

    setAccessToken('old-token');

    const [result1, result2, result3] = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(result1.accessToken).toBe('refreshed-token');
    expect(result2.accessToken).toBe('refreshed-token');
    expect(result3.accessToken).toBe('refreshed-token');
    expect(tokenStore.get()?.token).toBe('refreshed-token');
  });

  it('all concurrent callers receive the same result', async () => {
    const response = makeAuthResponse('shared-token');
    vi.spyOn(refreshClient, 'post').mockResolvedValue(makeResponse(200, response));

    setAccessToken('old-token');

    const [r1, r2, r3] = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(r1).toEqual(r2);
    expect(r2).toEqual(r3);
  });

  it('shares a single failed refresh across concurrent callers and preserves the token', async () => {
    const postSpy = vi
      .spyOn(refreshClient, 'post')
      .mockRejectedValue(makeAxiosError('Network Error', 'ERR_NETWORK'));

    setAccessToken('old-token');

    const results = await Promise.all([
      refreshAccessToken().catch((error) => error),
      refreshAccessToken().catch((error) => error),
      refreshAccessToken().catch((error) => error),
    ]);

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(results[0]).toMatchObject({ kind: 'network' });
    expect(results[1]).toBe(results[0]);
    expect(results[2]).toBe(results[0]);
    expect(tokenStore.get()?.token).toBe('old-token');
  });

  it('HTTP 401 clears the access token', async () => {
    const problem = makeProblemDetails(401, 'Unauthorized', 'Refresh token expired.');

    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('Unauthorized', 'ERR_BAD_REQUEST', makeResponse(401, problem)));

    setAccessToken('old-token');

    const results = await Promise.all([
      refreshAccessToken().catch(e => e),
      refreshAccessToken().catch(e => e),
    ]);

    expect(results).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'unauthorized' }),
      expect.objectContaining({ kind: 'unauthorized' }),
    ]));
    expect(tokenStore.get()).toBeNull();
  });

  it('HTTP 403 preserves the access token', async () => {
    const problem = makeProblemDetails(403, 'Forbidden', 'CSRF validation failed.');

    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('Forbidden', 'ERR_BAD_REQUEST', makeResponse(403, problem)));

    setAccessToken('old-token');

    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'forbidden' });
    expect(tokenStore.get()?.token).toBe('old-token');
  });

  it('network failure preserves the access token', async () => {
    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('Network Error', 'ERR_NETWORK'));

    setAccessToken('old-token');

    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'network' });
    expect(tokenStore.get()?.token).toBe('old-token');
  });

  it('timeout preserves the access token', async () => {
    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('timeout of 10000ms exceeded', 'ECONNABORTED'));

    setAccessToken('old-token');

    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'timeout' });
    expect(tokenStore.get()?.token).toBe('old-token');
  });

  it('HTTP 429 preserves the access token', async () => {
    const problem = makeProblemDetails(429, 'Too Many Requests', 'Rate limit exceeded.');

    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('Too Many Requests', 'ERR_BAD_REQUEST', makeResponse(429, problem)));

    setAccessToken('old-token');

    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'rateLimited' });
    expect(tokenStore.get()?.token).toBe('old-token');
  });

  it('HTTP 500 preserves the access token', async () => {
    const problem = makeProblemDetails(500, 'Internal Server Error', 'An unexpected error occurred.');

    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeAxiosError('Internal Server Error', 'ERR_BAD_REQUEST', makeResponse(500, problem)));

    setAccessToken('old-token');

    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'server' });
    expect(tokenStore.get()?.token).toBe('old-token');
  });

  it('allows a later refresh to succeed after HTTP 401 failure', async () => {
    const problem = makeProblemDetails(401, 'Unauthorized', 'Refresh token expired.');

    vi.spyOn(refreshClient, 'post').mockRejectedValueOnce(makeAxiosError('Unauthorized', 'ERR_BAD_REQUEST', makeResponse(401, problem)));

    setAccessToken('old-token');
    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(tokenStore.get()).toBeNull();

    vi.spyOn(refreshClient, 'post').mockResolvedValueOnce(makeResponse(200, makeAuthResponse('new-token')));

    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('new-token');
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('allows a later refresh to succeed after HTTP 403 failure', async () => {
    const problem = makeProblemDetails(403, 'Forbidden', 'CSRF validation failed.');

    vi.spyOn(refreshClient, 'post').mockRejectedValueOnce(makeAxiosError('Forbidden', 'ERR_BAD_REQUEST', makeResponse(403, problem)));

    setAccessToken('old-token');
    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'forbidden' });
    expect(tokenStore.get()?.token).toBe('old-token');

    vi.spyOn(refreshClient, 'post').mockResolvedValueOnce(makeResponse(200, makeAuthResponse('new-token')));

    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('new-token');
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('allows a later refresh to succeed after network failure', async () => {
    vi.spyOn(refreshClient, 'post').mockRejectedValueOnce(makeAxiosError('Network Error', 'ERR_NETWORK'));

    setAccessToken('old-token');
    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'network' });
    expect(tokenStore.get()?.token).toBe('old-token');

    vi.spyOn(refreshClient, 'post').mockResolvedValueOnce(makeResponse(200, makeAuthResponse('new-token')));

    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('new-token');
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('allows a later refresh to succeed after timeout', async () => {
    vi.spyOn(refreshClient, 'post').mockRejectedValueOnce(makeAxiosError('timeout of 10000ms exceeded', 'ECONNABORTED'));

    setAccessToken('old-token');
    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'timeout' });
    expect(tokenStore.get()?.token).toBe('old-token');

    vi.spyOn(refreshClient, 'post').mockResolvedValueOnce(makeResponse(200, makeAuthResponse('new-token')));

    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('new-token');
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('allows a later refresh to succeed after HTTP 429', async () => {
    const problem = makeProblemDetails(429, 'Too Many Requests', 'Rate limit exceeded.');

    vi.spyOn(refreshClient, 'post').mockRejectedValueOnce(makeAxiosError('Too Many Requests', 'ERR_BAD_REQUEST', makeResponse(429, problem)));

    setAccessToken('old-token');
    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'rateLimited' });
    expect(tokenStore.get()?.token).toBe('old-token');

    vi.spyOn(refreshClient, 'post').mockResolvedValueOnce(makeResponse(200, makeAuthResponse('new-token')));

    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('new-token');
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('allows a later refresh to succeed after HTTP 500', async () => {
    const problem = makeProblemDetails(500, 'Internal Server Error', 'An unexpected error occurred.');

    vi.spyOn(refreshClient, 'post').mockRejectedValueOnce(makeAxiosError('Internal Server Error', 'ERR_BAD_REQUEST', makeResponse(500, problem)));

    setAccessToken('old-token');
    await expect(refreshAccessToken()).rejects.toMatchObject({ kind: 'server' });
    expect(tokenStore.get()?.token).toBe('old-token');

    vi.spyOn(refreshClient, 'post').mockResolvedValueOnce(makeResponse(200, makeAuthResponse('new-token')));

    const result = await refreshAccessToken();
    expect(result.accessToken).toBe('new-token');
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('refresh request includes X-CSRF-Protection: 1 and withCredentials from defaults', async () => {
    const response = makeAuthResponse('refreshed-token');
    const postSpy = vi.spyOn(refreshClient, 'post').mockResolvedValue(makeResponse(200, response));

    setAccessToken('old-token');
    await refreshAccessToken();

    expect(postSpy).toHaveBeenCalledWith(
      '/auth/refresh',
      null,
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-CSRF-Protection': '1' }),
      })
    );
    expect(refreshClient.defaults.withCredentials).toBe(true);
  });

  it('does not read or write document.cookie during a real refresh', async () => {
    const cookieGetSpy = vi.spyOn(document, 'cookie', 'get');
    const cookieSetSpy = vi.spyOn(document, 'cookie', 'set');

    vi.spyOn(refreshClient, 'post').mockResolvedValue(makeResponse(200, makeAuthResponse('cookie-safe-token')));

    await refresh();

    expect(cookieGetSpy).not.toHaveBeenCalled();
    expect(cookieSetSpy).not.toHaveBeenCalled();
    expect(tokenStore.get()?.token).toBe('cookie-safe-token');
  });
});
