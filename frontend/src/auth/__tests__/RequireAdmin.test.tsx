import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../api/auth/startupRefresh', () => ({
  attemptStartupRefresh: vi.fn(),
}));

import { attemptStartupRefresh } from '../../api/auth/startupRefresh';
import type { StartupRefreshOutcome } from '../../api/auth/startupRefresh';
import { resetTokenStoreForTests, tokenStore } from '../../api/auth/tokenStore';
import type { CustomerSummary } from '../../api/types';
import { AuthProvider } from '../AuthProvider';
import { resetStartupInitializationForTests } from '../startupInitialization';
import { StartupGate } from '../StartupGate';
import { AuthContext } from '../useAuth';
import type { AuthContextValue } from '../useAuth';
import { RequireAdmin } from '../RequireAdmin';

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

function makeAuthValue(
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
    refreshSession: vi.fn(),
    ...overrides,
  };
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

function renderGuard(value: AuthContextValue) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/login" element={<div>Login page</div>} />
          <Route path="/" element={<div>Home page</div>} />
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<div>Admin dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function renderWithStartup() {
  return render(
    <AuthProvider>
      <StartupGate>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route path="/" element={<div>Home page</div>} />
            <Route element={<RequireAdmin />}>
              <Route path="/admin" element={<div>Admin dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </StartupGate>
    </AuthProvider>,
  );
}

beforeEach(() => {
  resetStartupInitializationForTests();
  resetTokenStoreForTests();
  attemptStartupRefreshMock.mockReset();
});

describe('RequireAdmin', () => {
  it('allows an authenticated Admin through', () => {
    renderGuard(
      makeAuthValue({
        isAuthenticated: true,
        user: makeCustomer({ id: 2, role: 'Admin' }),
      }),
    );

    expect(screen.getByText('Admin dashboard')).toBeInTheDocument();
  });

  it('redirects an authenticated Customer to the storefront', () => {
    renderGuard(
      makeAuthValue({
        isAuthenticated: true,
        user: makeCustomer(),
      }),
    );

    expect(screen.getByText('Home page')).toBeInTheDocument();
    expect(screen.queryByText('Admin dashboard')).not.toBeInTheDocument();
  });

  it('redirects an unauthenticated visitor to the login page', () => {
    renderGuard(makeAuthValue());

    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Admin dashboard')).not.toBeInTheDocument();
  });

  it('redirects an authenticated session without a customer summary to the storefront', () => {
    renderGuard(makeAuthValue({ isAuthenticated: true, user: null }));

    expect(screen.getByText('Home page')).toBeInTheDocument();
    expect(screen.queryByText('Admin dashboard')).not.toBeInTheDocument();
  });

  it('does not render or redirect the admin route while StartupGate is loading', async () => {
    const pending = deferred<StartupRefreshOutcome>();
    attemptStartupRefreshMock.mockReturnValue(pending.promise);

    renderWithStartup();

    expect(attemptStartupRefreshMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking your session',
    );
    expect(screen.queryByText('Admin dashboard')).not.toBeInTheDocument();
    // The guard must not make its own unauthenticated decision before startup
    // has finished, so the login page must not appear yet either.
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();

    await act(async () => {
      pending.resolve({ state: 'unauthenticated' });
      await pending.promise;
    });

    expect(await screen.findByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Admin dashboard')).not.toBeInTheDocument();
  });

  it('allows an Admin restored by StartupGate through', async () => {
    const admin = makeCustomer({
      id: 9,
      email: 'admin@example.com',
      role: 'Admin',
    });
    attemptStartupRefreshMock.mockImplementation(async () => {
      // Let AuthProvider's token-store subscription register first, exactly as
      // the real asynchronous startup refresh does.
      await Promise.resolve();
      tokenStore.set('startup-admin-token');
      return { state: 'authenticated', user: admin };
    });

    renderWithStartup();

    expect(await screen.findByText('Admin dashboard')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
