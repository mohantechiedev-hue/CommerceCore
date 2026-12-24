import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { apiClient } from '../client';
import { refreshClient } from '../auth/authApi';
import { resetRefreshForTests } from '../auth/refreshCoordinator';
import { resetTokenStoreForTests, setAccessToken, tokenStore } from '../auth/tokenStore';
import type { ApiProblemDetails, AuthResponse } from '../types';

function makeResponse<T>(
  status: number,
  data: T,
  config: InternalAxiosRequestConfig,
): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config,
  };
}

function makeProblem(status: number, detail: string): ApiProblemDetails {
  return {
    title: status === 401 ? 'Unauthorized' : 'Request failed',
    status,
    detail,
  };
}

function makeHttpError(
  config: InternalAxiosRequestConfig,
  status: number,
  detail: string,
): AxiosError {
  const response = makeResponse(status, makeProblem(status, detail), config);
  return new axios.AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_REQUEST',
    config,
    undefined,
    response,
  );
}

function makeNetworkError(config: InternalAxiosRequestConfig): AxiosError {
  return new axios.AxiosError('Network Error', 'ERR_NETWORK', config);
}

function makeTimeoutError(config: InternalAxiosRequestConfig): AxiosError {
  return new axios.AxiosError('timeout of 10000ms exceeded', 'ECONNABORTED', config);
}

function makeAuthResponse(token: string): AuthResponse {
  return {
    accessToken: token,
    tokenType: 'Bearer',
    expiresInSeconds: 900,
    customer: {
      id: 1,
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      role: 'Customer',
    },
  };
}

function makeRefreshResponse(token: string): AxiosResponse<AuthResponse> {
  return {
    status: 200,
    statusText: 'OK',
    data: makeAuthResponse(token),
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
  };
}

function makeRefreshError(): AxiosError {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  return makeHttpError(config, 401, 'Refresh token expired.');
}

const originalAdapter = apiClient.defaults.adapter;

function setAdapter(adapter: AxiosAdapter): void {
  apiClient.defaults.adapter = adapter;
}

describe('apiClient 401 recovery', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
    resetRefreshForTests();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it('triggers exactly one refresh and retries the original request', async () => {
    const seen: string[] = [];
    setAdapter(async (config) => {
      const authorization = String(config.headers.get('Authorization'));
      seen.push(authorization);
      if (authorization === 'Bearer old-token') {
        throw makeHttpError(config, 401, 'Access token expired.');
      }
      return makeResponse(200, { ok: true }, config);
    });

    const refreshSpy = vi
      .spyOn(refreshClient, 'post')
      .mockResolvedValue(makeRefreshResponse('new-token'));

    setAccessToken('old-token');

    const response = await apiClient.get('/protected');

    expect(response.status).toBe(200);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('retries a stale 401 with the newer token without refreshing', async () => {
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const seen: string[] = [];
    setAdapter(async (config) => {
      const authorization = String(config.headers.get('Authorization'));
      seen.push(authorization);
      if (authorization === 'Bearer old-token') {
        started();
        await gate;
        throw makeHttpError(config, 401, 'Access token expired.');
      }
      return makeResponse(200, { ok: true }, config);
    });

    const refreshSpy = vi.spyOn(refreshClient, 'post');
    setAccessToken('old-token');

    const request = apiClient.get('/protected');
    await startedPromise;

    // A newer token is established while the old request is still in flight.
    setAccessToken('newer-token');
    release();

    const response = await request;

    expect(response.status).toBe(200);
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(seen).toEqual(['Bearer old-token', 'Bearer newer-token']);
    expect(tokenStore.get()?.token).toBe('newer-token');
  });

  it('shares one refresh across concurrent 401 responses', async () => {
    let adapterCalls = 0;
    let allAdapterCalls!: () => void;
    const allAdapterCallsPromise = new Promise<void>((resolve) => {
      allAdapterCalls = resolve;
    });

    setAdapter(async (config) => {
      const authorization = String(config.headers.get('Authorization'));
      if (authorization === 'Bearer old-token') {
        adapterCalls += 1;
        if (adapterCalls === 3) {
          allAdapterCalls();
        }
        throw makeHttpError(config, 401, 'Access token expired.');
      }
      return makeResponse(200, { ok: true }, config);
    });

    let refreshStarted!: () => void;
    const refreshStartedPromise = new Promise<void>((resolve) => {
      refreshStarted = resolve;
    });
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });

    const refreshSpy = vi.spyOn(refreshClient, 'post').mockImplementation(async () => {
      refreshStarted();
      await refreshGate;
      return makeRefreshResponse('new-token');
    });

    setAccessToken('old-token');

    const requests = [
      apiClient.get('/one'),
      apiClient.get('/two'),
      apiClient.get('/three'),
    ];

    // Wait until all three original requests have received a 401.
    await allAdapterCallsPromise;
    await refreshStartedPromise;
    releaseRefresh();

    const responses = await Promise.all(requests);

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(tokenStore.get()?.token).toBe('new-token');
  });

  it('retries an original request at most once', async () => {
    const seen: string[] = [];
    setAdapter(async (config) => {
      seen.push(String(config.headers.get('Authorization')));
      throw makeHttpError(config, 401, 'Still unauthorized.');
    });

    const refreshSpy = vi
      .spyOn(refreshClient, 'post')
      .mockResolvedValue(makeRefreshResponse('new-token'));

    setAccessToken('old-token');

    await expect(apiClient.get('/protected')).rejects.toMatchObject({
      kind: 'unauthorized',
      status: 401,
    });

    expect(seen).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });

  it('normalizes a failed retry', async () => {
    setAdapter(async (config) => {
      const authorization = String(config.headers.get('Authorization'));
      if (authorization === 'Bearer old-token') {
        throw makeHttpError(config, 401, 'Access token expired.');
      }
      throw makeHttpError(config, 500, 'Server exploded.');
    });

    vi.spyOn(refreshClient, 'post').mockResolvedValue(makeRefreshResponse('new-token'));
    setAccessToken('old-token');

    await expect(apiClient.get('/protected')).rejects.toMatchObject({
      kind: 'server',
      status: 500,
      detail: 'Server exploded.',
    });
  });

  it('propagates a normalized refresh failure without retrying', async () => {
    let adapterCalls = 0;
    setAdapter(async (config) => {
      adapterCalls += 1;
      throw makeHttpError(config, 401, 'Access token expired.');
    });

    vi.spyOn(refreshClient, 'post').mockRejectedValue(makeRefreshError());
    setAccessToken('old-token');

    await expect(apiClient.get('/protected')).rejects.toMatchObject({
      kind: 'unauthorized',
      status: 401,
      detail: 'Refresh token expired.',
    });

    expect(adapterCalls).toBe(1);
    expect(tokenStore.get()).toBeNull();
  });

  it.each([
    {
      name: 'network error',
      makeError: (config: InternalAxiosRequestConfig) => makeNetworkError(config),
      kind: 'network',
    },
    {
      name: 'timeout',
      makeError: (config: InternalAxiosRequestConfig) => makeTimeoutError(config),
      kind: 'timeout',
    },
    {
      name: '403',
      makeError: (config: InternalAxiosRequestConfig) => makeHttpError(config, 403, 'Forbidden.'),
      kind: 'forbidden',
    },
    {
      name: '429',
      makeError: (config: InternalAxiosRequestConfig) => makeHttpError(config, 429, 'Slow down.'),
      kind: 'rateLimited',
    },
    {
      name: '500',
      makeError: (config: InternalAxiosRequestConfig) => makeHttpError(config, 500, 'Boom.'),
      kind: 'server',
    },
  ])('does not refresh on $name', async ({ makeError, kind }) => {
    setAdapter(async (config) => {
      throw makeError(config);
    });

    const refreshSpy = vi.spyOn(refreshClient, 'post');
    setAccessToken('old-token');

    await expect(apiClient.get('/protected')).rejects.toMatchObject({ kind });
    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('does not retry a 401 when no token exists', async () => {
    let adapterCalls = 0;
    setAdapter(async (config) => {
      adapterCalls += 1;
      throw makeHttpError(config, 401, 'Unauthorized.');
    });

    const refreshSpy = vi.spyOn(refreshClient, 'post');

    await expect(apiClient.get('/protected')).rejects.toMatchObject({
      kind: 'unauthorized',
    });

    expect(adapterCalls).toBe(1);
    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('a failed refresh does not clear a token established while it was in flight', async () => {
    let refreshStarted!: () => void;
    const refreshStartedPromise = new Promise<void>((resolve) => {
      refreshStarted = resolve;
    });
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });

    setAdapter(async (config) => {
      const authorization = String(config.headers.get('Authorization'));
      if (authorization === 'Bearer old-token') {
        throw makeHttpError(config, 401, 'Access token expired.');
      }
      return makeResponse(200, { ok: true }, config);
    });

    vi.spyOn(refreshClient, 'post').mockImplementation(async () => {
      refreshStarted();
      await refreshGate;
      throw makeRefreshError();
    });

    setAccessToken('old-token');
    const request = apiClient.get('/protected');

    await refreshStartedPromise;

    // A newer login/refresh establishes a token while the refresh is failing.
    setAccessToken('newer-token');
    releaseRefresh();

    await expect(request).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(tokenStore.get()?.token).toBe('newer-token');
  });

  it('preserves method, body and params on retry', async () => {
    const attempts: Array<{
      method?: string;
      data?: unknown;
      params?: unknown;
      authorization: string;
    }> = [];

    setAdapter(async (config) => {
      const authorization = String(config.headers.get('Authorization'));
      attempts.push({
        method: config.method,
        data: config.data,
        params: config.params,
        authorization,
      });
      if (authorization === 'Bearer old-token') {
        throw makeHttpError(config, 401, 'Access token expired.');
      }
      return makeResponse(200, { ok: true }, config);
    });

    vi.spyOn(refreshClient, 'post').mockResolvedValue(makeRefreshResponse('new-token'));
    setAccessToken('old-token');

    const response = await apiClient.post(
      '/protected',
      { name: 'widget' },
      { params: { page: 2 } },
    );

    expect(response.status).toBe(200);
    expect(attempts).toHaveLength(2);
    expect(attempts[0].method).toBe('post');
    expect(attempts[1].method).toBe('post');
    expect(attempts[0].params).toEqual({ page: 2 });
    expect(attempts[1].params).toEqual({ page: 2 });
    expect(attempts[0].data).toBe(attempts[1].data);
    expect(JSON.parse(String(attempts[0].data))).toEqual({ name: 'widget' });
  });

  it('does not recover a 401 from an auth endpoint', async () => {
    let adapterCalls = 0;
    setAdapter(async (config) => {
      adapterCalls += 1;
      throw makeHttpError(config, 401, 'Invalid credentials.');
    });

    const refreshSpy = vi.spyOn(refreshClient, 'post');
    setAccessToken('old-token');

    await expect(
      apiClient.post('/auth/login', { email: 'a@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({ kind: 'unauthorized' });

    expect(adapterCalls).toBe(1);
    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('does not attach the response interceptor to the refresh client', () => {
    expect(refreshClient).not.toBe(apiClient);
    expect(refreshClient.interceptors.response.handlers ?? []).toHaveLength(0);
  });
});
