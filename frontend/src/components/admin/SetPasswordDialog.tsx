import { useState } from 'react';
import type { FormEvent } from 'react';

import {
  setCustomerPassword,
  setStaffPassword,
} from '../../api/admin/adminApi';
import type { NormalizedApiError } from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Alert } from '../ui/Alert/Alert';
import { Button } from '../ui/Button/Button';
import { Field } from '../ui/Field/Field';
import { PasswordInput } from '../ui/PasswordInput/PasswordInput';
import { Modal } from '../ui/Modal/Modal';
import {
  getPasswordErrorMessage,
  getPasswordErrorTitle,
} from '../../utils/customerError';

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

interface PasswordErrors {
  password?: string;
  confirm?: string;
}

export interface SetPasswordDialogProps {
  open: boolean;
  customerId: number;
  customerRole?: 'Customer' | 'Staff';
  customerName: string;
  onClose: () => void;
  /** Called with a safe success sentence after the backend accepts the change. */
  onSuccess: (message: string) => void;
}

/**
 * Set a customer's password on their behalf.
 *
 * Security notes:
 * - The password lives only in component state for the duration of the form.
 * - It is never logged, persisted, or shown anywhere.
 * - Both inputs are cleared as soon as the request succeeds.
 * - The backend enforces 12–128 characters; the same rule is checked here for
 *   immediate feedback.
 */
export function SetPasswordDialog({
  open,
  customerId,
  customerRole = 'Customer',
  customerName,
  onClose,
  onSuccess,
}: SetPasswordDialogProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [formError, setFormError] = useState<NormalizedApiError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setPassword('');
    setConfirmPassword('');
    setErrors({});
    setFormError(null);
  };

  const handleClose = () => {
    if (!isSubmitting) {
      // Never keep a typed password around after the dialog is dismissed.
      resetForm();
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const nextErrors: PasswordErrors = {};

    if (password.length === 0) {
      nextErrors.password = 'New password is required.';
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    } else if (password.length > MAX_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
    }

    if (confirmPassword.length === 0) {
      nextErrors.confirm = 'Confirm the new password.';
    } else if (confirmPassword !== password) {
      nextErrors.confirm = 'Passwords do not match.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(null);
      return;
    }

    setErrors({});
    setFormError(null);
    setIsSubmitting(true);

    try {
      if (customerRole === 'Staff') {
        await setStaffPassword(customerId, password);
      } else {
        await setCustomerPassword(customerId, password);
      }

      // Clear the secrets before closing so they are not kept in memory.
      setPassword('');
      setConfirmPassword('');
      onSuccess(`Password updated for ${customerName}.`);
      onClose();
    } catch (requestError: unknown) {
      setFormError(normalizeError(requestError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Set password"
      onClose={handleClose}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="set-password-form"
            isLoading={isSubmitting}
          >
            Set new password
          </Button>
        </>
      }
    >
      <p className="text-soft">
        Set a new password for {customerName}. Share it through a secure channel
        and ask them to change it after signing in.
      </p>

      {formError ? (
        <Alert variant="danger" title={getPasswordErrorTitle(formError)}>
          <p>{getPasswordErrorMessage(formError)}</p>
        </Alert>
      ) : null}

      <form
        id="set-password-form"
        className="customer-form"
        onSubmit={handleSubmit}
        noValidate
      >
        <Field
          label="New password"
          htmlFor="new-password"
          hint={`Use ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`}
          error={errors.password}
          required
        >
          <PasswordInput
            id="new-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setErrors((current) => ({ ...current, password: undefined }));
            }}
            invalid={Boolean(errors.password)}
            describedBy={
              errors.password ? 'new-password-error' : 'new-password-hint'
            }
            autoComplete="new-password"
          />
        </Field>

        <Field
          label="Confirm password"
          htmlFor="confirm-password"
          error={errors.confirm}
          required
        >
          <PasswordInput
            id="confirm-password"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              setErrors((current) => ({ ...current, confirm: undefined }));
            }}
            invalid={Boolean(errors.confirm)}
            describedBy={
              errors.confirm ? 'confirm-password-error' : undefined
            }
            autoComplete="new-password"
          />
        </Field>
      </form>
    </Modal>
  );
}
