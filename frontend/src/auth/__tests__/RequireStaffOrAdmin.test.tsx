import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { RequireStaffOrAdmin } from '../RequireStaffOrAdmin';
import { useAuth } from '../useAuth';
import { paths } from '../../routes/paths';

vi.mock('../useAuth');

const useAuthMock = vi.mocked(useAuth);

function renderWithGuard(path = '/admin') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<RequireStaffOrAdmin />}>
          <Route path="/admin" element={<div data-testid="admin-content">Admin Dashboard</div>} />
          <Route path="/admin/products" element={<div data-testid="products-content">Products</div>} />
        </Route>
        <Route path={paths.login} element={<div data-testid="login-page">Login Page</div>} />
        <Route path={paths.home} element={<div data-testid="home-page">Home Page</div>} />
        <Route path="*" element={<div data-testid="not-found">Not Found</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('RequireStaffOrAdmin', () => {
  it('allows access when user has Staff role', async () => {
    useAuthMock.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { id: 1, email: 'staff@example.com', firstName: 'Staff', lastName: 'User', role: 'Staff' },
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    });

    renderWithGuard('/admin');

    expect(await screen.findByTestId('admin-content')).toBeInTheDocument();
  });

  it('allows access when user has Admin role', async () => {
    useAuthMock.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { id: 2, email: 'admin@example.com', firstName: 'Admin', lastName: 'User', role: 'Admin' },
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    });

    renderWithGuard('/admin/products');

    expect(await screen.findByTestId('products-content')).toBeInTheDocument();
  });

  it('redirects to login when not authenticated', async () => {
    useAuthMock.mockReturnValue({
      isAuthenticated: false,
      isLoading: false,
      user: null,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    });

    renderWithGuard('/admin');

    expect(await screen.findByTestId('login-page')).toBeInTheDocument();
  });

  it('redirects to home when user has Customer role', async () => {
    useAuthMock.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { id: 3, email: 'customer@example.com', firstName: 'Customer', lastName: 'User', role: 'Customer' },
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    });

    renderWithGuard('/admin');

    expect(await screen.findByTestId('home-page')).toBeInTheDocument();
  });

  it('redirects to home when user has no role', async () => {
    useAuthMock.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { id: 4, email: 'norole@example.com', firstName: 'No', lastName: 'Role', role: '' },
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    });

    renderWithGuard('/admin');

    expect(await screen.findByTestId('home-page')).toBeInTheDocument();
  });

  it('renders admin content when authenticated with Staff role even during loading', () => {
    // The current RequireStaffOrAdmin component does not check isLoading;
    // it only checks isAuthenticated and user.role. So it renders the Outlet
    // when the user has Staff/Admin role regardless of loading state.
    useAuthMock.mockReturnValue({
      isAuthenticated: true,
      isLoading: true,
      user: { id: 1, email: 'staff@example.com', firstName: 'Staff', lastName: 'User', role: 'Staff' },
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      restoreSession: vi.fn(),
      refreshSession: vi.fn(),
    });

    renderWithGuard('/admin');

    expect(screen.queryByTestId('admin-content')).toBeInTheDocument();
    expect(screen.queryByTestId('login-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-page')).not.toBeInTheDocument();
  });
});