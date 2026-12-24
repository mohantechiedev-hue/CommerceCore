import { apiClient } from '../client';
import { normalizeError } from '../errors';
import { ADMIN_PATHS } from '../config';
import type {
  AdminCustomerListItemResponse,
  AdminDashboardSummaryResponse,
  CategoryResponse,
  CreateCategoryRequest,
  CreateCustomerRequest,
  CreateProductRequest,
  CustomerResponse,
  OrderResponse,
  PagedResponse,
  ProductResponse,
  SalesSummaryResponse,
  UpdateCategoryRequest,
  UpdateCustomerRequest,
  UpdateProductRequest,
} from '../types';

/**
 * Query parameters accepted by GET /admin/customers.
 * Matches the backend action parameters exactly:
 * page, pageSize, search, isActive.
 */
export interface AdminCustomerListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  isActive?: boolean;
}

/** Query values that are actually sent; undefined filters are omitted. */
type AdminCustomerQuery = Record<string, string | number | boolean>;

function toAdminCustomerQuery(params: AdminCustomerListParams): AdminCustomerQuery {
  const query: AdminCustomerQuery = {};

  if (params.page !== undefined) {
    query.page = params.page;
  }
  if (params.pageSize !== undefined) {
    query.pageSize = params.pageSize;
  }
  if (params.search !== undefined) {
    query.search = params.search;
  }
  if (params.isActive !== undefined) {
    query.isActive = params.isActive;
  }

  return query;
}

/**
 * Fetch a page of customers for the admin customer list.
 *
 * Backend defaults (when a value is omitted): page=1, pageSize=20,
 * no search term, no isActive filter. The backend also clamps page to
 * at least 1 and pageSize to the range 1..100.
 */
export async function getAdminCustomers(
  params: AdminCustomerListParams = {},
): Promise<PagedResponse<AdminCustomerListItemResponse>> {
  try {
    const response = await apiClient.get<PagedResponse<AdminCustomerListItemResponse>>(
      ADMIN_PATHS.customers,
      { params: toAdminCustomerQuery(params) },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Fetch the admin dashboard summary: product, category, customer and order
 * counts, plus the generation timestamp.
 */
export async function getAdminDashboardSummary(): Promise<AdminDashboardSummaryResponse> {
  try {
    const response = await apiClient.get<AdminDashboardSummaryResponse>(
      ADMIN_PATHS.dashboardSummary,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Query parameters for GET /orders/admin/orders.
 * Matches the backend action parameters exactly: page, pageSize, status, search.
 */
export interface AdminOrderListParams {
  page?: number;
  pageSize?: number;
  status?: string;
  search?: string;
}

/** Query values that are actually sent; undefined filters are omitted. */
type AdminOrderQuery = Record<string, string | number | boolean>;

function toAdminOrderQuery(params: AdminOrderListParams): AdminOrderQuery {
  const query: AdminOrderQuery = {};

  if (params.page !== undefined) {
    query.page = params.page;
  }
  if (params.pageSize !== undefined) {
    query.pageSize = params.pageSize;
  }
  if (params.status !== undefined && params.status !== 'All') {
    query.status = params.status;
  }
  if (params.search !== undefined) {
    const search = params.search.trim();
    if (search !== '') {
      query.search = search;
    }
  }

  return query;
}

/**
 * Fetch a page of orders for the admin order list.
 *
 * Backend defaults (when a value is omitted): page=1, pageSize=20,
 * no status filter. The backend also clamps page to at least 1
 * and pageSize to the range 1..100.
 */
export async function getAdminOrders(
  params: AdminOrderListParams = {},
): Promise<PagedResponse<OrderResponse>> {
  try {
    const response = await apiClient.get<PagedResponse<OrderResponse>>(
      ADMIN_PATHS.orders,
      { params: toAdminOrderQuery(params) },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Fetch a single order by ID for admin.
 */
export async function getAdminOrder(orderId: number): Promise<OrderResponse> {
  try {
    const response = await apiClient.get<OrderResponse>(
      ADMIN_PATHS.orderById(orderId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Change an order's status. Only the transitions the backend allows will
 * succeed; anything else comes back as a 400.
 *
 * This is a mutation, so callers must never retry it automatically.
 */
export async function updateOrderStatus(
  orderId: number,
  status: string,
): Promise<OrderResponse> {
  try {
    const response = await apiClient.put<OrderResponse>(
      ADMIN_PATHS.orderStatus(orderId),
      { status },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

// ============================================================
// Customer management
// ============================================================

/** Fetch one account (customer or staff), including inactive accounts. */
export async function getAdminCustomer(
  customerId: number,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.get<CustomerResponse>(
      ADMIN_PATHS.adminCustomerById(customerId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Create a customer account (no password; set one separately). */
export async function createCustomer(
  request: CreateCustomerRequest,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.post<CustomerResponse>(
      ADMIN_PATHS.customersCollection,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Update an existing customer. Only the supplied fields change. */
export async function updateCustomer(
  customerId: number,
  request: UpdateCustomerRequest,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.put<CustomerResponse>(
      ADMIN_PATHS.customerById(customerId),
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Set a customer's password on their behalf.
 *
 * The password travels only in the request body. It is never stored in the
 * browser, logged, or returned by the backend.
 */
export async function setCustomerPassword(
  customerId: number,
  newPassword: string,
): Promise<void> {
  try {
    await apiClient.post(ADMIN_PATHS.customerSetPassword(customerId), {
      newPassword,
    });
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Deactivate (soft-delete) a customer account.
 *
 * The backend is authoritative: it rejects deactivating the caller or another
 * Admin with a 403, so this function cannot be used to bypass that rule.
 * The response is 204 No Content, so there is no body to return.
 *
 * This is a mutation, so callers must never retry it automatically.
 */
export async function deactivateCustomer(customerId: number): Promise<void> {
  try {
    await apiClient.delete(ADMIN_PATHS.customerById(customerId));
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Reactivate a deactivated customer account. The account keeps its history,
 * orders and addresses. The backend returns the updated customer.
 */
export async function activateCustomer(
  customerId: number,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.post<CustomerResponse>(
      ADMIN_PATHS.customerActivate(customerId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

// ============================================================
// Catalogue management (products and categories)
// ============================================================
//
// Reads use the existing public functions in ../catalog/catalogApi
// (getProducts, getProductById, getCategories) so there is only one place
// that knows how to fetch catalogue data. Only the admin-only writes live
// here, because they need the bearer token and error normalisation that this
// module already provides.

/** Create a product. The category must already exist and be active. */
export async function createProduct(
  request: CreateProductRequest,
): Promise<ProductResponse> {
  try {
    const response = await apiClient.post<ProductResponse>(
      ADMIN_PATHS.products,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Update a product. Only the supplied fields change (partial update). */
export async function updateProduct(
  productId: number,
  request: UpdateProductRequest,
): Promise<ProductResponse> {
  try {
    const response = await apiClient.put<ProductResponse>(
      ADMIN_PATHS.productById(productId),
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Deactivate (soft-delete) a product.
 *
 * The backend keeps the row and sets IsActive=false, so the product
 * disappears from every read endpoint. The response is 204 No Content.
 *
 * This is a mutation, so callers must never retry it automatically.
 */
export async function deactivateProduct(productId: number): Promise<void> {
  try {
    await apiClient.delete(ADMIN_PATHS.productById(productId));
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Query parameters accepted by GET /products/admin. */
export interface AdminProductListParams {
  search?: string;
  categoryId?: number;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'name' | 'price' | 'createdAtUtc';
  sortOrder?: 'asc' | 'desc';
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}

/** Query values that are actually sent; undefined and blank values are omitted. */
type AdminProductQuery = Record<string, string | number | boolean>;

function toAdminProductQuery(params: AdminProductListParams): AdminProductQuery {
  const query: AdminProductQuery = {};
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
  if (params.isActive !== undefined) {
    query.isActive = params.isActive;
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
 * Fetch a page of products for staff/admin screens. Unlike the public list,
 * this can include inactive products and filter by active status.
 */
export async function getAdminProducts(
  params: AdminProductListParams = {},
): Promise<PagedResponse<ProductResponse>> {
  try {
    const response = await apiClient.get<PagedResponse<ProductResponse>>(
      ADMIN_PATHS.adminProducts,
      { params: toAdminProductQuery(params) },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Upload or replace a product image.
 *
 * The file goes as the multipart field "file". The browser sets the multipart
 * boundary itself, so no Content-Type header is set here.
 *
 * Replacing is just uploading again: the backend stores the new file, points
 * the product at it, and then deletes the previous file.
 */
export async function uploadProductImage(
  productId: number,
  file: File,
): Promise<ProductResponse> {
  const form = new FormData();
  form.append('file', file);

  try {
    const response = await apiClient.post<ProductResponse>(
      ADMIN_PATHS.productImage(productId),
      form,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Remove a product image. The product itself and its other fields are kept.
 * The updated product is returned with imageUrl = null.
 */
export async function deleteProductImage(
  productId: number,
): Promise<ProductResponse> {
  try {
    const response = await apiClient.delete<ProductResponse>(
      ADMIN_PATHS.productImage(productId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Fetch every category, including inactive ones, for the admin category
 * screen. The public getCategories() endpoint stays active-only.
 */
export async function getAdminCategories(): Promise<CategoryResponse[]> {
  try {
    const response = await apiClient.get<CategoryResponse[]>(
      ADMIN_PATHS.adminCategories,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Create a category. Names must be unique among active categories. */
export async function createCategory(
  request: CreateCategoryRequest,
): Promise<CategoryResponse> {
  try {
    const response = await apiClient.post<CategoryResponse>(
      ADMIN_PATHS.categories,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Rename a category or change its description.
 *
 * The backend replaces both fields, so callers must send the full name and
 * description, not just the changed one.
 */
export async function updateCategory(
  categoryId: number,
  request: UpdateCategoryRequest,
): Promise<CategoryResponse> {
  try {
    const response = await apiClient.put<CategoryResponse>(
      ADMIN_PATHS.categoryById(categoryId),
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Deactivate (soft-delete) a category.
 *
 * Products keep their CategoryId; the backend does not block or cascade.
 * The response is 204 No Content.
 *
 * This is a mutation, so callers must never retry it automatically.
 */
export async function deactivateCategory(categoryId: number): Promise<void> {
  try {
    await apiClient.delete(ADMIN_PATHS.categoryById(categoryId));
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Reactivate a deactivated category. Fails with a conflict when another
 * active category already uses the same name.
 */
export async function reactivateCategory(
  categoryId: number,
): Promise<CategoryResponse> {
  try {
    const response = await apiClient.put<CategoryResponse>(
      ADMIN_PATHS.categoryReactivate(categoryId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

// ============================================================
// Staff management (Admin only)
// ============================================================

/** Query parameters for GET /admin/customers/staff. */
export interface AdminStaffListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  isActive?: boolean;
}

/** Query values that are actually sent; undefined filters are omitted. */
type AdminStaffQuery = Record<string, string | number | boolean>;

function toAdminStaffQuery(params: AdminStaffListParams): AdminStaffQuery {
  const query: AdminStaffQuery = {};

  if (params.page !== undefined) {
    query.page = params.page;
  }
  if (params.pageSize !== undefined) {
    query.pageSize = params.pageSize;
  }
  if (params.search !== undefined) {
    query.search = params.search;
  }
  if (params.isActive !== undefined) {
    query.isActive = params.isActive;
  }

  return query;
}

/**
 * Fetch a page of staff members.
 */
export async function getAdminStaff(
  params: AdminStaffListParams = {},
): Promise<PagedResponse<AdminCustomerListItemResponse>> {
  try {
    const response = await apiClient.get<PagedResponse<AdminCustomerListItemResponse>>(
      ADMIN_PATHS.staff,
      { params: toAdminStaffQuery(params) },
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Create a staff account (no password; set one separately). */
export async function createStaff(
  request: CreateCustomerRequest,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.post<CustomerResponse>(
      ADMIN_PATHS.staff,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Fetch one active staff member, including their addresses. */
export async function getAdminStaffMember(
  staffId: number,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.get<CustomerResponse>(
      ADMIN_PATHS.staffById(staffId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Update an existing staff member. Only the supplied fields change. */
export async function updateStaff(
  staffId: number,
  request: UpdateCustomerRequest,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.put<CustomerResponse>(
      ADMIN_PATHS.staffById(staffId),
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Deactivate (soft-delete) a staff member.
 */
export async function deactivateStaff(staffId: number): Promise<void> {
  try {
    await apiClient.delete(ADMIN_PATHS.staffById(staffId));
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Reactivate a deactivated staff account. The backend returns the updated
 * staff member.
 */
export async function activateStaff(
  staffId: number,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.post<CustomerResponse>(
      ADMIN_PATHS.staffActivate(staffId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Set a staff member's password on their behalf.
 */
export async function setStaffPassword(
  staffId: number,
  newPassword: string,
): Promise<void> {
  try {
    await apiClient.post(ADMIN_PATHS.staffSetPassword(staffId), {
      newPassword,
    });
  } catch (error) {
    throw normalizeError(error);
  }
}

// ============================================================
// Product reactivation (Admin only)
// ============================================================

/**
 * Reactivate a previously deactivated product.
 * Validates that the product's category is still active and SKU is not in use.
 */
export async function reactivateProduct(productId: number): Promise<ProductResponse> {
  try {
    const response = await apiClient.put<ProductResponse>(
      ADMIN_PATHS.productReactivate(productId),
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

// ============================================================
// Reports (Staff/Admin)
// ============================================================

/**
 * Fetch the sales summary report.
 * Includes total orders, total revenue, and orders by status.
 */
export async function getSalesSummary(): Promise<SalesSummaryResponse> {
  try {
    const response = await apiClient.get<SalesSummaryResponse>(
      ADMIN_PATHS.salesSummary,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}
