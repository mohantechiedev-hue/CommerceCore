import { Link } from 'react-router-dom';

import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';

export function NotFoundPage() {
  useDocumentTitle('Page not found');

  return (
    <>
      <p className="status-shell__code">404</p>
      <h1>Page not found</h1>
      <p className="text-soft">
        The page you are looking for does not exist or has moved somewhere else.
      </p>

      <div className="status-actions">
        <Link to={paths.home} className="btn btn--primary btn--md">
          Go to the home page
        </Link>
        <Link to={paths.products} className="btn btn--secondary btn--md">
          Browse products
        </Link>
      </div>
    </>
  );
}
