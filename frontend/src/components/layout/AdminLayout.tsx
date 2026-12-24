import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Package,
  Store,
  Tags,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { LogoutButton } from '../../auth/LogoutButton';
import { useAuth } from '../../auth/useAuth';
import { IconButton } from '../ui/IconButton/IconButton';
import { NavDrawer } from './NavDrawer';
import { paths } from '../../routes/paths';

interface AdminNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const adminNav: AdminNavItem[] = [
  { to: paths.admin, label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: paths.adminProducts, label: 'Products', icon: Package },
  { to: paths.adminCategories, label: 'Categories', icon: Tags },
  { to: paths.adminOrders, label: 'Orders', icon: ClipboardList },
  { to: paths.adminReports, label: 'Reports', icon: BarChart3 },
  { to: paths.adminCustomers, label: 'Customers', icon: Users },
];

const sidebarLinkClass = ({ isActive }: { isActive: boolean }) =>
  `admin-nav__link${isActive ? ' is-active' : ''}`;

const drawerLinkClass = ({ isActive }: { isActive: boolean }) =>
  `mobile-menu__link${isActive ? ' is-active' : ''}`;

/**
 * The shell for admin pages: a fixed sidebar on wide screens that collapses
 * into a drawer on small screens. Admin pages render inside the main area.
 */
export function AdminLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const { user } = useAuth();

  // Customer and staff account management is admin-only, so staff do not see
  // the link. The route guard and backend policy still enforce the boundary.
  const navItems = adminNav.filter(
    (item) =>
      item.to !== paths.adminCustomers || user?.role === 'Admin',
  );

  return (
    <div className="admin-shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <aside className="admin-sidebar">
        <Link to={paths.admin} className="brand" aria-label="CommerceCore admin">
          <span className="brand__mark" aria-hidden="true">
            CC
          </span>
          Admin
        </Link>

        <nav className="admin-nav" aria-label="Admin">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={sidebarLinkClass}>
              <Icon size={18} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar__footer">
          <Link to={paths.home} className="admin-nav__link">
            <Store size={18} aria-hidden="true" />
            View store
          </Link>
          <LogoutButton fullWidth size="md" />
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-header">
          <IconButton
            label="Open menu"
            className="admin-header__burger"
            aria-expanded={menuOpen}
            aria-controls="admin-menu"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </IconButton>

          <strong className="text-sm">
            {user?.role === 'Admin' ? 'CommerceCore admin' : 'CommerceCore staff'}
          </strong>
        </header>

        <main id="main" className="admin-content">
          <Suspense
            fallback={
              <div role="status" aria-busy="true">
                Loading…
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>

      <NavDrawer open={menuOpen} title="Admin menu" onClose={closeMenu}>
        <nav id="admin-menu" aria-label="Admin mobile">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={drawerLinkClass}
              onClick={closeMenu}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </NavLink>
          ))}

          <div className="mobile-menu__divider" />

          <NavLink
            to={paths.home}
            className={drawerLinkClass}
            onClick={closeMenu}
          >
            View store
          </NavLink>

          <LogoutButton fullWidth size="md" onLoggedOut={closeMenu} />
        </nav>
      </NavDrawer>
    </div>
  );
}
