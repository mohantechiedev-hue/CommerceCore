import { Link } from 'react-router-dom';

import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';

export function UnauthorizedPage() {
  useDocumentTitle('No access');

  return (
    <>
      <p className="status-shell__code">403</p>
      <h1>You do not have access</h1>
      <p className="text-soft">
        This page is only available to signed-in accounts with the right role.
      </p>

      <div className="status-actions">
        <Link to={paths.login} className="btn btn--primary btn--md">
          Sign in
        </Link>
        <Link to={paths.home} className="btn btn--secondary btn--md">
          Go to the home page
        </Link>
      </div>
    </>
  );
}
