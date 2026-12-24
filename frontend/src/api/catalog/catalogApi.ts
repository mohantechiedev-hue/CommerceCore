import { apiClient } from '../client';
import { normalizeError } from '../errors';
import { PRODUCT_PATHS } from '../config';
import type {
  CategoryResponse,
  PagedResponse,
  ProductResponse,
} from '../types';

/**
 * Query parameters accepted by GET /products.
 *
 * Matches the backend action parameters exactly:
 * search, categoryId, minPrice, maxPrice, sortBy, sortOrder, page, pageSize.
 */
export interface ProductListParams {
  search?: string;
  categoryId?: number;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'name' | 'price' | 'createdAtUtc';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

/** Query values that are actually sent; undefined and blank values are omitted. */
type ProductListQuery = Record<string, string | number>;

function toProductListQuery(params: ProductListParams): ProductListQuery {
  const query: ProductListQuery = {};
  const search = params.search?.trim();

  if (search) {
    query.search = search;
  }
  if (params.categoryId !== undefined) {
    query.categoryId = params.categoryId;
  }
  if (params.minPrice !== undefined) {
    query.minPrice = params.minPrice;
  }
  if (params.maxPrice !== undefined) {
    query.maxPrice = params.maxPrice;
  }
  if (params.sortBy !== undefined) {
    query.sortBy = params.sortBy;
  }
  if (params.sortOrder !== undefined) {
    query.sortOrder = params.sortOrder;
  }
  if (params.page !== undefined) {
    query.page = params.page;
  }
  if (params.pageSize !== undefined) {
    query.pageSize = params.pageSize;
  }

  return query;
}

/**
 * Fetch a page of active products with optional sorting.
 *
 * Backend defaults (when a value is omitted): page=1, pageSize=20, no search,
 * no category filter, no price filter, sortBy=name, sortOrder=asc.
 * The backend clamps page to at least 1 and pageSize to the range 1..100.
 */
export async function getProducts(
  params: ProductListParams = {},
): Promise<PagedResponse<ProductResponse>> {
  try {
    const response = await apiClient.get<PagedResponse<ProductResponse>>(
      PRODUCT_PATHS.products,
      { params: toProductListQuery(params) },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Fetch one active product. A missing or inactive product is a 404. */
export async function getProductById(id: number): Promise<ProductResponse> {
  try {
    const response = await apiClient.get<ProductResponse>(
      PRODUCT_PATHS.productById(id),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Fetch all active categories, already ordered by name by the backend. */
export async function getCategories(): Promise<CategoryResponse[]> {
  try {
    const response = await apiClient.get<CategoryResponse[]>(
      PRODUCT_PATHS.categories,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}
