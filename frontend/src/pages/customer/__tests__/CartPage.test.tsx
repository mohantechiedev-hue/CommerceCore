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

vi.mock('../../../api/cart/cartApi', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItem: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
}));

import {
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from '../../../api/cart/cartApi';
import type {
  CartItemResponse,
  CartResponse,
  CustomerSummary,
  NormalizedApiError,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { CartPage } from '../CartPage';

const getCartMock = vi.mocked(getCart);
const updateCartItemMock = vi.mocked(updateCartItem);
const removeCartItemMock = vi.mocked(removeCartItem);
const clearCartMock = vi.mocked(clearCart);

function makeCartItem(
  overrides: Partial<CartItemResponse> = {},
): CartItemResponse {
  return {
    id: 11,
    productId: 7,
    productName: 'Desk Lamp',
    productSku: 'LAMP-001',
    quantity: 2,
    unitPrice: 24.5,
    currentPrice: 24.5,
    lineTotal: 49,
    ...overrides,
  };
}

function makeCart(overrides: Partial<CartResponse> = {}): CartResponse {
  return {
    id: 1,
    customerId: 1,
    items: [makeCartItem()],
    subtotal: 49,
    itemCount: 2,
    uniqueItemCount: 1,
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

function renderCart(authValue: AuthContextValue = makeAuthValue()) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/cart']}>
        <CartPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

async function waitForItem() {
  return screen.findByRole('heading', { level: 2, name: 'Desk Lamp' });
}

beforeEach(() => {
  getCartMock.mockReset();
  getCartMock.mockResolvedValue(makeCart());
  updateCartItemMock.mockReset();
  removeCartItemMock.mockReset();
  clearCartMock.mockReset();
});

describe('CartPage', () => {
  it('shows a loading state while the cart is loading', async () => {
    const pending = deferred<CartResponse>();
    getCartMock.mockReturnValue(pending.promise);

    renderCart();

    expect(screen.getByLabelText('Loading cart')).toBeInTheDocument();

    await act(async () => {
      pending.resolve(makeCart());
      await pending.promise;
    });

    expect(await waitForItem()).toBeInTheDocument();
  });

  it('shows the empty state when the cart has no items', async () => {
    getCartMock.mockResolvedValue(
      makeCart({
        items: [],
        subtotal: 0,
        itemCount: 0,
        uniqueItemCount: 0,
      }),
    );

    renderCart();

    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Browse products' }),
    ).toBeInTheDocument();
  });

  it('renders items, unit prices, line totals and the summary', async () => {
    renderCart();
    await waitForItem();

    expect(screen.getByText('SKU LAMP-001')).toBeInTheDocument();
    expect(screen.getByText('Unit price: ₹24.50')).toBeInTheDocument();
    expect(screen.getByText('Line total: ₹49.00')).toBeInTheDocument();
    expect(screen.getByText('2 items in your cart.')).toBeInTheDocument();

    const summary = screen.getByLabelText('Order summary');
    expect(within(summary).getByText('Subtotal')).toBeInTheDocument();
    expect(within(summary).getByText('Total')).toBeInTheDocument();
    expect(within(summary).getAllByText('₹49.00')).toHaveLength(2);
    expect(
      within(summary).getByText('Shipping and taxes are not included.'),
    ).toBeInTheDocument();
  });

  it('updates a quantity and refreshes the cart totals', async () => {
    const updatedCart = makeCart({
      items: [makeCartItem({ quantity: 3, lineTotal: 73.5 })],
      subtotal: 73.5,
      itemCount: 3,
    });

    getCartMock.mockReset();
    getCartMock
      .mockResolvedValueOnce(makeCart())
      .mockResolvedValueOnce(updatedCart);
    updateCartItemMock.mockResolvedValue(
      makeCartItem({ quantity: 3, lineTotal: 73.5 }),
    );

    renderCart();
    await waitForItem();

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() =>
      expect(updateCartItemMock).toHaveBeenCalledWith(11, { quantity: 3 }),
    );

    expect(await screen.findByText('Line total: ₹73.50')).toBeInTheDocument();
    expect(screen.getByText('3 items in your cart.')).toBeInTheDocument();
    expect(getCartMock).toHaveBeenCalledTimes(2);
  });

  it('rejects a quantity below one without calling the API', async () => {
    renderCart();
    await waitForItem();

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    expect(
      await screen.findByText('Quantity must be at least 1.'),
    ).toBeInTheDocument();
    expect(updateCartItemMock).not.toHaveBeenCalled();
  });

  it('shows a stock conflict when an update is rejected', async () => {
    updateCartItemMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: 'Only 5 units of Desk Lamp are available.',
        isRetryable: false,
      }),
    );

    renderCart();
    await waitForItem();

    fireEvent.change(screen.getByLabelText('Quantity'), {
      target: { value: '99' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    expect(
      await screen.findByText('Only 5 units of Desk Lamp are available.'),
    ).toBeInTheDocument();
    expect(updateCartItemMock).toHaveBeenCalledWith(11, { quantity: 99 });
    expect(screen.getByText('Line total: ₹49.00')).toBeInTheDocument();
  });

  it('removes an item and shows the empty cart afterwards', async () => {
    getCartMock.mockReset();
    getCartMock
      .mockResolvedValueOnce(makeCart())
      .mockResolvedValueOnce(
        makeCart({
          items: [],
          subtotal: 0,
          itemCount: 0,
          uniqueItemCount: 0,
        }),
      );
    removeCartItemMock.mockResolvedValue(undefined);

    renderCart();
    await waitForItem();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(removeCartItemMock).toHaveBeenCalledWith(11));
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  });

  it('shows an error when removal fails and keeps the item', async () => {
    removeCartItemMock.mockRejectedValue(
      makeError({
        kind: 'network',
        status: undefined,
        detail: 'Network error',
        isRetryable: true,
      }),
    );

    renderCart();
    await waitForItem();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(
      await screen.findByText(
        'We could not reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Desk Lamp' })).toBeInTheDocument();
  });

  it('shows an error state and retries loading the cart', async () => {
    getCartMock.mockReset();
    getCartMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeCart());

    renderCart();

    expect(await screen.findByText('Could not load cart')).toBeInTheDocument();
    expect(
      screen.getByText('Something went wrong on our side. Please try again.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await waitForItem()).toBeInTheDocument();
    expect(getCartMock).toHaveBeenCalledTimes(2);
  });

  it('explains that administrators cannot use the customer cart', () => {
    renderCart(makeAuthValue({ user: makeCustomer({ role: 'Admin' }) }));

    expect(screen.getByText('Customer cart only')).toBeInTheDocument();
    expect(
      screen.getByText(/Administrator accounts cannot use the customer shopping cart/),
    ).toBeInTheDocument();
    expect(getCartMock).not.toHaveBeenCalled();
  });

  it('explains that staff accounts cannot use the customer cart', () => {
    renderCart(makeAuthValue({ user: makeCustomer({ role: 'Staff' }) }));

    expect(screen.getByText('Customer cart only')).toBeInTheDocument();
    expect(
      screen.getByText(/Staff accounts cannot use the customer shopping cart/),
    ).toBeInTheDocument();
    expect(getCartMock).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor to sign in', () => {
    renderCart(makeAuthValue({ isAuthenticated: false, user: null }));

    expect(screen.getByText('Sign in required')).toBeInTheDocument();
    expect(getCartMock).not.toHaveBeenCalled();
  });

  it('clears the cart only after confirmation and shows the empty state', async () => {
    clearCartMock.mockResolvedValue(undefined);
    const { container } = renderCart();
    await waitForItem();

    fireEvent.click(screen.getByRole('button', { name: 'Clear cart' }));
    expect(clearCartMock).not.toHaveBeenCalled();

    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();
    expect(
      within(dialog as HTMLElement).getByRole('heading', { name: 'Clear cart?' }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', { name: 'Clear cart' }),
    );

    await waitFor(() => expect(clearCartMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
    expect(screen.getByText('Cart cleared')).toBeInTheDocument();
    expect(screen.getByText('Your cart has been cleared.')).toBeInTheDocument();
  });

  it('does not clear the cart when the dialog is cancelled', async () => {
    const { container } = renderCart();
    await waitForItem();

    fireEvent.click(screen.getByRole('button', { name: 'Clear cart' }));
    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', { name: 'Cancel' }),
    );

    expect(clearCartMock).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 2, name: 'Desk Lamp' })).toBeInTheDocument();
  });

  it('shows an error if clearing the cart fails and keeps the items', async () => {
    clearCartMock.mockRejectedValue(makeError());
    const { container } = renderCart();
    await waitForItem();

    fireEvent.click(screen.getByRole('button', { name: 'Clear cart' }));
    const dialog = container.querySelector('dialog[open]');
    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', { name: 'Clear cart' }),
    );

    expect(
      await screen.findByText('Could not clear cart'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Something went wrong on our side. Please try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Desk Lamp' })).toBeInTheDocument();
  });
});
