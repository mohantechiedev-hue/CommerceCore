import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
  createCustomer,
  createStaff,
  getAdminCustomer,
  updateCustomer,
  updateStaff,
} from '../../api/admin/adminApi';
import type { NormalizedApiError } from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Card, CardBody } from '../../components/ui/Card/Card';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminCustomerDetailsPath, paths } from '../../routes/paths';
import {
  getCustomerSaveErrorMessage,
  getCustomerSaveErrorTitle,
} from '../../utils/customerError';
import './customers.css';

interface FormValues {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: 'Customer' | 'Staff';
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const EMPTY_VALUES: FormValues = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  role: 'Customer',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Client-side validation that mirrors the backend rules. The backend still
 * validates everything; this only gives faster, friendlier feedback.
 */
function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};

  if (values.firstName.trim() === '') {
    errors.firstName = 'First name is required.';
  } else if (values.firstName.trim().length > 100) {
    errors.firstName = 'First name must be 100 characters or fewer.';
  }

  if (values.lastName.trim() === '') {
    errors.lastName = 'Last name is required.';
  } else if (values.lastName.trim().length > 100) {
    errors.lastName = 'Last name must be 100 characters or fewer.';
  }

  if (values.email.trim() === '') {
    errors.email = 'Email is required.';
  } else if (!EMAIL_PATTERN.test(values.email.trim())) {
    errors.email = 'Enter a valid email address.';
  } else if (values.email.trim().length > 256) {
    errors.email = 'Email must be 256 characters or fewer.';
  }

  if (values.phone.trim().length > 20) {
    errors.phone = 'Phone must be 20 characters or fewer.';
  }

  return errors;
}

/** Map backend ProblemDetails field errors (PascalCase) onto our fields. */
function mapServerFieldErrors(
  fieldErrors: Record<string, string[]> | undefined,
): FormErrors {
  const fieldMap: Record<string, keyof FormValues> = {
    email: 'email',
    firstname: 'firstName',
    lastname: 'lastName',
    phone: 'phone',
  };

  const mapped: FormErrors = {};

  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const field = fieldMap[key.toLowerCase()];

    if (field && messages.length > 0) {
      mapped[field] = messages[0];
    }
  }

  return mapped;
}

/**
 * Create or edit a customer. Uses POST /customers and PUT /customers/{id},
 * both AdminOnly on the backend. Passwords are not part of this form; they are
 * set separately from the customer details page.
 */
export function AdminCustomerFormPage() {
  const { customerId } = useParams();
  const isEditing = Boolean(customerId);

  const numericCustomerId = Number(customerId);
  const hasValidCustomerId =
    !isEditing ||
    (Number.isInteger(numericCustomerId) && numericCustomerId > 0);

  useDocumentTitle(isEditing ? 'Edit customer' : 'New customer');

  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<NormalizedApiError | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createdCustomerId, setCreatedCustomerId] = useState<number | null>(
    null,
  );

  const [isLoading, setIsLoading] = useState(
    isEditing && hasValidCustomerId,
  );
  const [loadError, setLoadError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isEditing || !hasValidCustomerId) {
      return;
    }

    let active = true;

    getAdminCustomer(numericCustomerId)
      .then((customer) => {
        if (active) {
          setValues({
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email,
            phone: customer.phone ?? '',
            role: customer.role === 'Staff' ? 'Staff' : 'Customer',
          });
          setLoadError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setLoadError(normalizeError(requestError));
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [isEditing, hasValidCustomerId, numericCustomerId, reloadKey]);

  const changeValue = (field: keyof FormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setSuccessMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // A second submit while the first request is running is ignored.
    if (isSubmitting) {
      return;
    }

    const nextFieldErrors = validate(values);
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setFormError(null);
      setSuccessMessage(null);
      return;
    }

    const payload = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim(),
      phone: values.phone.trim() === '' ? null : values.phone.trim(),
    };

    setFieldErrors({});
    setFormError(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      if (isEditing) {
        const updated = values.role === 'Staff'
          ? await updateStaff(numericCustomerId, payload)
          : await updateCustomer(numericCustomerId, payload);
        setValues({
          firstName: updated.firstName,
          lastName: updated.lastName,
          email: updated.email,
          phone: updated.phone ?? '',
          role: updated.role === 'Staff' ? 'Staff' : 'Customer',
        });
        setSuccessMessage(`Customer #${updated.id} updated.`);
      } else {
        const created = values.role === 'Staff'
          ? await createStaff(payload)
          : await createCustomer(payload);
        setCreatedCustomerId(created.id);
        setSuccessMessage(`Customer #${created.id} created.`);
        setValues(EMPTY_VALUES);
      }
    } catch (requestError: unknown) {
      const normalized = normalizeError(requestError);
      const serverFieldErrors = mapServerFieldErrors(normalized.fieldErrors);

      if (Object.keys(serverFieldErrors).length > 0) {
        setFieldErrors(serverFieldErrors);
      }

      setFormError(normalized);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!hasValidCustomerId) {
    return (
      <div className="container page admin-customer-form-page">
        <PageHeader title="Customer not found" />
        <Alert variant="danger" title="Customer not found">
          That customer number is not valid.
        </Alert>
        <p className="customer-back">
          <Link to={paths.adminCustomers} className="btn btn--secondary btn--md">
            Back to customers
          </Link>
        </p>
      </div>
    );
  }

  if (isEditing && isLoading) {
    return (
      <div
        className="container page admin-customer-form-page"
        role="status"
        aria-busy="true"
        aria-label="Loading customer"
      >
        <PageHeader title="Edit customer" />
        <div className="customers-loading">
          <Skeleton height="3rem" />
          <Skeleton height="3rem" />
          <Skeleton height="3rem" />
        </div>
      </div>
    );
  }

  if (isEditing && loadError) {
    return (
      <div className="container page admin-customer-form-page">
        <PageHeader title="Edit customer" />
        <Alert
          variant="danger"
          title={loadError.status === 404 ? 'Customer not found' : 'Could not load customer'}
        >
          <p>
            {loadError.status === 404
              ? 'This customer does not exist.'
              : getCustomerSaveErrorMessage(
                  loadError,
                  'We could not load this customer.',
                )}
          </p>
          {loadError.isRetryable ? (
            <div className="customers-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadError(null);
                  setIsLoading(true);
                  setReloadKey((current) => current + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
        <p className="customer-back">
          <Link to={paths.adminCustomers} className="btn btn--secondary btn--md">
            Back to customers
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="container page admin-customer-form-page">
      <PageHeader
        title={isEditing ? 'Edit customer' : 'New customer'}
        description={
          isEditing
            ? `Customer #${numericCustomerId}`
            : 'Create an account for a customer. Set their password afterwards.'
        }
        actions={
          <Link to={paths.adminCustomers} className="btn btn--secondary btn--md">
            Back to customers
          </Link>
        }
      />

      {successMessage ? (
        <Alert variant="success" title="Saved">
          <p>{successMessage}</p>
          {createdCustomerId !== null ? (
            <p>
              <Link to={adminCustomerDetailsPath(createdCustomerId)}>
                View customer
              </Link>
            </p>
          ) : null}
        </Alert>
      ) : null}

      {formError ? (
        <Alert
          variant="danger"
          title={getCustomerSaveErrorTitle(formError)}
        >
          <p>{getCustomerSaveErrorMessage(formError)}</p>
        </Alert>
      ) : null}

      <Card>
        <CardBody>
          <form className="customer-form" onSubmit={handleSubmit} noValidate>
            <div className="customer-form__row">
              <Field
                label="First name"
                htmlFor="customer-first-name"
                required
                error={fieldErrors.firstName}
              >
                <Input
                  id="customer-first-name"
                  value={values.firstName}
                  onChange={(event) =>
                    changeValue('firstName', event.target.value)
                  }
                  invalid={Boolean(fieldErrors.firstName)}
                  describedBy={
                    fieldErrors.firstName
                      ? 'customer-first-name-error'
                      : undefined
                  }
                  autoComplete="given-name"
                />
              </Field>

              <Field
                label="Last name"
                htmlFor="customer-last-name"
                required
                error={fieldErrors.lastName}
              >
                <Input
                  id="customer-last-name"
                  value={values.lastName}
                  onChange={(event) =>
                    changeValue('lastName', event.target.value)
                  }
                  invalid={Boolean(fieldErrors.lastName)}
                  describedBy={
                    fieldErrors.lastName
                      ? 'customer-last-name-error'
                      : undefined
                  }
                  autoComplete="family-name"
                />
              </Field>
            </div>

            <Field
              label="Role"
              htmlFor="customer-role"
            >
              <select
                id="customer-role"
                className="form-control"
                value={values.role}
                onChange={(event) => changeValue('role', event.target.value as FormValues['role'])}
                disabled={isEditing || isSubmitting}
              >
                <option value="Customer">Customer</option>
                <option value="Staff">Staff</option>
              </select>
            </Field>

            <Field
              label="Email"
              htmlFor="customer-email"
              required
              error={fieldErrors.email}
            >
              <Input
                id="customer-email"
                type="email"
                value={values.email}
                onChange={(event) => changeValue('email', event.target.value)}
                invalid={Boolean(fieldErrors.email)}
                describedBy={
                  fieldErrors.email ? 'customer-email-error' : undefined
                }
                autoComplete="email"
              />
            </Field>

            <Field
              label="Phone"
              htmlFor="customer-phone"
              hint="Optional. Up to 20 characters."
              error={fieldErrors.phone}
            >
              <Input
                id="customer-phone"
                type="tel"
                value={values.phone}
                onChange={(event) => changeValue('phone', event.target.value)}
                invalid={Boolean(fieldErrors.phone)}
                describedBy={
                  fieldErrors.phone
                    ? 'customer-phone-error'
                    : 'customer-phone-hint'
                }
                autoComplete="tel"
              />
            </Field>

            <div className="customer-form__actions">
              <Button type="submit" isLoading={isSubmitting}>
                {isEditing ? 'Save changes' : 'Create customer'}
              </Button>
              <Link
                to={paths.adminCustomers}
                className="btn btn--secondary btn--md"
              >
                Cancel
              </Link>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
