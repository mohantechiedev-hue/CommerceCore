import { Link, Outlet } from 'react-router-dom';
import { paths } from '../../routes/paths';

/**
 * The shell for sign-in and registration: a single centred panel with no
 * navigation, so the form is the only thing to focus on.
 */
export function AuthLayout() {
  return (
    <div className="auth-shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <main id="main" className="auth-shell__main">
        <div className="auth-shell__panel">
          <Link
            to={paths.home}
            className="brand auth-brand"
            aria-label="CommerceCore home"
          >
            <span className="brand__mark" aria-hidden="true">
              CC
            </span>
            CommerceCore
          </Link>

          <Outlet />
        </div>
      </main>

      <footer className="auth-shell__footer">
        <Link to={paths.home}>Back to the store</Link>
      </footer>
    </div>
  );
}
