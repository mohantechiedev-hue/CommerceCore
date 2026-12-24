import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/auth/authApi', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  refresh: vi.fn(),
}));

import { login as loginRequest } from '../../../api/auth/authApi';
import { AuthProvider } from '../../../auth/AuthProvider';
import { useAuth } from '../../../auth/useAuth';
import {
  resetTokenStoreForTests,
  tokenStore,
} from '../../../api/auth/tokenStore';
import type {
  AuthResponse,
  CustomerSummary,
  NormalizedApiError,
} from '../../../api/types';
import { LoginPage } from '../LoginPage';

const loginMock = vi.mocked(loginRequest);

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
    detail: 'The email or password is incorrect.',
    isRetryable: false,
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

function renderLoginPage() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>Customer home</div>} />
          <Route path="/admin" element={<div>Admin home</div>} />
          <Route path="/register" element={<div>Register page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

function emailInput() {
  return screen.getByLabelText(/email/i) as HTMLInputElement;
}

function passwordInput() {
  return screen.getByLabelText(/^Password/i) as HTMLInputElement;
}

function submitButton() {
  return screen.getByRole('button', { name: 'Sign in' });
}

function fillForm(email: string, password: string) {
  fireEvent.change(emailInput(), { target: { value: email } });
  fireEvent.change(passwordInput(), { target: { value: password } });
}

beforeEach(() => {
  resetTokenStoreForTests();
  loginMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LoginPage', () => {
  it('renders the sign-in form and registration link', () => {
    renderLoginPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Sign in' }),
    ).toBeInTheDocument();
    expect(emailInput()).toBeInTheDocument();
    expect(passwordInput()).toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('hides the password by default and toggles visibility without losing the value', () => {
    renderLoginPage();

    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'current-password');

    fireEvent.change(passwordInput(), {
      target: { value: 'secret-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));

    expect(passwordInput()).toHaveAttribute('type', 'text');
    expect(passwordInput()).toHaveValue('secret-password');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'current-password');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));

    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(passwordInput()).toHaveValue('secret-password');
  });

  it('shows required-field messages and does not call login', () => {
    renderLoginPage();

    fireEvent.click(submitButton());

    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('shows an email format message and does not call login', () => {
    renderLoginPage();
    fillForm('not-an-email', 'password123');

    fireEvent.click(submitButton());

    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('redirects a Customer to the storefront after login', async () => {
    const customer = makeCustomer();
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('customer-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });

    renderLoginPage();
    fillForm('ada@example.com', 'password123');
    fireEvent.click(submitButton());

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
    expect(loginMock).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: 'password123',
    });
  });

  it('redirects an Admin to the admin area after login', async () => {
    const admin = makeCustomer({
      id: 2,
      email: 'admin@example.com',
      role: 'Admin',
    });
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('admin-token', admin);
      tokenStore.set(response.accessToken);
      return response;
    });

    renderLoginPage();
    fillForm('admin@example.com', 'password123');
    fireEvent.click(submitButton());

    expect(await screen.findByText('Admin home')).toBeInTheDocument();
  });

  it('shows a friendly message for invalid credentials', async () => {
    loginMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'unauthorized',
        status: 401,
        detail: 'The email or password is incorrect.',
      }),
    );

    renderLoginPage();
    fillForm('ada@example.com', 'wrong-password');
    fireEvent.click(submitButton());

    expect(
      await screen.findByText('The email or password is incorrect.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Sign in' }),
    ).toBeInTheDocument();
    expect(submitButton()).not.toBeDisabled();
  });

  it('shows a network error message', async () => {
    loginMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'network',
        status: undefined,
        detail: 'Network Error',
        isRetryable: true,
      }),
    );

    renderLoginPage();
    fillForm('ada@example.com', 'password123');
    fireEvent.click(submitButton());

    expect(
      await screen.findByText(
        'We could not reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
  });

  it('shows a server error message', async () => {
    loginMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'server',
        status: 500,
        detail: 'Internal Server Error',
        isRetryable: true,
      }),
    );

    renderLoginPage();
    fillForm('ada@example.com', 'password123');
    fireEvent.click(submitButton());

    expect(
      await screen.findByText(
        'Something went wrong on our side. Please try again later.',
      ),
    ).toBeInTheDocument();
  });

  it('shows friendly field errors returned by the backend', async () => {
    loginMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'validation',
        status: 400,
        detail: 'One or more validation errors occurred.',
        fieldErrors: {
          Email: ['The Email field is not a valid e-mail address.'],
        },
        isRetryable: false,
      }),
    );

    renderLoginPage();
    fillForm('ada@example.com', 'password123');
    fireEvent.click(submitButton());

    expect(
      await screen.findByText('Please check your details and try again.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
  });

  it('disables the submit button and fields while login is pending', async () => {
    const pending = deferred<void>();
    loginMock.mockImplementation(async () => {
      await pending.promise;
      const response = makeAuthResponse('pending-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderLoginPage();
    fillForm('ada@example.com', 'password123');
    fireEvent.click(submitButton());

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAttribute('aria-busy', 'true');
    expect(emailInput()).toBeDisabled();
    expect(passwordInput()).toBeDisabled();

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
  });

  it('prevents duplicate submissions while login is pending', async () => {
    const pending = deferred<void>();
    loginMock.mockImplementation(async () => {
      await pending.promise;
      const response = makeAuthResponse('pending-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderLoginPage();
    fillForm('ada@example.com', 'password123');

    const form = submitButton().closest('form');
    expect(form).not.toBeNull();

    act(() => {
      fireEvent.submit(form!);
      fireEvent.submit(form!);
    });

    expect(loginMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
  });

  it('trims the email but leaves the password unchanged', async () => {
    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('trim-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderLoginPage();
    fillForm('  ada@example.com  ', '  spaced password  ');
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(loginMock).toHaveBeenCalledWith({
        email: 'ada@example.com',
        password: '  spaced password  ',
      }),
    );
    expect(await screen.findByText('Customer home')).toBeInTheDocument();
  });

  it('redirects an already-authenticated Admin away from the login page', async () => {
    const admin = makeCustomer({
      id: 3,
      email: 'admin@example.com',
      role: 'Admin',
    });
    tokenStore.set('existing-token');

    function SeedSession() {
      const { restoreSession } = useAuth();

      useEffect(() => {
        restoreSession(admin);
      }, [restoreSession]);

      return null;
    }

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <SeedSession />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>Customer home</div>} />
            <Route path="/admin" element={<div>Admin home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Admin home')).toBeInTheDocument();
    expect(loginMock).not.toHaveBeenCalled();
  });

  it('does not use browser storage or cookies during login', async () => {
    const storageGet = vi.spyOn(Storage.prototype, 'getItem');
    const storageSet = vi.spyOn(Storage.prototype, 'setItem');
    const storageRemove = vi.spyOn(Storage.prototype, 'removeItem');
    const cookieGet = vi.spyOn(document, 'cookie', 'get');
    const cookieSet = vi.spyOn(document, 'cookie', 'set');

    loginMock.mockImplementation(async () => {
      const response = makeAuthResponse('storage-safe-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderLoginPage();
    fillForm('ada@example.com', 'password123');
    fireEvent.click(submitButton());

    await screen.findByText('Customer home');

    expect(storageGet).not.toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).not.toHaveBeenCalled();
    expect(cookieGet).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});
