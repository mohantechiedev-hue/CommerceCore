import { Outlet } from 'react-router-dom';

/**
 * The shell for pages that do not belong to the store or the admin area, such
 * as "not found" and "no access". It centres a single message.
 */
export function StatusLayout() {
  return (
    <div className="status-shell">
      <main id="main" className="status-shell__panel">
        <Outlet />
      </main>
    </div>
  );
}
