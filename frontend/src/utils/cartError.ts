import type { NormalizedApiError } from '../api/types';

/**
 * Turn a normalized cart API error into a short, safe message for the customer.
 *
 * The backend's conflict detail is written for people ("Only 8 units ... are
 * available"), so it is safe to show. Raw server internals are never displayed.
 */
export function getCartErrorMessage(
  error: NormalizedApiError,
  fallback = 'We could not update your cart. Please try again.',
): string {
  switch (error.kind) {
    case 'conflict':
      return error.detail || 'There is not enough stock for that quantity.';
    case 'validation':
      return 'Choose a valid quantity and try again.';
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account cannot use the customer shopping cart.';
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
