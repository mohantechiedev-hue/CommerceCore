import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosError,
  type AxiosResponse,
} from 'axios';
import { apiClient } from '../client';
import {
  addCartItem,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from '../cart/cartApi';
import type {
  ApiProblemDetails,
  CartItemResponse,
  CartResponse,
} from '../types';

function makeResponse<T>(status: number, data: T, url = ''): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders(), url },
  };
}

function makeAxiosError<T>(
  status: number,
  data: T,
  url = '',
): AxiosError<T> {
  return new axios.AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      status,
      statusText: '',
      data,
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders(), url },
    },
  );
}

function makeCartItem(
  overrides: Partial<CartItemResponse> = {},
): CartItemResponse {
  return {
    id: 11,
    productId: 7,
    productName: 'Desk Lamp',
    productSku: 'LAMP-001',
    quantity: 2,
    unitPrice: 24.5,
    currentPrice: 24.5,
    lineTotal: 49,
    ...overrides,
  };
}

function makeCart(overrides: Partial<CartResponse> = {}): CartResponse {
  return {
    id: 1,
    customerId: 1,
    items: [makeCartItem()],
    subtotal: 49,
    itemCount: 2,
    uniqueItemCount: 1,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cartApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getCart', () => {
    it('requests the current customer cart and returns it unchanged', async () => {
      const cart = makeCart();
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, cart, '/cart/me'));

      const result = await getCart();

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith('/cart/me');
      expect(result).toEqual(cart);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          id: 11,
          productId: 7,
          productName: 'Desk Lamp',
          quantity: 2,
          currentPrice: 24.5,
          lineTotal: 49,
        }),
      );
    });
  });

  describe('addCartItem', () => {
    it('posts the product id and quantity to the cart items endpoint', async () => {
      const item = makeCartItem({ quantity: 3, lineTotal: 73.5 });
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, item, '/cart/me/items'));

      const result = await addCartItem({ productId: 7, quantity: 3 });

      expect(postSpy).toHaveBeenCalledTimes(1);
      expect(postSpy).toHaveBeenCalledWith('/cart/me/items', {
        productId: 7,
        quantity: 3,
      });
      expect(result).toEqual(item);
    });

    it('normalizes a stock conflict', async () => {
      const problem: ApiProblemDetails = {
        title: 'Insufficient stock.',
        status: 409,
        detail: 'Only 5 units of Desk Lamp are available.',
      };
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(409, problem, '/cart/me/items'),
      );

      await expect(addCartItem({ productId: 7, quantity: 99 })).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
        detail: 'Only 5 units of Desk Lamp are available.',
        isRetryable: false,
      });
    });

    it('normalizes a validation response and keeps field errors', async () => {
      const problem: ApiProblemDetails = {
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { Quantity: ['Quantity must be at least 1.'] },
      };
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(400, problem, '/cart/me/items'),
      );

      await expect(addCartItem({ productId: 7, quantity: 0 })).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: { Quantity: ['Quantity must be at least 1.'] },
        isRetryable: false,
      });
    });
  });

  describe('updateCartItem', () => {
    it('puts the new quantity to the specific cart item endpoint', async () => {
      const item = makeCartItem({ quantity: 4, lineTotal: 98 });
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, item, '/cart/me/items/11'));

      const result = await updateCartItem(11, { quantity: 4 });

      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(putSpy).toHaveBeenCalledWith('/cart/me/items/11', {
        quantity: 4,
      });
      expect(result).toEqual(item);
    });

    it('normalizes a forbidden response for an administrator', async () => {
      const problem: ApiProblemDetails = {
        title: 'Forbidden',
        status: 403,
        detail: 'Customer role required.',
      };
      vi.spyOn(apiClient, 'put').mockRejectedValue(
        makeAxiosError(403, problem, '/cart/me/items/11'),
      );

      await expect(updateCartItem(11, { quantity: 2 })).rejects.toMatchObject({
        kind: 'forbidden',
        status: 403,
        detail: 'Customer role required.',
        isRetryable: false,
      });
    });
  });

  describe('removeCartItem', () => {
    it('deletes the specific cart item and resolves without data', async () => {
      const deleteSpy = vi
        .spyOn(apiClient, 'delete')
        .mockResolvedValue(makeResponse(204, undefined, '/cart/me/items/11'));

      const result = await removeCartItem(11);

      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy).toHaveBeenCalledWith('/cart/me/items/11');
      expect(result).toBeUndefined();
    });

    it('normalizes a missing cart item', async () => {
      const problem: ApiProblemDetails = {
        title: 'Cart item not found.',
        status: 404,
      };
      vi.spyOn(apiClient, 'delete').mockRejectedValue(
        makeAxiosError(404, problem, '/cart/me/items/999'),
      );

      await expect(removeCartItem(999)).rejects.toMatchObject({
        kind: 'unknown',
        status: 404,
        detail: 'Request failed',
        isRetryable: false,
      });
    });
  });

  describe('clearCart', () => {
    it('DELETEs the cart items collection', async () => {
      const deleteSpy = vi
        .spyOn(apiClient, 'delete')
        .mockResolvedValue(makeResponse(204, undefined, '/cart/me/items'));

      await clearCart();

      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy).toHaveBeenCalledWith('/cart/me/items');
    });

    it('normalizes a failed clear request', async () => {
      vi.spyOn(apiClient, 'delete').mockRejectedValue(
        makeAxiosError(500, { title: 'Server error', status: 500 }),
      );

      await expect(clearCart()).rejects.toMatchObject({
        kind: 'server',
        status: 500,
        isRetryable: true,
      });
    });
  });

  describe('security boundaries', () => {
    it('does not read or write browser storage or cookies', async () => {
      const storageGet = vi.spyOn(Storage.prototype, 'getItem');
      const storageSet = vi.spyOn(Storage.prototype, 'setItem');
      const storageRemove = vi.spyOn(Storage.prototype, 'removeItem');
      const cookieGet = vi.spyOn(document, 'cookie', 'get');
      const cookieSet = vi.spyOn(document, 'cookie', 'set');

      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, makeCart()));
      vi.spyOn(apiClient, 'post').mockResolvedValue(
        makeResponse(201, makeCartItem()),
      );
      vi.spyOn(apiClient, 'put').mockResolvedValue(
        makeResponse(200, makeCartItem()),
      );
      vi.spyOn(apiClient, 'delete').mockResolvedValue(makeResponse(204, undefined));

      await getCart();
      await addCartItem({ productId: 7, quantity: 1 });
      await updateCartItem(11, { quantity: 2 });
      await removeCartItem(11);

      expect(storageGet).not.toHaveBeenCalled();
      expect(storageSet).not.toHaveBeenCalled();
      expect(storageRemove).not.toHaveBeenCalled();
      expect(cookieGet).not.toHaveBeenCalled();
      expect(cookieSet).not.toHaveBeenCalled();
    });
  });
});
