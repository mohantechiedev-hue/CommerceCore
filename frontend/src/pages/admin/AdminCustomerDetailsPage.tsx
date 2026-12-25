import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
  activateCustomer,
  activateStaff,
  deactivateCustomer,
  deactivateStaff,
  getAdminCustomer,
} from '../../api/admin/adminApi';
import type {
  CustomerResponse,
  NormalizedApiError,
} from '../../api/types';
import { normalizeError } from '../../api/errors';
import { SetPasswordDialog } from '../../components/admin/SetPasswordDialog';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  adminCustomerEditPath,
  paths,
} from '../../routes/paths';
import { formatDateTime } from '../../utils/format';
import {
  getCustomerActivateErrorMessage,
  getCustomerActivateErrorTitle,
  getCustomerDeactivateErrorMessage,
  getCustomerDeactivateErrorTitle,
  getCustomerLoadErrorMessage,
} from '../../utils/customerError';
import './customers.css';

/**
 * Read-only customer details with links to edit, a set-password dialog and
 * confirmed deactivate and reactivate actions.
 *
 * Deactivation is soft: the account is kept but can no longer sign in. The
 * button is hidden for admin accounts and inactive customers, but that is only
 * a UX rule — the backend rejects those requests and remains authoritative.
 */
export function AdminCustomerDetailsPage() {
  const { customerId } = useParams();

  const numericCustomerId = Number(customerId);
  const hasValidCustomerId =
    Number.isInteger(numericCustomerId) && numericCustomerId > 0;

  useDocumentTitle('Admin customer details');

  const [customer, setCustomer] = useState<CustomerResponse | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] =
    useState<NormalizedApiError | null>(null);
  const [isActivateOpen, setIsActivateOpen] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [activateError, setActivateError] =
    useState<NormalizedApiError | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    title: string;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!hasValidCustomerId) {
      return;
    }

    let active = true;

    getAdminCustomer(numericCustomerId)
      .then((data) => {
        if (active) {
          setCustomer(data);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [hasValidCustomerId, numericCustomerId, reloadKey]);

  const handleDeactivate = async () => {
    if (isDeactivating || !customer) {
      return;
    }

    setIsDeactivating(true);
    setDeactivateError(null);

    try {
      // Customers and staff have separate admin endpoints: the backend rejects
      // deactivating a Staff account through the customer route.
      if (customer.role === 'Staff') {
        await deactivateStaff(customer.id);
      } else {
        await deactivateCustomer(customer.id);
      }

      // The read endpoint returns active customers only, so re-fetching after
      // deactivation would be a 404. The server has already confirmed the
      // change with 204, so apply the new status to the loaded customer.
      setCustomer((current) =>
        current ? { ...current, isActive: false } : current,
      );
      setIsDeactivateOpen(false);
      setActivateError(null);
      setStatusMessage({
        title: 'Customer deactivated',
        text: `${customer.firstName} ${customer.lastName}'s account has been deactivated.`,
      });
    } catch (requestError: unknown) {
      // Always replace the raw error with safe, human wording. A 403 can mean
      // the backend rejected the target (for example, it is an admin account).
      setDeactivateError(normalizeError(requestError));
      setIsDeactivateOpen(false);
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleActivate = async () => {
    if (isActivating || !customer) {
      return;
    }

    setIsActivating(true);
    setActivateError(null);

    try {
      // Staff and Customer accounts have separate admin activation routes. The
      // backend enforces the role match and returns the updated account.
      const updated =
        customer.role === 'Staff'
          ? await activateStaff(customer.id)
          : await activateCustomer(customer.id);

      setCustomer(updated);
      setIsActivateOpen(false);
      setDeactivateError(null);
      setStatusMessage({
        title: 'Account activated',
        text: `${customer.firstName} ${customer.lastName}'s account is active again and can sign in.`,
      });
    } catch (requestError: unknown) {
      setActivateError(normalizeError(requestError));
      setIsActivateOpen(false);
    } finally {
      setIsActivating(false);
    }
  };

  if (!hasValidCustomerId) {
    return (
      <div className="container page admin-customer-details-page">
        <PageHeader title="Customer details" />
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

  if (customer === null && error === null) {
    return (
      <div
        className="container page admin-customer-details-page"
        role="status"
        aria-busy="true"
        aria-label="Loading customer"
      >
        <PageHeader title="Customer details" />
        <div className="customers-loading">
          <Skeleton height="4rem" />
          <Skeleton height="8rem" />
        </div>
      </div>
    );
  }

  if (error || !customer) {
    const notFound = error?.status === 404;

    return (
      <div className="container page admin-customer-details-page">
        <PageHeader title="Customer details" />
        <Alert
          variant="danger"
          title={notFound ? 'Customer not found' : 'Could not load customer'}
        >
          <p>
            {notFound
              ? 'This customer does not exist.'
              : error
                ? getCustomerLoadErrorMessage(error)
                : 'We could not load this customer.'}
          </p>
          {error?.isRetryable ? (
            <div className="customers-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null);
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

  const fullName = `${customer.firstName} ${customer.lastName}`;
  const roleLabel = customer.role === 'Staff' ? 'Staff' : 'Customer';
  // UX rule only: the backend enforces the same restriction and returns 403.
  const canDeactivate = customer.isActive && customer.role !== 'Admin';
  const canActivate = !customer.isActive && customer.role !== 'Admin';

  return (
    <div className="container page admin-customer-details-page">
      <PageHeader
        title={fullName}
        description={`${roleLabel} #${customer.id}`}
        actions={
          <>
            <Badge variant={customer.isActive ? 'success' : 'neutral'}>
              {customer.isActive ? 'Active' : 'Inactive'}
            </Badge>
            <Link
              to={adminCustomerEditPath(customer.id)}
              className="btn btn--secondary btn--md"
            >
              Edit
            </Link>
            <Button onClick={() => setIsPasswordOpen(true)}>
              Set password
            </Button>
            {canActivate ? (
              <Button
                variant="primary"
                onClick={() => setIsActivateOpen(true)}
              >
                Activate
              </Button>
            ) : null}
            {canDeactivate ? (
              <Button
                variant="danger"
                onClick={() => setIsDeactivateOpen(true)}
              >
                Deactivate
              </Button>
            ) : null}
          </>
        }
      />

      {statusMessage ? (
        <Alert
          variant="success"
          title={statusMessage.title}
          onDismiss={() => setStatusMessage(null)}
        >
          <p>{statusMessage.text}</p>
        </Alert>
      ) : null}

      {deactivateError ? (
        <Alert
          variant="danger"
          title={getCustomerDeactivateErrorTitle(deactivateError)}
          onDismiss={() => setDeactivateError(null)}
        >
          <p>{getCustomerDeactivateErrorMessage(deactivateError)}</p>
        </Alert>
      ) : null}

      {activateError ? (
        <Alert
          variant="danger"
          title={getCustomerActivateErrorTitle(activateError)}
          onDismiss={() => setActivateError(null)}
        >
          <p>{getCustomerActivateErrorMessage(activateError)}</p>
        </Alert>
      ) : null}

      {passwordMessage ? (
        <Alert
          variant="success"
          title="Password updated"
          onDismiss={() => setPasswordMessage(null)}
        >
          <p>{passwordMessage}</p>
        </Alert>
      ) : null}

      <div className="customer-details-layout">
        <section className="customer-panel" aria-labelledby="customer-contact">
          <h2 className="customer-panel__title" id="customer-contact">
            Contact
          </h2>

          <dl className="customer-meta">
            <div className="customer-meta__row">
              <dt>Customer ID</dt>
              <dd>#{customer.id}</dd>
            </div>
            <div className="customer-meta__row">
              <dt>Email</dt>
              <dd>{customer.email}</dd>
            </div>
            <div className="customer-meta__row">
              <dt>Phone</dt>
              <dd>{customer.phone ?? 'Not provided'}</dd>
            </div>
            <div className="customer-meta__row">
              <dt>Status</dt>
              <dd>{customer.isActive ? 'Active' : 'Inactive'}</dd>
            </div>
            <div className="customer-meta__row">
              <dt>Created</dt>
              <dd>{formatDateTime(customer.createdAtUtc)}</dd>
            </div>
          </dl>
        </section>

        <section className="customer-panel" aria-labelledby="customer-addresses">
          <h2 className="customer-panel__title" id="customer-addresses">
            Addresses
          </h2>

          {customer.addresses.length === 0 ? (
            <p className="customer-panel__note">
              This customer has not saved any addresses.
            </p>
          ) : (
            <ul className="customer-address-list">
              {customer.addresses.map((address) => (
                <li key={address.id} className="customer-address">
                  <div className="customer-address__heading">
                    <strong>{address.label}</strong>
                    {address.isDefault ? (
                      <Badge variant="info">Default</Badge>
                    ) : null}
                  </div>
                  <span>{address.street}</span>
                  <span>
                    {address.city}, {address.state} {address.postalCode}
                  </span>
                  <span>{address.country}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="customer-actions">
        <Link to={paths.adminCustomers} className="btn btn--secondary btn--md">
          Back to customers
        </Link>
      </div>

      <ConfirmDialog
        open={isActivateOpen}
        title="Activate this account?"
        message={`${fullName}'s account will be able to sign in again. Their orders, addresses and history are unchanged.`}
        confirmLabel="Activate account"
        isConfirming={isActivating}
        onConfirm={handleActivate}
        onCancel={() => {
          if (!isActivating) {
            setIsActivateOpen(false);
          }
        }}
      />

      <ConfirmDialog
        open={isDeactivateOpen}
        title="Deactivate this customer?"
        message={`${fullName}'s account will no longer be able to sign in or place orders. The account record is kept; this does not permanently delete their data.`}
        confirmLabel="Deactivate customer"
        isConfirming={isDeactivating}
        onConfirm={handleDeactivate}
        onCancel={() => {
          if (!isDeactivating) {
            setIsDeactivateOpen(false);
          }
        }}
      />

      <SetPasswordDialog
        open={isPasswordOpen}
        customerId={customer.id}
        customerRole={customer.role === 'Staff' ? 'Staff' : 'Customer'}
        customerName={fullName}
        onClose={() => setIsPasswordOpen(false)}
        onSuccess={(message) => setPasswordMessage(message)}
      />
    </div>
  );
}
