import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/catalog/catalogApi', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
  getCategories: vi.fn(),
}));

import { getCategories, getProducts } from '../../../api/catalog/catalogApi';
import type {
  CategoryResponse,
  NormalizedApiError,
  PagedResponse,
  ProductResponse,
} from '../../../api/types';
import { ProductListPage } from '../ProductListPage';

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

function makeCategory(
  overrides: Partial<CategoryResponse> = {},
): CategoryResponse {
  return {
    id: 2,
    name: 'Lighting',
    description: null,
    isActive: true,
    ...overrides,
  };
}

function makePaged(
  items: ProductResponse[],
  overrides: Partial<PagedResponse<ProductResponse>> = {},
): PagedResponse<ProductResponse> {
  return {
    items,
    page: 1,
    pageSize: 12,
    totalCount: items.length,
    totalPages: items.length === 0 ? 0 : 1,
    ...overrides,
  };
}

function makeError(
  overrides: Partial<NormalizedApiError> = {},
): NormalizedApiError {
  return {
    kind: 'server',
    status: 500,
    detail: 'An unexpected error occurred.',
    isRetryable: true,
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

function renderPage(initialEntry = '/products') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ProductListPage />
    </MemoryRouter>,
  );
}

function productHeading(name: string) {
  return screen.findByRole('heading', { level: 2, name });
}

beforeEach(() => {
  getProductsMock.mockReset();
  getCategoriesMock.mockReset();
  getCategoriesMock.mockResolvedValue([makeCategory()]);
  getProductsMock.mockResolvedValue(makePaged([makeProduct()]));
});

describe('ProductListPage', () => {
  it('renders products returned by the API', async () => {
    renderPage();

    await productHeading('Desk Lamp');

    const card = screen
      .getByRole('heading', { level: 2, name: 'Desk Lamp' })
      .closest('li');
    expect(card).not.toBeNull();

    const cardScope = within(card as HTMLElement);
    expect(cardScope.getByText('Lighting')).toBeInTheDocument();
    expect(cardScope.getByText('₹24.50')).toBeInTheDocument();
    expect(cardScope.getByText('In stock')).toBeInTheDocument();
    expect(
      screen.getByText(/Showing 1–1 of 1 product/),
    ).toBeInTheDocument();
  });

  it('shows the product image when the API provides one', async () => {
    getProductsMock.mockResolvedValue(
      makePaged([
        makeProduct({ imageUrl: '/uploads/products/lamp.png' }),
      ]),
    );

    renderPage();

    const image = await screen.findByRole('img', { name: 'Desk Lamp' });
    expect(image).toHaveAttribute('src', '/uploads/products/lamp.png');
    expect(image).toHaveAttribute('loading', 'lazy');
  });

  it('keeps the placeholder when a product has no image', async () => {
    renderPage();

    await productHeading('Desk Lamp');

    expect(
      screen.queryByRole('img', { name: 'Desk Lamp' }),
    ).not.toBeInTheDocument();
  });

  it('shows a loading state while products are loading', async () => {
    const pending = deferred<PagedResponse<ProductResponse>>();
    getProductsMock.mockReturnValue(pending.promise);

    renderPage();

    expect(screen.getByLabelText('Loading products')).toBeInTheDocument();

    await act(async () => {
      pending.resolve(makePaged([makeProduct()]));
      await pending.promise;
    });

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
  });

  it('shows the empty state when the catalogue is empty', async () => {
    getProductsMock.mockResolvedValue(
      makePaged([], { totalCount: 0, totalPages: 0 }),
    );

    renderPage();

    expect(await screen.findByText('No products yet')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to home' }),
    ).toBeInTheDocument();
  });

  it('shows an error state and retries the request', async () => {
    getProductsMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makePaged([makeProduct()]));

    renderPage();

    expect(await screen.findByText('Could not load products')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
    expect(getProductsMock).toHaveBeenCalledTimes(2);
  });

  it('searches products by term and resets to the first page', async () => {
    renderPage();
    await productHeading('Desk Lamp');

    fireEvent.change(screen.getByLabelText('Search products'), {
      target: { value: '  lamp  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() =>
      expect(getProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'lamp', page: 1 }),
      ),
    );
  });

  it('filters by category and can return to all products', async () => {
    renderPage();
    await productHeading('Desk Lamp');

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: '2' },
    });

    await waitFor(() =>
      expect(getProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoryId: 2, page: 1 }),
      ),
    );

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: '' },
    });

    await waitFor(() =>
      expect(getProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoryId: undefined, page: 1 }),
      ),
    );
  });

  it('applies a category id from the home page link on first load', async () => {
    renderPage('/products?category=2');
    await productHeading('Desk Lamp');

    expect(getProductsMock).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: 2, page: 1 }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('Category')).toHaveValue('2'),
    );
  });

  it('paginates to the next page', async () => {
    getProductsMock.mockImplementation(async (params = {}) => {
      if (params.page === 2) {
        return makePaged([makeProduct({ id: 2, name: 'Desk Chair' })], {
          page: 2,
          totalCount: 13,
          totalPages: 2,
        });
      }

      return makePaged([makeProduct()], {
        page: 1,
        totalCount: 13,
        totalPages: 2,
      });
    });

    renderPage();
    await productHeading('Desk Lamp');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Desk Chair' }),
    ).toBeInTheDocument();
    expect(getProductsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 }),
    );
  });

  it('preserves the backend product order', async () => {
    getProductsMock.mockResolvedValue(
      makePaged([
        makeProduct({ id: 1, name: 'Alpha' }),
        makeProduct({ id: 2, name: 'Zulu' }),
      ]),
    );

    renderPage();
    await productHeading('Alpha');

    const names = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);

    expect(names).toEqual(['Alpha', 'Zulu']);
  });

  it('still shows products when categories cannot be loaded', async () => {
    getCategoriesMock.mockRejectedValue(makeError());

    renderPage();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Categories unavailable')).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'All products' }),
    ).toBeInTheDocument();
  });

  it('shows a filtered empty state and clears the filters', async () => {
    getProductsMock
      .mockResolvedValueOnce(makePaged([makeProduct()]))
      .mockResolvedValueOnce(makePaged([], { totalCount: 0, totalPages: 0 }));

    renderPage();
    await productHeading('Desk Lamp');

    fireEvent.change(screen.getByLabelText('Search products'), {
      target: { value: 'zzz' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(
      await screen.findByText('No products match your search'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() =>
      expect(getProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: undefined,
          categoryId: undefined,
          page: 1,
        }),
      ),
    );
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
  });

  it('shows active filter chips with the search term and formatted prices', async () => {
    renderPage('/products?search=lamp&minPrice=500&maxPrice=1500');
    await productHeading('Desk Lamp');

    expect(screen.getByText('Search: "lamp"')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Remove Min price: ₹500.00' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Remove Max price: ₹1,500.00' }),
    ).toBeInTheDocument();
  });

  it('blocks a price range where the minimum exceeds the maximum', async () => {
    renderPage();
    await productHeading('Desk Lamp');
    expect(getProductsMock).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Min price (₹)'), {
      target: { value: '900' },
    });
    fireEvent.change(screen.getByLabelText('Max price (₹)'), {
      target: { value: '100' },
    });

    expect(
      screen.getByText('Minimum price cannot be greater than maximum price.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(getProductsMock).toHaveBeenCalledTimes(1);
  });
});
