/**
 * Small browser event used to keep the header cart badge in sync after cart
 * mutations. The cart API stays the source of truth: listeners refetch the
 * cart instead of guessing a new count.
 */
export const CART_CHANGED_EVENT = 'commercecore:cart-changed';

/** Tell the layout that the signed-in cart may have changed. */
export function notifyCartChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(CART_CHANGED_EVENT));
  }
}
