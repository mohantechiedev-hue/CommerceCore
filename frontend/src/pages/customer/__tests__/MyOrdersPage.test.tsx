import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/orders/ordersApi', () => ({
  getMyOrders: vi.fn(),
}));

import { getMyOrders } from '../../../api/orders/ordersApi';
import type {
  CustomerSummary,
  NormalizedApiError,
  OrderResponse,
  PagedResponse,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { MyOrdersPage } from '../MyOrdersPage';

const getMyOrdersMock = vi.mocked(getMyOrders);

function makeOrder(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: 12,
    customerId: 1,
    status: 'Pending',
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
    shippingAddress: null,
    createdAtUtc: '2026-12-07T10:00:00Z',
    updatedAtUtc: '2026-12-07T10:00:00Z',
    ...overrides,
  };
}

function makePage(
  overrides: Partial<PagedResponse<OrderResponse>> = {},
): PagedResponse<OrderResponse> {
  return {
    items: [makeOrder()],
    page: 1,
    pageSize: 10,
    totalCount: 1,
    totalPages: 1,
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

function renderOrders(authValue: AuthContextValue = makeAuthValue()) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/orders']}>
        <Routes>
          <Route path="/orders" element={<MyOrdersPage />} />
          <Route path="/orders/:orderId" element={<div>Order details</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  getMyOrdersMock.mockReset();
  getMyOrdersMock.mockResolvedValue(makePage());
});

describe('MyOrdersPage', () => {
  it('shows a loading state', () => {
    const pending = deferred<PagedResponse<OrderResponse>>();
    getMyOrdersMock.mockReturnValue(pending.promise);

    renderOrders();

    expect(screen.getByLabelText('Loading orders')).toBeInTheDocument();
  });

  it('shows the empty state when there are no orders', async () => {
    getMyOrdersMock.mockResolvedValue(
      makePage({ items: [], totalCount: 0, totalPages: 0 }),
    );

    renderOrders();

    expect(await screen.findByText('No orders yet')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Browse products' }),
    ).toBeInTheDocument();
  });

  it('renders an order with status, units and INR total', async () => {
    renderOrders();

    expect(await screen.findByText('Order #12')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('2 units')).toBeInTheDocument();
    expect(screen.getByText('₹49.00')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View order' }),
    ).toHaveAttribute('href', '/orders/12');
  });

  it('requests the next page when Next is clicked', async () => {
    getMyOrdersMock
      .mockResolvedValueOnce(makePage({ totalCount: 15, totalPages: 2 }))
      .mockResolvedValueOnce(
        makePage({
          items: [makeOrder({ id: 13 })],
          page: 2,
          totalCount: 15,
          totalPages: 2,
        }),
      );

    renderOrders();
    await screen.findByText('Order #12');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() =>
      expect(getMyOrdersMock).toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 10,
      }),
    );
    expect(await screen.findByText('Order #13')).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    getMyOrdersMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makePage());

    renderOrders();

    expect(
      await screen.findByText('Could not load order'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Something went wrong on our side. Please try again.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Order #12')).toBeInTheDocument();
    expect(getMyOrdersMock).toHaveBeenCalledTimes(2);
  });

  it('explains that administrators cannot use customer orders', () => {
    renderOrders(makeAuthValue({ user: makeCustomer({ role: 'Admin' }) }));

    expect(screen.getByText('Customer orders only')).toBeInTheDocument();
    expect(getMyOrdersMock).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor to sign in', () => {
    renderOrders(makeAuthValue({ isAuthenticated: false, user: null }));

    expect(screen.getByText('Sign in required')).toBeInTheDocument();
    expect(getMyOrdersMock).not.toHaveBeenCalled();
  });
});
