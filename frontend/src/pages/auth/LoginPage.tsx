import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { normalizeError } from '../../api/errors';
import type { NormalizedApiError } from '../../api/types';
import { useAuth } from '../../auth/useAuth';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PasswordInput } from '../../components/ui/PasswordInput/PasswordInput';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';

interface LoginFieldErrors {
  email?: string;
  password?: string;
}

// A deliberately small client-side check. The backend remains the authority;
// this only catches obvious mistakes before a request is sent.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLoginForm(email: string, password: string): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) {
    errors.email = 'Enter your email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!password) {
    errors.password = 'Enter your password.';
  }

  return errors;
}

/**
 * Turn a normalized API error into a short, safe message. Raw server details,
 * stack traces and request internals are never shown to the customer.
 */
function getLoginErrorMessage(error: NormalizedApiError): string {
  switch (error.kind) {
    case 'unauthorized':
      return 'The email or password is incorrect.';
    case 'validation':
      return 'Please check your details and try again.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'rateLimited':
      return 'Too many sign-in attempts. Please wait a moment and try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again later.';
    default:
      return 'We could not sign you in. Please try again.';
  }
}

/**
 * Map backend validation keys (normally "Email" and "Password") to the same
 * friendly field messages used by the client-side checks.
 */
function getBackendFieldErrors(error: NormalizedApiError): LoginFieldErrors {
  if (error.kind !== 'validation' || !error.fieldErrors) {
    return {};
  }

  const errors: LoginFieldErrors = {};

  for (const key of Object.keys(error.fieldErrors)) {
    const field = key.toLowerCase();

    if (field === 'email') {
      errors.email = 'Enter a valid email address.';
    } else if (field === 'password') {
      errors.password = 'Enter your password.';
    }
  }

  return errors;
}

export function LoginPage() {
  useDocumentTitle('Sign in');

  const { login, isLoading, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const submitInFlight = useRef(false);

  // An already-authenticated visitor does not need the sign-in form. Send them
  // to the area that matches their role, replacing the login history entry.
  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(user.role === 'Admin' ? paths.admin : paths.home, {
        replace: true,
      });
    }
  }, [isAuthenticated, user, navigate]);

  const handleEmailChange = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);

    if (fieldErrors.email) {
      setFieldErrors((current) => ({ ...current, email: undefined }));
    }

    if (formError) {
      setFormError(null);
    }
  };

  const handlePasswordChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPassword(event.target.value);

    if (fieldErrors.password) {
      setFieldErrors((current) => ({ ...current, password: undefined }));
    }

    if (formError) {
      setFormError(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // The ref closes the small window before React re-renders and disables the
    // button, so a rapid double submit cannot start two login requests.
    if (submitInFlight.current) {
      return;
    }

    const nextErrors = validateLoginForm(email, password);

    setFieldErrors(nextErrors);
    setFormError(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    submitInFlight.current = true;

    try {
      await login({ email: email.trim(), password });
      // AuthProvider updates the user and token. The effect above performs the
      // role-based redirect once those state updates are visible.
    } catch (error) {
      const normalized = normalizeError(error);
      setFormError(getLoginErrorMessage(normalized));

      const backendFieldErrors = getBackendFieldErrors(normalized);
      if (Object.keys(backendFieldErrors).length > 0) {
        setFieldErrors(backendFieldErrors);
      }
    } finally {
      submitInFlight.current = false;
    }
  };

  return (
    <div className="auth-card">
      <div className="stack stack--tight">
        <h1 className="auth-card__title">Sign in</h1>
        <p className="auth-card__subtitle">
          Welcome back. Sign in to see your orders and profile.
        </p>
      </div>

      {formError ? (
        <Alert variant="danger" title="Could not sign in">
          {formError}
        </Alert>
      ) : null}

      <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
        <Field
          label="Email"
          htmlFor="login-email"
          error={fieldErrors.email}
          required
        >
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={handleEmailChange}
            invalid={Boolean(fieldErrors.email)}
            describedBy={fieldErrors.email ? 'login-email-error' : undefined}
            disabled={isLoading}
          />
        </Field>

        <Field
          label="Password"
          htmlFor="login-password"
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={handlePasswordChange}
            invalid={Boolean(fieldErrors.password)}
            describedBy={
              fieldErrors.password ? 'login-password-error' : undefined
            }
            disabled={isLoading}
          />
        </Field>

        <Button type="submit" fullWidth isLoading={isLoading}>
          Sign in
        </Button>
      </form>

      <p className="auth-card__footer">
        New to CommerceCore? <Link to={paths.register}>Create an account</Link>
      </p>
    </div>
  );
}
