import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '../components/ui/Button/Button';
import type { ButtonProps } from '../components/ui/Button/Button';
import { paths } from '../routes/paths';
import { useAuth } from './useAuth';

export interface LogoutButtonProps {
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  fullWidth?: boolean;
  className?: string;
  /** Called after the local session is cleared, before navigation. */
  onLoggedOut?: () => void;
}

/**
 * The single logout action used by both layouts.
 *
 * It delegates to useAuth().logout(), so the API layer and AuthProvider remain
 * the only code that clears the access token and cached customer. The shared
 * AuthProvider loading counter supplies the busy/disabled state, and a ref
 * closes the tiny window before React re-renders so a double click cannot start
 * two logout requests.
 */
export function LogoutButton({
  variant = 'ghost',
  size = 'sm',
  fullWidth = false,
  className,
  onLoggedOut,
}: LogoutButtonProps) {
  const { logout, isLoading } = useAuth();
  const navigate = useNavigate();
  const submitInFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogout = async () => {
    if (submitInFlight.current) {
      return;
    }

    submitInFlight.current = true;
    setError(null);

    try {
      await logout();
      // authApi.logout clears the in-memory token even when backend revocation
      // fails, and AuthProvider clears the cached user. A backend failure is
      // therefore a completed local sign-out, not a user-facing error.
      onLoggedOut?.();
      navigate(paths.login, { replace: true });
    } catch {
      // Defensive: the real logout API resolves even on backend failure. If an
      // unexpected exception does escape, show a generic message and never
      // expose the underlying details.
      setError('We could not sign you out. Please try again.');
    } finally {
      submitInFlight.current = false;
    }
  };

  return (
    <>
      <Button
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        className={className}
        isLoading={isLoading}
        onClick={handleLogout}
      >
        Sign out
      </Button>

      {error ? (
        <span className="logout-error" role="alert">
          {error}
        </span>
      ) : null}
    </>
  );
}
