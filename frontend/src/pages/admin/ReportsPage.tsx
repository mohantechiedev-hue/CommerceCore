import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, ClipboardList, RefreshCw, Wallet } from 'lucide-react';

import { getSalesSummary } from '../../api/admin/adminApi';
import { normalizeError } from '../../api/errors';
import type { NormalizedApiError, SalesSummaryResponse } from '../../api/types';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { Card, CardBody, CardTitle } from '../../components/ui/Card/Card';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import { formatDateTime, formatPrice } from '../../utils/format';
import './orders.css';

const statusRows: Array<{
  key: keyof SalesSummaryResponse['ordersByStatus'];
  label: string;
  badge: 'warning' | 'info' | 'accent' | 'success' | 'danger';
}> = [
  { key: 'pending', label: 'Pending', badge: 'warning' },
  { key: 'confirmed', label: 'Confirmed', badge: 'info' },
  { key: 'shipped', label: 'Shipped', badge: 'accent' },
  { key: 'delivered', label: 'Delivered', badge: 'success' },
  { key: 'cancelled', label: 'Cancelled', badge: 'danger' },
];

/**
 * Sales report for Staff and Admin users.
 *
 * Uses the existing GET /reports/sales-summary endpoint. The backend enforces
 * the StaffOrAdmin policy, so this page never decides who may see the data.
 */
export function ReportsPage() {
  useDocumentTitle('Reports');

  const [report, setReport] = useState<SalesSummaryResponse | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    getSalesSummary()
      .then((data) => {
        if (active) {
          setReport(data);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const retry = () => {
    setError(null);
    setIsLoading(true);
    setReloadKey((current) => current + 1);
  };

  const refresh = () => {
    setError(null);
    setIsLoading(true);
    setReloadKey((current) => current + 1);
  };

  if (isLoading && !report) {
    return (
      <div
        className="admin-dashboard-page reports-page"
        role="status"
        aria-busy="true"
        aria-label="Loading report"
      >
        <PageHeader title="Reports" description="Sales overview from real orders." />
        <div className="dashboard-summary">
          <Skeleton height="7rem" />
          <Skeleton height="7rem" />
        </div>
        <Skeleton height="12rem" />
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="admin-dashboard-page reports-page">
        <PageHeader title="Reports" description="Sales overview from real orders." />
        <Alert variant="danger" title="Could not load report">
          <p>
            {error.isRetryable
              ? 'We could not load the sales report right now. Please try again.'
              : 'Your account is not allowed to view the sales report.'}
          </p>
          {error.isRetryable ? (
            <div className="orders-error-actions">
              <Button variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      </div>
    );
  }

  if (!report) {
    return null;
  }

  const hasOrders = report.totalOrders > 0;

  return (
    <div className="admin-dashboard-page reports-page">
      <PageHeader
        title="Reports"
        description="Sales overview from real orders. Cancelled orders are excluded from revenue."
        actions={
          <Button variant="secondary" onClick={refresh} isLoading={isLoading}>
            <RefreshCw size={16} className="mr-1" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {error ? (
        <Alert variant="warning" title="Could not refresh report">
          <p>Showing the most recent data we loaded.</p>
        </Alert>
      ) : null}

      <div className="dashboard-summary">
        <Card className="dashboard-card">
          <CardBody>
            <div className="dashboard-card__icon" aria-hidden="true">
              <ClipboardList size={20} />
            </div>
            <div className="stack stack--tight">
              <CardTitle as="h2">Total orders</CardTitle>
              <div className="dashboard-card__meta">
                <span className="dashboard-card__value">{report.totalOrders}</span>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card className="dashboard-card">
          <CardBody>
            <div className="dashboard-card__icon" aria-hidden="true">
              <Wallet size={20} />
            </div>
            <div className="stack stack--tight">
              <CardTitle as="h2">Total revenue</CardTitle>
              <div className="dashboard-card__meta">
                <span className="dashboard-card__value">
                  {formatPrice(report.totalRevenue)}
                </span>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card className="dashboard-card">
          <CardBody>
            <div className="dashboard-card__icon" aria-hidden="true">
              <BarChart3 size={20} />
            </div>
            <div className="stack stack--tight">
              <CardTitle as="h2">Orders by status</CardTitle>
              <div className="dashboard-card__meta">
                <span className="dashboard-card__value">
                  {report.ordersByStatus.delivered}
                </span>
                <Badge variant="success">Delivered</Badge>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody>
          <div className="stack">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <CardTitle as="h2">Order status breakdown</CardTitle>
              <span className="text-muted">
                Generated {formatDateTime(report.generatedAtUtc)}
              </span>
            </div>

            {hasOrders ? (
              <ul className="reports-status-list">
                {statusRows.map((row) => {
                  const count = report.ordersByStatus[row.key];
                  const percent =
                    report.totalOrders === 0
                      ? 0
                      : Math.round((count / report.totalOrders) * 100);

                  return (
                    <li className="reports-status-row" key={row.key}>
                      <div className="reports-status-row__header">
                        <Badge variant={row.badge}>{row.label}</Badge>
                        <span className="reports-status-row__count">
                          {count} {count === 1 ? 'order' : 'orders'} ({percent}%)
                        </span>
                      </div>
                      <div
                        className="reports-status-row__track"
                        role="presentation"
                      >
                        <div
                          className={`reports-status-row__bar reports-status-row__bar--${row.key}`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<BarChart3 size={22} />}
                title="No orders to report yet"
                description="Sales figures will appear here once customers place orders."
                action={
                  <Link to={paths.adminOrders} className="btn btn--secondary btn--md">
                    View orders
                  </Link>
                }
              />
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
