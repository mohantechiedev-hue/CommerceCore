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

import { register as registerRequest } from '../../../api/auth/authApi';
import { AuthProvider } from '../../../auth/AuthProvider';
import {
  resetTokenStoreForTests,
  tokenStore,
} from '../../../api/auth/tokenStore';
import { useAuth } from '../../../auth/useAuth';
import type {
  AuthResponse,
  CustomerSummary,
  NormalizedApiError,
} from '../../../api/types';
import { RegisterPage } from '../RegisterPage';

const registerMock = vi.mocked(registerRequest);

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
    kind: 'conflict',
    status: 409,
    detail: 'An account with this email already exists.',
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

/** Applies a restored session through the public auth action, as StartupGate does. */
function SeedSession({ user }: { user: CustomerSummary }) {
  const { restoreSession } = useAuth();

  useEffect(() => {
    restoreSession(user);
  }, [restoreSession, user]);

  return null;
}

function renderRegisterPage() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/" element={<div>Customer home</div>} />
          <Route path="/admin" element={<div>Admin home</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

function fullNameInput() {
  return screen.getByLabelText(/full name/i) as HTMLInputElement;
}

function emailInput() {
  return screen.getByLabelText(/email/i) as HTMLInputElement;
}

function passwordInput() {
  return screen.getByLabelText(/^Password/i) as HTMLInputElement;
}

function phoneInput() {
  return screen.getByLabelText(/phone number/i) as HTMLInputElement;
}

function submitButton() {
  return screen.getByRole('button', { name: 'Create account' });
}

interface FillOptions {
  fullName?: string;
  email?: string;
  password?: string;
  phone?: string;
}

function fillForm({
  fullName = 'Ada Lovelace',
  email = 'ada@example.com',
  password = 'password12345',
  phone = '',
}: FillOptions = {}) {
  fireEvent.change(fullNameInput(), { target: { value: fullName } });
  fireEvent.change(emailInput(), { target: { value: email } });
  fireEvent.change(passwordInput(), { target: { value: password } });
  fireEvent.change(phoneInput(), { target: { value: phone } });
}

beforeEach(() => {
  resetTokenStoreForTests();
  registerMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RegisterPage', () => {
  it('renders the registration form and sign-in link', () => {
    renderRegisterPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create an account' }),
    ).toBeInTheDocument();
    expect(fullNameInput()).toBeInTheDocument();
    expect(emailInput()).toBeInTheDocument();
    expect(passwordInput()).toBeInTheDocument();
    expect(phoneInput()).toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('toggles password visibility while preserving the entered value', () => {
    renderRegisterPage();

    fireEvent.change(passwordInput(), {
      target: { value: 'correct horse battery' },
    });
    expect(passwordInput()).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));

    expect(passwordInput()).toHaveAttribute('type', 'text');
    expect(passwordInput()).toHaveValue('correct horse battery');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'new-password');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));

    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(passwordInput()).toHaveValue('correct horse battery');
  });

  it('shows required-field messages and does not call register', () => {
    renderRegisterPage();

    fireEvent.click(submitButton());

    expect(screen.getByText('Enter your full name.')).toBeInTheDocument();
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter a password.')).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('requires both a first and last name', () => {
    renderRegisterPage();
    fillForm({ fullName: 'Ada' });

    fireEvent.click(submitButton());

    expect(
      screen.getByText('Enter your first and last name.'),
    ).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('shows an email format message and does not call register', () => {
    renderRegisterPage();
    fillForm({ email: 'not-an-email' });

    fireEvent.click(submitButton());

    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('rejects a password shorter than 12 characters', () => {
    renderRegisterPage();
    fillForm({ password: 'short' });

    fireEvent.click(submitButton());

    expect(screen.getByText('Use at least 12 characters.')).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('rejects a phone number longer than 20 characters', () => {
    renderRegisterPage();
    fillForm({ phone: '1'.repeat(21) });

    fireEvent.click(submitButton());

    expect(screen.getByText('Use 20 characters or fewer.')).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('omits a blank optional phone number', async () => {
    registerMock.mockImplementation(async () => {
      const response = makeAuthResponse('no-phone-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm({ phone: '' });
    fireEvent.click(submitButton());

    await waitFor(() => expect(registerMock).toHaveBeenCalledTimes(1));

    const request = registerMock.mock.calls[0][0];
    expect('phone' in request).toBe(false);
    expect(await screen.findByText('Customer home')).toBeInTheDocument();
  });

  it('splits a multi-word full name into first and last names', async () => {
    registerMock.mockImplementation(async () => {
      const response = makeAuthResponse('split-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm({ fullName: 'Ada King Lovelace' });
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith({
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'King Lovelace',
        password: 'password12345',
      }),
    );
  });

  it('redirects a Customer to the storefront after registration', async () => {
    const customer = makeCustomer();
    registerMock.mockImplementation(async () => {
      const response = makeAuthResponse('customer-token', customer);
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm();
    fireEvent.click(submitButton());

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
    expect(registerMock).toHaveBeenCalledWith({
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      password: 'password12345',
    });
  });

  it('redirects an Admin response to the admin area', async () => {
    // The backend always creates Customers, but the page honours the role the
    // response actually returns, so the redirect stays correct if that changes.
    const admin = makeCustomer({
      id: 2,
      email: 'admin@example.com',
      role: 'Admin',
    });
    registerMock.mockImplementation(async () => {
      const response = makeAuthResponse('admin-token', admin);
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm({ email: 'admin@example.com' });
    fireEvent.click(submitButton());

    expect(await screen.findByText('Admin home')).toBeInTheDocument();
  });

  it('shows a friendly message when the email is already registered', async () => {
    registerMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'conflict',
        status: 409,
        detail: 'An account with this email already exists.',
      }),
    );

    renderRegisterPage();
    fillForm();
    fireEvent.click(submitButton());

    expect(
      await screen.findByText(
        'An account with this email already exists. Try signing in instead.',
      ),
    ).toBeInTheDocument();
    expect(submitButton()).not.toBeDisabled();
  });

  it('shows a network error message', async () => {
    registerMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'network',
        status: undefined,
        detail: 'Network Error',
        isRetryable: true,
      }),
    );

    renderRegisterPage();
    fillForm();
    fireEvent.click(submitButton());

    expect(
      await screen.findByText(
        'We could not reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
  });

  it('shows a server error message', async () => {
    registerMock.mockRejectedValue(
      makeNormalizedError({
        kind: 'server',
        status: 500,
        detail: 'Internal Server Error',
        isRetryable: true,
      }),
    );

    renderRegisterPage();
    fillForm();
    fireEvent.click(submitButton());

    expect(
      await screen.findByText(
        'Something went wrong on our side. Please try again later.',
      ),
    ).toBeInTheDocument();
  });

  it('disables the form while registration is pending', async () => {
    const pending = deferred<void>();
    registerMock.mockImplementation(async () => {
      await pending.promise;
      const response = makeAuthResponse('pending-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm();
    fireEvent.click(submitButton());

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAttribute('aria-busy', 'true');
    expect(fullNameInput()).toBeDisabled();
    expect(emailInput()).toBeDisabled();
    expect(passwordInput()).toBeDisabled();
    expect(phoneInput()).toBeDisabled();

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
  });

  it('prevents duplicate submissions while registration is pending', async () => {
    const pending = deferred<void>();
    registerMock.mockImplementation(async () => {
      await pending.promise;
      const response = makeAuthResponse('pending-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm();

    const form = submitButton().closest('form');
    expect(form).not.toBeNull();

    act(() => {
      fireEvent.submit(form!);
      fireEvent.submit(form!);
    });

    expect(registerMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve();
      await pending.promise;
    });

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
  });

  it('trims text fields but leaves the password unchanged', async () => {
    registerMock.mockImplementation(async () => {
      const response = makeAuthResponse('trim-token');
      tokenStore.set(response.accessToken);
      return response;
    });

    renderRegisterPage();
    fillForm({
      fullName: '  Ada Lovelace  ',
      email: '  ada@example.com  ',
      phone: '  555-0100  ',
      password: '  spaced password  ',
    });
    fireEvent.click(submitButton());

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith({
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        phone: '555-0100',
        password: '  spaced password  ',
      }),
    );
  });

  it('redirects an already-authenticated Customer away from the registration page', async () => {
    const customer = makeCustomer();
    tokenStore.set('existing-token');

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/register']}>
          <SeedSession user={customer} />
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/" element={<div>Customer home</div>} />
            <Route path="/admin" element={<div>Admin home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByText('Customer home')).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });
});
