import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import axios, { AxiosHeaders, type AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { apiClient, setRequestHeaders, normalizeResponseError } from '../client';
import { tokenStore, resetTokenStoreForTests, setAccessToken, clearAccessToken } from '../auth/tokenStore';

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

describe('apiClient', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the configured base URL', () => {
    expect(apiClient.defaults.baseURL).toBe('/api/v1');
  });

  it('uses the default timeout', () => {
    expect(apiClient.defaults.timeout).toBe(10_000);
  });

  it('enables withCredentials', () => {
    expect(apiClient.defaults.withCredentials).toBe(true);
  });

  it('sets Accept: application/json by default', () => {
    const headers = AxiosHeaders.from(apiClient.defaults.headers);
    expect(headers.get('Accept')).toBe('application/json');
  });

  it('attaches Bearer token when one is available', () => {
    setAccessToken('test-access-token');

    const requestHeaders = new AxiosHeaders();
    const config = setRequestHeaders({
      headers: requestHeaders,
      url: '/test',
      method: 'get',
    } as InternalAxiosRequestConfig);

    expect(config.headers.get('Authorization')).toBe('Bearer test-access-token');
  });

  it('omits Authorization header when no token exists', () => {
    clearAccessToken();

    const requestHeaders = new AxiosHeaders();
    const config = setRequestHeaders({
      headers: requestHeaders,
      url: '/test',
      method: 'get',
    } as InternalAxiosRequestConfig);

    expect(config.headers.get('Authorization')).toBeUndefined();
  });

  it('normalizes Axios 401 errors through the response interceptor', async () => {
    const axiosError = makeAxiosError(
      'Unauthorized',
      'ERR_BAD_REQUEST',
      makeResponse(401, { title: 'Unauthorized', status: 401, detail: 'Invalid token.' })
    );

    const rejection = normalizeResponseError(axiosError);

    await expect(rejection).rejects.toMatchObject({
      kind: 'unauthorized',
      status: 401,
      detail: 'Invalid token.',
      isRetryable: false,
    });
  });

  it('normalizes network errors', async () => {
    const axiosError = makeAxiosError('Network Error', 'ERR_NETWORK');

    const rejection = normalizeResponseError(axiosError);

    await expect(rejection).rejects.toMatchObject({
      kind: 'network',
      detail: 'Network Error',
      isRetryable: true,
    });
  });

  it('does not use localStorage, sessionStorage, or IndexedDB for token access', () => {
    const lsGet = vi.spyOn(Storage.prototype, 'getItem');
    const ssGet = vi.spyOn(Storage.prototype, 'getItem');
    const lsSet = vi.spyOn(Storage.prototype, 'setItem');
    const ssSet = vi.spyOn(Storage.prototype, 'setItem');
    const lsRemove = vi.spyOn(Storage.prototype, 'removeItem');
    const ssRemove = vi.spyOn(Storage.prototype, 'removeItem');

    setAccessToken('token');
    clearAccessToken();

    expect(lsGet).not.toHaveBeenCalled();
    expect(ssGet).not.toHaveBeenCalled();
    expect(lsSet).not.toHaveBeenCalled();
    expect(ssSet).not.toHaveBeenCalled();
    expect(lsRemove).not.toHaveBeenCalled();
    expect(ssRemove).not.toHaveBeenCalled();
  });

  it('request interceptor includes token version metadata', () => {
    setAccessToken('token-with-version');
    const version = tokenStore.get()?.version;

    const requestHeaders = new AxiosHeaders();
    const config = setRequestHeaders({
      headers: requestHeaders,
      url: '/test',
      method: 'get',
    } as InternalAxiosRequestConfig);

    expect(config.tokenVersion).toBe(version);
  });

  it('clears Authorization and stale tokenVersion when no token is available', () => {
    const config = setRequestHeaders({
      headers: new AxiosHeaders({ Authorization: 'Bearer stale-token' }),
      url: '/test',
      method: 'get',
      tokenVersion: 7,
    } as InternalAxiosRequestConfig & { tokenVersion?: number });

    expect(config.headers.get('Authorization')).toBeUndefined();
    expect(config.tokenVersion).toBeUndefined();
  });
});