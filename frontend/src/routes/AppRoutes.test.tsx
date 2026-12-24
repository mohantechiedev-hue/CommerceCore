import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/catalog/catalogApi', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
  getCategories: vi.fn(),
}));

import {
  getCategories,
  getProductById,
  getProducts,
} from '../api/catalog/catalogApi';
import type { CustomerSummary, ProductResponse } from '../api/types';
import { AuthContext } from '../auth/useAuth';
import type { AuthContextValue } from '../auth/useAuth';
import { AppRoutes } from './AppRoutes';
import { paths } from './paths';

const getProductsMock = vi.mocked(getProducts);
const getProductByIdMock = vi.mocked(getProductById);
const getCategoriesMock = vi.mocked(getCategories);

function makeProduct(
  overrides: Partial<ProductResponse> = {},
): ProductResponse {
  return {
    id: 42,
    name: 'Desk Lamp',
    description: 'A sturdy metal desk lamp.',
    sku: 'LAMP-001',
    price: 24.5,
    stockQuantity: 8,
    categoryId: 2,
    categoryName: 'Lighting',
    isActive: true,
    createdAtUtc: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  getProductsMock.mockResolvedValue({
    items: [],
    page: 1,
    pageSize: 12,
    totalCount: 0,
    totalPages: 0,
  });
  getCategoriesMock.mockResolvedValue([]);
  getProductByIdMock.mockResolvedValue(makeProduct());
});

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

const customerValue = makeAuthValue({
  isAuthenticated: true,
  user: makeCustomer(),
});

const adminValue = makeAuthValue({
  isAuthenticated: true,
  user: makeCustomer({ id: 2, email: 'admin@example.com', role: 'Admin' }),
});

function renderAt(path: string, value: AuthContextValue = makeAuthValue()) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthContext.Provider value={value}>
        <AppRoutes />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

function expectHomePage() {
  expect(
    screen.getByRole('heading', {
      level: 1,
      name: /power your next innovation/i,
    }),
  ).toBeInTheDocument();
}

function expectSignInPage() {
  expect(
    screen.getByRole('heading', { level: 1, name: 'Sign in' }),
  ).toBeInTheDocument();
}

describe('AppRoutes', () => {
  it('renders the home page at /', () => {
    renderAt(paths.home);

    expectHomePage();
  });

  it('renders the product list at /products', async () => {
    renderAt(paths.products);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Products' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('No products yet')).toBeInTheDocument();
  });

  it('renders product details for a product id', async () => {
    renderAt('/products/42');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
    expect(getProductByIdMock).toHaveBeenCalledWith(42);
  });

  it('renders the login page at /login', () => {
    renderAt(paths.login);

    expectSignInPage();
  });

  it('renders the registration page at /register', () => {
    renderAt(paths.register);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Create an account' }),
    ).toBeInTheDocument();
  });

  it('renders the not found page for an unknown route', () => {
    renderAt('/this-route-does-not-exist');

    expect(
      screen.getByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });

  it('renders the unauthorized page at /unauthorized', () => {
    renderAt(paths.unauthorized);

    expect(
      screen.getByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
  });

  it('redirects an unauthenticated visitor from a customer route to /login', () => {
    renderAt(paths.cart);

    expectSignInPage();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Your cart' }),
    ).not.toBeInTheDocument();
  });

  it('allows an authenticated Customer to open a customer route', () => {
    renderAt(paths.cart, customerValue);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Your cart' }),
    ).toBeInTheDocument();
  });

  it('allows an authenticated Admin to open a customer route', () => {
    renderAt(paths.cart, adminValue);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Your cart' }),
    ).toBeInTheDocument();
  });

  it('redirects an unauthenticated visitor from an admin route to /login', () => {
    renderAt(paths.admin);

    expectSignInPage();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Dashboard' }),
    ).not.toBeInTheDocument();
  });

  it('redirects an authenticated Customer from an admin route to the storefront', () => {
    renderAt(paths.admin, customerValue);

    expectHomePage();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Dashboard' }),
    ).not.toBeInTheDocument();
  });

  it('renders the admin dashboard for an Admin at /admin', async () => {
    renderAt(paths.admin, adminValue);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeInTheDocument();
  });

  it('renders the admin products page for an Admin at /admin/products', async () => {
    renderAt(paths.adminProducts, adminValue);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Products' }),
    ).toBeInTheDocument();
  });

  it('renders the new product form for an Admin at /admin/products/new', async () => {
    renderAt(paths.adminProductNew, adminValue);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'New product' }),
    ).toBeInTheDocument();
  });
});
