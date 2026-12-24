import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  getAdminOrder: vi.fn(),
  updateOrderStatus: vi.fn(),
}));

import {
  getAdminOrder,
  updateOrderStatus,
} from '../../../api/admin/adminApi';
import type { NormalizedApiError, OrderResponse } from '../../../api/types';
import { formatOrderDate } from '../../../utils/orderStatus';
import { AdminOrderDetailsPage } from '../AdminOrderDetailsPage';

const getAdminOrderMock = vi.mocked(getAdminOrder);
const updateOrderStatusMock = vi.mocked(updateOrderStatus);

function makeOrder(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: 12,
    customerId: 7,
    status: 'Shipped',
    subtotal: 39.98,
    items: [
      {
        id: 21,
        productId: 3,
        productName: 'Desk Lamp',
        productSku: 'LAMP-001',
        quantity: 2,
        unitPrice: 19.99,
        lineTotal: 39.98,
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

function renderDetails(orderId = '12') {
  return render(
    <MemoryRouter initialEntries={[`/admin/orders/${orderId}`]}>
      <Routes>
        <Route
          path="/admin/orders/:orderId"
          element={<AdminOrderDetailsPage />}
        />
        <Route path="/admin/orders" element={<div>Admin order list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getAdminOrderMock.mockReset();
  getAdminOrderMock.mockResolvedValue(makeOrder());
  updateOrderStatusMock.mockReset();
});

describe('AdminOrderDetailsPage', () => {
  it('shows a loading state', () => {
    getAdminOrderMock.mockReturnValue(new Promise<OrderResponse>(() => {}));

    renderDetails();

    expect(screen.getByLabelText('Loading order')).toBeInTheDocument();
  });

  it('renders complete order details', async () => {
    const order = makeOrder();
    renderDetails();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order #12' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Shipped', { selector: '.badge' })).toBeInTheDocument();

    expect(screen.getByText('Desk Lamp')).toBeInTheDocument();
    expect(screen.getByText(/SKU LAMP-001 · Qty 2/)).toBeInTheDocument();
    expect(screen.getByText('#12')).toBeInTheDocument();
    expect(screen.getByText('#7')).toBeInTheDocument();
    expect(screen.getByText('2 units')).toBeInTheDocument();

    expect(
      screen.getByText(`Placed ${formatOrderDate(order.createdAtUtc)}`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatOrderDate(order.createdAtUtc)),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatOrderDate(order.updatedAtUtc)),
    ).toBeInTheDocument();

    expect(getAdminOrderMock).toHaveBeenCalledWith(12);
  });

  it('displays historical unit prices and line totals', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    expect(screen.getByText(/₹19\.99 each/)).toBeInTheDocument();
    expect(
      screen.getByText('₹39.98', { selector: '.order-item__line' }),
    ).toBeInTheDocument();

    // Subtotal and total both use the persisted order subtotal.
    expect(screen.getAllByText('₹39.98')).toHaveLength(3);
    expect(
      screen.getByText(/Prices are historical snapshots from checkout/),
    ).toBeInTheDocument();
  });

  it('displays the shipping address snapshot', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('1 Test Street')).toBeInTheDocument();
    expect(
      screen.getByText('Bengaluru, Karnataka 560001'),
    ).toBeInTheDocument();
    expect(screen.getByText('India')).toBeInTheDocument();
  });

  it('shows a legacy fallback when the shipping address is null', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ shippingAddress: null }));

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    expect(
      screen.getByText(
        'No shipping address was saved for this order (legacy order).',
      ),
    ).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    getAdminOrderMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeOrder());

    renderDetails();

    expect(await screen.findByText('Could not load order')).toBeInTheDocument();
    expect(
      screen.getByText('Something went wrong on our side. Please try again.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Order #12' }),
    ).toBeInTheDocument();
    expect(getAdminOrderMock).toHaveBeenCalledTimes(2);
  });

  it('shows a not-found message for a 404', async () => {
    getAdminOrderMock.mockRejectedValue(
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
      screen.getByText('This order does not exist.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('navigates back to the order list', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    const backLink = screen.getByRole('link', { name: 'Back to orders' });
    expect(backLink).toHaveAttribute('href', '/admin/orders');

    fireEvent.click(backLink);

    expect(await screen.findByText('Admin order list')).toBeInTheDocument();
  });

  // ========== Status management ==========

  it('shows only the valid next statuses for a pending order', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    expect(
      screen.getByRole('button', { name: 'Confirmed' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cancelled' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Shipped' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delivered' }),
    ).not.toBeInTheDocument();
  });

  it.each(['Delivered', 'Cancelled'] as const)(
    'shows no status actions for a final %s order',
    async (status) => {
      getAdminOrderMock.mockResolvedValue(makeOrder({ status }));

      renderDetails();

      await screen.findByRole('heading', { level: 1, name: 'Order #12' });

      expect(
        screen.getByText(/no further status changes are possible/),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Confirmed' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Shipped' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Delivered' }),
      ).not.toBeInTheDocument();
    },
  );

  it('asks for confirmation and does not call the API before it is confirmed', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));
    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelled' }));

    const dialog = container.querySelector('dialog');
    expect(dialog).toHaveAttribute('open');
    expect(
      within(dialog as HTMLElement).getByText(
        /Change order #12 from Pending to Cancelled\?/,
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog as HTMLElement).getByText(/returned to inventory/),
    ).toBeInTheDocument();

    expect(updateOrderStatusMock).not.toHaveBeenCalled();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', { name: 'Cancel' }),
    );

    expect(dialog).not.toHaveAttribute('open');
    expect(updateOrderStatusMock).not.toHaveBeenCalled();
  });

  it('updates the status, shows a success message and refreshes the order', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));
    updateOrderStatusMock.mockResolvedValue(
      makeOrder({ status: 'Confirmed' }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Confirmed' }));

    expect(
      await screen.findByText('Order #12 is now Confirmed.'),
    ).toBeInTheDocument();

    expect(updateOrderStatusMock).toHaveBeenCalledTimes(1);
    expect(updateOrderStatusMock).toHaveBeenCalledWith(12, 'Confirmed');

    // The badge and the allowed next steps come from the server response.
    expect(
      screen.getByText('Confirmed', { selector: '.badge' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Shipped' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cancelled' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Confirmed' }),
    ).not.toBeInTheDocument();
  });

  it('shows a 400 invalid-transition message and never retries', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));
    updateOrderStatusMock.mockRejectedValue(
      makeError({
        kind: 'validation',
        status: 400,
        detail: 'Cannot change order from Pending to Delivered.',
        isRetryable: false,
      }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Confirmed' }));

    expect(
      await screen.findByText('Status change rejected'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Cannot change order from Pending to Delivered.'),
    ).toBeInTheDocument();

    // Give any accidental retry a chance to fire, then confirm there was none.
    await waitFor(() =>
      expect(updateOrderStatusMock).toHaveBeenCalledTimes(1),
    );
  });

  it('shows the not-found view when the order disappears during an update', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));
    updateOrderStatusMock.mockRejectedValue(
      makeError({
        kind: 'unknown',
        status: 404,
        detail: 'Order not found.',
        isRetryable: false,
      }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Confirmed' }));

    expect(
      await screen.findByText('This order does not exist.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('reports a concurrency conflict and reloads the current server state', async () => {
    getAdminOrderMock
      .mockResolvedValueOnce(makeOrder({ status: 'Shipped' }))
      .mockResolvedValueOnce(makeOrder({ status: 'Confirmed' }));
    updateOrderStatusMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: 'Order was modified by another request. Please retry.',
        isRetryable: false,
      }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    fireEvent.click(screen.getByRole('button', { name: 'Delivered' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Delivered' }));

    expect(
      await screen.findByText('Order was updated elsewhere'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Order was modified by another request. Please retry.',
      ),
    ).toBeInTheDocument();

    // The background reload replaces the stale Shipped view with Confirmed.
    await waitFor(() =>
      expect(
        screen.getByText('Confirmed', { selector: '.badge' }),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getByRole('button', { name: 'Shipped' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delivered' }),
    ).not.toBeInTheDocument();
    expect(getAdminOrderMock).toHaveBeenCalledTimes(2);
  });

  it('prevents a duplicate status submission while one is in flight', async () => {
    getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));

    let resolveUpdate!: (value: OrderResponse) => void;
    updateOrderStatusMock.mockReturnValue(
      new Promise<OrderResponse>((resolve) => {
        resolveUpdate = resolve;
      }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Order #12' });

    fireEvent.click(screen.getByRole('button', { name: 'Confirmed' }));

    const confirmButton = screen.getByRole('button', {
      name: 'Mark as Confirmed',
    });

    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    expect(updateOrderStatusMock).toHaveBeenCalledTimes(1);
    expect(confirmButton).toBeDisabled();

    resolveUpdate(makeOrder({ status: 'Confirmed' }));

    expect(
      await screen.findByText('Order #12 is now Confirmed.'),
    ).toBeInTheDocument();
    expect(updateOrderStatusMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['network', 'Could not reach the server', 'We could not reach the server. Check your connection and try again.'],
    ['server', 'Could not update status', 'Something went wrong on our side. Please try again.'],
  ] as const)(
    'shows a safe %s error message',
    async (kind, title, message) => {
      getAdminOrderMock.mockResolvedValue(makeOrder({ status: 'Pending' }));
      updateOrderStatusMock.mockRejectedValue(
        makeError({ kind, detail: 'raw internal detail', isRetryable: true }),
      );

      renderDetails();

      await screen.findByRole('heading', { level: 1, name: 'Order #12' });

      fireEvent.click(screen.getByRole('button', { name: 'Confirmed' }));
      fireEvent.click(
        screen.getByRole('button', { name: 'Mark as Confirmed' }),
      );

      expect(await screen.findByText(title)).toBeInTheDocument();
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(
        screen.queryByText('raw internal detail'),
      ).not.toBeInTheDocument();
    },
  );
});
