import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

vi.mock('../../../api/auth/authApi', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('../../../api/auth/startupRefresh', () => ({
  attemptStartupRefresh: vi.fn(),
}));

import { logout as logoutRequest } from '../../../api/auth/authApi';
import { attemptStartupRefresh } from '../../../api/auth/startupRefresh';
import {
  resetTokenStoreForTests,
  tokenStore,
} from '../../../api/auth/tokenStore';
import type { CustomerSummary, LogoutResult } from '../../../api/types';
import { AuthProvider } from '../../../auth/AuthProvider';
import { LogoutButton } from '../../../auth/LogoutButton';
import { resetStartupInitializationForTests } from '../../../auth/startupInitialization';
import { StartupGate } from '../../../auth/StartupGate';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { AppRoutes } from '../../../routes/AppRoutes';

const logoutMock = vi.mocked(logoutRequest);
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

/** Lets a test navigate after logout without relying on layout links. */
function NavigationProbe() {
  const navigate = useNavigate();

  return (
    <div>
      <button type="button" onClick={() => navigate('/profile')}>
        Go to profile
      </button>
      <button type="button" onClick={() => navigate('/products')}>
        Go to products
      </button>
    </div>
  );
}

function LocationProbe() {
  const location = useLocation();

  return <p data-testid="location">{location.pathname}</p>;
}

/**
 * Renders the real startup flow. The mocked startup refresh stores a token and
 * returns the customer, so StartupGate restores the session exactly as it does
 * in production before any guarded route renders.
 */
function renderApp(path: string, user: CustomerSummary) {
  attemptStartupRefreshMock.mockImplementation(async () => {
    // Let AuthProvider's token-store subscription register first.
    await Promise.resolve();
    tokenStore.set('existing-token');
    return { state: 'authenticated', user };
  });

  return render(
    <AuthProvider>
      <StartupGate>
        <MemoryRouter initialEntries={[path]}>
          <LocationProbe />
          <NavigationProbe />
          <AppRoutes />
        </MemoryRouter>
      </StartupGate>
    </AuthProvider>,
  );
}

function renderUnauthenticated(path: string) {
  attemptStartupRefreshMock.mockResolvedValue({ state: 'unauthenticated' });

  return render(
    <AuthProvider>
      <StartupGate>
        <MemoryRouter initialEntries={[path]}>
          <LocationProbe />
          <AppRoutes />
        </MemoryRouter>
      </StartupGate>
    </AuthProvider>,
  );
}

/** Includes the drawer buttons even while the native dialog is closed. */
function findLogoutButtons() {
  return screen.findAllByRole('button', {
    name: 'Sign out',
    hidden: true,
  });
}

function signInHeading() {
  return screen.findByRole('heading', { level: 1, name: 'Sign in' });
}

beforeEach(() => {
  resetStartupInitializationForTests();
  resetTokenStoreForTests();
  logoutMock.mockReset();
  attemptStartupRefreshMock.mockReset();
});

describe('Logout integration', () => {
  it('shows a logout action in the customer layout on desktop and mobile', async () => {
    renderApp('/', makeCustomer());

    expect(await findLogoutButtons()).toHaveLength(2);
  });

  it('shows a logout action in the admin layout on desktop and mobile', async () => {
    renderApp('/admin', makeCustomer({ id: 2, role: 'Admin' }));

    expect(await findLogoutButtons()).toHaveLength(2);
  });

  it('does not show a logout action to an unauthenticated visitor', async () => {
    renderUnauthenticated('/');

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /power your next innovation/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryAllByRole('button', { name: 'Sign out', hidden: true }),
    ).toHaveLength(0);
  });

  it('redirects to /login after logging out from the customer layout', async () => {
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: true };
    });

    renderApp('/', makeCustomer());
    fireEvent.click((await findLogoutButtons())[0]);

    expect(await signInHeading()).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
  });

  it('redirects to /login after logging out from the admin layout', async () => {
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: true };
    });

    renderApp('/admin', makeCustomer({ id: 2, role: 'Admin' }));
    fireEvent.click((await findLogoutButtons())[0]);

    expect(await signInHeading()).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
  });

  it('still clears frontend authentication when backend logout fails', async () => {
    logoutMock.mockImplementation(async () => {
      // Mirrors the real authApi.logout: the token is cleared in a finally
      // block even when the backend revocation request fails.
      tokenStore.clear();
      return { backendSucceeded: false };
    });

    renderApp('/', makeCustomer());
    fireEvent.click((await findLogoutButtons())[0]);

    expect(await signInHeading()).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
    // A backend failure is a completed local sign-out, so no error is shown.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('prevents duplicate logout submissions', async () => {
    const pending = deferred<LogoutResult>();
    logoutMock.mockReturnValue(pending.promise);

    renderApp('/', makeCustomer());
    const button = (await findLogoutButtons())[0];

    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });

    expect(logoutMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      tokenStore.clear();
      pending.resolve({ backendSucceeded: true });
      await pending.promise;
    });

    expect(await signInHeading()).toBeInTheDocument();
  });

  it('disables the logout action while logout is pending', async () => {
    const pending = deferred<LogoutResult>();
    logoutMock.mockReturnValue(pending.promise);

    renderApp('/', makeCustomer());
    const buttons = await findLogoutButtons();

    fireEvent.click(buttons[0]);

    expect(buttons[0]).toBeDisabled();
    expect(buttons[0]).toHaveAttribute('aria-busy', 'true');
    expect(buttons[1]).toBeDisabled();

    await act(async () => {
      tokenStore.clear();
      pending.resolve({ backendSucceeded: true });
      await pending.promise;
    });
  });

  it('shows a safe message if logout throws unexpectedly', async () => {
    logoutMock.mockRejectedValue(new Error('raw internal failure detail'));

    renderApp('/', makeCustomer());
    fireEvent.click((await findLogoutButtons())[0]);

    expect(
      await screen.findByText('We could not sign you out. Please try again.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/raw internal failure detail/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Sign in' }),
    ).not.toBeInTheDocument();
  });

  it('does not allow protected routes after logout', async () => {
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: true };
    });

    renderApp('/', makeCustomer());
    fireEvent.click((await findLogoutButtons())[0]);
    await signInHeading();

    fireEvent.click(screen.getByRole('button', { name: 'Go to profile' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/login'),
    );
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Profile' }),
    ).not.toBeInTheDocument();
  });

  it('keeps public routes accessible after logout', async () => {
    logoutMock.mockImplementation(async () => {
      tokenStore.clear();
      return { backendSucceeded: true };
    });

    renderApp('/', makeCustomer());
    fireEvent.click((await findLogoutButtons())[0]);
    await signInHeading();

    fireEvent.click(screen.getByRole('button', { name: 'Go to products' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Products' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/products');
  });

  it('uses the auth context logout action instead of calling the API directly', async () => {
    const logout = vi
      .fn<AuthContextValue['logout']>()
      .mockResolvedValue({ backendSucceeded: true });
    const value: AuthContextValue = {
      user: makeCustomer(),
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout,
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    };

    render(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={['/']}>
          <LogoutButton />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    });

    expect(logout).toHaveBeenCalledTimes(1);
    expect(logoutMock).not.toHaveBeenCalled();
  });
});
