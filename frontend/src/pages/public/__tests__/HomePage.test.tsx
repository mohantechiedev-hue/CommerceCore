import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/catalog/catalogApi', () => ({
  getProducts: vi.fn(),
  getCategories: vi.fn(),
}));

import { getCategories, getProducts } from '../../../api/catalog/catalogApi';
import type {
  CategoryResponse,
  CustomerSummary,
  NormalizedApiError,
  PagedResponse,
  ProductResponse,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { HomePage } from '../HomePage';

const getProductsMock = vi.mocked(getProducts);
const getCategoriesMock = vi.mocked(getCategories);

function makeProduct(
  overrides: Partial<ProductResponse> = {},
): ProductResponse {
  return {
    id: 1,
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

function makePage(
  items: ProductResponse[],
): PagedResponse<ProductResponse> {
  return {
    items,
    page: 1,
    pageSize: 8,
    totalCount: items.length,
    totalPages: items.length === 0 ? 0 : 1,
  };
}

function makeCategory(
  overrides: Partial<CategoryResponse> = {},
): CategoryResponse {
  return {
    id: 2,
    name: 'Lighting',
    description: 'Lamps and bulbs.',
    isActive: true,
    ...overrides,
  };
}

function makeError(): NormalizedApiError {
  return {
    kind: 'server',
    status: 500,
    detail: 'An unexpected error occurred.',
    isRetryable: true,
  };
}

function makeAuth(
  user: CustomerSummary | null = null,
): AuthContextValue {
  return {
    user,
    isAuthenticated: user !== null,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
    refreshSession: vi.fn(),
  };
}

function renderHome(user: CustomerSummary | null = null) {
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={makeAuth(user)}>
        <HomePage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

const guest = null;
const customer: CustomerSummary = {
  id: 2,
  email: 'shopper@example.com',
  firstName: 'Shopper',
  lastName: 'One',
  role: 'Customer',
};
const staff: CustomerSummary = { ...customer, id: 3, role: 'Staff' };

beforeEach(() => {
  getProductsMock.mockReset();
  getCategoriesMock.mockReset();
  getProductsMock.mockResolvedValue(makePage([makeProduct()]));
  getCategoriesMock.mockResolvedValue([makeCategory()]);
});

describe('HomePage', () => {
  it('renders the guest hero and guest-only account actions', async () => {
    renderHome(guest);

    expect(
      screen.getByRole('heading', { level: 1 }),
    ).toHaveTextContent('Power Your Next Innovation.');

    expect(
      screen.getByRole('link', { name: /Browse products/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Create an account' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Desk Lamp')).toBeInTheDocument();
  });

  it('shows real products, categories and loading skeletons', async () => {
    getProductsMock.mockReturnValue(
      new Promise<PagedResponse<ProductResponse>>(() => {}),
    );
    getCategoriesMock.mockReturnValue(
      new Promise<CategoryResponse[]>(() => {}),
    );

    renderHome(guest);

    expect(
      screen.getByLabelText('Loading featured products'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Loading categories')).toBeInTheDocument();
  });

  it('renders categories from the API and links to the filtered catalogue', async () => {
    renderHome(guest);

    const categoryLink = await screen.findByRole('link', {
      name: /Lighting/,
    });
    expect(categoryLink).toHaveAttribute('href', '/products?category=2');
  });

  it('shows customer actions instead of account creation for a customer', async () => {
    renderHome(customer);

    expect(
      screen.getByRole('link', { name: 'View my orders' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Create an account' }),
    ).not.toBeInTheDocument();
    await screen.findByText('Desk Lamp');
  });

  it('shows dashboard actions for staff', async () => {
    renderHome(staff);

    expect(
      screen.getByRole('link', { name: /Open dashboard/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Create an account' }),
    ).not.toBeInTheDocument();
    await screen.findByText('Desk Lamp');
  });

  it('shows empty states when the catalogue has no products or categories', async () => {
    getProductsMock.mockResolvedValue(makePage([]));
    getCategoriesMock.mockResolvedValue([]);

    renderHome(guest);

    expect(await screen.findByText('No products yet')).toBeInTheDocument();
    expect(screen.getByText('No categories yet')).toBeInTheDocument();
  });

  it('shows an error state and retries', async () => {
    getProductsMock.mockRejectedValueOnce(makeError());

    renderHome(guest);

    expect(
      await screen.findByText('Could not load the storefront'),
    ).toBeInTheDocument();

    getProductsMock.mockResolvedValue(makePage([makeProduct()]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Desk Lamp')).toBeInTheDocument();
  });
});
