import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Browsers keep the old scroll position when a client-side route changes, which
 * can drop the reader into the middle of a new page. This component scrolls back
 * to the top whenever the path changes.
 */
export function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
