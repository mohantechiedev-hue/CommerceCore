import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/orders/ordersApi', () => ({
  getMyOrder: vi.fn(),
}));

import { getMyOrder } from '../../../api/orders/ordersApi';
import type {
  CustomerSummary,
  NormalizedApiError,
  OrderResponse,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { OrderDetailsPage } from '../OrderDetailsPage';

const getMyOrderMock = vi.mocked(getMyOrder);

function makeOrder(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: 12,
    customerId: 1,
    status: 'Confirmed',
    subtotal: 49,
    items: [
      {
        id: 21,
        productId: 7,
        productName: 'Desk Lamp',
        productSku: 'LAMP-001',
        quantity: 2,
        unitPrice: 24.5,
        lineTotal: 49,
      },
    ],
    shippingAddress: {
      label: 'Home',
      street: '1 Test Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'India',
    },
    createdAtUtc: '2026-12-07T10:00:00Z',
    updatedAtUtc: '2026-12-07T10:05:00Z',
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

function renderDetails(
  authValue: AuthContextValue = makeAuthValue(),
  options: { justPlaced?: boolean; orderId?: string } = {},
) {
  const entry = {
    pathname: `/orders/${options.orderId ?? '12'}`,
    state: options.justPlaced ? { justPlaced: true } : null,
  };

  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/orders/:orderId" element={<OrderDetailsPage />} />
          <Route path="/orders" element={<div>Order list</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  getMyOrderMock.mockReset();
  getMyOrderMock.mockResolvedValue(makeOrder());
});

describe('OrderDetailsPage', () => {
  it('shows a loading state', () => {
    getMyOrderMock.mockReturnValue(new Promise(() => {}));

    renderDetails();

    expect(screen.getByLabelText('Loading order')).toBeInTheDocument();
  });

  it('renders the order, items, INR totals and shipping snapshot', async () => {
    renderDetails();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order #12' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Desk Lamp')).toBeInTheDocument();
    expect(screen.getByText(/SKU LAMP-001 · Qty 2/)).toBeInTheDocument();
    expect(screen.getByText(/₹24\.50 each/)).toBeInTheDocument();
    expect(screen.getAllByText('₹49.00')).toHaveLength(3);
    expect(screen.getByText('1 Test Street')).toBeInTheDocument();
    expect(screen.getByText('Bengaluru, Karnataka 560001')).toBeInTheDocument();
    expect(screen.getByText('India')).toBeInTheDocument();
    expect(getMyOrderMock).toHaveBeenCalledWith(12);
  });

  it('shows the just-placed confirmation banner', async () => {
    renderDetails(makeAuthValue(), { justPlaced: true });

    expect(await screen.findByText('Order placed')).toBeInTheDocument();
    expect(
      screen.getByText(/No online payment was collected/),
    ).toBeInTheDocument();
  });

  it('does not show the confirmation after a plain reload', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });
    expect(screen.queryByText('Order placed')).not.toBeInTheDocument();
  });

  it('shows a not-found message for a 404', async () => {
    getMyOrderMock.mockRejectedValue(
      makeError({
        kind: 'unknown',
        status: 404,
        detail: 'Request failed',
        isRetryable: false,
      }),
    );

    renderDetails();

    expect(await screen.findByText('Order not found')).toBeInTheDocument();
    expect(
      screen.getByText(
        'This order does not exist or does not belong to your account.',
      ),
    ).toBeInTheDocument();
  });

  it('retries a retryable load failure', async () => {
    getMyOrderMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeOrder());

    renderDetails();

    expect(
      await screen.findByText('Could not load order'),
    ).toBeInTheDocument();

    screen.getByRole('button', { name: 'Try again' }).click();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order #12' }),
    ).toBeInTheDocument();
  });

  it('explains that administrators cannot open customer order pages', () => {
    renderDetails(makeAuthValue({ user: makeCustomer({ role: 'Admin' }) }));

    expect(screen.getByText('Customer orders only')).toBeInTheDocument();
    expect(getMyOrderMock).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor to sign in', () => {
    renderDetails(makeAuthValue({ isAuthenticated: false, user: null }));

    expect(screen.getByText('Sign in required')).toBeInTheDocument();
    expect(getMyOrderMock).not.toHaveBeenCalled();
  });
});
