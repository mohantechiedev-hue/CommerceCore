import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosError,
  type AxiosResponse,
} from 'axios';

import { apiClient } from '../client';
import {
  getCategories,
  getProductById,
  getProducts,
} from '../catalog/catalogApi';
import type {
  ApiProblemDetails,
  CategoryResponse,
  PagedResponse,
  ProductResponse,
} from '../types';

function makeResponse<T>(status: number, data: T): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders(), url: '' },
  };
}

function makeAxiosError<T>(status: number, data: T): AxiosError<T> {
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
      config: { headers: new AxiosHeaders(), url: '' },
    },
  );
}

function makeProduct(
  overrides: Partial<ProductResponse> = {},
): ProductResponse {
  return {
    id: 1,
    name: 'Desk Lamp',
    description: 'A sturdy metal desk lamp.',
    sku: 'LAMP-001',
    price: 24.5,
    stockQuantity: 8,
    categoryId: 2,
    categoryName: 'Lighting',
    isActive: true,
    createdAtUtc: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makePagedProducts(
  items: ProductResponse[] = [makeProduct()],
  overrides: Partial<PagedResponse<ProductResponse>> = {},
): PagedResponse<ProductResponse> {
  return {
    items,
    page: 1,
    pageSize: 12,
    totalCount: items.length,
    totalPages: items.length === 0 ? 0 : 1,
    ...overrides,
  };
}

function makeCategory(
  overrides: Partial<CategoryResponse> = {},
): CategoryResponse {
  return {
    id: 2,
    name: 'Lighting',
    description: null,
    isActive: true,
    ...overrides,
  };
}

describe('catalogApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getProducts', () => {
    it('requests /products with only the supported query parameters', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedProducts()));

      await getProducts({
        search: '  lamp  ',
        categoryId: 2,
        minPrice: 10,
        maxPrice: 50,
        page: 2,
        pageSize: 12,
      });

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith('/products', {
        params: {
          search: 'lamp',
          categoryId: 2,
          minPrice: 10,
          maxPrice: 50,
          page: 2,
          pageSize: 12,
        },
      });
    });

    it('omits undefined and blank parameters', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedProducts()));

      await getProducts();
      await getProducts({ search: '   ' });

      expect(getSpy).toHaveBeenNthCalledWith(1, '/products', { params: {} });
      expect(getSpy).toHaveBeenNthCalledWith(2, '/products', { params: {} });
    });

    it('does not send a sort parameter the backend does not support', async () => {
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, makePagedProducts()));

      await getProducts({ search: 'lamp', page: 1 });

      const options = getSpy.mock.calls[0]?.[1] as {
        params: Record<string, unknown>;
      };
      expect(options.params).not.toHaveProperty('sort');
      expect(Object.keys(options.params)).toEqual(['search', 'page']);
    });

    it('returns the paged product data unchanged', async () => {
      const paged = makePagedProducts([makeProduct()], {
        page: 2,
        totalCount: 13,
        totalPages: 2,
      });
      vi.spyOn(apiClient, 'get').mockResolvedValue(makeResponse(200, paged));

      const result = await getProducts({ page: 2 });

      expect(result).toEqual(paged);
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          id: 1,
          name: 'Desk Lamp',
          sku: 'LAMP-001',
          price: 24.5,
          stockQuantity: 8,
          categoryName: 'Lighting',
        }),
      );
    });

    it('normalizes a server error', async () => {
      const problem: ApiProblemDetails = {
        title: 'Internal Server Error',
        status: 500,
        detail: 'An unexpected error occurred.',
      };
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(500, problem),
      );

      await expect(getProducts()).rejects.toMatchObject({
        kind: 'server',
        status: 500,
        detail: 'An unexpected error occurred.',
        isRetryable: true,
      });
    });

    it('normalizes a network error as retryable', async () => {
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        new axios.AxiosError('Network Error', 'ERR_NETWORK'),
      );

      await expect(getProducts()).rejects.toMatchObject({
        kind: 'network',
        isRetryable: true,
      });
    });
  });

  describe('getProductById', () => {
    it('requests /products/:id and returns the product', async () => {
      const product = makeProduct({ id: 42, name: 'Floor Lamp' });
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, product));

      const result = await getProductById(42);

      expect(getSpy).toHaveBeenCalledWith('/products/42');
      expect(result).toEqual(product);
    });

    it('normalizes a 404 product response', async () => {
      const problem: ApiProblemDetails = {
        title: 'Product not found.',
        status: 404,
      };
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(404, problem),
      );

      await expect(getProductById(999)).rejects.toMatchObject({
        kind: 'unknown',
        status: 404,
        detail: 'Request failed',
        isRetryable: false,
      });
    });
  });

  describe('getCategories', () => {
    it('requests /categories and returns the list unchanged', async () => {
      const categories = [
        makeCategory({ id: 1, name: 'Furniture' }),
        makeCategory({ id: 2, name: 'Lighting' }),
      ];
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, categories));

      const result = await getCategories();

      expect(getSpy).toHaveBeenCalledWith('/categories');
      expect(result).toEqual(categories);
    });

    it('normalizes a server error', async () => {
      const problem: ApiProblemDetails = {
        title: 'Internal Server Error',
        status: 500,
      };
      vi.spyOn(apiClient, 'get').mockRejectedValue(
        makeAxiosError(500, problem),
      );

      await expect(getCategories()).rejects.toMatchObject({
        kind: 'server',
        status: 500,
        isRetryable: true,
      });
    });
  });
});
