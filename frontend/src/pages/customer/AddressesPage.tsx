import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  createAddress,
  deleteAddress,
  getMyAddresses,
  updateAddress,
} from '../../api/customers/addressesApi';
import { normalizeError } from '../../api/errors';
import type { AddressResponse, NormalizedApiError } from '../../api/types';
import { isAdminAccount, isCustomerAccount } from '../../auth/roles';
import { useAuth } from '../../auth/useAuth';
import { AddressForm } from '../../components/customer/AddressForm';
import type { AddressFormValues } from '../../components/customer/AddressForm';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Modal } from '../../components/ui/Modal/Modal';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import { getAddressErrorMessage } from '../../utils/addressError';
import './addresses.css';

type FormMode = 'create' | 'edit' | null;

function addressLines(address: AddressResponse): string[] {
  return [
    address.street,
    `${address.city}, ${address.state} ${address.postalCode}`,
    address.country,
  ];
}

/**
 * The customer's address book.
 *
 * Every request goes through the address API, which relies on the JWT for the
 * customer id. The backend treats another customer's address id as not found,
 * so this page never needs to send an owner id.
 */
export function AddressesPage() {
  useDocumentTitle('Addresses');

  const { isAuthenticated, user } = useAuth();
  const isAdmin = isAdminAccount(user);
  const canUseAddresses = isAuthenticated && isCustomerAccount(user);

  const [addresses, setAddresses] = useState<AddressResponse[] | null>(null);
  const [loadError, setLoadError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [formMode, setFormMode] = useState<FormMode>(null);
  const [editing, setEditing] = useState<AddressResponse | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<AddressResponse | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [settingDefaultId, setSettingDefaultId] = useState<number | null>(null);

  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!canUseAddresses) {
      return;
    }

    let active = true;

    getMyAddresses()
      .then((data) => {
        if (active) {
          setAddresses(data);
          setLoadError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setLoadError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [canUseAddresses, reloadKey]);

  const reload = () => setReloadKey((current) => current + 1);

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setFormMode('create');
  };

  const openEdit = (address: AddressResponse) => {
    setEditing(address);
    setFormError(null);
    setFormMode('edit');
  };

  const closeForm = () => {
    if (isSaving) {
      return;
    }
    setFormMode(null);
    setEditing(null);
    setFormError(null);
  };

  const handleSubmit = async (
    values: AddressFormValues,
    isDefault: boolean,
  ) => {
    setIsSaving(true);
    setFormError(null);

    try {
      if (formMode === 'edit' && editing) {
        await updateAddress(editing.id, { ...values, isDefault });
        setSuccessMessage('Address updated.');
      } else {
        await createAddress({ ...values, isDefault });
        setSuccessMessage('Address added.');
      }

      setIsSaving(false);
      closeForm();
      setActionError(null);
      reload();
    } catch (requestError) {
      setFormError(getAddressErrorMessage(normalizeError(requestError)));
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) {
      return;
    }

    setIsDeleting(true);

    try {
      await deleteAddress(deleting.id);
      setIsDeleting(false);
      setDeleting(null);
      setSuccessMessage('Address deleted.');
      setActionError(null);
      reload();
    } catch (requestError) {
      setActionError(getAddressErrorMessage(normalizeError(requestError)));
      setIsDeleting(false);
      setDeleting(null);
    }
  };

  const handleSetDefault = async (address: AddressResponse) => {
    setSettingDefaultId(address.id);
    setActionError(null);

    try {
      await updateAddress(address.id, { isDefault: true });
      setSuccessMessage('Default delivery address updated.');
      reload();
    } catch (requestError) {
      setActionError(getAddressErrorMessage(normalizeError(requestError)));
    } finally {
      setSettingDefaultId(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="container page addresses-page">
        <PageHeader title="Addresses" />
        <Alert variant="info" title="Sign in required">
          <p>
            Sign in to manage your addresses.{' '}
            <Link to={paths.login}>Sign in</Link>
          </p>
        </Alert>
      </div>
    );
  }

  if (!isCustomerAccount(user)) {
    return (
      <div className="container page addresses-page">
        <PageHeader
          title="Addresses"
          description="Delivery addresses saved to your account."
        />
        <Alert variant="warning" title="Customer addresses only">
          {isAdmin ? 'Administrator' : 'Staff'} accounts cannot manage customer
          delivery addresses. Sign in with a customer account.
        </Alert>
      </div>
    );
  }

  const isInitialLoading = addresses === null && loadError === null;

  return (
    <div className="container page addresses-page">
      <PageHeader
        title="Addresses"
        description="Delivery addresses saved to your account."
        actions={
          <Button onClick={openCreate}>Add address</Button>
        }
      />

      {successMessage ? (
        <Alert
          variant="success"
          title="Saved"
          onDismiss={() => setSuccessMessage(null)}
        >
          {successMessage}
        </Alert>
      ) : null}

      {actionError ? (
        <Alert
          variant="danger"
          title="Could not update addresses"
          onDismiss={() => setActionError(null)}
        >
          {actionError}
        </Alert>
      ) : null}

      {isInitialLoading ? (
        <div
          className="addresses-loading"
          role="status"
          aria-busy="true"
          aria-label="Loading addresses"
        >
          <Skeleton height="8rem" />
          <Skeleton height="8rem" />
        </div>
      ) : loadError ? (
        <Alert variant="danger" title="Could not load addresses">
          <p>{getAddressErrorMessage(loadError, 'We could not load your addresses.')}</p>
          {loadError.isRetryable ? (
            <div className="addresses-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadError(null);
                  reload();
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : addresses && addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin size={22} />}
          title="No addresses saved"
          description="Add a delivery address before placing an order."
          action={<Button onClick={openCreate}>Add address</Button>}
        />
      ) : (
        <ul className="address-list">
          {addresses?.map((address) => (
            <li className="address-card" key={address.id}>
              <div className="address-card__main">
                <div className="address-card__title-row">
                  <h2 className="address-card__label">{address.label}</h2>
                  {address.isDefault ? (
                    <Badge variant="success">Default</Badge>
                  ) : null}
                </div>

                <address className="address-card__lines">
                  {addressLines(address).map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </address>
              </div>

              <div className="address-card__actions">
                {!address.isDefault ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSetDefault(address)}
                    isLoading={settingDefaultId === address.id}
                    disabled={settingDefaultId !== null || isDeleting}
                  >
                    Set as default
                  </Button>
                ) : null}

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openEdit(address)}
                  disabled={isDeleting}
                >
                  Edit
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleting(address)}
                  disabled={isDeleting}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="detail-back">
        <Link to={paths.profile}>Back to profile</Link>
      </p>

      <Modal
        open={formMode !== null}
        title={formMode === 'edit' ? 'Edit address' : 'Add address'}
        onClose={closeForm}
      >
        {formMode !== null ? (
          <AddressForm
            key={formMode === 'edit' ? `edit-${editing?.id}` : 'create'}
            initialValues={
              editing
                ? {
                    label: editing.label,
                    street: editing.street,
                    city: editing.city,
                    state: editing.state,
                    postalCode: editing.postalCode,
                    country: editing.country,
                  }
                : undefined
            }
            initialIsDefault={editing?.isDefault ?? false}
            submitLabel={formMode === 'edit' ? 'Save changes' : 'Add address'}
            isSubmitting={isSaving}
            serverError={formError}
            onSubmit={handleSubmit}
            onCancel={closeForm}
          />
        ) : null}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete address"
        message={
          deleting
            ? `Delete "${deleting.label}"? Orders that already used it keep their saved shipping details.`
            : ''
        }
        confirmLabel="Delete address"
        isConfirming={isDeleting}
        onConfirm={handleDelete}
        onCancel={() => {
          if (!isDeleting) {
            setDeleting(null);
          }
        }}
      />
    </div>
  );
}
