import { useEffect, useState } from 'react';
import { Filter, X } from 'lucide-react';
import { Link } from 'react-router-dom';

import { getAdminOrders } from '../../api/admin/adminApi';
import type { NormalizedApiError, OrderResponse } from '../../api/types';
import type { AdminOrderListParams } from '../../api/admin/adminApi';
import { normalizeError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Pagination } from '../../components/ui/Pagination/Pagination';
import { Select } from '../../components/ui/Select/Select';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminOrderDetailsPath, paths } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import {
  getOrderLoadErrorTitle,
} from '../../utils/orderError';
import {
  formatOrderDate,
  getOrderItemCount,
  getOrderStatusVariant,
} from '../../utils/orderStatus';
import './orders.css';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const STATUS_OPTIONS = ['All', 'Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'] as const;

/**
 * Admin order list with pagination, status filtering and order-number search.
 * Search runs on the server, so it covers every page, not just the current one.
 */
export function AdminOrdersPage() {
  useDocumentTitle('Admin orders');

  const [orders, setOrders] = useState<OrderResponse[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [statusFilter, setStatusFilter] = useState<typeof STATUS_OPTIONS[number]>('All');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Wait until typing pauses before sending a search request. Trimming here
  // also means spaces around an order number do not trigger an empty search.
  // When the trimmed input already matches the applied search (including on
  // the first render), there is no pending edit to debounce: skipping the
  // timer avoids an initial timer that could reset a just-chosen page.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) {
      return;
    }

    const timer = window.setTimeout(() => {
      setSearch(trimmed);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [searchInput, search]);

  // Reset to page 1 when status filter changes
  const handleStatusChange = (newStatus: typeof STATUS_OPTIONS[number]) => {
    setStatusFilter(newStatus);
    setPage(1);
  };

  const clearSearch = () => {
    setSearchInput('');
    setSearch('');
    setPage(1);
  };

  useEffect(() => {
    let active = true;
    const params: AdminOrderListParams = {
      page,
      pageSize: PAGE_SIZE,
      status: statusFilter === 'All' ? undefined : statusFilter,
    };

    // Only send `search` when there is a term, so ordinary browsing keeps the
    // same query string as before.
    if (search !== '') {
      params.search = search;
    }

    getAdminOrders(params)
      .then((data) => {
        if (active) {
          setOrders([...data.items]);
          setTotalPages(data.totalPages);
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
          setIsRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [page, statusFilter, search, reloadKey]);

  const goToPage = (nextPage: number) => {
    setIsRefreshing(true);
    setPage(nextPage);
  };

  const retry = () => {
    setError(null);
    setIsRefreshing(true);
    // Bump a key so the effect re-runs even when the page has not changed.
    setReloadKey((current) => current + 1);
  };

  const hasFilters = statusFilter !== 'All' || search !== '';

  const emptyDescription = search !== ''
    ? statusFilter === 'All'
      ? `No orders match order number "${search}".`
      : `No orders match order number "${search}" with status "${statusFilter}".`
    : statusFilter === 'All'
      ? 'No orders have been placed yet.'
      : `No orders with status "${statusFilter}".`;

  return (
    <div className="container page admin-orders-page">
      <PageHeader
        title="Orders"
        description="Review orders and move them through fulfilment."
      />

      <div className="orders-toolbar">
        <div className="orders-toolbar__search">
          <label className="field__label" htmlFor="order-search">
            Search
          </label>
          <div className="orders-search">
            <Input
              id="order-search"
              type="search"
              placeholder="Search by order number"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            {searchInput !== '' ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Clear search"
                onClick={clearSearch}
              >
                <X size={16} aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="orders-toolbar__filter">
          <Select
            value={statusFilter}
            onChange={(e) => handleStatusChange(e.target.value as typeof STATUS_OPTIONS[number])}
            aria-label="Filter orders by status"
          >
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status === 'All' ? 'All statuses' : status}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {orders === null && error === null ? (
        <div
          className="orders-loading"
          role="status"
          aria-busy="true"
          aria-label="Loading orders"
        >
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
        </div>
      ) : error ? (
        <Alert variant="danger" title={getOrderLoadErrorTitle(error)}>
          <p>{error.detail || 'We could not load orders.'}</p>
          {error.isRetryable ? (
            <div className="orders-error-actions">
              <Button variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : !orders || orders.length === 0 ? (
        <EmptyState
          icon={<Filter size={22} />}
          title={hasFilters ? 'No matching orders' : 'No orders found'}
          description={emptyDescription}
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setStatusFilter('All');
                  clearSearch();
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Link to={paths.admin} className="btn btn--secondary btn--md">
                Back to dashboard
              </Link>
            )
          }
        />
      ) : (
        <>
          <ul className="order-list">
            {orders.map((order) => {
              const itemCount = getOrderItemCount(order.items);

              return (
                <li className="order-card" key={order.id}>
                  <div className="order-card__main">
                    <div className="order-card__heading">
                      <Link
                        to={adminOrderDetailsPath(order.id)}
                        className="order-card__id"
                      >
                        Order #{order.id}
                      </Link>
                      <Badge variant={getOrderStatusVariant(order.status)}>
                        {order.status}
                      </Badge>
                    </div>

                    <p className="order-card__meta">
                      Placed {formatOrderDate(order.createdAtUtc)}
                    </p>
                    <p className="order-card__meta">
                      Customer #{order.customerId} · {itemCount} {itemCount === 1 ? 'unit' : 'units'}
                    </p>
                  </div>

                  <div className="order-card__side">
                    <span className="order-card__total">
                      {formatPrice(order.subtotal)}
                    </span>
                    <Link
                      to={adminOrderDetailsPath(order.id)}
                      className="btn btn--secondary btn--sm"
                    >
                      View order
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>

          {totalPages > 1 ? (
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={goToPage}
              disabled={isRefreshing}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
