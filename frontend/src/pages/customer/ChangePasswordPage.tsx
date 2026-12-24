import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { normalizeError } from '../../api/errors';
import { changeMyPassword } from '../../api/customers/customersApi';
import type { NormalizedApiError } from '../../api/types';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Field } from '../../components/ui/Field/Field';
import { PasswordInput } from '../../components/ui/PasswordInput/PasswordInput';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';

interface ChangePasswordFieldErrors {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

// Mirrors the backend ChangePasswordRequest data annotations: the new password
// must be 12-128 characters. The backend remains the authority.
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_LENGTH = 128;

function validate(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): ChangePasswordFieldErrors {
  const errors: ChangePasswordFieldErrors = {};

  if (!currentPassword) {
    errors.currentPassword = 'Enter your current password.';
  }

  if (!newPassword) {
    errors.newPassword = 'Enter a new password.';
  } else if (newPassword.length < PASSWORD_MIN_LENGTH) {
    errors.newPassword = 'Use at least 12 characters.';
  } else if (newPassword.length > PASSWORD_MAX_LENGTH) {
    errors.newPassword = 'Use 128 characters or fewer.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (confirmPassword !== newPassword) {
    errors.confirmPassword = 'The passwords do not match.';
  }

  return errors;
}

/**
 * Map backend model-state keys to the same friendly field messages used by the
 * client-side checks.
 */
function getBackendFieldErrors(
  error: NormalizedApiError,
): ChangePasswordFieldErrors {
  const errors: ChangePasswordFieldErrors = {};
  const backend = error.fieldErrors;

  if (!backend) {
    return errors;
  }

  for (const key of Object.keys(backend)) {
    const normalizedKey = key.toLowerCase();

    if (normalizedKey === 'currentpassword') {
      errors.currentPassword = 'Enter your current password.';
    } else if (normalizedKey === 'newpassword') {
      errors.newPassword = 'Use a valid password (12 to 128 characters).';
    }
  }

  return errors;
}

function getErrorMessage(error: NormalizedApiError): string {
  if (error.kind === 'validation') {
    return error.detail;
  }

  if (error.kind === 'unauthorized') {
    return 'Your session has expired. Sign in again and retry.';
  }

  if (error.kind === 'rateLimited') {
    return 'Too many attempts. Wait a moment and try again.';
  }

  if (error.kind === 'network' || error.kind === 'timeout') {
    return 'The server could not be reached. Check your connection and try again.';
  }

  return 'The password could not be changed. Please try again.';
}

export function ChangePasswordPage() {
  useDocumentTitle('Change password');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ChangePasswordFieldErrors>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const clearFieldError = (field: keyof ChangePasswordFieldErrors) => {
    if (fieldErrors[field]) {
      setFieldErrors((current) => ({ ...current, [field]: undefined }));
    }
  };

  const handleCurrentPasswordChange = (event: ChangeEvent<HTMLInputElement>) => {
    setCurrentPassword(event.target.value);
    clearFieldError('currentPassword');
    setFormError(null);
    setSuccessMessage(null);
  };

  const handleNewPasswordChange = (event: ChangeEvent<HTMLInputElement>) => {
    setNewPassword(event.target.value);
    clearFieldError('newPassword');
    setFormError(null);
    setSuccessMessage(null);
  };

  const handleConfirmPasswordChange = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    setConfirmPassword(event.target.value);
    clearFieldError('confirmPassword');
    setFormError(null);
    setSuccessMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = validate(currentPassword, newPassword, confirmPassword);
    setFieldErrors(nextErrors);
    setFormError(null);
    setSuccessMessage(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSaving(true);

    try {
      await changeMyPassword({ currentPassword, newPassword });
      setSuccessMessage('Your password has been changed.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error) {
      const normalized = normalizeError(error);
      setFormError(getErrorMessage(normalized));

      const backendFieldErrors = getBackendFieldErrors(normalized);
      if (Object.keys(backendFieldErrors).length > 0) {
        setFieldErrors(backendFieldErrors);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="container page">
      <PageHeader
        title="Change password"
        description="Choose a new password for your account."
      />

      <div className="stack">
        {successMessage ? (
          <Alert variant="success" title="Password changed">
            {successMessage}
          </Alert>
        ) : null}

        {formError ? (
          <Alert variant="danger" title="Could not change password">
            {formError}
          </Alert>
        ) : null}

        <form className="auth-card__form" onSubmit={handleSubmit} noValidate>
          <Field
            label="Current password"
            htmlFor="current-password"
            error={fieldErrors.currentPassword}
            required
          >
            <PasswordInput
              id="current-password"
              name="currentPassword"
              autoComplete="current-password"
              value={currentPassword}
              onChange={handleCurrentPasswordChange}
              invalid={Boolean(fieldErrors.currentPassword)}
              describedBy={
                fieldErrors.currentPassword
                  ? 'current-password-error'
                  : undefined
              }
              disabled={isSaving}
            />
          </Field>

          <Field
            label="New password"
            htmlFor="new-password"
            hint="Use at least 12 characters."
            error={fieldErrors.newPassword}
            required
          >
            <PasswordInput
              id="new-password"
              name="newPassword"
              autoComplete="new-password"
              value={newPassword}
              onChange={handleNewPasswordChange}
              invalid={Boolean(fieldErrors.newPassword)}
              describedBy={
                fieldErrors.newPassword ? 'new-password-error' : 'new-password-hint'
              }
              disabled={isSaving}
            />
          </Field>

          <Field
            label="Confirm new password"
            htmlFor="confirm-password"
            error={fieldErrors.confirmPassword}
            required
          >
            <PasswordInput
              id="confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={handleConfirmPasswordChange}
              invalid={Boolean(fieldErrors.confirmPassword)}
              describedBy={
                fieldErrors.confirmPassword
                  ? 'confirm-password-error'
                  : undefined
              }
              disabled={isSaving}
            />
          </Field>

          <div className="form-actions">
            <Button type="submit" isLoading={isSaving}>
              Update password
            </Button>
            <Link to={paths.profile} className="btn btn--secondary btn--md">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
