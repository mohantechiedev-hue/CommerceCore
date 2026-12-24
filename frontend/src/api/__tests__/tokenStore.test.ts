import { describe, it, expect, beforeEach, vi } from 'vitest';
import { tokenStore, resetTokenStoreForTests, getAccessToken, setAccessToken, clearAccessToken } from '../auth/tokenStore';

describe('tokenStore', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
  });

  it('starts empty', () => {
    expect(tokenStore.get()).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('stores and reads a token', () => {
    setAccessToken('access-token-1');
    const result = tokenStore.get();

    expect(result).not.toBeNull();
    expect(result?.token).toBe('access-token-1');
    expect(result?.version).toBe(1);
  });

  it('increments version when token is replaced', () => {
    setAccessToken('first-token');
    setAccessToken('second-token');
    const result = tokenStore.get();

    expect(result).not.toBeNull();
    expect(result?.token).toBe('second-token');
    expect(result?.version).toBe(2);
  });

  it('clears the token but preserves version monotonicity', () => {
    setAccessToken('token-to-clear');
    clearAccessToken();

    expect(tokenStore.get()).toBeNull();
    expect(getAccessToken()).toBeNull();

    setAccessToken('new-token');
    const result = tokenStore.get();

    expect(result?.version).toBeGreaterThan(1);
  });

  it('increments authentication generation on set and every clear, including empty clears', () => {
    const initial = tokenStore.getAuthGeneration();

    // A failed/empty set must not count as a stored token.
    setAccessToken('');
    expect(tokenStore.getAuthGeneration()).toBe(initial);

    setAccessToken('first-token');
    expect(tokenStore.getAuthGeneration()).toBe(initial + 1);

    clearAccessToken();
    expect(tokenStore.getAuthGeneration()).toBe(initial + 2);

    // Clearing an already-empty store must still advance the generation.
    clearAccessToken();
    expect(tokenStore.getAuthGeneration()).toBe(initial + 3);

    setAccessToken('second-token');
    expect(tokenStore.getAuthGeneration()).toBe(initial + 4);
    expect(tokenStore.get()?.token).toBe('second-token');
  });

  it('clear on already empty store does nothing', () => {
    expect(tokenStore.get()).toBeNull();
    clearAccessToken();
    expect(tokenStore.get()).toBeNull();
  });

  it('does not use localStorage, sessionStorage, or IndexedDB', () => {
    const lsGet = vi.spyOn(Storage.prototype, 'getItem');
    const ssGet = vi.spyOn(Storage.prototype, 'getItem');
    const lsSet = vi.spyOn(Storage.prototype, 'setItem');
    const ssSet = vi.spyOn(Storage.prototype, 'setItem');
    const lsRemove = vi.spyOn(Storage.prototype, 'removeItem');
    const ssRemove = vi.spyOn(Storage.prototype, 'removeItem');

    setAccessToken('test');
    clearAccessToken();

    expect(lsGet).not.toHaveBeenCalled();
    expect(ssGet).not.toHaveBeenCalled();
    expect(lsSet).not.toHaveBeenCalled();
    expect(ssSet).not.toHaveBeenCalled();
    expect(lsRemove).not.toHaveBeenCalled();
    expect(ssRemove).not.toHaveBeenCalled();
  });

  it('notifies subscribers on set and clear', () => {
    const listener = vi.fn();

    const unsubscribe = tokenStore.subscribe(listener);

    setAccessToken('token-a');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ token: 'token-a', version: 1 }));

    clearAccessToken();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(null);

    listener.mockClear();
    unsubscribe();

    setAccessToken('token-b');
    expect(listener).not.toHaveBeenCalled();
  });

  it('subscribe returns working unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = tokenStore.subscribe(listener);

    unsubscribe();
    setAccessToken('token');

    expect(listener).not.toHaveBeenCalled();
  });
});