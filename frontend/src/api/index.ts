/**
 * Public API surface for the frontend API foundation.
 * Future pages should import from here instead of deep-importing modules.
 */

// Centralized Axios client
export { apiClient } from './client';
export type { ApiRequestConfig } from './client';

// Error normalization
export { normalizeError, isUnauthorizedError, isValidationError } from './errors';

// In-memory access-token store
export {
  tokenStore,
  getAccessToken,
  setAccessToken,
  clearAccessToken,
} from './auth/tokenStore';
export type { AccessTokenStore } from './auth/tokenStore';

// Auth API
export { register, login, refresh, logout } from './auth/authApi';

// Startup refresh
export { attemptStartupRefresh } from './auth/startupRefresh';

// Admin API
export {
  getAdminCustomers,
  getAdminDashboardSummary,
  getAdminOrders,
  getAdminOrder,
  updateOrderStatus,
  getAdminCustomer,
  createCustomer,
  updateCustomer,
  setCustomerPassword,
  deactivateCustomer,
} from './admin/adminApi';
export type { AdminCustomerListParams, AdminOrderListParams } from './admin/adminApi';

// Public catalogue API
export { getProducts, getProductById, getCategories } from './catalog/catalogApi';
export type { ProductListParams } from './catalog/catalogApi';

// Shopping cart API
export {
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
} from './cart/cartApi';

// Customer order API
export { createOrder, getMyOrders, getMyOrder } from './orders/ordersApi';
export type { MyOrdersParams } from './orders/ordersApi';

// Customer profile and address API
export {
  getMyProfile,
  updateMyProfile,
  changeMyPassword,
} from './customers/customersApi';
export {
  getMyAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
} from './customers/addressesApi';

// Configuration
export {
  apiConfig,
  getApiBaseUrl,
  getApiTimeoutMs,
  AUTH_PATHS,
  ADMIN_PATHS,
  PRODUCT_PATHS,
  CART_PATHS,
  ORDER_PATHS,
  ADDRESS_PATHS,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
} from './config';

// API contract types
export type * from './types';
