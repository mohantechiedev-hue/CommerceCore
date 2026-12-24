/**
 * API configuration.
 * Centralizes base URL, timeout, paths, and constants.
 */

// ============================================================
// Environment resolution
// ============================================================

/** Default API base URL for browser development (proxied via Vite /api) */
const DEFAULT_API_BASE_URL = '/api/v1';

/** Default request timeout in milliseconds */
const DEFAULT_TIMEOUT_MS = 10_000;

/** Resolved API base URL.
 * Priority:
 * 1. Explicit VITE_API_BASE_URL env var (for preview/production)
 * 2. DEFAULT_API_BASE_URL (development via Vite proxy)
 */
export function getApiBaseUrl(): string {
  const envBase = import.meta.env.VITE_API_BASE_URL?.trim();
  return envBase && envBase.length > 0 ? envBase : DEFAULT_API_BASE_URL;
}

/** Resolved request timeout in milliseconds. */
export function getApiTimeoutMs(): number {
  const envTimeout = import.meta.env.VITE_API_TIMEOUT_MS?.trim();
  if (envTimeout && envTimeout.length > 0) {
    const parsed = Number.parseInt(envTimeout, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
  }
  return DEFAULT_TIMEOUT_MS;
}

// ============================================================
// Endpoint paths and constants
// ============================================================

/** Auth endpoint paths (relative to base URL) */
export const AUTH_PATHS = {
  register: '/auth/register',
  login: '/auth/login',
  refresh: '/auth/refresh',
  logout: '/auth/logout',
} as const;

/** Admin endpoint paths (relative to base URL) */
export const ADMIN_PATHS = {
  customers: '/admin/customers',
  dashboardSummary: '/admin/dashboard/summary',
  orders: '/orders/admin/orders',
  orderById: (orderId: number) => `/orders/admin/orders/${orderId}`,
  orderStatus: (orderId: number) => `/orders/admin/orders/${orderId}/status`,
  customerSetPassword: (customerId: number) =>
    `/admin/customers/${customerId}/set-password`,
  customerActivate: (customerId: number) =>
    `/admin/customers/${customerId}/activate`,
  // Admin-inclusive account lookup (returns inactive records too).
  adminCustomerById: (accountId: number) => `/admin/customers/${accountId}`,
  // Staff management
  staff: '/admin/customers/staff',
  staffById: (staffId: number) => `/admin/customers/staff/${staffId}`,
  staffSetPassword: (staffId: number) => `/admin/customers/staff/${staffId}/set-password`,
  staffActivate: (staffId: number) => `/admin/customers/staff/${staffId}/activate`,
  // Customer CRUD lives on the non-admin controller but requires the Admin role.
  customerById: (customerId: number) => `/customers/${customerId}`,
  customersCollection: '/customers',
  // Product and category writes reuse the public catalogue controllers; the
  // backend requires the Staff or Admin role for POST, PUT and DELETE on them.
  products: '/products',
  adminProducts: '/products/admin',
  productById: (id: number) => `/products/${id}`,
  productReactivate: (id: number) => `/products/${id}/reactivate`,
  productImage: (id: number) => `/products/${id}/image`,
  categories: '/categories',
  adminCategories: '/categories/admin',
  categoryById: (id: number) => `/categories/${id}`,
  categoryReactivate: (id: number) => `/categories/${id}/reactivate`,
  // Reports
  salesSummary: '/reports/sales-summary',
} as const;

/** Public catalogue endpoint paths (relative to base URL) */
export const PRODUCT_PATHS = {
  products: '/products',
  categories: '/categories',
  productById: (id: number) => `/products/${id}`,
} as const;

/** Authenticated customer cart endpoint paths (relative to base URL) */
export const CART_PATHS = {
  cart: '/cart/me',
  items: '/cart/me/items',
  itemById: (itemId: number) => `/cart/me/items/${itemId}`,
} as const;

/** Authenticated customer order endpoint paths (relative to base URL) */
export const ORDER_PATHS = {
  myOrders: '/orders/me',
  myOrderById: (orderId: number) => `/orders/me/${orderId}`,
  cancelMyOrder: (orderId: number) => `/orders/me/${orderId}/cancel`,
} as const;

/** Authenticated customer address endpoint paths (relative to base URL) */
export const ADDRESS_PATHS = {
  addresses: '/customers/me/addresses',
  addressById: (addressId: number) =>
    `/customers/me/addresses/${addressId}`,
} as const;

/** Authenticated customer account endpoint paths (relative to base URL) */
export const CUSTOMER_PATHS = {
  me: '/customers/me',
  changePassword: '/customers/me/password',
} as const;

/** CSRF header required by backend for refresh and logout */
export const CSRF_HEADER = 'X-CSRF-Protection';
export const CSRF_HEADER_VALUE = '1';

// ============================================================
// Export resolved config as a single object for convenience
// ============================================================

export const apiConfig = {
  get baseUrl() {
    return getApiBaseUrl();
  },
  get timeoutMs() {
    return getApiTimeoutMs();
  },
  authPaths: AUTH_PATHS,
  adminPaths: ADMIN_PATHS,
  productPaths: PRODUCT_PATHS,
  cartPaths: CART_PATHS,
  orderPaths: ORDER_PATHS,
  addressPaths: ADDRESS_PATHS,
  customerPaths: CUSTOMER_PATHS,
  csrfHeader: CSRF_HEADER,
  csrfHeaderValue: CSRF_HEADER_VALUE,
} as const;