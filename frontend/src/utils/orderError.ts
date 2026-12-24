import type { NormalizedApiError } from '../api/types';

/**
 * Turn a normalized order/checkout API error into a short, safe message.
 *
 * The backend's ProblemDetails `detail` is written for people (for example
 * "Only 3 units of ... are available"), so it is safe to show. Raw server
 * internals are never displayed.
 */
export function getOrderErrorMessage(
  error: NormalizedApiError,
  fallback = 'We could not complete that request. Please try again.',
): string {
  switch (error.kind) {
    case 'conflict':
      // Stock conflicts and concurrent checkouts both arrive as 409.
      return error.detail || 'Your order could not be placed. Please review your cart.';
    case 'validation':
      // Address-required and empty-cart errors arrive as 400.
      return error.detail || 'Please check your order details and try again.';
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account cannot place customer orders. Sign in with a customer account.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again.';
    default:
      return fallback;
  }
}

/** A short heading for a checkout failure. */
export function getCheckoutErrorTitle(error: NormalizedApiError): string {
  switch (error.kind) {
    case 'conflict':
      return 'Order could not be placed';
    case 'validation':
      return 'Order needs attention';
    case 'unauthorized':
      return 'Sign in required';
    case 'forbidden':
      return 'Customer account required';
    default:
      return 'Could not place order';
  }
}

/** A short heading for an order history/details failure. */
export function getOrderLoadErrorTitle(error: NormalizedApiError): string {
  if (error.status === 404) {
    return 'Order not found';
  }

  return 'Could not load order';
}

/** A short heading for a failed order status change. */
export function getStatusUpdateErrorTitle(error: NormalizedApiError): string {
  if (error.status === 404) {
    return 'Order not found';
  }

  switch (error.kind) {
    case 'validation':
      return 'Status change rejected';
    case 'conflict':
      return 'Order was updated elsewhere';
    case 'network':
    case 'timeout':
      return 'Could not reach the server';
    case 'unauthorized':
      return 'Sign in required';
    case 'forbidden':
      return 'Not allowed';
    default:
      return 'Could not update status';
  }
}

/**
 * Turn a failed status change into a safe message.
 *
 * The backend explains invalid transitions and concurrency conflicts in its
 * ProblemDetails `detail`, so those are shown as-is. Server and network
 * failures use a generic sentence that reveals nothing internal.
 */
export function getStatusUpdateErrorMessage(error: NormalizedApiError): string {
  switch (error.kind) {
    case 'validation':
      return (
        error.detail ||
        'That status change is not allowed for this order.'
      );
    case 'conflict':
      return (
        error.detail ||
        'This order was changed by someone else. Reload and try again.'
      );
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account cannot change order statuses.';
    default:
      return 'Something went wrong on our side. Please try again.';
  }
}
