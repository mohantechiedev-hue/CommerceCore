import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/catalog/catalogApi', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
  getCategories: vi.fn(),
}));

vi.mock('../../../api/cart/cartApi', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItem: vi.fn(),
  removeCartItem: vi.fn(),
}));

import { addCartItem } from '../../../api/cart/cartApi';
import { getProductById, getProducts } from '../../../api/catalog/catalogApi';
import type {
  CartItemResponse,
  CustomerSummary,
  NormalizedApiError,
  ProductResponse,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { ProductDetailsPage } from '../ProductDetailsPage';

const getProductByIdMock = vi.mocked(getProductById);
const getProductsMock = vi.mocked(getProducts);
const addCartItemMock = vi.mocked(addCartItem);

function makeProduct(
  overrides: Partial<ProductResponse> = {},
): ProductResponse {
  return {
    id: 7,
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

function makeCartItem(
  overrides: Partial<CartItemResponse> = {},
): CartItemResponse {
  return {
    id: 11,
    productId: 7,
    productName: 'Desk Lamp',
    productSku: 'LAMP-001',
    quantity: 3,
    unitPrice: 24.5,
    currentPrice: 24.5,
    lineTotal: 73.5,
    ...overrides,
  };
}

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
    user: makeCustomer(),
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
    refreshSession: vi.fn(),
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

function renderDetails(
  productId: string,
  authValue: AuthContextValue = makeAuthValue(),
) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[`/products/${productId}`]}>
        <Routes>
          <Route path="/products/:productId" element={<ProductDetailsPage />} />
          <Route path="/products" element={<div>Product list</div>} />
          <Route path="/cart" element={<div>Cart page</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

async function waitForProduct() {
  return screen.findByRole('heading', { level: 1, name: 'Desk Lamp' });
}

beforeEach(() => {
  getProductByIdMock.mockReset();
  getProductByIdMock.mockResolvedValue(makeProduct());
  getProductsMock.mockReset();
  getProductsMock.mockResolvedValue({
    items: [],
    page: 1,
    pageSize: 5,
    totalCount: 0,
    totalPages: 0,
  });
  addCartItemMock.mockReset();
  addCartItemMock.mockResolvedValue(makeCartItem());
});

describe('ProductDetailsPage', () => {
  it('shows a loading state while the product is loading', async () => {
    const pending = deferred<ProductResponse>();
    getProductByIdMock.mockReturnValue(pending.promise);

    renderDetails('7');

    expect(screen.getByLabelText('Loading product')).toBeInTheDocument();

    await act(async () => {
      pending.resolve(makeProduct());
      await pending.promise;
    });

    expect(await waitForProduct()).toBeInTheDocument();
  });

  it('renders the product details returned by the API', async () => {
    renderDetails('7');

    expect(await waitForProduct()).toBeInTheDocument();
    expect(screen.getByText('A sturdy metal desk lamp.')).toBeInTheDocument();
    expect(screen.getByText('₹24.50')).toBeInTheDocument();
    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.getByText('LAMP-001')).toBeInTheDocument();
    expect(screen.getByText('8 in stock')).toBeInTheDocument();
    expect(screen.getAllByText('Lighting')).toHaveLength(2);
    expect(getProductByIdMock).toHaveBeenCalledWith(7);
  });

  it('shows the product image when the API provides one', async () => {
    getProductByIdMock.mockResolvedValue(
      makeProduct({ imageUrl: '/uploads/products/lamp.png' }),
    );

    renderDetails('7');

    const image = await screen.findByRole('img', { name: 'Desk Lamp' });
    expect(image).toHaveAttribute('src', '/uploads/products/lamp.png');
  });

  it('keeps the placeholder when the product has no image', async () => {
    renderDetails('7');

    expect(await waitForProduct()).toBeInTheDocument();
    expect(
      screen.queryByRole('img', { name: 'Desk Lamp' }),
    ).not.toBeInTheDocument();
  });

  it('shows a not-found state for a missing product', async () => {
    getProductByIdMock.mockRejectedValue(
      makeError({
        kind: 'unknown',
        status: 404,
        detail: 'Request failed',
        isRetryable: false,
      }),
    );

    renderDetails('999');

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Product not found',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Product unavailable')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to products' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('shows an error state and retries the request', async () => {
    getProductByIdMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeProduct());

    renderDetails('7');

    expect(await screen.findByText('Could not load product')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await waitForProduct()).toBeInTheDocument();
    expect(getProductByIdMock).toHaveBeenCalledTimes(2);
  });

  it('does not call the API for an invalid product id', async () => {
    renderDetails('not-a-number');

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Product not found',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('That product link is not valid.')).toBeInTheDocument();
    expect(getProductByIdMock).not.toHaveBeenCalled();
  });

  it('adds the selected quantity to the cart', async () => {
    renderDetails('7');
    await waitForProduct();

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    await waitFor(() =>
      expect(addCartItemMock).toHaveBeenCalledWith({
        productId: 7,
        quantity: 3,
      }),
    );

    expect(
      await screen.findByText(/Added 3 .* Desk Lamp to your cart\./),
    ).toBeInTheDocument();
  });

  it('disables the add button while the request is in flight', async () => {
    const pending = deferred<CartItemResponse>();
    addCartItemMock.mockReturnValue(pending.promise);

    renderDetails('7');
    await waitForProduct();

    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(screen.getByRole('button', { name: 'Add to cart' })).toBeDisabled();

    await act(async () => {
      pending.resolve(makeCartItem({ quantity: 1 }));
      await pending.promise;
    });

    expect(
      await screen.findByText(/Added 1 .* Desk Lamp to your cart\./),
    ).toBeInTheDocument();
  });

  it('rejects a quantity above the available stock', async () => {
    renderDetails('7');
    await waitForProduct();

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: '9' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(await screen.findByText('Only 8 available.')).toBeInTheDocument();
    expect(addCartItemMock).not.toHaveBeenCalled();
  });

  it('rejects a quantity below one', async () => {
    renderDetails('7');
    await waitForProduct();

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(
      await screen.findByText('Quantity must be at least 1.'),
    ).toBeInTheDocument();
    expect(addCartItemMock).not.toHaveBeenCalled();
  });

  it('shows the backend stock conflict when the cart total is too high', async () => {
    addCartItemMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: 'Only 8 units of Desk Lamp are available.',
        isRetryable: false,
      }),
    );

    renderDetails('7');
    await waitForProduct();

    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(await screen.findByText('Could not add to cart')).toBeInTheDocument();
    expect(
      screen.getByText('Only 8 units of Desk Lamp are available.'),
    ).toBeInTheDocument();
  });

  it('asks a signed-out visitor to sign in before adding to the cart', async () => {
    renderDetails(
      '7',
      makeAuthValue({ isAuthenticated: false, user: null }),
    );
    await waitForProduct();

    expect(screen.getByText('Sign in to add to cart')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add to cart' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('does not offer the customer cart to an administrator', async () => {
    renderDetails(
      '7',
      makeAuthValue({ user: makeCustomer({ role: 'Admin' }) }),
    );
    await waitForProduct();

    expect(
      screen.getByText(
        'Administrator accounts cannot use the customer shopping cart.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add to cart' }),
    ).not.toBeInTheDocument();
  });

  it('does not offer the customer cart to a staff account', async () => {
    renderDetails(
      '7',
      makeAuthValue({ user: makeCustomer({ role: 'Staff' }) }),
    );
    await waitForProduct();

    expect(
      screen.getByText(
        'Staff accounts cannot use the customer shopping cart.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add to cart' }),
    ).not.toBeInTheDocument();
  });

  it('shows an out-of-stock message instead of the add form', async () => {
    getProductByIdMock.mockResolvedValue(makeProduct({ stockQuantity: 0 }));

    renderDetails('7');
    await waitForProduct();

    expect(
      screen.getByText(/currently out of stock/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add to cart' }),
    ).not.toBeInTheDocument();
  });
});
