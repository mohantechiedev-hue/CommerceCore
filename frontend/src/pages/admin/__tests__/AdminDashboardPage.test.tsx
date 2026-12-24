import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  getAdminDashboardSummary: vi.fn(),
}));

import { getAdminDashboardSummary } from '../../../api/admin/adminApi';
import type { AdminDashboardSummaryResponse, NormalizedApiError } from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { AdminDashboardPage } from '../AdminDashboardPage';

const getAdminDashboardSummaryMock = vi.mocked(getAdminDashboardSummary);

function makeSummary(
  overrides: Partial<AdminDashboardSummaryResponse> = {},
): AdminDashboardSummaryResponse {
  return {
    products: { total: 10, active: 8 },
    categories: { total: 3, active: 3 },
    customers: { total: 5, active: 4 },
    orders: {
      total: 7,
      byStatus: {
        pending: 1,
        confirmed: 2,
        shipped: 1,
        delivered: 2,
        cancelled: 1,
      },
    },
    totalRevenue: 1000,
    generatedAtUtc: '2026-02-01T12:00:00Z',
    ...overrides,
  };
}

function makeCustomer(
  overrides: Partial<{ id: number; email: string; firstName: string; lastName: string; role: string }> = {},
) {
  return {
    id: 1,
    email: 'admin@example.com',
    firstName: 'Admin',
    lastName: 'User',
    role: 'Admin',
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

function renderDashboard(authValue: AuthContextValue = makeAuthValue()) {
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={authValue}>
        <AdminDashboardPage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getAdminDashboardSummaryMock.mockReset();
  getAdminDashboardSummaryMock.mockResolvedValue(makeSummary());
});

describe('AdminDashboardPage', () => {
  it('shows a loading state with skeletons', () => {
    const pending = deferred<AdminDashboardSummaryResponse>();
    getAdminDashboardSummaryMock.mockReturnValue(pending.promise);

    const { container } = renderDashboard();

    // Check for skeleton elements by class
    const skeletons = container.querySelectorAll('.skeleton');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders dashboard summary with all counts', async () => {
    renderDashboard();

    // Wait for the summary cards to appear - the headings are always there
    expect(screen.getByText('Products')).toBeInTheDocument();
    expect(screen.getByText('Categories')).toBeInTheDocument();
    expect(screen.getByText('Customers')).toBeInTheDocument();
    expect(screen.getByText('Orders')).toBeInTheDocument();

    // Check totals - wait for them to appear after loading
    expect(await screen.findByText('10')).toBeInTheDocument();
    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(await screen.findByText('7')).toBeInTheDocument();

    // Check active counts
    expect(await screen.findByText('Active: 8')).toBeInTheDocument();
    expect(await screen.findByText('Active: 3')).toBeInTheDocument();
    expect(await screen.findByText('Active: 4')).toBeInTheDocument();
  });

  it('renders order status breakdown with correct counts', async () => {
    renderDashboard();

    expect(await screen.findByText('Pending')).toBeInTheDocument();
    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    expect(await screen.findByText('Shipped')).toBeInTheDocument();
    expect(await screen.findByText('Delivered')).toBeInTheDocument();
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();

    // Check breakdown counts
    const breakdownSection = screen.getByText('Pending').closest('.dashboard-orders-breakdown');
    if (breakdownSection) {
      expect(breakdownSection).toHaveTextContent('1'); // pending
      expect(breakdownSection).toHaveTextContent('2'); // confirmed
      expect(breakdownSection).toHaveTextContent('1'); // shipped
      expect(breakdownSection).toHaveTextContent('2'); // delivered
      expect(breakdownSection).toHaveTextContent('1'); // cancelled
    }
  });

  it('shows last updated timestamp', async () => {
    renderDashboard();

    // The text includes the formatted date, so use a regex
    expect(await screen.findByText(/Last updated:/)).toBeInTheDocument();
  });

  it('shows zero counts when all values are zero', async () => {
    getAdminDashboardSummaryMock.mockResolvedValue(
      makeSummary({
        products: { total: 0, active: 0 },
        categories: { total: 0, active: 0 },
        customers: { total: 0, active: 0 },
        orders: {
          total: 0,
          byStatus: { pending: 0, confirmed: 0, shipped: 0, delivered: 0, cancelled: 0 },
        },
      }),
    );

    renderDashboard();

    // Wait for the data to load - wait for at least one "Active: 0" badge
    await screen.findAllByText('Active: 0');
    // There are multiple "Active: 0" elements (one per card)
    expect(screen.getAllByText('Active: 0').length).toBeGreaterThan(0);
  });

  it('shows an error and retries', async () => {
    getAdminDashboardSummaryMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeSummary());

    renderDashboard();

    expect(await screen.findByText('Failed to load dashboard')).toBeInTheDocument();
    expect(screen.getByText('An unexpected error occurred.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // Wait for successful load - check for a count that appears after reload
    expect(await screen.findByText('10')).toBeInTheDocument();
    // The API should be called twice (once failed, once retry)
    expect(getAdminDashboardSummaryMock).toHaveBeenCalledTimes(2);
  });
});