import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import type { ReactNode } from 'react';

vi.mock('../../api/auth/startupRefresh', () => ({
  attemptStartupRefresh: vi.fn(),
}));

import { attemptStartupRefresh } from '../../api/auth/startupRefresh';
import type { StartupRefreshOutcome } from '../../api/auth/startupRefresh';
import { resetStartupInitializationForTests } from '../startupInitialization';
import { StartupGate } from '../StartupGate';
import { AuthContext, useAuth } from '../useAuth';
import type { AuthContextValue } from '../useAuth';
import { AuthProvider } from '../AuthProvider';
import { resetTokenStoreForTests, tokenStore } from '../../api/auth/tokenStore';
import type { CustomerSummary } from '../../api/types';

const attemptStartupRefreshMock = vi.mocked(attemptStartupRefresh);

function makeCustomer(
  overrides: Partial<CustomerSummary> = {},
): CustomerSummary {
  return {
    id: 1,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'Customer',
    ...overrides,
  };
}

function makeAuthContext() {
  const restoreSession = vi.fn<AuthContextValue['restoreSession']>();
  const value: AuthContextValue = {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    restoreSession,
    refreshSession: vi.fn(),
  };

  return { value, restoreSession };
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

function renderGate(
  value: AuthContextValue,
  children: ReactNode = <p>Protected content</p>,
) {
  return render(
    <AuthContext.Provider value={value}>
      <StartupGate>{children}</StartupGate>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  resetStartupInitializationForTests();
  resetTokenStoreForTests();
  attemptStartupRefreshMock.mockReset();
});

describe('StartupGate', () => {
  it('shows the loading screen and hides children until startup finishes', async () => {
    const pending = deferred<StartupRefreshOutcome>();
    attemptStartupRefreshMock.mockReturnValue(pending.promise);
    const customer = makeCustomer();
    const { value, restoreSession } = makeAuthContext();

    renderGate(value);

    expect(attemptStartupRefreshMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking your session',
    );
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();

    await act(async () => {
      pending.resolve({ state: 'authenticated', user: customer });
      await pending.promise;
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(restoreSession).toHaveBeenCalledWith(customer);
  });

  it('restores a Customer after a successful startup refresh', async () => {
    const customer = makeCustomer();
    attemptStartupRefreshMock.mockResolvedValue({
      state: 'authenticated',
      user: customer,
    });
    const { value, restoreSession } = makeAuthContext();

    renderGate(value);

    await waitFor(() => expect(restoreSession).toHaveBeenCalledWith(customer));
    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('restores an Admin and preserves the role', async () => {
    const admin = makeCustomer({
      id: 2,
      email: 'admin@example.com',
      role: 'Admin',
    });
    attemptStartupRefreshMock.mockResolvedValue({
      state: 'authenticated',
      user: admin,
    });
    const { value, restoreSession } = makeAuthContext();

    renderGate(value);

    await waitFor(() => expect(restoreSession).toHaveBeenCalledWith(admin));
    expect(restoreSession.mock.calls[0][0]?.role).toBe('Admin');
    expect(screen.getByText('Protected content')).toBeInTheDocument();
  });

  it('treats a missing session as unauthenticated', async () => {
    attemptStartupRefreshMock.mockResolvedValue({ state: 'unauthenticated' });
    const { value, restoreSession } = makeAuthContext();

    renderGate(value);

    await waitFor(() => expect(restoreSession).toHaveBeenCalledWith(null));
    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('treats a failed refresh as unauthenticated and still renders the app', async () => {
    attemptStartupRefreshMock.mockRejectedValue(new Error('refresh failed'));
    const { value, restoreSession } = makeAuthContext();

    renderGate(value);

    await waitFor(() => expect(restoreSession).toHaveBeenCalledWith(null));
    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not stay on the loading screen when startup throws unexpectedly', async () => {
    attemptStartupRefreshMock.mockRejectedValue(
      new TypeError('unexpected startup failure'),
    );
    const { value, restoreSession } = makeAuthContext();

    renderGate(value);

    await waitFor(() => expect(restoreSession).toHaveBeenCalledWith(null));
    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('makes only one startup refresh request when StrictMode replays effects', async () => {
    const pending = deferred<StartupRefreshOutcome>();
    attemptStartupRefreshMock.mockReturnValue(pending.promise);
    const customer = makeCustomer();
    const { value, restoreSession } = makeAuthContext();

    render(
      <StrictMode>
        <AuthContext.Provider value={value}>
          <StartupGate>
            <p>Protected content</p>
          </StartupGate>
        </AuthContext.Provider>
      </StrictMode>,
    );

    expect(attemptStartupRefreshMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve({ state: 'authenticated', user: customer });
      await pending.promise;
    });

    expect(restoreSession).toHaveBeenCalledTimes(1);
    expect(restoreSession).toHaveBeenCalledWith(customer);
    expect(screen.getByText('Protected content')).toBeInTheDocument();
  });

  it('makes the restored Admin role available through the real AuthProvider', async () => {
    const admin = makeCustomer({
      id: 9,
      email: 'admin@example.com',
      role: 'Admin',
    });
    attemptStartupRefreshMock.mockImplementation(async () => {
      // The real startup refresh is asynchronous, so AuthProvider's token-store
      // subscription is already registered by the time the token is stored.
      await Promise.resolve();
      tokenStore.set('startup-admin-token');
      return { state: 'authenticated', user: admin };
    });

    function AuthProbe() {
      const { user, isAuthenticated } = useAuth();

      if (!user) {
        return <p>No user</p>;
      }

      return (
        <p>
          {user.email} / {user.role} / {String(isAuthenticated)}
        </p>
      );
    }

    render(
      <AuthProvider>
        <StartupGate>
          <AuthProbe />
        </StartupGate>
      </AuthProvider>,
    );

    expect(
      await screen.findByText('admin@example.com / Admin / true'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
