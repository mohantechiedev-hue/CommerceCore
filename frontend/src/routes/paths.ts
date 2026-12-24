/**
 * Every route in the app, in one place.
 *
 * Values that contain a `:` are route patterns used by React Router. The small
 * helper functions at the bottom build real URLs for links and navigation, so
 * pages never hand-assemble a path string.
 */
export const paths = {
  // Public
  home: '/',
  products: '/products',
  productDetails: '/products/:productId',

  // Auth
  login: '/login',
  register: '/register',

  // Customer
  cart: '/cart',
  checkout: '/checkout',
  orders: '/orders',
  orderDetails: '/orders/:orderId',
  profile: '/profile',
  addresses: '/addresses',
  changePassword: '/change-password',

  // Status
  unauthorized: '/unauthorized',

  // Admin
  admin: '/admin',
  adminProducts: '/admin/products',
  adminProductNew: '/admin/products/new',
  adminProductEdit: '/admin/products/:productId/edit',
  adminCategories: '/admin/categories',
  adminOrders: '/admin/orders',
  adminOrderDetails: '/admin/orders/:orderId',
  adminCustomers: '/admin/customers',
  adminCustomerNew: '/admin/customers/new',
  adminCustomerEdit: '/admin/customers/:customerId/edit',
  adminCustomerDetails: '/admin/customers/:customerId',
  adminReports: '/admin/reports',
} as const;

/** Builds a real product details URL: `/products/42`. */
export const productDetailsPath = (productId: string | number) =>
  `/products/${productId}`;

/** Builds a real customer order details URL: `/orders/42`. */
export const orderDetailsPath = (orderId: string | number) => `/orders/${orderId}`;

/** Builds a real admin product edit URL: `/admin/products/42/edit`. */
export const adminProductEditPath = (productId: string | number) =>
  `/admin/products/${productId}/edit`;

/** Builds a real admin order details URL: `/admin/orders/42`. */
export const adminOrderDetailsPath = (orderId: string | number) =>
  `/admin/orders/${orderId}`;

/** Builds a real admin customer edit URL: `/admin/customers/42/edit`. */
export const adminCustomerEditPath = (customerId: string | number) =>
  `/admin/customers/${customerId}/edit`;

/** Builds a real admin customer details URL: `/admin/customers/42`. */
export const adminCustomerDetailsPath = (customerId: string | number) =>
  `/admin/customers/${customerId}`;
