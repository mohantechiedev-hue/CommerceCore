import React, { useEffect, useState } from 'react';
import { Package, Tags, Users, ClipboardList, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';

import { getAdminDashboardSummary } from '../../api/admin/adminApi';
import type { AdminDashboardSummaryResponse, NormalizedApiError } from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Card, CardBody, CardTitle } from '../../components/ui/Card/Card';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { Alert } from '../../components/ui/Alert/Alert';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import { formatOrderDate } from '../../utils/orderStatus';
import './orders.css';

/**
 * Admin dashboard showing aggregated statistics from the backend.
 * Displays real data from GET /api/v1/admin/dashboard/summary.
 */
export function AdminDashboardPage() {
  useDocumentTitle('Admin dashboard');

  const [summary, setSummary] = useState<AdminDashboardSummaryResponse | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    getAdminDashboardSummary()
      .then((data) => {
        if (active) {
          setSummary(data);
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

  // Skeleton cards for loading state
  const skeletonCards = [
    { label: 'Products', value: '—' },
    { label: 'Categories', value: '—' },
    { label: 'Customers', value: '—' },
    { label: 'Orders', value: '—' },
  ];

  const renderSummaryCard = (label: string, total: number, active: number, icon: React.ReactNode) => (
    <Card className="dashboard-card">
      <CardBody>
        <div className="dashboard-card__icon" aria-hidden="true">
          {icon}
        </div>
        <div className="stack stack--tight">
          <CardTitle as="h2">{label}</CardTitle>
          <div className="dashboard-card__meta">
            <span className="dashboard-card__value">{total}</span>
            <Badge variant="info">Active: {active}</Badge>
          </div>
        </div>
      </CardBody>
    </Card>
  );

  const renderSkeletonCard = (label: string, icon: React.ReactNode) => (
    <Card className="dashboard-card">
      <CardBody>
        <div className="dashboard-card__icon" aria-hidden="true">
          {icon}
        </div>
        <div className="stack stack--tight">
          <CardTitle as="h2">{label}</CardTitle>
          <Skeleton height="1.5rem" width="60%" />
        </div>
      </CardBody>
    </Card>
  );

  if (isLoading && !summary) {
    return (
      <>
        <PageHeader
          title="Dashboard"
          description="Manage the store from one place."
        />

        <div className="dashboard-summary">
          {skeletonCards.map(({ label }, index) => {
            const icons = [Package, Tags, Users, ClipboardList];
            const Icon = icons[index];
            return (
              <React.Fragment key={label}>
                {renderSkeletonCard(label, <Icon size={20} />)}
              </React.Fragment>
            );
          })}
        </div>
      </>
    );
  }

  if (error && !summary) {
    return (
      <>
        <PageHeader
          title="Dashboard"
          description="Manage the store from one place."
        />

        <Alert variant="danger" title="Failed to load dashboard">
          <p>{error.detail || 'Could not load dashboard data.'}</p>
          {error.isRetryable ? (
            <div className="orders-error-actions">
              <Button variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      </>
    );
  }

  if (!summary) {
    return (
      <>
        <PageHeader
          title="Dashboard"
          description="Manage the store from one place."
        />
      </>
    );
  }

  const { products, categories, customers, orders, totalRevenue, generatedAtUtc } = summary;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Manage the store from one place."
        actions={
          <Link to={paths.adminReports} className="btn btn--secondary btn--md">
            View reports
          </Link>
        }
      />

      <div className="dashboard-summary">
        {renderSummaryCard('Products', products.total, products.active, <Package size={20} />)}
        {renderSummaryCard('Categories', categories.total, categories.active, <Tags size={20} />)}
        {renderSummaryCard('Customers', customers.total, customers.active, <Users size={20} />)}
        {renderSummaryCard('Orders', orders.total, orders.byStatus.confirmed + orders.byStatus.shipped + orders.byStatus.delivered, <ClipboardList size={20} />)}

        <Card className="dashboard-card">
          <CardBody>
            <div className="dashboard-card__icon" aria-hidden="true">
              <Wallet size={20} />
            </div>
            <div className="stack stack--tight">
              <CardTitle as="h2">Total revenue</CardTitle>
              <div className="dashboard-card__meta">
                <span className="dashboard-card__value">
                  {formatPrice(totalRevenue ?? 0)}
                </span>
                <span className="text-muted">from non-cancelled orders</span>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="dashboard-orders-breakdown">
        <div className="dashboard-status-card">
          <span className="dashboard-status-card__count">{orders.byStatus.pending}</span>
          <span className="dashboard-status-card__label">
            <Badge variant="warning">Pending</Badge>
          </span>
        </div>
        <div className="dashboard-status-card">
          <span className="dashboard-status-card__count">{orders.byStatus.confirmed}</span>
          <span className="dashboard-status-card__label">
            <Badge variant="info">Confirmed</Badge>
          </span>
        </div>
        <div className="dashboard-status-card">
          <span className="dashboard-status-card__count">{orders.byStatus.shipped}</span>
          <span className="dashboard-status-card__label">
            <Badge variant="accent">Shipped</Badge>
          </span>
        </div>
        <div className="dashboard-status-card">
          <span className="dashboard-status-card__count">{orders.byStatus.delivered}</span>
          <span className="dashboard-status-card__label">
            <Badge variant="success">Delivered</Badge>
          </span>
        </div>
        <div className="dashboard-status-card">
          <span className="dashboard-status-card__count">{orders.byStatus.cancelled}</span>
          <span className="dashboard-status-card__label">
            <Badge variant="danger">Cancelled</Badge>
          </span>
        </div>
      </div>

      <p className="dashboard-last-updated">
        Last updated: {formatOrderDate(generatedAtUtc)}
      </p>
    </>
  );
}