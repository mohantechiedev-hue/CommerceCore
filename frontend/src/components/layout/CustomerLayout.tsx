import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, Search } from 'lucide-react';

import { getCategories } from '../../api/catalog/catalogApi';
import { getCart } from '../../api/cart/cartApi';
import type { CategoryResponse } from '../../api/types';
import { LogoutButton } from '../../auth/LogoutButton';
import { useAuth } from '../../auth/useAuth';
import { paths } from '../../routes/paths';
import { CART_CHANGED_EVENT } from '../../utils/cartEvents';
import { IconButton } from '../ui/IconButton/IconButton';
import { NavDrawer } from './NavDrawer';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
}

// Public links every visitor can use.
const publicNavItems: NavItem[] = [
  { to: paths.home, label: 'Home', end: true },
  { to: paths.products, label: 'Products' },
];

// Shopper links. They are protected by the route guards in AppRoutes; the
// layout only renders the navigation for signed-in customers.
const customerNavItems: NavItem[] = [
  ...publicNavItems,
  { to: paths.cart, label: 'Cart' },
  { to: paths.orders, label: 'My orders' },
  { to: paths.profile, label: 'Profile' },
];

const headerLinkClass = ({ isActive }: { isActive: boolean }) =>
  `site-nav__link${isActive ? ' is-active' : ''}`;

const drawerLinkClass = ({ isActive }: { isActive: boolean }) =>
  `mobile-menu__link${isActive ? ' is-active' : ''}`;

/**
 * The shell for every public and customer-facing page: a header, a footer and
 * the page content in between. On narrow screens the links move into a drawer.
 *
 * The navigation is driven by the real auth state restored by StartupGate, so
 * visitors see Sign in / Create account while signed-in users see only the
 * links their role is allowed to use. The backend remains the security
 * boundary; hiding links is purely a usability choice.
 */
export function CustomerLayout() {
  const { isAuthenticated, user } = useAuth();
  const isStaffOrAdmin = user?.role === 'Staff' || user?.role === 'Admin';
  const isAdmin = user?.role === 'Admin';
  const isCustomer = isAuthenticated && user?.role === 'Customer';

  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);

  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [cartState, setCartState] = useState<{
    userId: number | null;
    count: number;
  }>({ userId: null, count: 0 });
  const [cartPulse, setCartPulse] = useState(0);

  const locationKey = `${location.pathname}${location.search}`;
  const urlSearch =
    location.pathname === paths.products
      ? new URLSearchParams(location.search).get('search') ?? ''
      : '';
  const [searchDraft, setSearchDraft] = useState({
    key: locationKey,
    desktop: urlSearch,
    drawer: '',
  });
  const desktopSearch =
    searchDraft.key === locationKey ? searchDraft.desktop : urlSearch;
  const drawerSearch =
    searchDraft.key === locationKey ? searchDraft.drawer : '';

  const setDesktopSearch = (value: string) =>
    setSearchDraft((current) => ({
      key: locationKey,
      desktop: value,
      drawer: current.key === locationKey ? current.drawer : '',
    }));

  const setDrawerSearch = (value: string) =>
    setSearchDraft((current) => ({
      key: locationKey,
      desktop: current.key === locationKey ? current.desktop : urlSearch,
      drawer: value,
    }));

  const closeMenu = () => {
    setMenuOpen(false);
    setSearchDraft((current) => ({
      key: locationKey,
      desktop: current.key === locationKey ? current.desktop : urlSearch,
      drawer: '',
    }));
  };

  const cartCount =
    isCustomer && user?.id === cartState.userId ? cartState.count : 0;

  const navItems: NavItem[] = isStaffOrAdmin
    ? [
        ...publicNavItems,
        { to: paths.admin, label: 'Dashboard' },
        ...(isAdmin ? [{ to: paths.adminCustomers, label: 'Customers' }] : []),
      ]
    : isCustomer
      ? customerNavItems
      : publicNavItems;

  // Addresses only exist for Customer accounts; Staff and Admin accounts do
  // not have customer profiles, carts or saved addresses.
  const showAddressLink = isCustomer;

  // The catalogue categories come from the public API. A failed request just
  // leaves the secondary navigation out; it never blocks the header.
  useEffect(() => {
    let active = true;

    getCategories()
      .then((data) => {
        if (active) {
          setCategories([...data]);
        }
      })
      .catch(() => {
        if (active) {
          setCategories([]);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // The cart badge mirrors the real backend cart for signed-in customers and
  // refreshes whenever a cart mutation announces a change.
  useEffect(() => {
    if (!isCustomer) {
      return;
    }

    let active = true;
    const customerId = user?.id ?? null;

    const loadCart = (animate: boolean) => {
      getCart()
        .then((cart) => {
          if (!active) {
            return;
          }

          setCartState({ userId: customerId, count: cart.itemCount });
          if (animate) {
            setCartPulse((current) => current + 1);
          }
        })
        .catch(() => {
          // The header stays usable if the badge cannot be refreshed.
        });
    };

    loadCart(false);

    const handleCartChanged = () => loadCart(true);
    window.addEventListener(CART_CHANGED_EVENT, handleCartChanged);

    return () => {
      active = false;
      window.removeEventListener(CART_CHANGED_EVENT, handleCartChanged);
    };
  }, [isCustomer, user?.id]);

  const currentCategoryId =
    location.pathname === paths.products
      ? new URLSearchParams(location.search).get('category')
      : null;
  const isCatalogueRoot =
    location.pathname === paths.products && currentCategoryId === null;

  const goToSearch = (rawTerm: string) => {
    const term = rawTerm.trim();
    closeMenu();
    navigate(
      term
        ? `${paths.products}?search=${encodeURIComponent(term)}`
        : paths.products,
    );
  };

  const handleDesktopSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    goToSearch(desktopSearch);
  };

  const handleDrawerSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    goToSearch(drawerSearch);
  };

  const renderCartBadge = (label: string) => {
    if (!isCustomer || label !== 'Cart' || cartCount <= 0) {
      return null;
    }

    return (
      <span
        key={cartPulse}
        className={`nav-cart-count${cartPulse > 0 ? ' is-bumping' : ''}`}
        aria-hidden="true"
      >
        {cartCount > 99 ? '99+' : cartCount}
      </span>
    );
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="container site-header__inner">
          <Link to={paths.home} className="brand" aria-label="CommerceCore home">
            <span className="brand__mark" aria-hidden="true">
              CC
            </span>
            CommerceCore
          </Link>

          <nav className="site-nav" aria-label="Main">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={headerLinkClass}
              >
                {item.label}
                {renderCartBadge(item.label)}
              </NavLink>
            ))}
          </nav>

          <form
            className="site-header__search"
            role="search"
            aria-label="Catalogue search"
            onSubmit={handleDesktopSearch}
          >
            <label className="visually-hidden" htmlFor="site-search">
              Find products in the catalogue
            </label>
            <Search size={16} aria-hidden="true" />
            <input
              id="site-search"
              className="site-header__search-input"
              type="search"
              placeholder="Find drones, parts, robotics..."
              value={desktopSearch}
              onChange={(event) => setDesktopSearch(event.target.value)}
              autoComplete="off"
            />
            <button
              type="submit"
              className="site-header__search-submit"
              aria-label="Go to results"
            >
              Go
            </button>
          </form>

          <div className="site-header__actions">
            <div className="site-header__auth">
              {isAuthenticated ? (
                <LogoutButton />
              ) : (
                <>
                  <Link to={paths.login} className="btn btn--ghost btn--sm">
                    Sign in
                  </Link>
                  <Link to={paths.register} className="header__cta">
                    Create account
                  </Link>
                </>
              )}
            </div>

            <IconButton
              label="Open menu"
              className="site-header__burger"
              aria-expanded={menuOpen}
              aria-controls="customer-menu"
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </header>

      {categories.length > 0 ? (
        <div className="site-category-bar">
          <div className="container">
            <nav className="category-nav" aria-label="Shop categories">
              <span className="category-nav__label">Categories</span>
              <Link
                to={paths.products}
                className={`category-nav__link${
                  isCatalogueRoot ? ' is-active' : ''
                }`}
              >
                All products
              </Link>
              {categories.map((category) => (
                <Link
                  key={category.id}
                  to={`${paths.products}?category=${category.id}`}
                  className={`category-nav__link${
                    currentCategoryId === String(category.id)
                      ? ' is-active'
                      : ''
                  }`}
                >
                  {category.name}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      ) : null}

      <main id="main" className="app-shell__main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container site-footer__inner">
          <div className="site-footer__brand">
            <Link to={paths.home} className="brand">
              <span className="brand__mark" aria-hidden="true">
                CC
              </span>
              CommerceCore
            </Link>
            <p className="site-footer__tagline">
              Drones, UAVs, robotics and electronics for your next build.
            </p>
            <p className="text-muted">
              Browse live catalogue data, manage your cart and follow every
              order from your account.
            </p>
          </div>

          <nav className="site-footer__nav" aria-label="Footer">
            <div className="site-footer__group">
              <h2 className="site-footer__heading">Shop</h2>
              <Link to={paths.home}>Home</Link>
              <Link to={paths.products}>Products</Link>
              {isCustomer ? <Link to={paths.cart}>Cart</Link> : null}
            </div>

            {categories.length > 0 ? (
              <div className="site-footer__group">
                <h2 className="site-footer__heading">Collections</h2>
                {categories.slice(0, 6).map((category) => (
                  <Link
                    key={category.id}
                    to={`${paths.products}?category=${category.id}`}
                  >
                    {category.name}
                  </Link>
                ))}
              </div>
            ) : null}

            <div className="site-footer__group">
              <h2 className="site-footer__heading">Account</h2>
              {isStaffOrAdmin ? (
                <>
                  <Link to={paths.admin}>Dashboard</Link>
                  <Link to={paths.adminReports}>Reports</Link>
                  {isAdmin ? (
                    <Link to={paths.adminCustomers}>Customers</Link>
                  ) : null}
                </>
              ) : null}
              {isCustomer ? (
                <>
                  <Link to={paths.orders}>My orders</Link>
                  <Link to={paths.profile}>Profile</Link>
                </>
              ) : null}
              {!isAuthenticated ? (
                <>
                  <Link to={paths.login}>Sign in</Link>
                  <Link to={paths.register}>Create account</Link>
                </>
              ) : null}
            </div>
          </nav>
        </div>
        <div className="container site-footer__bottom">
          <span>CommerceCore</span>
          <span>Built for learning, tested end to end.</span>
        </div>
      </footer>

      <NavDrawer open={menuOpen} title="Menu" onClose={closeMenu}>
        <form
          className="mobile-menu__search"
          role="search"
          aria-label="Catalogue search"
          onSubmit={handleDrawerSearch}
        >
          <label className="visually-hidden" htmlFor="site-search-mobile">
            Find products in the catalogue
          </label>
          <Search size={16} aria-hidden="true" />
          <input
            id="site-search-mobile"
            className="site-header__search-input"
            type="search"
            placeholder="Find drones, parts, robotics..."
            value={drawerSearch}
            onChange={(event) => setDrawerSearch(event.target.value)}
            autoComplete="off"
          />
          <button
            type="submit"
            className="site-header__search-submit"
            aria-label="Go to results"
          >
            Go
          </button>
        </form>

        <nav id="customer-menu" aria-label="Mobile">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={drawerLinkClass}
              onClick={closeMenu}
            >
              {item.label}
              {renderCartBadge(item.label)}
            </NavLink>
          ))}

          {showAddressLink ? (
            <>
              <div className="mobile-menu__divider" />

              <NavLink
                to={paths.addresses}
                className={drawerLinkClass}
                onClick={closeMenu}
              >
                Addresses
              </NavLink>
            </>
          ) : null}

          <div className="mobile-menu__divider" />

          {isAuthenticated ? (
            <LogoutButton fullWidth size="md" onLoggedOut={closeMenu} />
          ) : (
            <>
              <NavLink
                to={paths.login}
                className={drawerLinkClass}
                onClick={closeMenu}
              >
                Sign in
              </NavLink>
              <NavLink
                to={paths.register}
                className={drawerLinkClass}
                onClick={closeMenu}
              >
                Create account
              </NavLink>
            </>
          )}
        </nav>

        {categories.length > 0 ? (
          <nav className="mobile-menu__categories" aria-label="Shop categories">
            <p className="mobile-menu__section-label">Shop by category</p>
            <div className="mobile-menu__category-list">
              {categories.map((category) => (
                <Link
                  key={category.id}
                  to={`${paths.products}?category=${category.id}`}
                  className="mobile-menu__category-link"
                  onClick={closeMenu}
                >
                  {category.name}
                </Link>
              ))}
            </div>
          </nav>
        ) : null}
      </NavDrawer>
    </div>
  );
}
