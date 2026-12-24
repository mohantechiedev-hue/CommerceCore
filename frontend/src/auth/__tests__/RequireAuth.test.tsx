import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import type { CustomerSummary } from '../../api/types';
import { AuthContext } from '../useAuth';
import type { AuthContextValue } from '../useAuth';
import { RequireAuth } from '../RequireAuth';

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

function renderGuard(value: AuthContextValue, initialEntry = '/account') {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<div>Login page</div>} />
          <Route path="/" element={<div>Home page</div>} />
          <Route element={<RequireAuth />}>
            <Route path="/account" element={<div>Protected account</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RequireAuth', () => {
  it('redirects an unauthenticated visitor to the login page', () => {
    renderGuard(makeAuthValue());

    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Protected account')).not.toBeInTheDocument();
  });

  it('allows an authenticated Customer through', () => {
    renderGuard(
      makeAuthValue({
        isAuthenticated: true,
        user: makeCustomer(),
      }),
    );

    expect(screen.getByText('Protected account')).toBeInTheDocument();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
  });

  it('allows an authenticated Admin through', () => {
    renderGuard(
      makeAuthValue({
        isAuthenticated: true,
        user: makeCustomer({ id: 2, role: 'Admin' }),
      }),
    );

    expect(screen.getByText('Protected account')).toBeInTheDocument();
  });

  it('treats the token as authoritative when the user summary is not loaded yet', () => {
    renderGuard(makeAuthValue({ isAuthenticated: true, user: null }));

    expect(screen.getByText('Protected account')).toBeInTheDocument();
  });
});
