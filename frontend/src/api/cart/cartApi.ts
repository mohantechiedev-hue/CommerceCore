import { apiClient } from '../client';
import { normalizeError } from '../errors';
import { CART_PATHS } from '../config';
import type {
  AddCartItemRequest,
  CartItemResponse,
  CartResponse,
  UpdateCartItemRequest,
} from '../types';
import { notifyCartChanged } from '../../utils/cartEvents';

/**
 * The shopping cart API for the signed-in customer.
 *
 * The backend derives the customer id from the JWT, so no customer id is sent
 * from the browser. Every call goes through the shared `apiClient`, which
 * attaches the in-memory access token and recovers once from an expired token.
 */

/** Fetch the current customer's cart. Creates an empty cart if none exists. */
export async function getCart(): Promise<CartResponse> {
  try {
    const response = await apiClient.get<CartResponse>(CART_PATHS.cart);
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Add a product to the cart. If the product is already in the cart the backend
 * increases its quantity and checks the combined quantity against stock.
 */
export async function addCartItem(
  request: AddCartItemRequest,
): Promise<CartItemResponse> {
  try {
    const response = await apiClient.post<CartItemResponse>(
      CART_PATHS.items,
      request,
    );
    notifyCartChanged();
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Replace the quantity of one cart item. Quantity must be at least 1. */
export async function updateCartItem(
  itemId: number,
  request: UpdateCartItemRequest,
): Promise<CartItemResponse> {
  try {
    const response = await apiClient.put<CartItemResponse>(
      CART_PATHS.itemById(itemId),
      request,
    );
    notifyCartChanged();
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Remove every item from the cart. The backend answers 204 No Content. */
export async function clearCart(): Promise<void> {
  try {
    await apiClient.delete(CART_PATHS.items);
    notifyCartChanged();
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Remove one item from the cart. The backend answers 204 No Content. */
export async function removeCartItem(itemId: number): Promise<void> {
  try {
    await apiClient.delete(CART_PATHS.itemById(itemId));
    notifyCartChanged();
  } catch (error) {
    throw normalizeError(error);
  }
}
