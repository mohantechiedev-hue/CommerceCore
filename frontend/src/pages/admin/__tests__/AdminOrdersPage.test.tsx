import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  getAdminOrders: vi.fn(),
}));

import { getAdminOrders } from '../../../api/admin/adminApi';
import type {
  NormalizedApiError,
  OrderResponse,
  PagedResponse,
} from '../../../api/types';
import { formatOrderDate } from '../../../utils/orderStatus';
import { AdminOrdersPage } from '../AdminOrdersPage';

const getAdminOrdersMock = vi.mocked(getAdminOrders);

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
    pageSize: 20,
    totalCount: 1,
    totalPages: 1,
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

function renderOrders() {
  return render(
    <MemoryRouter initialEntries={['/admin/orders']}>
      <Routes>
        <Route path="/admin/orders" element={<AdminOrdersPage />} />
        <Route
          path="/admin/orders/:orderId"
          element={<div>Admin order details</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getAdminOrdersMock.mockReset();
  getAdminOrdersMock.mockResolvedValue(makePage());
});

describe('AdminOrdersPage', () => {
  it('shows a loading state', () => {
    const pending = deferred<PagedResponse<OrderResponse>>();
    getAdminOrdersMock.mockReturnValue(pending.promise);

    renderOrders();

    expect(screen.getByLabelText('Loading orders')).toBeInTheDocument();
  });

  it('renders an order with customer, date, INR subtotal and status badge', async () => {
    const order = makeOrder();
    renderOrders();

    expect(await screen.findByText('Order #12')).toBeInTheDocument();
    expect(
      screen.getByText(`Customer #${order.customerId} · 2 units`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Placed ${formatOrderDate(order.createdAtUtc)}`),
    ).toBeInTheDocument();
    expect(screen.getByText('₹49.00')).toBeInTheDocument();

    // The status text also exists as a filter option, so scope to the badge.
    expect(screen.getByText('Pending', { selector: '.badge' })).toHaveClass(
      'badge--warning',
    );
  });

  it('filters orders by status', async () => {
    renderOrders();
    await screen.findByText('Order #12');

    fireEvent.change(screen.getByLabelText('Filter orders by status'), {
      target: { value: 'Shipped' },
    });

    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
        status: 'Shipped',
      }),
    );
  });

  it('resets to page 1 when the status filter changes', async () => {
    getAdminOrdersMock.mockResolvedValue(
      makePage({ totalCount: 25, totalPages: 2 }),
    );

    renderOrders();
    await screen.findByText('Order #12');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 20,
        status: undefined,
      }),
    );

    fireEvent.change(screen.getByLabelText('Filter orders by status'), {
      target: { value: 'Pending' },
    });

    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
        status: 'Pending',
      }),
    );
  });

  it('pages forward and back', async () => {
    getAdminOrdersMock.mockResolvedValue(
      makePage({ totalCount: 25, totalPages: 2 }),
    );

    renderOrders();
    await screen.findByText('Order #12');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 20,
        status: undefined,
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Previous/ }));

    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
        status: undefined,
      }),
    );
  });

  it('navigates to the admin order details page', async () => {
    renderOrders();

    const viewLink = await screen.findByRole('link', { name: 'View order' });
    expect(viewLink).toHaveAttribute('href', '/admin/orders/12');

    expect(screen.getByRole('link', { name: 'Order #12' })).toHaveAttribute(
      'href',
      '/admin/orders/12',
    );

    fireEvent.click(viewLink);

    expect(await screen.findByText('Admin order details')).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    getAdminOrdersMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makePage());

    renderOrders();

    expect(await screen.findByText('Could not load order')).toBeInTheDocument();
    expect(
      screen.getByText('An unexpected error occurred.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Order #12')).toBeInTheDocument();
    expect(getAdminOrdersMock).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when there are no orders', async () => {
    getAdminOrdersMock.mockResolvedValue(
      makePage({ items: [], totalCount: 0, totalPages: 0 }),
    );

    renderOrders();

    expect(await screen.findByText('No orders found')).toBeInTheDocument();
    expect(
      screen.getByText('No orders have been placed yet.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to dashboard' }),
    ).toHaveAttribute('href', '/admin');
  });

  it('shows a filter-specific empty state', async () => {
    getAdminOrdersMock.mockResolvedValue(
      makePage({ items: [], totalCount: 0, totalPages: 0 }),
    );

    renderOrders();
    await screen.findByText('No orders found');

    fireEvent.change(screen.getByLabelText('Filter orders by status'), {
      target: { value: 'Delivered' },
    });

    expect(
      await screen.findByText('No orders with status "Delivered".'),
    ).toBeInTheDocument();
  });

  it('debounces the order-number search and resets to page 1', async () => {
    getAdminOrdersMock.mockResolvedValue(
      makePage({ totalCount: 25, totalPages: 2 }),
    );

    renderOrders();
    await screen.findByText('Order #12');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 20,
        status: undefined,
      }),
    );

    const search = screen.getByLabelText('Search');
    fireEvent.change(search, { target: { value: '1' } });
    fireEvent.change(search, { target: { value: '12' } });

    // Nothing is sent while the user is still typing.
    expect(getAdminOrdersMock).toHaveBeenCalledTimes(2);

    await waitFor(
      () =>
        expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
          page: 1,
          pageSize: 20,
          status: undefined,
          search: '12',
        }),
      { timeout: 2000 },
    );
    expect(getAdminOrdersMock).toHaveBeenCalledTimes(3);
  });

  it('searches together with the status filter and clears the search', async () => {
    renderOrders();
    await screen.findByText('Order #12');

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: '  12  ' },
    });
    fireEvent.change(screen.getByLabelText('Filter orders by status'), {
      target: { value: 'Pending' },
    });

    await waitFor(
      () =>
        expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
          page: 1,
          pageSize: 20,
          status: 'Pending',
          search: '12',
        }),
      { timeout: 2000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    await waitFor(() =>
      expect(getAdminOrdersMock).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
        status: 'Pending',
      }),
    );
    expect(screen.getByLabelText('Search')).toHaveValue('');
  });

  it('shows a useful empty state for a search with no results', async () => {
    getAdminOrdersMock.mockResolvedValue(
      makePage({ items: [], totalCount: 0, totalPages: 0 }),
    );

    renderOrders();
    await screen.findByText('No orders found');

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: '99999' },
    });
    fireEvent.change(screen.getByLabelText('Filter orders by status'), {
      target: { value: 'Shipped' },
    });

    expect(
      await screen.findByText(
        'No orders match order number "99999" with status "Shipped".',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Clear filters' }),
    ).toBeInTheDocument();
  });

  it('does not let a stale response overwrite a newer filter result', async () => {
    const firstRequest = deferred<PagedResponse<OrderResponse>>();
    const secondRequest = deferred<PagedResponse<OrderResponse>>();

    getAdminOrdersMock
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise);

    renderOrders();

    // Change the filter while the first request is still in flight.
    fireEvent.change(screen.getByLabelText('Filter orders by status'), {
      target: { value: 'Confirmed' },
    });

    await act(async () => {
      secondRequest.resolve(
        makePage({
          items: [makeOrder({ id: 22, status: 'Confirmed' })],
        }),
      );
    });

    expect(await screen.findByText('Order #22')).toBeInTheDocument();

    // The older request finishes last; its result must be ignored.
    await act(async () => {
      firstRequest.resolve(
        makePage({ items: [makeOrder({ id: 21, status: 'Pending' })] }),
      );
    });

    await waitFor(() =>
      expect(screen.queryByText('Order #21')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Order #22')).toBeInTheDocument();
  });
});
