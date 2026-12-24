import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { apiClient } from '../client';
import {
  activateCustomer,
  activateStaff,
  createCategory,
  createCustomer,
  createProduct,
  deactivateCategory,
  deactivateProduct,
  deleteProductImage,
  getAdminCategories,
  getAdminCustomer,
  getAdminCustomers,
  getAdminDashboardSummary,
  getAdminOrder,
  getAdminOrders,
  getAdminProducts,
  reactivateCategory,
  setCustomerPassword,
  updateCategory,
  updateCustomer,
  updateOrderStatus,
  updateProduct,
  uploadProductImage,
} from '../admin/adminApi';
import {
  resetTokenStoreForTests,
  setAccessToken,
  tokenStore,
} from '../auth/tokenStore';
import type {
  AdminCustomerListItemResponse,
  AdminDashboardSummaryResponse,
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

function makeAxiosError<T>(
  status: number,
  data: T,
  url = '',
): AxiosError<T> {
  return new axios.AxiosError('Request failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders(), url },
  });
}

function makeCustomer(
  overrides: Partial<AdminCustomerListItemResponse> = {},
): AdminCustomerListItemResponse {
  return {
    id: 1,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    phone: null,
    role: 'Customer',
    isActive: true,
    createdAtUtc: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makePagedCustomers(): PagedResponse<AdminCustomerListItemResponse> {
  return {
    items: [makeCustomer()],
    page: 2,
    pageSize: 10,
    totalCount: 1,
    totalPages: 1,
  };
}

function makeSummary(): AdminDashboardSummaryResponse {
  return {
    products: { total: 10, active: 8 },
    categories: { total: 3, active: 3 },
    customers: { total: 5, active: 4 },
    orders: {
      total: 7,
      byStatus: {
        pending: 1,
        confirmed: 2,
        shipped: 1,
        delivered: 2,
        cancelled: 1,
      },
    },
    totalRevenue: 1000,
    generatedAtUtc: '2026-02-01T12:00:00Z',
  };
}

function makeOrderItem(
  overrides: Partial<OrderResponse['items'][0]> = {},
): OrderResponse['items'][0] {
  return {
    id: 1,
    productId: 10,
    productName: 'Test Product',
    productSku: 'TP-001',
    quantity: 2,
    unitPrice: 500,
    lineTotal: 1000,
    ...overrides,
  };
}

function makeOrder(
  overrides: Partial<OrderResponse> = {},
): OrderResponse {
  return {
    id: 42,
    customerId: 5,
    status: 'Confirmed',
    subtotal: 1000,
    items: [makeOrderItem()],
    shippingAddress: {
      label: 'Home',
      street: '123 Test St',
      city: 'Test City',
      state: 'TS',
      postalCode: '12345',
      country: 'India',
    },
    createdAtUtc: '2026-02-15T10:00:00Z',
    updatedAtUtc: '2026-02-15T10:00:00Z',
    ...overrides,
  };
}

function makePagedOrders(): PagedResponse<OrderResponse> {
  return {
    items: [makeOrder(), makeOrder({ id: 43, status: 'Shipped', subtotal: 2500 })],
    page: 1,
    pageSize: 20,
    totalCount: 2,
    totalPages: 1,
  };
}

const originalAdapter = apiClient.defaults.adapter;

function setAdapter(adapter: AxiosAdapter): void {
  apiClient.defaults.adapter = adapter;
}

function makeAdapterResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T,
): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config,
  };
}

function makeAdapterError(
  config: InternalAxiosRequestConfig,
  status: number,
  data: ApiProblemDetails,
): AxiosError<ApiProblemDetails> {
  return new axios.AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    makeAdapterResponse(config, status, data),
  );
}

describe('adminApi', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  describe('getAdminCustomers', () => {
    it('requests the admin customer endpoint with all supported query parameters', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedCustomers(), '/admin/customers'));

      await getAdminCustomers({
        page: 2,
        pageSize: 10,
        search: 'ada',
        isActive: false,
      });

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith('/admin/customers', {
        params: {
          page: 2,
          pageSize: 10,
          search: 'ada',
          isActive: false,
        },
      });
    });

    it('omits query parameters that were not provided', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedCustomers()));

      await getAdminCustomers();
      await getAdminCustomers({ isActive: true });

      expect(getSpy).toHaveBeenNthCalledWith(1, '/admin/customers', { params: {} });
      expect(getSpy).toHaveBeenNthCalledWith(2, '/admin/customers', {
        params: { isActive: true },
      });
    });

    it('returns the paged customer data unchanged', async () => {
      const paged = makePagedCustomers();
      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, paged));

      const result = await getAdminCustomers({ page: 2, pageSize: 10 });

      expect(result).toEqual(paged);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          id: 1,
          email: 'ada@example.com',
          firstName: 'Ada',
          lastName: 'Lovelace',
          phone: null,
          role: 'Customer',
          isActive: true,
          createdAtUtc: '2026-01-01T00:00:00Z',
        }),
      );
      expect(result.totalPages).toBe(1);
    });
  });

  describe('getAdminDashboardSummary', () => {
    it('requests the dashboard summary endpoint without query parameters', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makeSummary(), '/admin/dashboard/summary'));

      await getAdminDashboardSummary();

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith('/admin/dashboard/summary');
    });

    it('returns the dashboard summary data unchanged', async () => {
      const summary = makeSummary();
      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, summary));

      const result = await getAdminDashboardSummary();

      expect(result).toEqual(summary);
      expect(result.orders.byStatus).toEqual({
        pending: 1,
        confirmed: 2,
        shipped: 1,
        delivered: 2,
        cancelled: 1,
      });
    });
  });

  describe('getAdminOrders', () => {
    it('requests the admin orders endpoint with all supported query parameters', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedOrders(), '/orders/admin/orders'));

      await getAdminOrders({
        page: 2,
        pageSize: 10,
        status: 'Confirmed',
      });

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith('/orders/admin/orders', {
        params: {
          page: 2,
          pageSize: 10,
          status: 'Confirmed',
        },
      });
    });

    it('sends a trimmed search term with the other query parameters', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedOrders()));

      await getAdminOrders({
        page: 1,
        pageSize: 20,
        status: 'Shipped',
        search: '  42  ',
      });

      expect(getSpy).toHaveBeenCalledWith('/orders/admin/orders', {
        params: {
          page: 1,
          pageSize: 20,
          status: 'Shipped',
          search: '42',
        },
      });
    });

    it('omits a blank search term', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedOrders()));

      await getAdminOrders({ search: '   ' });

      expect(getSpy).toHaveBeenCalledWith('/orders/admin/orders', {
        params: {},
      });
    });

    it('omits query parameters that were not provided', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedOrders()));

      await getAdminOrders();
      await getAdminOrders({ status: 'Shipped' });

      expect(getSpy).toHaveBeenNthCalledWith(1, '/orders/admin/orders', { params: {} });
      expect(getSpy).toHaveBeenNthCalledWith(2, '/orders/admin/orders', {
        params: { status: 'Shipped' },
      });
    });

    it('does not send status when value is All', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedOrders()));

      await getAdminOrders({ status: 'All' });

      expect(getSpy).toHaveBeenCalledWith('/orders/admin/orders', { params: {} });
    });

    it('returns the paged order data unchanged', async () => {
      const paged = makePagedOrders();
      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, paged));

      const result = await getAdminOrders({ page: 1, pageSize: 20 });

      expect(result).toEqual(paged);
      expect(result.items).toHaveLength(2);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          id: 42,
          customerId: 5,
          status: 'Confirmed',
          subtotal: 1000,
          items: expect.arrayContaining([
            expect.objectContaining({
              id: 1,
              productId: 10,
              productName: 'Test Product',
              productSku: 'TP-001',
              quantity: 2,
              unitPrice: 500,
              lineTotal: 1000,
            }),
          ]),
          shippingAddress: expect.objectContaining({
            label: 'Home',
            street: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'India',
          }),
          createdAtUtc: '2026-02-15T10:00:00Z',
          updatedAtUtc: '2026-02-15T10:00:00Z',
        }),
      );
      expect(result.totalPages).toBe(1);
    });
  });

  describe('getAdminOrder', () => {
    it('requests the admin order by id endpoint', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makeOrder(), '/orders/admin/orders/42'));

      await getAdminOrder(42);

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith('/orders/admin/orders/42');
    });

    it('returns the order data unchanged', async () => {
      const order = makeOrder();
      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, order));

      const result = await getAdminOrder(42);

      expect(result).toEqual(order);
      expect(result.id).toBe(42);
      expect(result.customerId).toBe(5);
      expect(result.status).toBe('Confirmed');
      expect(result.subtotal).toBe(1000);
      expect(result.items).toHaveLength(1);
    });
  });

  describe('error handling', () => {
    it('normalizes a forbidden customer list response', async () => {
      const problem: ApiProblemDetails = {
        title: 'Forbidden',
        status: 403,
        detail: 'Admin role required.',
      };
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(403, problem, '/admin/customers'),
      );

      await expect(getAdminCustomers()).rejects.toMatchObject({
        kind: 'forbidden',
        status: 403,
        detail: 'Admin role required.',
        isRetryable: false,
      });
    });

    it('normalizes a validation response and preserves field errors', async () => {
      const problem: ApiProblemDetails = {
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { pageSize: ['The pageSize field is invalid.'] },
      };
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(400, problem, '/admin/customers'),
      );

      await expect(getAdminCustomers({ pageSize: -1 })).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: { pageSize: ['The pageSize field is invalid.'] },
        isRetryable: false,
      });
    });

    it('normalizes a server error from the dashboard summary endpoint', async () => {
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(500, { title: 'Server error' }, '/admin/dashboard/summary'),
      );

      await expect(getAdminDashboardSummary()).rejects.toMatchObject({
        kind: 'server',
        status: 500,
        isRetryable: true,
      });
    });
  });

  describe('updateOrderStatus', () => {
    it('PUTs the new status to the admin status endpoint and returns the order', async () => {
      const updated = makeOrder({ status: 'Shipped' });
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, updated, '/orders/admin/orders/42/status'));

      const result = await updateOrderStatus(42, 'Shipped');

      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(putSpy).toHaveBeenCalledWith('/orders/admin/orders/42/status', {
        status: 'Shipped',
      });
      expect(result).toEqual(updated);
    });

    it('normalizes a 409 concurrency conflict without retrying', async () => {
      const putSpy = vi.spyOn(apiClient, 'put').mockRejectedValue(
        makeAxiosError(409, {
          title: 'Concurrency conflict.',
          status: 409,
          detail: 'Order was modified by another request. Please retry.',
        }),
      );

      await expect(updateOrderStatus(42, 'Confirmed')).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
        isRetryable: false,
      });
      expect(putSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('getAdminCustomer', () => {
    it('requests the customer by id', async () => {
      const customer = {
        id: 7,
        email: 'ada@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        phone: null,
        isActive: true,
        createdAtUtc: '2026-01-01T00:00:00Z',
        addresses: [],
      };
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, customer, '/admin/customers/7'));

      const result = await getAdminCustomer(7);

      // The admin-inclusive endpoint returns inactive accounts too.
      expect(getSpy).toHaveBeenCalledWith('/admin/customers/7');
      expect(result).toEqual(customer);
    });
  });

  describe('activateCustomer', () => {
    it('POSTs to the customer activation endpoint', async () => {
      const customer = { id: 7, isActive: true };
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(
          makeResponse(200, customer, '/admin/customers/7/activate'),
        );

      const result = await activateCustomer(7);

      expect(postSpy).toHaveBeenCalledWith('/admin/customers/7/activate');
      expect(result).toEqual(customer);
    });

    it('surfaces a conflict when the email is in use', async () => {
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(409, {
          title: 'Account cannot be activated.',
          status: 409,
          detail: 'Another active account uses this email.',
        }),
      );

      await expect(activateCustomer(7)).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
      });
    });
  });

  describe('activateStaff', () => {
    it('POSTs to the staff activation endpoint', async () => {
      const staff = { id: 9, role: 'Staff', isActive: true };
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(
          makeResponse(200, staff, '/admin/customers/staff/9/activate'),
        );

      const result = await activateStaff(9);

      expect(postSpy).toHaveBeenCalledWith('/admin/customers/staff/9/activate');
      expect(result).toEqual(staff);
    });
  });

  describe('getAdminProducts', () => {
    it('requests the admin product list with active filters', async () => {
      const page = {
        items: [],
        page: 1,
        pageSize: 20,
        totalCount: 0,
        totalPages: 0,
      };
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, page, '/products/admin'));

      const result = await getAdminProducts({
        search: ' lamp ',
        categoryId: 2,
        isActive: false,
        page: 1,
        pageSize: 20,
      });

      expect(getSpy).toHaveBeenCalledWith('/products/admin', {
        params: {
          search: 'lamp',
          categoryId: 2,
          isActive: false,
          page: 1,
          pageSize: 20,
        },
      });
      expect(result).toEqual(page);
    });
  });

  describe('createCustomer', () => {
    it('POSTs the customer payload', async () => {
      const request = {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        phone: null,
      };
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, { id: 7, ...request }, '/customers'));

      await createCustomer(request);

      expect(postSpy).toHaveBeenCalledWith('/customers', request);
    });

    it('surfaces a duplicate-email conflict', async () => {
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(409, {
          title: 'Customer email already exists.',
          status: 409,
          detail: "A customer with email 'ada@example.com' already exists.",
        }),
      );

      await expect(
        createCustomer({
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
        }),
      ).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
        detail: "A customer with email 'ada@example.com' already exists.",
      });
    });
  });

  describe('updateCustomer', () => {
    it('PUTs the partial update to the customer endpoint', async () => {
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, { id: 7 }, '/customers/7'));

      await updateCustomer(7, { firstName: 'Grace' });

      expect(putSpy).toHaveBeenCalledWith('/customers/7', {
        firstName: 'Grace',
      });
    });
  });

  describe('setCustomerPassword', () => {
    it('POSTs the new password in the body only', async () => {
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(200, { message: 'Password updated.' }));

      await setCustomerPassword(7, 'correct horse battery staple');

      expect(postSpy).toHaveBeenCalledWith('/admin/customers/7/set-password', {
        newPassword: 'correct horse battery staple',
      });
    });

    it('normalizes a password validation failure', async () => {
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(400, {
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: {
            NewPassword: ['The field NewPassword must be a string with a minimum length of 12 and a maximum length of 128.'],
          },
        }),
      );

      await expect(setCustomerPassword(7, 'short')).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
      });
    });
  });

  describe('real interceptor integration', () => {    it('keeps a 403 forbidden through the interceptor and wrapper', async () => {
      setAdapter(async (config) => {
        throw makeAdapterError(config, 403, {
          title: 'Forbidden',
          status: 403,
          detail: 'Admin role required.',
        });
      });

      await expect(getAdminCustomers()).rejects.toMatchObject({
        kind: 'forbidden',
        status: 403,
        title: 'Forbidden',
        detail: 'Admin role required.',
        isRetryable: false,
      });
    });

    it('keeps a 500 server and retryable through the interceptor and wrapper', async () => {
      setAdapter(async (config) => {
        throw makeAdapterError(config, 500, {
          title: 'Internal Server Error',
          status: 500,
          detail: 'An unexpected error occurred.',
        });
      });

      await expect(getAdminDashboardSummary()).rejects.toMatchObject({
        kind: 'server',
        status: 500,
        detail: 'An unexpected error occurred.',
        isRetryable: true,
      });
    });

    it('keeps validation field errors and status through the interceptor and wrapper', async () => {
      const problem: ApiProblemDetails = {
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { pageSize: ['The pageSize field is invalid.'] },
        traceId: '00-adapter-trace-00',
      };

      setAdapter(async (config) => {
        throw makeAdapterError(config, 400, problem);
      });

      await expect(getAdminCustomers({ pageSize: -1 })).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: problem.errors,
        requestId: '00-adapter-trace-00',
        isRetryable: false,
      });
    });
  });

  describe('security boundaries', () => {
    it('does not read or write browser storage, cookies, or IndexedDB', async () => {
      const storageGet = vi.spyOn(Storage.prototype, 'getItem');
      const storageSet = vi.spyOn(Storage.prototype, 'setItem');
      const storageRemove = vi.spyOn(Storage.prototype, 'removeItem');
      const cookieGet = vi.spyOn(document, 'cookie', 'get');
      const cookieSet = vi.spyOn(document, 'cookie', 'set');
      const idbOpen =
        typeof indexedDB !== 'undefined' ? vi.spyOn(indexedDB, 'open') : null;

      vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
        if (url === '/admin/customers') {
          return makeResponse(200, makePagedCustomers(), url);
        }
        return makeResponse(200, makeSummary(), String(url));
      });

      await getAdminCustomers();
      await getAdminDashboardSummary();

      expect(storageGet).not.toHaveBeenCalled();
      expect(storageSet).not.toHaveBeenCalled();
      expect(storageRemove).not.toHaveBeenCalled();
      expect(cookieGet).not.toHaveBeenCalled();
      expect(cookieSet).not.toHaveBeenCalled();
      if (idbOpen) {
        expect(idbOpen).not.toHaveBeenCalled();
      }
    });

    it('does not store or replace the in-memory access token', async () => {
      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, makeSummary()));

      setAccessToken('existing-admin-token');
      const before = tokenStore.get();

      await getAdminCustomers();
      await getAdminDashboardSummary();

      expect(tokenStore.get()).toEqual(before);
      expect(tokenStore.get()?.token).toBe('existing-admin-token');
      expect(tokenStore.get()?.version).toBe(1);
    });
  });
});

describe('adminApi catalogue management', () => {
  beforeEach(() => {
    resetTokenStoreForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeProduct() {
    return {
      id: 42,
      name: 'Desk Lamp',
      description: 'A sturdy metal desk lamp.',
      sku: 'LAMP-001',
      price: 24.5,
      stockQuantity: 8,
      categoryId: 2,
      categoryName: 'Lighting',
      isActive: true,
      createdAtUtc: '2026-01-01T00:00:00Z',
    };
  }

  function makeCategory() {
    return {
      id: 2,
      name: 'Lighting',
      description: 'Lamps and bulbs.',
      isActive: true,
    };
  }

  describe('createProduct', () => {
    it('POSTs the product payload to /products', async () => {
      const request = {
        name: 'Desk Lamp',
        description: 'A sturdy metal desk lamp.',
        sku: 'LAMP-001',
        price: 24.5,
        stockQuantity: 8,
        categoryId: 2,
      };
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, makeProduct(), '/products'));

      const result = await createProduct(request);

      expect(postSpy).toHaveBeenCalledWith('/products', request);
      expect(result).toEqual(makeProduct());
    });

    it('surfaces a duplicate SKU conflict', async () => {
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(409, {
          title: 'Product SKU already exists.',
          status: 409,
          detail: "A product with SKU 'LAMP-001' already exists.",
        }),
      );

      await expect(
        createProduct({
          name: 'Desk Lamp',
          sku: 'LAMP-001',
          price: 24.5,
          stockQuantity: 8,
          categoryId: 2,
        }),
      ).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
        detail: "A product with SKU 'LAMP-001' already exists.",
      });
    });
  });

  describe('updateProduct', () => {
    it('PUTs only the supplied fields to /products/{id}', async () => {
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, makeProduct(), '/products/42'));

      await updateProduct(42, { price: 30 });

      expect(putSpy).toHaveBeenCalledWith('/products/42', { price: 30 });
    });
  });

  describe('deactivateProduct', () => {
    it('DELETEs /products/{id} and resolves on 204', async () => {
      const deleteSpy = vi
        .spyOn(apiClient, 'delete')
        .mockResolvedValue(makeResponse(204, undefined, '/products/42'));

      await expect(deactivateProduct(42)).resolves.toBeUndefined();

      expect(deleteSpy).toHaveBeenCalledWith('/products/42');
    });
  });

  describe('uploadProductImage', () => {
    it('POSTs the file as multipart form data to /products/{id}/image', async () => {
      const file = new File(['png-bytes'], 'lamp.png', { type: 'image/png' });
      const updated = { ...makeProduct(), imageUrl: '/uploads/products/abc.png' };
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(200, updated, '/products/42/image'));

      const result = await uploadProductImage(42, file);

      expect(postSpy).toHaveBeenCalledTimes(1);
      const [url, body] = postSpy.mock.calls[0];
      expect(url).toBe('/products/42/image');
      expect(body).toBeInstanceOf(FormData);
      expect((body as FormData).get('file')).toBe(file);
      expect(result.imageUrl).toBe('/uploads/products/abc.png');
    });

    it('surfaces an invalid-image validation response', async () => {
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(400, {
          title: 'Invalid image.',
          status: 400,
          detail: 'Only JPEG, PNG or WebP images are allowed.',
        }),
      );

      await expect(
        uploadProductImage(42, new File(['x'], 'bad.svg', { type: 'image/svg+xml' })),
      ).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
        detail: 'Only JPEG, PNG or WebP images are allowed.',
      });
    });
  });

  describe('deleteProductImage', () => {
    it('DELETEs /products/{id}/image and returns the updated product', async () => {
      const updated = { ...makeProduct(), imageUrl: null };
      const deleteSpy = vi
        .spyOn(apiClient, 'delete')
        .mockResolvedValue(makeResponse(200, updated, '/products/42/image'));

      const result = await deleteProductImage(42);

      expect(deleteSpy).toHaveBeenCalledWith('/products/42/image');
      expect(result).toEqual(updated);
    });

    it('surfaces a not-found response', async () => {
      vi.spyOn(apiClient, 'delete').mockRejectedValue(
        makeAxiosError(404, { title: 'Product not found.', status: 404 }),
      );

      await expect(deleteProductImage(999)).rejects.toMatchObject({
        kind: 'unknown',
        status: 404,
      });
    });
  });

  describe('getAdminCategories', () => {
    it('GETs every category from the admin endpoint', async () => {
      const categories = [
        makeCategory(),
        { ...makeCategory(), id: 9, name: 'Old', isActive: false },
      ];
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, categories, '/categories/admin'));

      const result = await getAdminCategories();

      expect(getSpy).toHaveBeenCalledWith('/categories/admin');
      expect(result).toEqual(categories);
    });
  });

  describe('createCategory', () => {
    it('POSTs the category payload to /categories', async () => {
      const request = { name: 'Lighting', description: 'Lamps and bulbs.' };
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, makeCategory(), '/categories'));

      const result = await createCategory(request);

      expect(postSpy).toHaveBeenCalledWith('/categories', request);
      expect(result).toEqual(makeCategory());
    });

    it('surfaces a duplicate name conflict', async () => {
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(409, {
          title: 'Category name already exists.',
          status: 409,
          detail: "A category named 'Lighting' already exists.",
        }),
      );

      await expect(createCategory({ name: 'Lighting' })).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
      });
    });
  });

  describe('updateCategory', () => {
    it('PUTs the full name and description to /categories/{id}', async () => {
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, makeCategory(), '/categories/2'));

      await updateCategory(2, {
        name: 'Lighting',
        description: 'Lamps and bulbs.',
      });

      expect(putSpy).toHaveBeenCalledWith('/categories/2', {
        name: 'Lighting',
        description: 'Lamps and bulbs.',
      });
    });
  });

  describe('deactivateCategory', () => {
    it('DELETEs /categories/{id} and resolves on 204', async () => {
      const deleteSpy = vi
        .spyOn(apiClient, 'delete')
        .mockResolvedValue(makeResponse(204, undefined, '/categories/2'));

      await expect(deactivateCategory(2)).resolves.toBeUndefined();

      expect(deleteSpy).toHaveBeenCalledWith('/categories/2');
    });
  });

  describe('reactivateCategory', () => {
    it('PUTs /categories/{id}/reactivate and returns the category', async () => {
      const reactivated = { ...makeCategory(), isActive: true };
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(
          makeResponse(200, reactivated, '/categories/2/reactivate'),
        );

      const result = await reactivateCategory(2);

      expect(putSpy).toHaveBeenCalledWith('/categories/2/reactivate');
      expect(result).toEqual(reactivated);
    });

    it('surfaces a duplicate-name conflict when reactivating', async () => {
      vi.spyOn(apiClient, 'put').mockRejectedValue(
        makeAxiosError(409, {
          title: 'Category name already exists.',
          status: 409,
          detail: "A category named 'Lighting' already exists.",
        }),
      );

      await expect(reactivateCategory(9)).rejects.toMatchObject({
        kind: 'conflict',
        status: 409,
      });
    });
  });
});
