import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/cart/cartApi', () => ({
  getCart: vi.fn(),
}));

vi.mock('../../../api/customers/addressesApi', () => ({
  getMyAddresses: vi.fn(),
  createAddress: vi.fn(),
}));

vi.mock('../../../api/orders/ordersApi', () => ({
  createOrder: vi.fn(),
}));

import { getCart } from '../../../api/cart/cartApi';
import {
  createAddress,
  getMyAddresses,
} from '../../../api/customers/addressesApi';
import { createOrder } from '../../../api/orders/ordersApi';
import type {
  AddressResponse,
  CartResponse,
  CustomerSummary,
  NormalizedApiError,
  OrderResponse,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { CheckoutPage } from '../CheckoutPage';

const getCartMock = vi.mocked(getCart);
const getMyAddressesMock = vi.mocked(getMyAddresses);
const createAddressMock = vi.mocked(createAddress);
const createOrderMock = vi.mocked(createOrder);

function makeCart(overrides: Partial<CartResponse> = {}): CartResponse {
  return {
    id: 1,
    customerId: 1,
    items: [
      {
        id: 11,
        productId: 7,
        productName: 'Desk Lamp',
        productSku: 'LAMP-001',
        quantity: 2,
        unitPrice: 24.5,
        currentPrice: 24.5,
        lineTotal: 49,
      },
    ],
    subtotal: 49,
    itemCount: 2,
    uniqueItemCount: 1,
    ...overrides,
  };
}

function makeAddress(
  overrides: Partial<AddressResponse> = {},
): AddressResponse {
  return {
    id: 5,
    label: 'Home',
    street: '1 Test Street',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'India',
    isDefault: true,
    ...overrides,
  };
}

function makeOrder(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: 12,
    customerId: 1,
    status: 'Pending',
    subtotal: 49,
    items: [],
    shippingAddress: null,
    createdAtUtc: '2026-12-07T10:00:00Z',
    updatedAtUtc: '2026-12-07T10:00:00Z',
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderCheckout(authValue: AuthContextValue = makeAuthValue()) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders/:orderId" element={<div>Order page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  getCartMock.mockReset();
  getCartMock.mockResolvedValue(makeCart());
  getMyAddressesMock.mockReset();
  getMyAddressesMock.mockResolvedValue([makeAddress()]);
  createAddressMock.mockReset();
  createOrderMock.mockReset();
});

describe('CheckoutPage', () => {
  it('shows a loading state while the cart and addresses load', async () => {
    const pending = deferred<CartResponse>();
    getCartMock.mockReturnValue(pending.promise);

    renderCheckout();

    expect(screen.getByLabelText('Loading checkout')).toBeInTheDocument();

    await act(async () => {
      pending.resolve(makeCart());
      await pending.promise;
    });

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
  });

  it('shows the empty cart state and prevents checkout', async () => {
    getCartMock.mockResolvedValue(
      makeCart({
        items: [],
        subtotal: 0,
        itemCount: 0,
        uniqueItemCount: 0,
      }),
    );

    renderCheckout();

    expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Place order' }),
    ).not.toBeInTheDocument();
  });

  it('renders items and INR totals from the broker-owned cart', async () => {
    renderCheckout();

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/SKU LAMP-001 · Qty 2/)).toBeInTheDocument();
    expect(screen.getByText('₹24.50 each')).toBeInTheDocument();
    expect(screen.getAllByText('₹49.00')).toHaveLength(3);

    const summary = screen.getByLabelText('Order summary');
    expect(within(summary).getByText('Subtotal')).toBeInTheDocument();
    expect(within(summary).getByText('Total')).toBeInTheDocument();
    expect(
      within(summary).getByText('Shipping and taxes are not included.'),
    ).toBeInTheDocument();
  });

  it('preselects the default address and places the order with it', async () => {
    createOrderMock.mockResolvedValue(makeOrder());

    renderCheckout();
    await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' });

    expect(screen.getByLabelText(/Home/)).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Place order' }));

    await waitFor(() =>
      expect(createOrderMock).toHaveBeenCalledWith({ shippingAddressId: 5 }),
    );
    expect(await screen.findByText('Order page')).toBeInTheDocument();
  });

  it('does not place a second order when the button is clicked twice', async () => {
    const pending = deferred<OrderResponse>();
    createOrderMock.mockReturnValue(pending.promise);

    renderCheckout();
    await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' });

    const button = screen.getByRole('button', { name: 'Place order' });
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(createOrderMock).toHaveBeenCalledTimes(1));

    await act(async () => {
      pending.resolve(makeOrder());
      await pending.promise;
    });
  });

  it('requires an address when none is saved', async () => {
    getMyAddressesMock.mockResolvedValue([]);

    renderCheckout();
    await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' });

    expect(
      await screen.findByText('No delivery address yet'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled();
  });

  it('adds a delivery address inline when none exists', async () => {
    getMyAddressesMock.mockResolvedValue([]);
    createAddressMock.mockResolvedValue(makeAddress({ id: 9 }));

    renderCheckout();
    await screen.findByText('No delivery address yet');

    fireEvent.click(
      screen.getByRole('button', { name: 'Add delivery address' }),
    );

    fireEvent.change(screen.getByLabelText(/^Label/), {
      target: { value: 'Home' },
    });
    fireEvent.change(screen.getByLabelText(/^Street/), {
      target: { value: '1 Test Street' },
    });
    fireEvent.change(screen.getByLabelText(/^City/), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(screen.getByLabelText(/^State/), {
      target: { value: 'Karnataka' },
    });
    fireEvent.change(screen.getByLabelText(/^Postal code/), {
      target: { value: '560001' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save address' }));

    await waitFor(() =>
      expect(createAddressMock).toHaveBeenCalledWith(
        expect.objectContaining({
          label: 'Home',
          city: 'Bengaluru',
          country: 'India',
          isDefault: true,
        }),
      ),
    );

    expect(
      await screen.findByRole('radio', { name: /Home/ }),
    ).toBeChecked();
  });

  it('shows a stock conflict and refreshes the cart', async () => {
    createOrderMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: 'Only 1 unit of Desk Lamp is available.',
        isRetryable: false,
      }),
    );

    renderCheckout();
    await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(
      await screen.findByText('Only 1 unit of Desk Lamp is available.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Order could not be placed')).toBeInTheDocument();
    expect(getCartMock).toHaveBeenCalledTimes(2);
  });

  it('shows the backend message when no address is usable', async () => {
    createOrderMock.mockRejectedValue(
      makeError({
        kind: 'validation',
        status: 400,
        detail: 'A delivery address is required before placing an order.',
        isRetryable: false,
      }),
    );

    renderCheckout();
    await screen.findByRole('heading', { level: 3, name: 'Desk Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByText('Order needs attention')).toBeInTheDocument();
    expect(
      screen.getByText(
        'A delivery address is required before placing an order.',
      ),
    ).toBeInTheDocument();
  });

  it('explains that administrators cannot check out', () => {
    renderCheckout(makeAuthValue({ user: makeCustomer({ role: 'Admin' }) }));

    expect(screen.getByText('Customer checkout only')).toBeInTheDocument();
    expect(getCartMock).not.toHaveBeenCalled();
    expect(getMyAddressesMock).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor to sign in', () => {
    renderCheckout(makeAuthValue({ isAuthenticated: false, user: null }));

    expect(screen.getByText('Sign in required')).toBeInTheDocument();
    expect(getCartMock).not.toHaveBeenCalled();
  });
});
