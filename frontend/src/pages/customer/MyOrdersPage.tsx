import { useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Link } from 'react-router-dom';

import { normalizeError } from '../../api/errors';
import { getMyOrders, cancelMyOrder } from '../../api/orders/ordersApi';
import type { NormalizedApiError, OrderResponse } from '../../api/types';
import { isAdminAccount, isCustomerAccount } from '../../auth/roles';
import { useAuth } from '../../auth/useAuth';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Pagination } from '../../components/ui/Pagination/Pagination';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { orderDetailsPath, paths } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import {
  getOrderErrorMessage,
  getOrderLoadErrorTitle,
} from '../../utils/orderError';
import {
  formatOrderDate,
  getOrderItemCount,
  getOrderStatusVariant,
} from '../../utils/orderStatus';
import './orders.css';

const PAGE_SIZE = 10;

/**
 * The signed-in customer's order history.
 *
 * The backend scopes GET /orders/me to the JWT customer, so another customer's
 * orders can never appear here. Paging is server-side.
 */
export function MyOrdersPage() {
  useDocumentTitle('My orders');

  const { isAuthenticated, user } = useAuth();
  const isAdmin = isAdminAccount(user);
  const canUseOrders = isAuthenticated && isCustomerAccount(user);

  const [orders, setOrders] = useState<OrderResponse[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Cancel order dialog state
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [orderToCancel, setOrderToCancel] = useState<OrderResponse | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleCancelOrder = async () => {
    if (!orderToCancel) return;

    setIsCancelling(true);
    setCancelError(null);

    try {
      await cancelMyOrder(orderToCancel.id);
      // Refresh the orders list
      setReloadKey(current => current + 1);
      setCancelDialogOpen(false);
      setOrderToCancel(null);
    } catch (err) {
      const normalized = normalizeError(err);
      setCancelError(normalized.detail || 'Failed to cancel order. Please try again.');
    } finally {
      setIsCancelling(false);
    }
  };

  const canCancel = (status: string) => status === 'Pending' || status === 'Confirmed';

  useEffect(() => {
    if (!canUseOrders) {
      return;
    }

    let active = true;

    getMyOrders({ page, pageSize: PAGE_SIZE })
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
  }, [canUseOrders, page, reloadKey]);

  const goToPage = (nextPage: number) => {
    setIsRefreshing(true);
    setPage(nextPage);
  };

  const retry = () => {
    setError(null);
    setIsRefreshing(true);
    setReloadKey((current) => current + 1);
  };

  if (!isAuthenticated) {
    return (
      <div className="container page orders-page">
        <PageHeader title="My orders" />
        <Alert variant="info" title="Sign in required">
          <p>
            Sign in to view your orders. <Link to={paths.login}>Sign in</Link>
          </p>
        </Alert>
      </div>
    );
  }

  if (!isCustomerAccount(user)) {
    return (
      <div className="container page orders-page">
        <PageHeader title="My orders" />
        <Alert variant="warning" title="Customer orders only">
          {isAdmin
            ? 'Administrator accounts cannot use customer order pages. Use the admin orders area instead.'
            : 'Staff accounts cannot use customer order pages. Use the staff dashboard instead.'}
        </Alert>
      </div>
    );
  }

  return (
    <div className="container page orders-page">
      <PageHeader
        title="My orders"
        description="Orders you have placed with CommerceCore."
      />

      {orders === null && error === null ? (
        <div
          className="orders-loading"
          role="status"
          aria-busy="true"
          aria-label="Loading orders"
        >
          <Skeleton height="8rem" />
          <Skeleton height="8rem" />
        </div>
      ) : error ? (
        <Alert variant="danger" title={getOrderLoadErrorTitle(error)}>
          <p>{getOrderErrorMessage(error, 'We could not load your orders.')}</p>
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
          icon={<ClipboardList size={22} />}
          title="No orders yet"
          description="Once you place an order it will appear here."
          action={
            <Link to={paths.products} className="btn btn--primary btn--md">
              Browse products
            </Link>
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
                        to={orderDetailsPath(order.id)}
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
                      {itemCount} {itemCount === 1 ? 'unit' : 'units'}
                    </p>
                  </div>

                  <div className="order-card__side">
                    <span className="order-card__total">
                      {formatPrice(order.subtotal)}
                    </span>
                    <Link
                      to={orderDetailsPath(order.id)}
                      className="btn btn--secondary btn--sm"
                    >
                      View order
                    </Link>
                    {canCancel(order.status) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-2"
                        onClick={() => {
                          setOrderToCancel(order);
                          setCancelDialogOpen(true);
                        }}
                        disabled={isCancelling}
                      >
                        Cancel order
                      </Button>
                    )}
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

      {cancelDialogOpen && orderToCancel && (
        <ConfirmDialog
          open={cancelDialogOpen}
          onCancel={() => {
            setCancelDialogOpen(false);
            setOrderToCancel(null);
            setCancelError(null);
          }}
          onConfirm={handleCancelOrder}
          title="Cancel order"
          message={`Are you sure you want to cancel order #${orderToCancel.id}? This action will restore stock for the items in this order and cannot be undone.`}
          confirmLabel="Cancel order"
          variant="danger"
          isConfirming={isCancelling}
        />
      )}
      {cancelError && (
        <Alert variant="danger" title="Error">
          {cancelError}
        </Alert>
      )}
    </div>
  );
}
