import { Navigate, Outlet } from 'react-router-dom';

import { paths } from '../routes/paths';
import { useAuth } from './useAuth';

/**
 * Allows a route subtree only when a session exists.
 *
 * StartupGate sits above the route table and restores the session once before
 * any route renders, so this guard never starts its own loading state or
 * refresh request. It simply reads the state StartupGate left behind.
 *
 * The redirect uses `replace` so the protected URL does not stay in history,
 * and so the browser Back button cannot return to a page the visitor may not
 * view.
 */
export function RequireAuth() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to={paths.login} replace />;
  }

  return <Outlet />;
}
