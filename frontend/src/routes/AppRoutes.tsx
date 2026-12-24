import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

import { RequireStaffOrAdmin } from '../auth/RequireStaffOrAdmin';
import { RequireAdmin } from '../auth/RequireAdmin';
import { RequireAuth } from '../auth/RequireAuth';
import { AuthLayout } from '../components/layout/AuthLayout';
import { CustomerLayout } from '../components/layout/CustomerLayout';
import { StatusLayout } from '../components/layout/StatusLayout';

import { HomePage } from '../pages/public/HomePage';
import { ProductListPage } from '../pages/public/ProductListPage';
import { ProductDetailsPage } from '../pages/public/ProductDetailsPage';
import { NotFoundPage } from '../pages/public/NotFoundPage';
import { UnauthorizedPage } from '../pages/public/UnauthorizedPage';

import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';

import { CartPage } from '../pages/customer/CartPage';
import { CheckoutPage } from '../pages/customer/CheckoutPage';
import { MyOrdersPage } from '../pages/customer/MyOrdersPage';
import { OrderDetailsPage } from '../pages/customer/OrderDetailsPage';
import { ProfilePage } from '../pages/customer/ProfilePage';
import { AddressesPage } from '../pages/customer/AddressesPage';
import { ChangePasswordPage } from '../pages/customer/ChangePasswordPage';

import { paths } from './paths';

// Back-office screens are loaded only for Staff/Admin users. Keeping them out
// of the initial bundle reduces the JavaScript downloaded by storefront
// visitors.
const AdminLayout = lazy(() =>
  import('../components/layout/AdminLayout').then((module) => ({
    default: module.AdminLayout,
  })),
);
const AdminDashboardPage = lazy(() =>
  import('../pages/admin/AdminDashboardPage').then((module) => ({
    default: module.AdminDashboardPage,
  })),
);
const AdminProductsPage = lazy(() =>
  import('../pages/admin/AdminProductsPage').then((module) => ({
    default: module.AdminProductsPage,
  })),
);
const AdminProductFormPage = lazy(() =>
  import('../pages/admin/AdminProductFormPage').then((module) => ({
    default: module.AdminProductFormPage,
  })),
);
const AdminCategoriesPage = lazy(() =>
  import('../pages/admin/AdminCategoriesPage').then((module) => ({
    default: module.AdminCategoriesPage,
  })),
);
const AdminOrdersPage = lazy(() =>
  import('../pages/admin/AdminOrdersPage').then((module) => ({
    default: module.AdminOrdersPage,
  })),
);
const AdminOrderDetailsPage = lazy(() =>
  import('../pages/admin/AdminOrderDetailsPage').then((module) => ({
    default: module.AdminOrderDetailsPage,
  })),
);
const AdminCustomersPage = lazy(() =>
  import('../pages/admin/AdminCustomersPage').then((module) => ({
    default: module.AdminCustomersPage,
  })),
);
const AdminCustomerFormPage = lazy(() =>
  import('../pages/admin/AdminCustomerFormPage').then((module) => ({
    default: module.AdminCustomerFormPage,
  })),
);
const AdminCustomerDetailsPage = lazy(() =>
  import('../pages/admin/AdminCustomerDetailsPage').then((module) => ({
    default: module.AdminCustomerDetailsPage,
  })),
);
const ReportsPage = lazy(() =>
  import('../pages/admin/ReportsPage').then((module) => ({
    default: module.ReportsPage,
  })),
);

function RouteFallback() {
  return (
    <div className="container page" role="status" aria-busy="true">
      Loading…
    </div>
  );
}

/**
 * The route table. Each group of pages shares a layout, which is rendered by
 * the parent route and fills its content area with the matched child.
 *
 * React Router ranks routes by specificity, so `/admin/customers/new` wins over
 * `/admin/customers/:customerId` even though it is declared later.
 */
export function AppRoutes() {
  return (
    <Routes>
      {/* Public and customer pages share the storefront shell. */}
      <Route element={<CustomerLayout />}>
        {/* Public pages: anyone may browse these. */}
        <Route path={paths.home} element={<HomePage />} />
        <Route path={paths.products} element={<ProductListPage />} />
        <Route path={paths.productDetails} element={<ProductDetailsPage />} />

        {/* Customer pages: a signed-in Customer or Admin may view them. */}
        <Route element={<RequireAuth />}>
          <Route path={paths.cart} element={<CartPage />} />
          <Route path={paths.checkout} element={<CheckoutPage />} />
          <Route path={paths.orders} element={<MyOrdersPage />} />
          <Route path={paths.orderDetails} element={<OrderDetailsPage />} />
          <Route path={paths.profile} element={<ProfilePage />} />
          <Route path={paths.addresses} element={<AddressesPage />} />
          <Route path={paths.changePassword} element={<ChangePasswordPage />} />
        </Route>
      </Route>

      {/* Sign-in and registration use a focused, single-column shell. */}
      <Route element={<AuthLayout />}>
        <Route path={paths.login} element={<LoginPage />} />
        <Route path={paths.register} element={<RegisterPage />} />
      </Route>

      {/* Staff and Admin pages share the sidebar shell. */}
      <Route element={<RequireStaffOrAdmin />}>
        <Route
          element={
            <Suspense fallback={<RouteFallback />}>
              <AdminLayout />
            </Suspense>
          }
        >
          <Route path={paths.admin} element={<AdminDashboardPage />} />
          <Route path={paths.adminProducts} element={<AdminProductsPage />} />
          <Route
            path={paths.adminProductNew}
            element={<AdminProductFormPage />}
          />
          <Route
            path={paths.adminProductEdit}
            element={<AdminProductFormPage />}
          />
          <Route
            path={paths.adminCategories}
            element={<AdminCategoriesPage />}
          />
          <Route path={paths.adminOrders} element={<AdminOrdersPage />} />
          <Route
            path={paths.adminOrderDetails}
            element={<AdminOrderDetailsPage />}
          />
          <Route path={paths.adminReports} element={<ReportsPage />} />
          <Route element={<RequireAdmin />}>
            <Route path={paths.adminCustomers} element={<AdminCustomersPage />} />
            <Route
              path={paths.adminCustomerNew}
              element={<AdminCustomerFormPage />}
            />
            <Route
              path={paths.adminCustomerEdit}
              element={<AdminCustomerFormPage />}
            />
            <Route
              path={paths.adminCustomerDetails}
              element={<AdminCustomerDetailsPage />}
            />
          </Route>
        </Route>
      </Route>

      {/* Everything else, including "no access", is a centred status page. */}
      <Route element={<StatusLayout />}>
        <Route path={paths.unauthorized} element={<UnauthorizedPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
