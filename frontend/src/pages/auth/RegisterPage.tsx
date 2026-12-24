import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { normalizeError } from '../../api/errors';
import type {
  NormalizedApiError,
  RegisterRequest,
} from '../../api/types';
import { useAuth } from '../../auth/useAuth';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PasswordInput } from '../../components/ui/PasswordInput/PasswordInput';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';

interface RegisterFieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  phone?: string;
}

// These limits mirror the backend RegisterRequest data annotations. The backend
// remains the authority; the client only catches obvious mistakes early.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MAX_LENGTH = 100;
const EMAIL_MAX_LENGTH = 256;
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;
const PHONE_MAX_LENGTH = 20;

interface SplitName {
  firstName: string;
  lastName: string;
}

/**
 * The backend needs a first and last name, but the form asks for one full name.
 * The first word becomes the first name and every remaining word becomes the
 * last name, so "Ada King Lovelace" becomes "Ada" + "King Lovelace".
 *
 * Returns null when there is not at least one first-name and one last-name
 * word. The backend requires both, so a single word cannot be submitted.
 */
function splitFullName(fullName: string): SplitName | null {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (parts.length < 2) {
    return null;
  }

  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function validateRegisterForm(
  fullName: string,
  email: string,
  password: string,
  phone: string,
): RegisterFieldErrors {
  const errors: RegisterFieldErrors = {};
  const trimmedName = fullName.trim();
  const trimmedEmail = email.trim();
  const trimmedPhone = phone.trim();

  if (!trimmedName) {
    errors.fullName = 'Enter your full name.';
  } else {
    const split = splitFullName(trimmedName);

    if (!split) {
      errors.fullName = 'Enter your first and last name.';
    } else if (
      split.firstName.length > NAME_MAX_LENGTH ||
      split.lastName.length > NAME_MAX_LENGTH
    ) {
      errors.fullName = 'Each name must be 100 characters or fewer.';
    }
  }

  if (!trimmedEmail) {
    errors.email = 'Enter your email address.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.';
  } else if (trimmedEmail.length > EMAIL_MAX_LENGTH) {
    errors.email = 'Email must be 256 characters or fewer.';
  }

  if (!password) {
    errors.password = 'Enter a password.';
  } else if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = 'Use at least 12 characters.';
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    errors.password = 'Use 128 characters or fewer.';
  }

  if (trimmedPhone.length > PHONE_MAX_LENGTH) {
    errors.phone = 'Use 20 characters or fewer.';
  }

  return errors;
}

/**
 * Turn a normalized API error into a short, safe message. Raw server details,
 * stack traces and request internals are never shown to the customer.
 */
function getRegisterErrorMessage(error: NormalizedApiError): string {
  switch (error.kind) {
    case 'conflict':
      return 'An account with this email already exists. Try signing in instead.';
    case 'validation':
      return 'Please check your details and try again.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'rateLimited':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again later.';
    default:
      return 'We could not create your account. Please try again.';
  }
}

/**
 * Map backend validation keys (Email, FirstName, LastName, Phone, Password) to
 * the same friendly field messages used by the client-side checks.
 */
function getBackendFieldErrors(
  error: NormalizedApiError,
): RegisterFieldErrors {
  if (error.kind !== 'validation' || !error.fieldErrors) {
    return {};
  }

  const errors: RegisterFieldErrors = {};

  for (const key of Object.keys(error.fieldErrors)) {
    const field = key.toLowerCase();

    if (field === 'email') {
      errors.email = 'Enter a valid email address.';
    } else if (field === 'firstname' || field === 'lastname') {
      errors.fullName = 'Enter your first and last name.';
    } else if (field === 'password') {
      errors.password = 'Use a valid password (12 to 128 characters).';
    } else if (field === 'phone') {
      errors.phone = 'Enter a valid phone number.';
    }
  }

  return errors;
}

export function RegisterPage() {
  useDocumentTitle('Create account');

  const { register, isLoading, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const submitInFlight = useRef(false);

  // An already-authenticated visitor does not need the registration form.
  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(user.role === 'Admin' ? paths.admin : paths.home, {
        replace: true,
      });
    }
  }, [isAuthenticated, user, navigate]);

  const clearFieldError = (field: keyof RegisterFieldErrors) => {
    setFieldErrors((current) => {
      if (!current[field]) {
        return current;
      }

      return { ...current, [field]: undefined };
    });

    if (formError) {
      setFormError(null);
    }
  };

  const handleFullNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFullName(event.target.value);
    clearFieldError('fullName');
  };

  const handleEmailChange = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
    clearFieldError('email');
  };

  const handlePasswordChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPassword(event.target.value);
    clearFieldError('password');
  };

  const handlePhoneChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPhone(event.target.value);
    clearFieldError('phone');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // The ref closes the small window before React re-renders and disables the
    // button, so a rapid double submit cannot start two registration requests.
    if (submitInFlight.current) {
      return;
    }

    const nextErrors = validateRegisterForm(fullName, email, password, phone);

    setFieldErrors(nextErrors);
    setFormError(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    // Validation above guarantees a first and last name.
    const split = splitFullName(fullName);
    if (!split) {
      return;
    }

    const trimmedPhone = phone.trim();
    const request: RegisterRequest = {
      email: email.trim(),
      firstName: split.firstName,
      lastName: split.lastName,
      password,
    };

    // An empty optional phone is omitted rather than sent as an empty string.
    if (trimmedPhone) {
      request.phone = trimmedPhone;
    }

    submitInFlight.current = true;

    try {
      await register(request);
      // AuthProvider updates the user and token. The effect above performs the
      // role-based redirect once those state updates are visible.
    } catch (error) {
      const normalized = normalizeError(error);
      setFormError(getRegisterErrorMessage(normalized));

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
        <h1 className="auth-card__title">Create an account</h1>
        <p className="auth-card__subtitle">
          An account lets you keep a cart, place orders and track them.
        </p>
      </div>

      {formError ? (
        <Alert variant="danger" title="Could not create your account">
          {formError}
        </Alert>
      ) : null}

      <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
        <Field
          label="Full name"
          htmlFor="register-name"
          hint="First and last name."
          error={fieldErrors.fullName}
          required
        >
          <Input
            id="register-name"
            name="fullName"
            autoComplete="name"
            placeholder="Ada Lovelace"
            value={fullName}
            onChange={handleFullNameChange}
            invalid={Boolean(fieldErrors.fullName)}
            describedBy={
              fieldErrors.fullName
                ? 'register-name-error'
                : 'register-name-hint'
            }
            disabled={isLoading}
          />
        </Field>

        <Field
          label="Email"
          htmlFor="register-email"
          error={fieldErrors.email}
          required
        >
          <Input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={handleEmailChange}
            invalid={Boolean(fieldErrors.email)}
            describedBy={
              fieldErrors.email ? 'register-email-error' : undefined
            }
            disabled={isLoading}
          />
        </Field>

        <Field
          label="Password"
          htmlFor="register-password"
          hint="Use at least 12 characters."
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            id="register-password"
            name="password"
            autoComplete="new-password"
            placeholder="Choose a password"
            value={password}
            onChange={handlePasswordChange}
            invalid={Boolean(fieldErrors.password)}
            describedBy={
              fieldErrors.password
                ? 'register-password-error'
                : 'register-password-hint'
            }
            disabled={isLoading}
          />
        </Field>

        <Field
          label="Phone number"
          htmlFor="register-phone"
          hint="Optional. Up to 20 characters."
          error={fieldErrors.phone}
        >
          <Input
            id="register-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="Optional"
            value={phone}
            onChange={handlePhoneChange}
            invalid={Boolean(fieldErrors.phone)}
            describedBy={
              fieldErrors.phone
                ? 'register-phone-error'
                : 'register-phone-hint'
            }
            disabled={isLoading}
          />
        </Field>

        <Button type="submit" fullWidth isLoading={isLoading}>
          Create account
        </Button>
      </form>

      <p className="auth-card__footer">
        Already have an account? <Link to={paths.login}>Sign in</Link>
      </p>
    </div>
  );
}
