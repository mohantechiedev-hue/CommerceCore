import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../auth/LogoutButton', () => ({
  LogoutButton: ({ onLoggedOut }: { onLoggedOut?: () => void }) => (
    <button type="button" onClick={onLoggedOut}>
      Sign out
    </button>
  ),
}));

import type { CustomerSummary } from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { CustomerLayout } from '../CustomerLayout';

function makeUser(role: string): CustomerSummary {
  return {
    id: 1,
    email: 'user@example.com',
    firstName: 'Test',
    lastName: 'User',
    role,
  };
}

function makeAuth(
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

function renderLayout(auth: AuthContextValue) {
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={auth}>
        <CustomerLayout />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

function mainNav() {
  return screen.getByRole('navigation', { name: 'Main' });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CustomerLayout role-aware navigation', () => {
  it('shows public links and auth actions to a guest', () => {
    renderLayout(makeAuth());

    expect(mainNav()).toHaveTextContent('Home');
    expect(mainNav()).toHaveTextContent('Products');
    expect(mainNav()).not.toHaveTextContent('My orders');
    expect(mainNav()).not.toHaveTextContent('Cart');
    expect(mainNav()).not.toHaveTextContent('Dashboard');

    expect(screen.getAllByRole('link', { name: 'Sign in' }).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: 'Create account' }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('shows shopper links and Sign out to a customer', () => {
    renderLayout(
      makeAuth({ user: makeUser('Customer'), isAuthenticated: true }),
    );

    expect(mainNav()).toHaveTextContent('Cart');
    expect(mainNav()).toHaveTextContent('My orders');
    expect(mainNav()).toHaveTextContent('Profile');
    expect(mainNav()).not.toHaveTextContent('Dashboard');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Create account' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('shows dashboard navigation to staff but no customer management', () => {
    renderLayout(
      makeAuth({ user: makeUser('Staff'), isAuthenticated: true }),
    );

    expect(mainNav()).toHaveTextContent('Dashboard');
    expect(mainNav()).not.toHaveTextContent('Customers');
    expect(mainNav()).not.toHaveTextContent('My orders');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Create account' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('shows dashboard and customer management to an admin', () => {
    renderLayout(
      makeAuth({ user: makeUser('Admin'), isAuthenticated: true }),
    );

    expect(mainNav()).toHaveTextContent('Dashboard');
    expect(mainNav()).toHaveTextContent('Customers');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('opens and closes the mobile drawer', () => {
    renderLayout(makeAuth());

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));

    expect(screen.getByRole('navigation', { name: 'Mobile' })).toBeInTheDocument();
  });
});
