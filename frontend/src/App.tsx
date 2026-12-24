import { BrowserRouter } from 'react-router-dom';

import { AuthProvider } from './auth/AuthProvider';
import { StartupGate } from './auth/StartupGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScrollToTop } from './components/ScrollToTop';
import { AppRoutes } from './routes/AppRoutes';

/**
 * The application root. The error boundary sits outside the router so a
 * rendering failure still produces a usable page. AuthProvider owns the
 * authentication state, StartupGate restores an existing session once before
 * any route renders, and ScrollToTop resets the scroll position on navigation.
 */
export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <StartupGate>
            <ScrollToTop />
            <AppRoutes />
          </StartupGate>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
