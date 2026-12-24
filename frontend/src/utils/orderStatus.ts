import type { BadgeVariant } from '../components/ui/Badge/Badge';

/**
 * Map an order status to a badge colour. The badge always shows the status
 * text too, so colour is a hint rather than the only signal.
 */
export function getOrderStatusVariant(status: string): BadgeVariant {
  switch (status) {
    case 'Pending':
      return 'warning';
    case 'Confirmed':
      return 'info';
    case 'Shipped':
      return 'accent';
    case 'Delivered':
      return 'success';
    case 'Cancelled':
      return 'danger';
    default:
      return 'neutral';
  }
}

const orderDateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Format a backend ISO-8601 UTC timestamp for display in the en-IN locale. */
export function formatOrderDate(isoDate: string): string {
  const date = new Date(isoDate);

  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }

  return orderDateFormatter.format(date);
}

/** Total units in an order (quantity across every line). */
export function getOrderItemCount(
  items: readonly { quantity: number }[],
): number {
  return items.reduce((total, item) => total + item.quantity, 0);
}

/*
 * Allowed status changes, mirroring OrderService.IsValidTransition on the
 * backend. The backend stays authoritative; this list only decides which
 * buttons the admin sees, so an impossible request is never sent.
 *
 * Pending   -> Confirmed | Cancelled
 * Confirmed -> Shipped   | Cancelled
 * Shipped   -> Delivered
 * Delivered -> (final)
 * Cancelled -> (final)
 */
const NEXT_STATUSES: Record<string, readonly string[]> = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

/** Return the statuses an order may move to from its current status. */
export function getValidNextStatuses(status: string): string[] {
  return [...(NEXT_STATUSES[status] ?? [])];
}

/** True when an order can no longer change status. */
export function isFinalOrderStatus(status: string): boolean {
  return status === 'Delivered' || status === 'Cancelled';
}
