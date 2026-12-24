/**
 * API contract types.
 * Matches the backend response contracts. Do not invent fields.
 */

// ============================================================
// Backend-auth contract
// ============================================================

/** Minimal customer summary returned with access token */
export interface CustomerSummary {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

/** Input for public customer registration — matches backend RegisterRequest */
export interface RegisterRequest {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  password: string;
}

/** Input for customer login — matches backend LoginRequest */
export interface LoginRequest {
  email: string;
  password: string;
}

/** AuthResponse from POST /auth/login, POST /auth/register, POST /auth/refresh */
export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  customer: CustomerSummary;
}

// ============================================================
// Generic paged response envelope
// Matches backend PagedResponse<T>
// ============================================================

export interface PagedResponse<T> {
  items: readonly T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

// ============================================================
// Public catalogue contracts
// Matches backend ProductResponse and CategoryResponse exactly.
// ============================================================

/** A product returned by GET /products and GET /products/{id}. */
export interface ProductResponse {
  id: number;
  name: string;
  description: string | null;
  sku: string;
  price: number;
  stockQuantity: number;
  categoryId: number;
  categoryName: string;
  /** Root-relative image URL, e.g. "/uploads/products/{guid}.png", or null. */
  imageUrl?: string | null;
  isActive: boolean;
  createdAtUtc: string; // ISO 8601
}

/** A category returned by GET /categories. */
export interface CategoryResponse {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

/**
 * Input for POST /products (Staff or Admin).
 * Matches backend CreateProductRequest. The backend rejects a price below
 * 0.01, a negative stock quantity and an inactive category.
 */
export interface CreateProductRequest {
  name: string;
  description?: string | null;
  sku: string;
  price: number;
  stockQuantity: number;
  categoryId: number;
}

/** Input for PUT /products/{id}. Every field is optional (partial update). */
export interface UpdateProductRequest {
  name?: string;
  description?: string | null;
  sku?: string;
  price?: number;
  stockQuantity?: number;
  categoryId?: number;
}

/** Input for POST /categories (Staff or Admin), matching CreateCategoryRequest. */
export interface CreateCategoryRequest {
  name: string;
  description?: string | null;
}

/**
 * Input for PUT /categories/{id}.
 * The backend replaces both name and description, so name is required.
 */
export interface UpdateCategoryRequest {
  name: string;
  description?: string | null;
}

// ============================================================
// Shopping cart contracts
// Matches backend CartResponse, CartItemResponse,
// AddCartItemRequest and UpdateCartItemRequest exactly.
// ============================================================

/** One line in the cart, returned by the cart endpoints. */
export interface CartItemResponse {
  id: number;
  productId: number;
  productName: string;
  productSku: string;
  quantity: number;
  /** Price snapshot from when the item was added (audit only). */
  unitPrice: number;
  /** The product's current catalogue price; used for the line total. */
  currentPrice: number;
  /** Quantity * currentPrice, calculated by the backend. */
  lineTotal: number;
}

/** The authenticated customer's cart, returned by GET /cart/me. */
export interface CartResponse {
  id: number;
  customerId: number;
  items: readonly CartItemResponse[];
  subtotal: number;
  itemCount: number;
  uniqueItemCount: number;
}

/** Input for PUT /customers/me/password. */
export interface ChangePasswordRequest {
  currentPassword: string;
  /** The backend requires 12-128 characters. */
  newPassword: string;
}

/** Input for POST /cart/me/items. */
export interface AddCartItemRequest {
  productId: number;
  quantity: number;
}

/** Input for PUT /cart/me/items/{itemId}. */
export interface UpdateCartItemRequest {
  quantity: number;
}

// ============================================================
// Error contracts (ProblemDetails from ASP.NET Core)
// ============================================================

/** Subset of ASP.NET Core ProblemDetails used by the backend */
export interface ApiProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string[]>;
  traceId?: string;
  [key: string]: unknown;
}

/** Normalized error kinds for frontend handling */
export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'validation'
  | 'conflict'
  | 'rateLimited'
  | 'server'
  | 'unknown';

/** Normalized error shape used by the frontend */
export interface NormalizedApiError {
  kind: ApiErrorKind;
  status?: number;
  title?: string;
  detail: string;
  fieldErrors?: Record<string, string[]>;
  requestId?: string;
  isRetryable: boolean;
}

// ============================================================
// Token versioning for stale-401 detection
// ============================================================

/** Access token paired with a monotonically increasing version number */
export interface TokenAndVersion {
  token: string;
  version: number;
}

/** State returned by startup refresh */
export type StartupRefreshState = 'authenticated' | 'unauthenticated';

/** Result of attemptStartupRefresh() — access token stored internally */
export interface StartupRefreshResult {
  state: StartupRefreshState;
}

/** Result of logout — caller learns whether server-side revocation succeeded */
export interface LogoutResult {
  backendSucceeded: boolean;
}

// ============================================================
// Admin feature types (inspected contracts only)
// ============================================================

export interface CountPair {
  total: number;
  active: number;
}

export interface OrderStatusCounts {
  pending: number;
  confirmed: number;
  shipped: number;
  delivered: number;
  cancelled: number;
}

export interface OrderCounts {
  total: number;
  byStatus: OrderStatusCounts;
}

export interface AdminDashboardSummaryResponse {
  products: CountPair;
  categories: CountPair;
  customers: CountPair;
  orders: OrderCounts;
  totalRevenue: number;
  generatedAtUtc: string; // ISO 8601
}

export interface AdminCustomerListItemResponse {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  createdAtUtc: string; // ISO 8601
}

/** A full customer returned by GET /customers/{id} (admin only). */
export interface CustomerResponse {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  /** "Customer", "Staff" or "Admin". Display only; the backend enforces authorization. */
  role: string;
  isActive: boolean;
  createdAtUtc: string; // ISO 8601
  addresses: AddressResponse[];
}

/** Input for POST /customers (admin only). */
export interface CreateCustomerRequest {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
}

/** Input for PUT /customers/{id}. Every field is optional (partial update). */
export interface UpdateCustomerRequest {
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string | null;
}

// ============================================================
// Customer address contracts
// Matches backend AddressResponse, CreateAddressRequest and
// UpdateAddressRequest exactly.
// ============================================================

/** A saved delivery address returned by the customer address endpoints. */
export interface AddressResponse {
  id: number;
  label: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

/** Input for POST /customers/me/addresses. */
export interface CreateAddressRequest {
  label: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  /** Backend default is "India" when omitted. */
  country?: string;
  isDefault?: boolean;
}

/** Input for PUT /customers/me/addresses/{addressId}. All fields optional. */
export interface UpdateAddressRequest {
  label?: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  isDefault?: boolean;
}

// ============================================================
// Customer order contracts
// Matches backend OrderResponse, OrderItemResponse,
// OrderAddressResponse and CreateOrderRequest exactly.
// ============================================================

/**
 * The order lifecycle. Kept as a string union so the status badge can map
 * each known value, while still allowing an unexpected server value to render.
 */
export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

/** Shipping address snapshot stored on an order at checkout time. */
export interface OrderAddressResponse {
  label: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

/** One line in an order, with product snapshots from checkout time. */
export interface OrderItemResponse {
  id: number;
  productId: number;
  productName: string;
  productSku: string;
  quantity: number;
  unitPrice: number;
  /** Quantity * unitPrice, calculated by the backend. */
  lineTotal: number;
}

/** An order returned by GET /orders/me and GET /orders/me/{orderId}. */
export interface OrderResponse {
  id: number;
  customerId: number;
  status: string;
  subtotal: number;
  items: readonly OrderItemResponse[];
  /** Null for orders placed before address snapshots were introduced. */
  shippingAddress: OrderAddressResponse | null;
  createdAtUtc: string; // ISO 8601
  updatedAtUtc: string; // ISO 8601
}

/** Input for POST /orders/me. Omit to use the default (or only) address. */
export interface CreateOrderRequest {
  shippingAddressId?: number | null;
}

// ============================================================
// Sales summary report (Staff/Admin)
// ============================================================

export interface SalesSummaryResponse {
  totalOrders: number;
  totalRevenue: number;
  ordersByStatus: OrderStatusCounts;
  generatedAtUtc: string; // ISO 8601
}