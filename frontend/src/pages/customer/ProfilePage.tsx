import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../../auth/useAuth';
import {
  getMyProfile,
  updateMyProfile,
} from '../../api/customers/customersApi';
import { normalizeError } from '../../api/errors';
import type {
  CustomerResponse,
  NormalizedApiError,
  UpdateCustomerRequest,
} from '../../api/types';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Card, CardBody, CardTitle } from '../../components/ui/Card/Card';
import { Input } from '../../components/ui/Input/Input';
import { Field } from '../../components/ui/Field/Field';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import './profile.css';

interface ProfileFormValues {
  firstName: string;
  lastName: string;
  phone: string;
}

type ProfileFieldErrors = Partial<Record<keyof ProfileFormValues, string>>;

const NAME_MAX_LENGTH = 100;
const PHONE_MAX_LENGTH = 20;

function toFormValues(
  source: Pick<CustomerResponse, 'firstName' | 'lastName' | 'phone'>,
): ProfileFormValues {
  return {
    firstName: source.firstName,
    lastName: source.lastName,
    phone: source.phone ?? '',
  };
}

function validateProfile(values: ProfileFormValues): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};
  const firstName = values.firstName.trim();
  const lastName = values.lastName.trim();
  const phone = values.phone.trim();

  if (!firstName) {
    errors.firstName = 'Enter your first name.';
  } else if (firstName.length > NAME_MAX_LENGTH) {
    errors.firstName = `Use ${NAME_MAX_LENGTH} characters or fewer.`;
  }

  if (!lastName) {
    errors.lastName = 'Enter your last name.';
  } else if (lastName.length > NAME_MAX_LENGTH) {
    errors.lastName = `Use ${NAME_MAX_LENGTH} characters or fewer.`;
  }

  if (phone.length > PHONE_MAX_LENGTH) {
    errors.phone = `Use ${PHONE_MAX_LENGTH} characters or fewer.`;
  }

  return errors;
}

function getLoadErrorMessage(error: NormalizedApiError): string {
  if (error.kind === 'unauthorized') {
    return 'Your session has expired. Sign in again to view your profile.';
  }

  if (error.kind === 'forbidden') {
    return 'This account cannot access customer profile details.';
  }

  if (error.kind === 'network' || error.kind === 'timeout') {
    return 'The server could not be reached. Check your connection and try again.';
  }

  return error.detail || 'Could not load your profile. Please try again.';
}

/**
 * The signed-in customer's account overview with editing capability.
 *
 * The full profile (including phone) is loaded from GET /customers/me because
 * the login summary does not include the phone number. Saving calls
 * PUT /customers/me through the typed API layer and updates the displayed
 * record from the response. A failure to refresh the cached auth summary after
 * a successful save does not turn the save into an error.
 */
export function ProfilePage() {
  useDocumentTitle('Profile');

  const { user, refreshSession } = useAuth();
  const customerId = user?.id;
  const userRole = user?.role;
  const canUseProfile = userRole === 'Customer' || userRole === 'Admin';

  const [profile, setProfile] = useState<CustomerResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [isEditing, setIsEditing] = useState(false);
  const [formValues, setFormValues] = useState<ProfileFormValues>({
    firstName: '',
    lastName: '',
    phone: '',
  });
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (customerId === undefined || !canUseProfile) {
      return;
    }

    let active = true;

    getMyProfile()
      .then((data) => {
        if (!active) {
          return;
        }
        setProfile(data);
        setFormValues(toFormValues(data));
      })
      .catch((requestError: unknown) => {
        if (!active) {
          return;
        }
        setLoadError(getLoadErrorMessage(normalizeError(requestError)));
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [customerId, canUseProfile, reloadKey]);

  const handleChange = (field: keyof ProfileFormValues, value: string) => {
    setFormValues((current) => ({ ...current, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((current) => ({ ...current, [field]: undefined }));
    }
    setError(null);
    setSuccess(null);
  };

  const handleEdit = () => {
    if (profile) {
      setFormValues(toFormValues(profile));
    }
    setFieldErrors({});
    setError(null);
    setSuccess(null);
    setIsEditing(true);
  };

  const handleCancel = () => {
    if (profile) {
      setFormValues(toFormValues(profile));
    }
    setFieldErrors({});
    setError(null);
    setSuccess(null);
    setIsEditing(false);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!user || !profile) {
      return;
    }

    const nextErrors = validateProfile(formValues);
    setFieldErrors(nextErrors);
    setError(null);
    setSuccess(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const request: UpdateCustomerRequest = {
      firstName: formValues.firstName.trim(),
      lastName: formValues.lastName.trim(),
      phone: formValues.phone.trim() || null,
    };

    setIsSaving(true);

    try {
      const updated = await updateMyProfile(request);
      setProfile(updated);
      setFormValues(toFormValues(updated));
      setSuccess('Profile updated successfully.');
      setIsEditing(false);
    } catch (requestError: unknown) {
      const normalized = normalizeError(requestError);
      setError(normalized.detail || 'Failed to update profile. Please try again.');
    } finally {
      setIsSaving(false);
    }

    // Reconcile the cached login summary with the saved profile. The profile
    // itself is already saved and displayed, so a refresh failure here must not
    // be reported as a failed save.
    try {
      await refreshSession();
    } catch {
      // The next successful refresh or sign-in will pick up the new summary.
    }
  };

  if (user && !canUseProfile) {
    return (
      <div className="container page profile-page">
        <PageHeader title="Profile" />
        <Alert variant="warning" title="Customer account required">
          Staff accounts do not have a customer profile. Use the{' '}
          <Link to={paths.admin}>staff dashboard</Link> to manage the store.
        </Alert>
      </div>
    );
  }

  const display = profile ?? (user
    ? {
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: null,
        role: user.role,
      }
    : null);

  return (
    <div className="container page profile-page">
      <PageHeader
        title="Profile"
        description="Your account details and preferences."
      />

      <div className="stack">
        {display ? (
          <Card>
            <CardBody>
              <form id="profile-form" onSubmit={handleSave} noValidate>
                <div className="profile-card__header">
                  <CardTitle as="h2">Account</CardTitle>
                  {isEditing ? (
                    <div className="profile-card__actions">
                      <Button
                        variant="secondary"
                        onClick={handleCancel}
                        disabled={isSaving}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        disabled={isSaving}
                        isLoading={isSaving}
                      >
                        Save
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={handleEdit}
                      disabled={isLoading || profile === null}
                    >
                      Edit
                    </Button>
                  )}
                </div>

                {loadError && (
                  <Alert variant="danger" title="Could not load profile">
                    <p>{loadError}</p>
                    <div className="profile-error-actions">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setIsLoading(true);
                          setLoadError(null);
                          setReloadKey((key) => key + 1);
                        }}
                      >
                        Try again
                      </Button>
                    </div>
                  </Alert>
                )}
                {error && (
                  <Alert variant="danger" title="Error">
                    {error}
                  </Alert>
                )}
                {success && (
                  <Alert variant="success" title="Success">
                    {success}
                  </Alert>
                )}

                {isEditing ? (
                  <div className="profile-form-grid">
                    <Field
                      label="First name"
                      htmlFor="profile-first-name"
                      required
                      error={fieldErrors.firstName}
                    >
                      <Input
                        id="profile-first-name"
                        value={formValues.firstName}
                        onChange={(event) =>
                          handleChange('firstName', event.target.value)
                        }
                        required
                        disabled={isSaving}
                        invalid={Boolean(fieldErrors.firstName)}
                        describedBy={
                          fieldErrors.firstName
                            ? 'profile-first-name-error'
                            : undefined
                        }
                      />
                    </Field>
                    <Field
                      label="Last name"
                      htmlFor="profile-last-name"
                      required
                      error={fieldErrors.lastName}
                    >
                      <Input
                        id="profile-last-name"
                        value={formValues.lastName}
                        onChange={(event) =>
                          handleChange('lastName', event.target.value)
                        }
                        required
                        disabled={isSaving}
                        invalid={Boolean(fieldErrors.lastName)}
                        describedBy={
                          fieldErrors.lastName
                            ? 'profile-last-name-error'
                            : undefined
                        }
                      />
                    </Field>
                    <Field
                      label="Phone (optional)"
                      htmlFor="profile-phone"
                      error={fieldErrors.phone}
                    >
                      <Input
                        id="profile-phone"
                        type="tel"
                        value={formValues.phone}
                        onChange={(event) =>
                          handleChange('phone', event.target.value)
                        }
                        disabled={isSaving}
                        invalid={Boolean(fieldErrors.phone)}
                        describedBy={
                          fieldErrors.phone
                            ? 'profile-phone-error'
                            : undefined
                        }
                      />
                    </Field>
                  </div>
                ) : (
                  <div className="profile-details">
                    <p>
                      <strong>Name:</strong> {display.firstName}{' '}
                      {display.lastName}
                    </p>
                    <p>
                      <strong>Email:</strong> {display.email}
                    </p>
                    <p>
                      <strong>Phone:</strong> {display.phone || '—'}
                    </p>
                    <p>
                      <strong>Role:</strong> {display.role}
                    </p>
                  </div>
                )}
              </form>
            </CardBody>
          </Card>
        ) : (
          <Alert variant="info" title="Account details unavailable">
            Sign in again to reload your account details.
          </Alert>
        )}

        <div className="detail-links">
          <Link to={paths.changePassword} className="btn btn--secondary btn--md">
            Change password
          </Link>
          <Link to={paths.addresses} className="btn btn--secondary btn--md">
            Manage addresses
          </Link>
          <Link to={paths.orders} className="btn btn--secondary btn--md">
            My orders
          </Link>
        </div>
      </div>
    </div>
  );
}
