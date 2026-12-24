import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  activateCustomer,
  activateStaff,
  deactivateCustomer,
  deactivateStaff,
  getAdminCustomers,
  getAdminStaff,
} from '../../api/admin/adminApi';
import type {
  AdminCustomerListItemResponse,
  NormalizedApiError,
} from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Pagination } from '../../components/ui/Pagination/Pagination';
import { Select } from '../../components/ui/Select/Select';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  adminCustomerDetailsPath,
  adminCustomerEditPath,
  paths,
} from '../../routes/paths';
import {
  getCustomerActivateErrorMessage,
  getCustomerActivateErrorTitle,
  getCustomerDeactivateErrorMessage,
  getCustomerDeactivateErrorTitle,
  getCustomerLoadErrorMessage,
} from '../../utils/customerError';
import './customers.css';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

type ActiveFilter = 'all' | 'active' | 'inactive';
type AccountTab = 'customers' | 'staff';

/**
 * Admin customer list with debounced search, active/inactive filter and
 * pagination. Uses GET /api/v1/admin/customers, which searches email, first
 * name and last name, and returns only Customer-role accounts.
 */
export function AdminCustomersPage() {
  useDocumentTitle('Admin customers');

  const [customers, setCustomers] = useState<
    AdminCustomerListItemResponse[] | null
  >(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [actionError, setActionError] = useState<{
    kind: 'activate' | 'deactivate';
    error: NormalizedApiError;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [accountToDeactivate, setAccountToDeactivate] =
    useState<AdminCustomerListItemResponse | null>(null);
  const [accountToActivate, setAccountToActivate] =
    useState<AdminCustomerListItemResponse | null>(null);
  const [isAccountActionRunning, setIsAccountActionRunning] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // The text field updates on every keystroke; the API only sees the value
  // after the user pauses, which avoids a request per character.
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [accountTab, setAccountTab] = useState<AccountTab>('customers');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;

    const loadAccounts = accountTab === 'staff' ? getAdminStaff : getAdminCustomers;

    loadAccounts({
      page,
      pageSize: PAGE_SIZE,
      search: search === '' ? undefined : search,
      isActive:
        activeFilter === 'all' ? undefined : activeFilter === 'active',
    })
      .then((data) => {
        if (active) {
          setCustomers([...data.items]);
          setTotalPages(data.totalPages);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      })
      .finally(() => {
        if (active) {
          setIsRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [page, search, activeFilter, accountTab, reloadKey]);

  const changeFilter = (value: ActiveFilter) => {
    setActiveFilter(value);
    setPage(1);
  };

  const goToPage = (nextPage: number) => {
    setIsRefreshing(true);
    setPage(nextPage);
  };

  const retry = () => {
    setError(null);
    setIsRefreshing(true);
    // Bump a key so the effect re-runs even when nothing else changed.
    setReloadKey((current) => current + 1);
  };

  const performAccountAction = async (mode: 'activate' | 'deactivate') => {
    const account =
      mode === 'activate' ? accountToActivate : accountToDeactivate;

    if (!account || isAccountActionRunning) {
      return;
    }

    setIsAccountActionRunning(true);
    setActionError(null);
    setStatusMessage(null);

    try {
      if (mode === 'activate') {
        if (account.role === 'Staff') {
          await activateStaff(account.id);
        } else {
          await activateCustomer(account.id);
        }
        setStatusMessage({
          title: 'Account activated',
          text: `${account.firstName} ${account.lastName}'s account is active again and can sign in.`,
        });
        setAccountToActivate(null);
      } else {
        if (account.role === 'Staff') {
          await deactivateStaff(account.id);
        } else {
          await deactivateCustomer(account.id);
        }
        setStatusMessage({
          title: 'Account deactivated',
          text: `${account.firstName} ${account.lastName}'s account has been deactivated.`,
        });
        setAccountToDeactivate(null);
      }
      // Refresh the list from the server so status badges and filters agree
      // with what is stored.
      setReloadKey((current) => current + 1);
    } catch (requestError: unknown) {
      setActionError({ kind: mode, error: normalizeError(requestError) });
      setAccountToActivate(null);
      setAccountToDeactivate(null);
    } finally {
      setIsAccountActionRunning(false);
    }
  };

  const hasFilters = search !== '' || activeFilter !== 'all';
  const accountNoun = accountTab === 'staff' ? 'staff member' : 'customer';
  const actionTarget =
    accountToActivate !== null ? accountToActivate : accountToDeactivate;
  const actionMode = accountToActivate !== null ? 'activate' : 'deactivate';

  return (
    <div className="container page admin-customers-page">
      <PageHeader
        title={accountTab === 'staff' ? 'Staff accounts' : 'Customers'}
        description="Look up accounts, edit their details and set passwords."
        actions={
          <Link to={paths.adminCustomerNew} className="btn btn--primary btn--md">
            {accountTab === 'staff' ? 'New staff member' : 'New customer'}
          </Link>
        }
      />

      <div className="customers-tabs" role="tablist" aria-label="Account type">
        <Button
          variant={accountTab === 'customers' ? 'primary' : 'secondary'}
          onClick={() => { setAccountTab('customers'); setPage(1); }}
        >
          Customers
        </Button>
        <Button
          variant={accountTab === 'staff' ? 'primary' : 'secondary'}
          onClick={() => { setAccountTab('staff'); setPage(1); }}
        >
          Staff
        </Button>
      </div>

      <div className="customers-toolbar">
        <div className="customers-toolbar__search">
          <label className="field__label" htmlFor="customer-search">
            Search
          </label>
          <Input
            id="customer-search"
            type="search"
            placeholder="Name or email"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>

        <div className="customers-toolbar__filter">
          <label className="field__label" htmlFor="customer-status-filter">
            Status
          </label>
          <Select
            id="customer-status-filter"
            value={activeFilter}
            onChange={(event) =>
              changeFilter(event.target.value as ActiveFilter)
            }
          >
            <option value="all">All customers</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </Select>
        </div>
      </div>

      {statusMessage ? (
        <Alert
          variant="success"
          title={statusMessage.title}
          onDismiss={() => setStatusMessage(null)}
        >
          <p>{statusMessage.text}</p>
        </Alert>
      ) : null}

      {actionError?.kind === 'activate' ? (
        <Alert
          variant="danger"
          title={getCustomerActivateErrorTitle(actionError.error)}
          onDismiss={() => setActionError(null)}
        >
          <p>{getCustomerActivateErrorMessage(actionError.error)}</p>
        </Alert>
      ) : null}

      {actionError?.kind === 'deactivate' ? (
        <Alert
          variant="danger"
          title={getCustomerDeactivateErrorTitle(actionError.error)}
          onDismiss={() => setActionError(null)}
        >
          <p>{getCustomerDeactivateErrorMessage(actionError.error)}</p>
        </Alert>
      ) : null}

      {customers === null && error === null ? (
        <div
          className="customers-loading"
          role="status"
          aria-busy="true"
          aria-label="Loading customers"
        >
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
        </div>
      ) : error ? (
        <Alert variant="danger" title="Could not load customers">
          <p>{getCustomerLoadErrorMessage(error)}</p>
          {error.isRetryable ? (
            <div className="customers-error-actions">
              <Button variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : !customers || customers.length === 0 ? (
        <EmptyState
          icon={<Users size={22} />}
          title={hasFilters ? 'No matching customers' : 'No customers yet'}
          description={
            hasFilters
              ? 'Try a different name or email, or change the status filter.'
              : 'Customer accounts will appear here once they are created.'
          }
          action={
            <Link to={paths.admin} className="btn btn--secondary btn--md">
              Back to dashboard
            </Link>
          }
        />
      ) : (
        <>
          <ul className="customer-list">
            {customers.map((customer) => (
              <li className="customer-card" key={customer.id}>
                <div className="customer-card__main">
                  <div className="customer-card__heading">
                    <Link
                      to={adminCustomerDetailsPath(customer.id)}
                      className="customer-card__name"
                    >
                      {customer.firstName} {customer.lastName}
                    </Link>
                    <Badge variant="info">{customer.role}</Badge>
                    <Badge variant={customer.isActive ? 'success' : 'neutral'}>
                      {customer.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>

                  <p className="customer-card__meta">
                    {accountTab === 'staff' ? 'Staff' : 'Customer'} #{customer.id} · {customer.email}
                  </p>
                  <p className="customer-card__meta">
                    {customer.phone
                      ? `Phone ${customer.phone}`
                      : 'No phone number'}
                  </p>
                </div>

                <div className="customer-card__side">
                  <Link
                    to={adminCustomerDetailsPath(customer.id)}
                    className="btn btn--secondary btn--sm"
                  >
                    View
                  </Link>
                  <Link
                    to={adminCustomerEditPath(customer.id)}
                    className="btn btn--ghost btn--sm"
                  >
                    Edit
                  </Link>
                  {customer.isActive ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setAccountToDeactivate(customer)}
                    >
                      Deactivate
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setAccountToActivate(customer)}
                    >
                      Activate
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {totalPages > 1 ? (
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={goToPage}
              disabled={isRefreshing}
            />
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={actionTarget !== null}
        title={
          actionTarget && actionMode === 'activate'
            ? `Activate this ${accountNoun}?`
            : `Deactivate this ${accountNoun}?`
        }
        message={
          actionTarget
            ? actionMode === 'activate'
              ? `${actionTarget.firstName} ${actionTarget.lastName}'s account will be able to sign in again. Their orders and history are kept.`
              : `${actionTarget.firstName} ${actionTarget.lastName}'s account will no longer be able to sign in. The record and any order history are kept and the account can be activated again.`
            : ''
        }
        confirmLabel={
          actionMode === 'activate' ? 'Activate account' : 'Deactivate account'
        }
        isConfirming={isAccountActionRunning}
        onConfirm={() => performAccountAction(actionMode)}
        onCancel={() => {
          if (!isAccountActionRunning) {
            setAccountToActivate(null);
            setAccountToDeactivate(null);
          }
        }}
      />
    </div>
  );
}
