import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/catalog/catalogApi', () => ({
  getProducts: vi.fn(),
  getCategories: vi.fn(),
}));

vi.mock('../../../api/admin/adminApi', () => ({
  deactivateProduct: vi.fn(),
  reactivateProduct: vi.fn(),
  getAdminProducts: vi.fn(),
}));

import {
  deactivateProduct,
  getAdminProducts,
  reactivateProduct,
} from '../../../api/admin/adminApi';
import { getCategories } from '../../../api/catalog/catalogApi';
import type {
  CategoryResponse,
  NormalizedApiError,
  PagedResponse,
  ProductResponse,
} from '../../../api/types';
import { AdminProductsPage } from '../AdminProductsPage';

const getAdminProductsMock = vi.mocked(getAdminProducts);
const getCategoriesMock = vi.mocked(getCategories);
const deactivateProductMock = vi.mocked(deactivateProduct);
const reactivateProductMock = vi.mocked(reactivateProduct);

function makeProduct(overrides: Partial<ProductResponse> = {}): ProductResponse {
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
    createdAtUtc: '2026-02-01T10:00:00Z',
    ...overrides,
  };
}

function makePage(
  overrides: Partial<PagedResponse<ProductResponse>> = {},
): PagedResponse<ProductResponse> {
  return {
    items: [makeProduct()],
    page: 1,
    pageSize: 20,
    totalCount: 1,
    totalPages: 1,
    ...overrides,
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

function renderProducts() {
  return render(
    <MemoryRouter initialEntries={['/admin/products']}>
      <Routes>
        <Route path="/admin/products" element={<AdminProductsPage />} />
        <Route path="/admin/products/new" element={<div>New product page</div>} />
        <Route
          path="/admin/products/:productId/edit"
          element={<div>Product edit page</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getAdminProductsMock.mockReset();
  getCategoriesMock.mockReset();
  deactivateProductMock.mockReset();
  reactivateProductMock.mockReset();

  getAdminProductsMock.mockResolvedValue(makePage());
  getCategoriesMock.mockResolvedValue([makeCategory()]);
  deactivateProductMock.mockResolvedValue(undefined);
  reactivateProductMock.mockResolvedValue(makeProduct({ isActive: true }));
});

describe('AdminProductsPage', () => {
  it('shows a loading state', () => {
    getAdminProductsMock.mockReturnValue(
      new Promise<PagedResponse<ProductResponse>>(() => {}),
    );

    renderProducts();

    expect(screen.getByLabelText('Loading products')).toBeInTheDocument();
  });

  it('renders product name, category, SKU, price and stock', async () => {
    renderProducts();

    expect(await screen.findByText('Desk Lamp')).toBeInTheDocument();
    expect(screen.getByText('Lighting', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText(/SKU LAMP-001/)).toBeInTheDocument();
    expect(screen.getByText('8 in stock')).toBeInTheDocument();
    expect(getAdminProductsMock).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true }),
    );
  });

  it('links each active product to the edit page', async () => {
    renderProducts();

    await screen.findByText('Desk Lamp');

    const editLinks = screen.getAllByRole('link', { name: 'Edit' });
    expect(editLinks).toHaveLength(1);
    expect(editLinks[0]).toHaveAttribute('href', '/admin/products/42/edit');

    fireEvent.click(editLinks[0]);
    expect(await screen.findByText('Product edit page')).toBeInTheDocument();
  });

  it('debounces search and sends only the final term', async () => {
    renderProducts();

    await screen.findByText('Desk Lamp');
    expect(getAdminProductsMock).toHaveBeenCalledTimes(1);

    const search = screen.getByLabelText('Search');

    fireEvent.change(search, { target: { value: 'd' } });
    fireEvent.change(search, { target: { value: 'de' } });
    fireEvent.change(search, { target: { value: 'desk' } });

    // Nothing is sent while the user is still typing.
    expect(getAdminProductsMock).toHaveBeenCalledTimes(1);

    await waitFor(
      () =>
        expect(getAdminProductsMock).toHaveBeenLastCalledWith({
          page: 1,
          pageSize: 20,
          search: 'desk',
          categoryId: undefined,
          sortBy: 'name',
          sortOrder: 'asc',
          isActive: true,
        }),
      { timeout: 2000 },
    );

    expect(getAdminProductsMock).toHaveBeenCalledTimes(2);
  });

  it('filters by category and resets to page 1', async () => {
    getAdminProductsMock.mockResolvedValue(
      makePage({ totalCount: 45, totalPages: 3 }),
    );

    renderProducts();
    await screen.findByText('Desk Lamp');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() =>
      expect(getAdminProductsMock).toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 20,
        search: undefined,
        categoryId: undefined,
        sortBy: 'name',
        sortOrder: 'asc',
        isActive: true,
      }),
    );

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: '2' },
    });

    await waitFor(() =>
      expect(getAdminProductsMock).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
        search: undefined,
        categoryId: 2,
        sortBy: 'name',
        sortOrder: 'asc',
        isActive: true,
      }),
    );
  });

  it('switches between Active, Inactive and All status tabs', async () => {
    renderProducts();
    await screen.findByText('Desk Lamp');

    fireEvent.click(screen.getByRole('tab', { name: 'Inactive' }));
    await waitFor(() =>
      expect(getAdminProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, isActive: false }),
      ),
    );

    fireEvent.click(screen.getByRole('tab', { name: 'All products' }));
    await waitFor(() =>
      expect(getAdminProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, isActive: undefined }),
      ),
    );
  });

  it('shows an empty state when there are no products', async () => {
    getAdminProductsMock.mockResolvedValue(makePage({ items: [] }));

    renderProducts();

    expect(await screen.findByText('No products yet')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Add a product' }),
    ).toHaveAttribute('href', '/admin/products/new');
  });

  it('shows a different empty state on the Inactive tab', async () => {
    getAdminProductsMock.mockResolvedValue(makePage({ items: [] }));

    renderProducts();
    await screen.findByText('No products yet');

    fireEvent.click(screen.getByRole('tab', { name: 'Inactive' }));

    expect(await screen.findByText('No inactive products')).toBeInTheDocument();
  });

  it('shows a load error and can retry', async () => {
    const loadError: NormalizedApiError = {
      kind: 'server',
      status: 500,
      detail: 'An unexpected error occurred.',
      isRetryable: true,
    };
    getAdminProductsMock.mockRejectedValueOnce(loadError);

    renderProducts();

    expect(
      await screen.findByText('Could not load products'),
    ).toBeInTheDocument();
    expect(screen.getByText('An unexpected error occurred.')).toBeInTheDocument();

    const retry = screen.getByRole('button', { name: 'Try again' });

    getAdminProductsMock.mockResolvedValueOnce(makePage());
    fireEvent.click(retry);

    expect(await screen.findByText('Desk Lamp')).toBeInTheDocument();
  });

  it('deactivates a product after confirmation and refreshes the list', async () => {
    const { container } = renderProducts();

    await screen.findByText('Desk Lamp');
    expect(getAdminProductsMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));

    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Deactivate product',
      }),
    );

    await waitFor(() => expect(deactivateProductMock).toHaveBeenCalledWith(42));
    await waitFor(() => expect(getAdminProductsMock).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText('Product deactivated'),
    ).toBeInTheDocument();
  });

  it('shows inactive products in the Inactive tab and reactivates after confirmation', async () => {
    getAdminProductsMock.mockResolvedValue(
      makePage({ items: [makeProduct({ isActive: false })] }),
    );
    const { container } = renderProducts();

    await screen.findByText('Desk Lamp');
    fireEvent.click(screen.getByRole('tab', { name: 'Inactive' }));

    expect(await screen.findByText('Inactive', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reactivate/ }));

    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();
    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Reactivate product',
      }),
    );

    await waitFor(() => expect(reactivateProductMock).toHaveBeenCalledWith(42));
    expect(
      await screen.findByText('Product reactivated'),
    ).toBeInTheDocument();
  });
});
