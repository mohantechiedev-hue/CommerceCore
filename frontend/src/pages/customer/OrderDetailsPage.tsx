import { useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';

import { normalizeError } from '../../api/errors';
import { getMyOrder, cancelMyOrder } from '../../api/orders/ordersApi';
import type { NormalizedApiError, OrderResponse } from '../../api/types';
import { isAdminAccount, isCustomerAccount } from '../../auth/roles';
import { useAuth } from '../../auth/useAuth';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import {
  getOrderErrorMessage,
  getOrderLoadErrorTitle,
} from '../../utils/orderError';
import {
  formatOrderDate,
  getOrderStatusVariant,
} from '../../utils/orderStatus';
import './orders.css';

interface OrderLocationState {
  justPlaced?: boolean;
}

/**
 * One order belonging to the signed-in customer.
 *
 * The order is always fetched from the backend, so reloading the page (or
 * losing the router state) still shows the real order. Router state is only
 * used to show a one-time "just placed" confirmation banner.
 */
export function OrderDetailsPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const isAdmin = isAdminAccount(user);
  const canUseOrders = isAuthenticated && isCustomerAccount(user);

  const numericOrderId = Number(orderId);
  const hasValidOrderId =
    Number.isInteger(numericOrderId) && numericOrderId > 0;

  const justPlaced = Boolean(
    (location.state as OrderLocationState | null)?.justPlaced,
  );

  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Cancel order dialog state
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleCancelOrder = async () => {
    if (!order) return;

    setIsCancelling(true);
    setCancelError(null);

    try {
      const updatedOrder = await cancelMyOrder(order.id);
      // Update local state with the cancelled order
      setOrder(updatedOrder);
      setCancelDialogOpen(false);
    } catch (err) {
      const normalized = normalizeError(err);
      setCancelError(normalized.detail || 'Failed to cancel order. Please try again.');
    } finally {
      setIsCancelling(false);
    }
  };

  const canCancel = (status: string) => status === 'Pending' || status === 'Confirmed';

  useDocumentTitle('Order details');

  useEffect(() => {
    if (!canUseOrders || !hasValidOrderId) {
      return;
    }

    let active = true;

    getMyOrder(numericOrderId)
      .then((data) => {
        if (active) {
          setOrder(data);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [canUseOrders, hasValidOrderId, numericOrderId, reloadKey]);

  if (!isAuthenticated) {
    return (
      <div className="container page order-details-page">
        <PageHeader title="Order details" />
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
      <div className="container page order-details-page">
        <PageHeader title="Order details" />
        <Alert variant="warning" title="Customer orders only">
          {isAdmin
            ? 'Administrator accounts cannot view customer order pages. Use the admin orders area instead.'
            : 'Staff accounts cannot view customer order pages. Use the staff dashboard instead.'}
        </Alert>
      </div>
    );
  }

  if (!hasValidOrderId) {
    return (
      <div className="container page order-details-page">
        <PageHeader title="Order details" />
        <Alert variant="danger" title="Order not found">
          That order number is not valid.
        </Alert>
        <p className="detail-back">
          <Link to={paths.orders}>Back to my orders</Link>
        </p>
      </div>
    );
  }

  if (order === null && error === null) {
    return (
      <div
        className="container page order-details-page"
        role="status"
        aria-busy="true"
        aria-label="Loading order"
      >
        <PageHeader title="Order details" />
        <div className="orders-loading">
          <Skeleton height="4rem" />
          <Skeleton height="12rem" />
        </div>
      </div>
    );
  }

  if (error || !order) {
    const notFound = error?.status === 404;
    const message = error
      ? getOrderErrorMessage(error, 'We could not load this order.')
      : 'We could not load this order.';

    return (
      <div className="container page order-details-page">
        <PageHeader title="Order details" />

        <Alert
          variant="danger"
          title={error ? getOrderLoadErrorTitle(error) : 'Order not found'}
        >
          <p>
            {notFound
              ? 'This order does not exist or does not belong to your account.'
              : message}
          </p>

          {error?.isRetryable ? (
            <div className="orders-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null);
                  setReloadKey((current) => current + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>

        <p className="detail-back">
          <Link to={paths.orders}>Back to my orders</Link>
        </p>
      </div>
    );
  }

  const itemCount = order.items.reduce(
    (total, item) => total + item.quantity,
    0,
  );

  return (
    <div className="container page order-details-page">
      <PageHeader
        title={`Order #${order.id}`}
        description={`Placed ${formatOrderDate(order.createdAtUtc)}`}
        actions={
          <>
            <Badge variant={getOrderStatusVariant(order.status)}>
              {order.status}
            </Badge>
            {canCancel(order.status) && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-2"
                onClick={() => {
                  setCancelDialogOpen(true);
                }}
                disabled={isCancelling}
              >
                Cancel order
              </Button>
            )}
          </>
        }
      />

      {justPlaced ? (
        <Alert variant="success" title="Order placed">
          Thank you. Your order has been received and is awaiting confirmation.
          No online payment was collected.
        </Alert>
      ) : null}

      <div className="order-details-layout">
        <section
          className="order-panel"
          aria-labelledby="order-items-heading"
        >
          <h2 className="order-panel__title" id="order-items-heading">
            Items
          </h2>

          <ul className="order-items">
            {order.items.map((item) => (
              <li className="order-item" key={item.id}>
                <div className="order-item__main">
                  <h3 className="order-item__name">{item.productName}</h3>
                  <p className="order-item__meta">
                    SKU {item.productSku} · Qty {item.quantity} ·{' '}
                    {formatPrice(item.unitPrice)} each
                  </p>
                </div>
                <span className="order-item__line">
                  {formatPrice(item.lineTotal)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="order-totals">
            <div className="order-totals__row">
              <dt>Subtotal</dt>
              <dd>{formatPrice(order.subtotal)}</dd>
            </div>
            <div className="order-totals__row order-totals__row--total">
              <dt>Total</dt>
              <dd>{formatPrice(order.subtotal)}</dd>
            </div>
          </dl>

          <p className="order-panel__note">
            Shipping and taxes are not included.
          </p>
        </section>

        <aside className="order-panel" aria-label="Order information">
          <h2 className="order-panel__title">Order information</h2>

          <dl className="order-meta">
            <div className="order-meta__row">
              <dt>Order number</dt>
              <dd>#{order.id}</dd>
            </div>
            <div className="order-meta__row">
              <dt>Placed</dt>
              <dd>{formatOrderDate(order.createdAtUtc)}</dd>
            </div>
            <div className="order-meta__row">
              <dt>Last updated</dt>
              <dd>{formatOrderDate(order.updatedAtUtc)}</dd>
            </div>
            <div className="order-meta__row">
              <dt>Items</dt>
              <dd>
                {itemCount} {itemCount === 1 ? 'unit' : 'units'}
              </dd>
            </div>
          </dl>

          <h2 className="order-panel__title order-panel__title--spaced">
            Shipping address
          </h2>

          {order.shippingAddress ? (
            <address className="order-address">
              <strong>{order.shippingAddress.label}</strong>
              <span>{order.shippingAddress.street}</span>
              <span>
                {order.shippingAddress.city}, {order.shippingAddress.state}{' '}
                {order.shippingAddress.postalCode}
              </span>
              <span>{order.shippingAddress.country}</span>
            </address>
          ) : (
            <p className="order-panel__note">
              No shipping address was saved for this order.
            </p>
          )}
        </aside>
      </div>

      <div className="order-actions">
        <Link to={paths.orders} className="btn btn--secondary btn--md">
          View all orders
        </Link>
        <Link to={paths.products} className="btn btn--ghost btn--md">
          Continue shopping
        </Link>
      </div>

      {order.items.length === 0 ? (
        <p className="order-panel__note">
          <ClipboardList size={16} aria-hidden="true" /> This order has no line
          items.
        </p>
      ) : null}

      {cancelDialogOpen && order && (
        <ConfirmDialog
          open={cancelDialogOpen}
          onCancel={() => {
            setCancelDialogOpen(false);
            setCancelError(null);
          }}
          onConfirm={handleCancelOrder}
          title="Cancel order"
          message={`Are you sure you want to cancel order #${order.id}? This action will restore stock for the items in this order and cannot be undone.`}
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
