import { Navigate, Outlet } from 'react-router-dom';

import { paths } from '../routes/paths';
import { useAuth } from './useAuth';

/**
 * Allows a route subtree only when the signed-in customer has the Staff or Admin role.
 *
 * This is a convenience for the UI, not a security boundary. The backend
 * applies its own StaffOrAdmin policy to staff endpoints, so hiding a page here
 * never replaces server-side authorization.
 *
 * An authenticated customer is sent to the storefront, while a visitor with no
 * session is sent to the sign-in page. Both redirects replace the current
 * history entry.
 */
export function RequireStaffOrAdmin() {
  const { isAuthenticated, user } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to={paths.login} replace />;
  }

  // A token without a restored customer summary cannot prove the Staff/Admin role,
  // so treat it as a customer and send it to the storefront.
  if (user?.role !== 'Staff' && user?.role !== 'Admin') {
    return <Navigate to={paths.home} replace />;
  }

  return <Outlet />;
}