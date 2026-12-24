import { apiClient } from '../client';
import { normalizeError } from '../errors';
import { ORDER_PATHS } from '../config';
import type {
  CreateOrderRequest,
  OrderResponse,
  PagedResponse,
} from '../types';

/**
 * The order API for the signed-in customer.
 *
 * The backend derives the customer id from the JWT, so no customer id is sent
 * from the browser. Every call goes through the shared `apiClient`, which
 * attaches the in-memory access token and recovers once from an expired token.
 */

/** Pagination query accepted by GET /orders/me. */
export interface MyOrdersParams {
  page?: number;
  pageSize?: number;
}

/** Query values that are actually sent; undefined values are omitted. */
type MyOrdersQuery = Record<string, number>;

function toMyOrdersQuery(params: MyOrdersParams): MyOrdersQuery {
  const query: MyOrdersQuery = {};

  if (params.page !== undefined) {
    query.page = params.page;
  }
  if (params.pageSize !== undefined) {
    query.pageSize = params.pageSize;
  }

  return query;
}

/**
 * Place an order from the current cart and the selected shipping address.
 *
 * The backend owns prices, totals and stock. The response is the real stored
 * order; the frontend never fabricates a success result. Order placement is
 * deliberately not retried automatically.
 */
export async function createOrder(
  request: CreateOrderRequest = {},
): Promise<OrderResponse> {
  try {
    const response = await apiClient.post<OrderResponse>(
      ORDER_PATHS.myOrders,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Fetch the current customer's orders, newest first. */
export async function getMyOrders(
  params: MyOrdersParams = {},
): Promise<PagedResponse<OrderResponse>> {
  try {
    const response = await apiClient.get<PagedResponse<OrderResponse>>(
      ORDER_PATHS.myOrders,
      { params: toMyOrdersQuery(params) },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Fetch one order owned by the current customer. Another customer's order is a 404. */
export async function getMyOrder(orderId: number): Promise<OrderResponse> {
  try {
    const response = await apiClient.get<OrderResponse>(
      ORDER_PATHS.myOrderById(orderId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Cancel an order owned by the current customer.
 * Only allowed for Pending or Confirmed orders. Restores stock.
 */
export async function cancelMyOrder(orderId: number): Promise<OrderResponse> {
  try {
    const response = await apiClient.post<OrderResponse>(
      ORDER_PATHS.cancelMyOrder(orderId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}
