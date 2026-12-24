import { Navigate, Outlet } from 'react-router-dom';

import { paths } from '../routes/paths';
import { useAuth } from './useAuth';

/**
 * Allows a route subtree only when the signed-in customer has the Admin role.
 *
 * This is a convenience for the UI, not a security boundary. The backend
 * applies its own AdminOnly policy to admin endpoints, so hiding a page here
 * never replaces server-side authorization.
 *
 * An authenticated customer is sent to the storefront, while a visitor with no
 * session is sent to the sign-in page. Both redirects replace the current
 * history entry.
 */
export function RequireAdmin() {
  const { isAuthenticated, user } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to={paths.login} replace />;
  }

  // A token without a restored customer summary cannot prove the Admin role,
  // so treat it as a customer and send it to the storefront.
  if (user?.role !== 'Admin') {
    return <Navigate to={paths.home} replace />;
  }

  return <Outlet />;
}
