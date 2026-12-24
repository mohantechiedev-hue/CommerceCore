import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import type { CustomerSummary } from '../api/types';
import { initializeAuth } from './startupInitialization';
import { useAuth } from './useAuth';

export interface StartupGateProps {
  children: ReactNode;
}

/**
 * Blocks the application until the one-time startup session restoration has
 * finished.
 *
 * The gate never reads the refresh cookie or the access token itself. It asks
 * the existing startup refresh service for the outcome and then hands the
 * resulting customer (or null) to AuthProvider through the dedicated
 * restoreSession action.
 *
 * Children are not rendered until restoration completes, so a protected page
 * can never flash its unauthenticated state during startup.
 */
export function StartupGate({ children }: StartupGateProps) {
  const { restoreSession } = useAuth();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function restore() {
      let restoredUser: CustomerSummary | null = null;

      try {
        const outcome = await initializeAuth();
        if (outcome.state === 'authenticated') {
          restoredUser = outcome.user;
        }
      } catch {
        // A failed or unexpected startup refresh must not trap the app on the
        // loading screen. Treat it as "no session" and let the public pages
        // render; protected routes handle the missing session later.
        restoredUser = null;
      }

      if (cancelled) {
        return;
      }

      try {
        restoreSession(restoredUser);
      } finally {
        // Even if the context action itself failed, the application must not
        // remain on the loading screen forever.
        setIsReady(true);
      }
    }

    void restore();

    return () => {
      cancelled = true;
    };
  }, [restoreSession]);

  if (!isReady) {
    return (
      <div className="status-shell">
        <main
          id="main"
          className="status-shell__panel"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <p className="status-shell__code">Loading</p>
          <h1>Checking your session…</h1>
          <p className="text-soft">
            Please wait while we restore your account.
          </p>
        </main>
      </div>
    );
  }

  return <>{children}</>;
}
