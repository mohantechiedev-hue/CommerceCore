import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosError,
  type AxiosResponse,
} from 'axios';
import { apiClient } from '../client';
import { createOrder, getMyOrder, getMyOrders } from '../orders/ordersApi';
import type {
  ApiProblemDetails,
  OrderResponse,
  PagedResponse,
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

function makeAxiosError<T>(status: number, data: T, url = ''): AxiosError<T> {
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

function makeOrder(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: 12,
    customerId: 1,
    status: 'Pending',
    subtotal: 49,
    items: [
      {
        id: 21,
        productId: 7,
        productName: 'Desk Lamp',
        productSku: 'LAMP-001',
        quantity: 2,
        unitPrice: 24.5,
        lineTotal: 49,
      },
    ],
    shippingAddress: {
      label: 'Home',
      street: '1 Test Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'India',
    },
    createdAtUtc: '2026-12-07T10:00:00Z',
    updatedAtUtc: '2026-12-07T10:00:00Z',
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ordersApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('createOrder', () => {
    it('posts the selected shipping address and returns the stored order', async () => {
      const order = makeOrder();
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, order, '/orders/me'));

      const result = await createOrder({ shippingAddressId: 5 });

      expect(postSpy).toHaveBeenCalledTimes(1);
      expect(postSpy).toHaveBeenCalledWith('/orders/me', {
        shippingAddressId: 5,
      });
      expect(result).toEqual(order);
    });

    it('sends an empty body when no address is selected', async () => {
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, makeOrder(), '/orders/me'));

      await createOrder();

      expect(postSpy).toHaveBeenCalledWith('/orders/me', {});
    });

    it('normalizes an insufficient stock conflict', async () => {
      const problem: ApiProblemDetails = {
        title: 'Insufficient stock.',
        status: 409,
        detail: 'Only 1 unit of Desk Lamp is available.',
      };
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(409, problem, '/orders/me'),
      );

      await expect(
        createOrder({ shippingAddressId: 5 }),
      ).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
        detail: 'Only 1 unit of Desk Lamp is available.',
        isRetryable: false,
      });
    });

    it('normalizes a missing delivery address as a validation error', async () => {
      const problem: ApiProblemDetails = {
        title: 'Delivery address required.',
        status: 400,
        detail: 'A delivery address is required before placing an order.',
      };
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(400, problem, '/orders/me'),
      );

      await expect(createOrder()).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
        detail: 'A delivery address is required before placing an order.',
      });
    });

    it('normalizes an administrator forbidden response', async () => {
      const problem: ApiProblemDetails = {
        title: 'Forbidden',
        status: 403,
      };
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(403, problem, '/orders/me'),
      );

      await expect(createOrder()).rejects.toMatchObject({
        kind: 'forbidden',
        status: 403,
        isRetryable: false,
      });
    });
  });

  describe('getMyOrders', () => {
    it('requests the first page and returns the paged envelope', async () => {
      const page: PagedResponse<OrderResponse> = {
        items: [makeOrder()],
        page: 1,
        pageSize: 10,
        totalCount: 1,
        totalPages: 1,
      };
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, page, '/orders/me'));

      const result = await getMyOrders({ page: 1, pageSize: 10 });

      expect(getSpy).toHaveBeenCalledWith('/orders/me', {
        params: { page: 1, pageSize: 10 },
      });
      expect(result).toEqual(page);
    });

    it('omits pagination values that were not provided', async () => {
      const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValue(
        makeResponse(200, {
          items: [],
          page: 1,
          pageSize: 20,
          totalCount: 0,
          totalPages: 0,
        }),
      );

      await getMyOrders();

      expect(getSpy).toHaveBeenCalledWith('/orders/me', { params: {} });
    });
  });

  describe('getMyOrder', () => {
    it('requests a specific order by id', async () => {
      const order = makeOrder();
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, order, '/orders/me/12'));

      const result = await getMyOrder(12);

      expect(getSpy).toHaveBeenCalledWith('/orders/me/12');
      expect(result).toEqual(order);
    });

    it('normalizes another customer order as a 404', async () => {
      const problem: ApiProblemDetails = {
        title: 'Order not found.',
        status: 404,
      };
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(404, problem, '/orders/me/12'),
      );

      await expect(getMyOrder(12)).rejects.toMatchObject({
        status: 404,
        detail: 'Request failed',
      });
    });
  });
});
