import { useEffect, useRef, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { getAdminOrder, updateOrderStatus } from '../../api/admin/adminApi';
import type { NormalizedApiError, OrderResponse } from '../../api/types';
import { normalizeError } from '../../api/errors';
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
  getStatusUpdateErrorMessage,
  getStatusUpdateErrorTitle,
} from '../../utils/orderError';
import {
  formatOrderDate,
  getOrderStatusVariant,
  getValidNextStatuses,
  isFinalOrderStatus,
} from '../../utils/orderStatus';
import './orders.css';

/**
 * Admin order details page showing complete order information
 * including historical pricing and shipping address snapshot.
 * Uses GET /api/v1/orders/admin/orders/{orderId}.
 *
 * Admins can move the order through its allowed statuses. The backend
 * validates every transition and restores stock when an order is cancelled
 * from Pending or Confirmed.
 */
export function AdminOrderDetailsPage() {
  const { orderId } = useParams();

  const numericOrderId = Number(orderId);
  const hasValidOrderId =
    Number.isInteger(numericOrderId) && numericOrderId > 0;

  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Status change state
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [statusError, setStatusError] = useState<NormalizedApiError | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Every request that can change the displayed order gets a sequence number.
  // A response is applied only if it belongs to the newest request, so an
  // older GET can never overwrite a newer server state (or a fresh update).
  const requestSeq = useRef(0);

  useDocumentTitle('Admin order details');

  useEffect(() => {
    if (!hasValidOrderId) {
      return;
    }

    let active = true;
    const seq = ++requestSeq.current;

    getAdminOrder(numericOrderId)
      .then((data) => {
        if (active && seq === requestSeq.current) {
          setOrder(data);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active && seq === requestSeq.current) {
          setError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [hasValidOrderId, numericOrderId, reloadKey]);

  /**
   * Reload the order without blanking the page. Used after a concurrency
   * conflict so the admin sees the actual current server state instead of a
   * stale snapshot.
   */
  const refreshLatest = async () => {
    const seq = ++requestSeq.current;

    try {
      const latest = await getAdminOrder(numericOrderId);
      if (seq === requestSeq.current) {
        setOrder(latest);
      }
    } catch {
      // Keep the original status error. A failed background refresh should not
      // replace the useful conflict message with a second, vaguer one.
    }
  };

  const requestStatusChange = (nextStatus: string) => {
    setStatusError(null);
    setStatusMessage(null);
    setPendingStatus(nextStatus);
  };

  const cancelStatusChange = () => {
    if (!isUpdating) {
      setPendingStatus(null);
    }
  };

  const confirmStatusChange = async () => {
    // Guard against a double click or a second confirm while the first
    // request is still in flight. A mutation must never be sent twice.
    if (!order || !pendingStatus || isUpdating) {
      return;
    }

    const targetStatus = pendingStatus;
    const seq = ++requestSeq.current;

    setIsUpdating(true);
    setStatusError(null);
    setStatusMessage(null);

    try {
      const updated = await updateOrderStatus(order.id, targetStatus);

      if (seq !== requestSeq.current) {
        return;
      }

      // The response is the newly persisted order, so this is a refresh from
      // the server rather than an optimistic local guess.
      setOrder(updated);
      setStatusMessage(`Order #${updated.id} is now ${updated.status}.`);
      setPendingStatus(null);
    } catch (requestError: unknown) {
      if (seq !== requestSeq.current) {
        return;
      }

      const normalized = normalizeError(requestError);
      setPendingStatus(null);

      if (normalized.status === 404) {
        // The order disappeared; show the normal not-found page.
        setOrder(null);
        setError(normalized);
        return;
      }

      setStatusError(normalized);

      if (normalized.kind === 'conflict') {
        // Someone else changed the order first. Pull the latest state so the
        // buttons reflect what the server actually allows now.
        void refreshLatest();
      }
    } finally {
      setIsUpdating(false);
    }
  };

  if (!hasValidOrderId) {
    return (
      <div className="container page admin-order-details-page">
        <PageHeader title="Order details" />
        <Alert variant="danger" title="Order not found">
          That order number is not valid.
        </Alert>
        <p className="detail-back">
          <Link to={paths.adminOrders} className="btn btn--secondary btn--md">
            Back to orders
          </Link>
        </p>
      </div>
    );
  }

  if (order === null && error === null) {
    return (
      <div
        className="container page admin-order-details-page"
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
      <div className="container page admin-order-details-page">
        <PageHeader title="Order details" />

        <Alert
          variant="danger"
          title={error ? getOrderLoadErrorTitle(error) : 'Order not found'}
        >
          <p>
            {notFound
              ? 'This order does not exist.'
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
          <Link to={paths.adminOrders} className="btn btn--secondary btn--md">
            Back to orders
          </Link>
        </p>
      </div>
    );
  }

  const itemCount = order.items.reduce(
    (total, item) => total + item.quantity,
    0,
  );

  const nextStatuses = getValidNextStatuses(order.status);
  const finalStatus = isFinalOrderStatus(order.status);

  return (
    <div className="container page admin-order-details-page">
      <PageHeader
        title={`Order #${order.id}`}
        description={`Placed ${formatOrderDate(order.createdAtUtc)}`}
        actions={
          <Badge variant={getOrderStatusVariant(order.status)}>
            {order.status}
          </Badge>
        }
      />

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
            Shipping and taxes are not included. Prices are historical snapshots from checkout.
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
              <dt>Customer</dt>
              <dd>#{order.customerId}</dd>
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
              No shipping address was saved for this order (legacy order).
            </p>
          )}
        </aside>
      </div>

      <section
        className="order-panel order-status-panel"
        aria-labelledby="order-status-heading"
      >
        <h2 className="order-panel__title" id="order-status-heading">
          Update status
        </h2>

        {statusMessage ? (
          <Alert variant="success" title="Status updated">
            <p>{statusMessage}</p>
          </Alert>
        ) : null}

        {statusError ? (
          <Alert
            variant="danger"
            title={getStatusUpdateErrorTitle(statusError)}
          >
            <p>{getStatusUpdateErrorMessage(statusError)}</p>
          </Alert>
        ) : null}

        {finalStatus || nextStatuses.length === 0 ? (
          <p className="order-panel__note">
            This order is {order.status.toLowerCase()} and is in a final state;
            no further status changes are possible.
          </p>
        ) : (
          <>
            <p className="order-panel__note">
              Choose the next status. The order will only change after you
              confirm.
            </p>
            <div className="order-status-actions">
              {nextStatuses.map((nextStatus) => (
                <Button
                  key={nextStatus}
                  variant={nextStatus === 'Cancelled' ? 'danger' : 'secondary'}
                  onClick={() => requestStatusChange(nextStatus)}
                  disabled={isUpdating}
                >
                  {nextStatus}
                </Button>
              ))}
            </div>
          </>
        )}
      </section>

      <div className="order-actions">
        <Link to={paths.adminOrders} className="btn btn--secondary btn--md">
          Back to orders
        </Link>
      </div>

      {order.items.length === 0 ? (
        <p className="order-panel__note">
          <ClipboardList size={16} aria-hidden="true" /> This order has no line
          items.
        </p>
      ) : null}

      <ConfirmDialog
        open={pendingStatus !== null}
        title="Change order status"
        message={
          pendingStatus
            ? `Change order #${order.id} from ${order.status} to ${pendingStatus}?${
                pendingStatus === 'Cancelled'
                  ? ' Any stock reserved by this order will be returned to inventory.'
                  : ''
              }`
            : ''
        }
        confirmLabel={pendingStatus ? `Mark as ${pendingStatus}` : 'Confirm'}
        variant={pendingStatus === 'Cancelled' ? 'danger' : 'primary'}
        isConfirming={isUpdating}
        onConfirm={confirmStatusChange}
        onCancel={cancelStatusChange}
      />
    </div>
  );
}
