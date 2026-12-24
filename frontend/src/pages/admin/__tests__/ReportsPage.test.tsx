import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  getSalesSummary: vi.fn(),
}));

import { getSalesSummary } from '../../../api/admin/adminApi';
import type { NormalizedApiError, SalesSummaryResponse } from '../../../api/types';
import { ReportsPage } from '../ReportsPage';

const getSalesSummaryMock = vi.mocked(getSalesSummary);

function makeReport(
  overrides: Partial<SalesSummaryResponse> = {},
): SalesSummaryResponse {
  return {
    totalOrders: 10,
    totalRevenue: 4500,
    ordersByStatus: {
      pending: 1,
      confirmed: 2,
      shipped: 1,
      delivered: 5,
      cancelled: 1,
    },
    generatedAtUtc: '2026-12-18T10:00:00Z',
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

function renderReports() {
  return render(
    <MemoryRouter>
      <ReportsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getSalesSummaryMock.mockReset();
  getSalesSummaryMock.mockResolvedValue(makeReport());
});

describe('ReportsPage', () => {
  it('shows a loading state', () => {
    getSalesSummaryMock.mockReturnValue(new Promise<SalesSummaryResponse>(() => {}));

    renderReports();

    expect(screen.getByLabelText('Loading report')).toBeInTheDocument();
  });

  it('renders totals, status breakdown and generated timestamp', async () => {
    renderReports();

    expect(await screen.findByText('10')).toBeInTheDocument();
    expect(screen.getByText('5 orders (50%)')).toBeInTheDocument();
    expect(screen.getByText('2 orders (20%)')).toBeInTheDocument();
    expect(screen.getByText(/Generated/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
  });

  it('shows an empty state when there are no orders', async () => {
    getSalesSummaryMock.mockResolvedValue(
      makeReport({
        totalOrders: 0,
        totalRevenue: 0,
        ordersByStatus: {
          pending: 0,
          confirmed: 0,
          shipped: 0,
          delivered: 0,
          cancelled: 0,
        },
      }),
    );

    renderReports();

    expect(await screen.findByText('No orders to report yet')).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    getSalesSummaryMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeReport());

    renderReports();

    expect(await screen.findByText('Could not load report')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('10')).toBeInTheDocument();
    expect(getSalesSummaryMock).toHaveBeenCalledTimes(2);
  });

  it('shows a permission error without retrying when forbidden', async () => {
    getSalesSummaryMock.mockRejectedValue(
      makeError({
        kind: 'forbidden',
        status: 403,
        detail: 'Forbidden',
        isRetryable: false,
      }),
    );

    renderReports();

    expect(
      await screen.findByText(
        'Your account is not allowed to view the sales report.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('refreshes the report on demand', async () => {
    renderReports();
    await screen.findByText('10');

    getSalesSummaryMock.mockResolvedValueOnce(makeReport({ totalOrders: 12 }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(getSalesSummaryMock).toHaveBeenCalledTimes(2);
  });
});
