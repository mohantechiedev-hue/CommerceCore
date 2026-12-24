import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  getAdminCustomer: vi.fn(),
  setCustomerPassword: vi.fn(),
  deactivateCustomer: vi.fn(),
  deactivateStaff: vi.fn(),
  activateCustomer: vi.fn(),
  activateStaff: vi.fn(),
}));

import {
  activateCustomer,
  deactivateCustomer,
  getAdminCustomer,
  setCustomerPassword,
} from '../../../api/admin/adminApi';
import type {
  CustomerResponse,
  NormalizedApiError,
} from '../../../api/types';
import { formatDateTime } from '../../../utils/format';
import { AdminCustomerDetailsPage } from '../AdminCustomerDetailsPage';

const getAdminCustomerMock = vi.mocked(getAdminCustomer);
const setCustomerPasswordMock = vi.mocked(setCustomerPassword);
const deactivateCustomerMock = vi.mocked(deactivateCustomer);
const activateCustomerMock = vi.mocked(activateCustomer);

function makeCustomer(
  overrides: Partial<CustomerResponse> = {},
): CustomerResponse {
  return {
    id: 7,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    phone: '+91 90000 00000',
    role: 'Customer',
    isActive: true,
    createdAtUtc: '2026-12-01T10:00:00Z',
    addresses: [
      {
        id: 3,
        label: 'Home',
        street: '1 Test Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'India',
        isDefault: true,
      },
    ],
    ...overrides,
  };
}

function makeError(
  overrides: Partial<NormalizedApiError> = {},
): NormalizedApiError {
  return {
    kind: 'server',
    status: 500,
    detail: 'An unexpected error occurred.',
    isRetryable: true,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderDetails(customerId = '7') {
  return render(
    <MemoryRouter initialEntries={[`/admin/customers/${customerId}`]}>
      <Routes>
        <Route
          path="/admin/customers/:customerId"
          element={<AdminCustomerDetailsPage />}
        />
        <Route
          path="/admin/customers/:customerId/edit"
          element={<div>Customer edit page</div>}
        />
        <Route path="/admin/customers" element={<div>Customer list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function getOpenDialog(container: HTMLElement): HTMLElement {
  // More than one <dialog> is mounted at once (each modal is always rendered
  // and only some are open), so pick the one that is actually showing.
  const dialog = container.querySelector('dialog[open]');
  if (!dialog) {
    throw new Error('Expected a dialog to be open');
  }
  return dialog as HTMLElement;
}

function openPasswordDialog(container: HTMLElement) {
  fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
  return getOpenDialog(container);
}

function openDeactivateDialog(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));

  const heading = screen.getByRole('heading', {
    name: 'Deactivate this customer?',
  });
  const dialog = heading.closest('dialog');

  if (!dialog) {
    throw new Error('Expected the deactivate dialog to be rendered');
  }

  return dialog as HTMLElement;
}

beforeEach(() => {
  getAdminCustomerMock.mockReset();
  getAdminCustomerMock.mockResolvedValue(makeCustomer());
  setCustomerPasswordMock.mockReset();
  deactivateCustomerMock.mockReset();
  activateCustomerMock.mockReset();
});

describe('AdminCustomerDetailsPage', () => {
  it('shows a loading state', () => {
    getAdminCustomerMock.mockReturnValue(
      new Promise<CustomerResponse>(() => {}),
    );

    renderDetails();

    expect(screen.getByLabelText('Loading customer')).toBeInTheDocument();
  });

  it('renders the customer details and addresses', async () => {
    const customer = makeCustomer();
    renderDetails();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Customer #${customer.id}`),
    ).toBeInTheDocument();
    expect(screen.getByText(customer.email)).toBeInTheDocument();
    expect(screen.getByText(customer.phone!)).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: '.badge' })).toHaveClass(
      'badge--success',
    );

    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('1 Test Street')).toBeInTheDocument();
    expect(
      screen.getByText('Bengaluru, Karnataka 560001'),
    ).toBeInTheDocument();
    expect(screen.getByText('India')).toBeInTheDocument();
    expect(
      screen.getByText('Default', { selector: '.badge' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatDateTime(customer.createdAtUtc)),
    ).toBeInTheDocument();

    expect(getAdminCustomerMock).toHaveBeenCalledWith(7);
  });

  it('shows fallbacks for a missing phone number and no addresses', async () => {
    getAdminCustomerMock.mockResolvedValue(
      makeCustomer({ phone: null, addresses: [] }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    expect(screen.getByText('Not provided')).toBeInTheDocument();
    expect(
      screen.getByText('This customer has not saved any addresses.'),
    ).toBeInTheDocument();
  });

  it('links to the edit page', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const editLink = screen.getByRole('link', { name: 'Edit' });
    expect(editLink).toHaveAttribute('href', '/admin/customers/7/edit');

    fireEvent.click(editLink);

    expect(await screen.findByText('Customer edit page')).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    getAdminCustomerMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeCustomer());

    renderDetails();

    expect(
      await screen.findByText('Could not load customer'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Something went wrong on our side. Please try again.',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' }),
    ).toBeInTheDocument();
    expect(getAdminCustomerMock).toHaveBeenCalledTimes(2);
  });

  it('shows a not-found message for a 404', async () => {
    getAdminCustomerMock.mockRejectedValue(
      makeError({
        kind: 'unknown',
        status: 404,
        detail: 'Customer not found.',
        isRetryable: false,
      }),
    );

    renderDetails();

    expect(await screen.findByText('Customer not found')).toBeInTheDocument();
    expect(
      screen.getByText('This customer does not exist.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('navigates back to the customer list', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const backLink = screen.getByRole('link', { name: 'Back to customers' });
    expect(backLink).toHaveAttribute('href', '/admin/customers');

    fireEvent.click(backLink);

    expect(await screen.findByText('Customer list')).toBeInTheDocument();
  });

  // ========== Set password dialog ==========

  it('validates that both password fields are filled', async () => {
    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Set new password' }),
    );

    expect(
      within(dialog).getByText('New password is required.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Confirm the new password.'),
    ).toBeInTheDocument();
    expect(setCustomerPasswordMock).not.toHaveBeenCalled();
  });

  it('enforces the 12-character minimum', async () => {
    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);

    fireEvent.change(within(dialog).getByLabelText(/new password/i), {
      target: { value: 'short' },
    });
    fireEvent.change(within(dialog).getByLabelText(/confirm password/i), {
      target: { value: 'short' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Set new password' }),
    );

    expect(
      within(dialog).getByText('Password must be at least 12 characters.'),
    ).toBeInTheDocument();
    expect(setCustomerPasswordMock).not.toHaveBeenCalled();
  });

  it('rejects a confirmation that does not match', async () => {
    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);

    fireEvent.change(within(dialog).getByLabelText(/new password/i), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.change(within(dialog).getByLabelText(/confirm password/i), {
      target: { value: 'correct horse batteries' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Set new password' }),
    );

    expect(
      within(dialog).getByText('Passwords do not match.'),
    ).toBeInTheDocument();
    expect(setCustomerPasswordMock).not.toHaveBeenCalled();
  });

  it('submits a valid password, clears the inputs and shows success', async () => {
    setCustomerPasswordMock.mockResolvedValue(undefined);

    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);

    fireEvent.change(within(dialog).getByLabelText(/new password/i), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.change(within(dialog).getByLabelText(/confirm password/i), {
      target: { value: 'correct horse battery' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Set new password' }),
    );

    expect(
      await screen.findByText('Password updated for Ada Lovelace.'),
    ).toBeInTheDocument();

    expect(setCustomerPasswordMock).toHaveBeenCalledTimes(1);
    expect(setCustomerPasswordMock).toHaveBeenCalledWith(
      7,
      'correct horse battery',
    );

    // The dialog closes and no secret stays in the inputs.
    // Wait for the dialog to actually close (the useEffect in Modal runs after render).
    await waitFor(() => {
      const closedDialog = container.querySelector('dialog[open]');
      expect(closedDialog).toBeNull();
    });
    expect(
      (document.getElementById('new-password') as HTMLInputElement).value,
    ).toBe('');
    expect(
      (document.getElementById('confirm-password') as HTMLInputElement).value,
    ).toBe('');
  });

  it('toggles new and confirm passwords independently in the dialog', async () => {
    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);
    const newPassword = dialog.querySelector(
      '#new-password',
    ) as HTMLInputElement;
    const confirmPassword = dialog.querySelector(
      '#confirm-password',
    ) as HTMLInputElement;

    fireEvent.change(newPassword, {
      target: { value: 'correct horse battery' },
    });
    fireEvent.change(confirmPassword, {
      target: { value: 'correct horse battery' },
    });

    const toggles = within(dialog).getAllByRole('button', {
      name: 'Show password',
    });
    expect(toggles).toHaveLength(2);

    fireEvent.click(toggles[1]);
    expect(newPassword).toHaveAttribute('type', 'password');
    expect(confirmPassword).toHaveAttribute('type', 'text');
    expect(confirmPassword.value).toBe('correct horse battery');

    fireEvent.click(toggles[0]);
    expect(newPassword).toHaveAttribute('type', 'text');
    expect(confirmPassword).toHaveAttribute('type', 'text');
    expect(newPassword.value).toBe('correct horse battery');
  });

  it('prevents a duplicate password submission', async () => {
    const pending = deferred<void>();
    setCustomerPasswordMock.mockReturnValue(pending.promise);

    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);

    fireEvent.change(within(dialog).getByLabelText(/new password/i), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.change(within(dialog).getByLabelText(/confirm password/i), {
      target: { value: 'correct horse battery' },
    });

    const submit = within(dialog).getByRole('button', {
      name: 'Set new password',
    });

    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(setCustomerPasswordMock).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();

    pending.resolve();

    expect(
      await screen.findByText('Password updated for Ada Lovelace.'),
    ).toBeInTheDocument();
    expect(setCustomerPasswordMock).toHaveBeenCalledTimes(1);
  });

  it('shows a safe backend message when the password is rejected', async () => {
    setCustomerPasswordMock.mockRejectedValue(
      makeError({
        kind: 'validation',
        status: 400,
        detail: 'The password does not meet the requirements.',
        isRetryable: false,
      }),
    );

    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openPasswordDialog(container);

    fireEvent.change(within(dialog).getByLabelText(/new password/i), {
      target: { value: 'correct horse battery' },
    });
    fireEvent.change(within(dialog).getByLabelText(/confirm password/i), {
      target: { value: 'correct horse battery' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Set new password' }),
    );

    expect(
      await within(dialog).findByText('Password not accepted'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'The password does not meet the requirements.',
      ),
    ).toBeInTheDocument();
    expect(dialog).toHaveAttribute('open');
  });

  it('does not offer a deactivate action when loading fails', async () => {
    getAdminCustomerMock.mockRejectedValue(makeError());

    renderDetails();

    await screen.findByText('Could not load customer');

    expect(
      screen.queryByRole('button', { name: /deactivate/i }),
    ).not.toBeInTheDocument();
  });

  // ========== Deactivate customer ==========

  it('shows the deactivate action for an active customer', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    expect(
      screen.getByRole('button', { name: 'Deactivate' }),
    ).toBeInTheDocument();
  });

  it('hides the deactivate action for an inactive customer', async () => {
    getAdminCustomerMock.mockResolvedValue(
      makeCustomer({ isActive: false }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    expect(screen.getByText('Inactive', { selector: '.badge' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Deactivate' }),
    ).not.toBeInTheDocument();
  });

  it('hides the deactivate action for an admin account', async () => {
    getAdminCustomerMock.mockResolvedValue(
      makeCustomer({ role: 'Admin' }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    expect(
      screen.queryByRole('button', { name: 'Deactivate' }),
    ).not.toBeInTheDocument();
  });

  it('requires confirmation before calling the API', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    expect(dialog).toHaveAttribute('open');
    expect(
      within(dialog).getByText(/will no longer be able to sign in/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/does not permanently delete/i),
    ).toBeInTheDocument();
    expect(deactivateCustomerMock).not.toHaveBeenCalled();
  });

  it('does not call the API when the dialog is cancelled', async () => {
    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );

    expect(deactivateCustomerMock).not.toHaveBeenCalled();
    expect(dialog).not.toHaveAttribute('open');
  });

  it('deactivates the customer and updates the page', async () => {
    deactivateCustomerMock.mockResolvedValue(undefined);

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Deactivate customer' }),
    );

    expect(
      await screen.findByText(/account has been deactivated/i),
    ).toBeInTheDocument();

    expect(deactivateCustomerMock).toHaveBeenCalledTimes(1);
    expect(deactivateCustomerMock).toHaveBeenCalledWith(7);
    expect(dialog).not.toHaveAttribute('open');

    expect(screen.getByText('Inactive', { selector: '.badge' })).toHaveClass(
      'badge--neutral',
    );
    expect(
      screen.queryByRole('button', { name: 'Deactivate' }),
    ).not.toBeInTheDocument();
  });

  it('prevents a duplicate deactivation submission', async () => {
    const pending = deferred<void>();
    deactivateCustomerMock.mockReturnValue(pending.promise);

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();
    const confirm = within(dialog).getByRole('button', {
      name: 'Deactivate customer',
    });

    fireEvent.click(confirm);
    fireEvent.click(confirm);

    expect(deactivateCustomerMock).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();

    pending.resolve();

    expect(
      await screen.findByText(/account has been deactivated/i),
    ).toBeInTheDocument();
    expect(deactivateCustomerMock).toHaveBeenCalledTimes(1);
  });

  it('handles a 403 safely and keeps the customer active', async () => {
    deactivateCustomerMock.mockRejectedValue(
      makeError({
        kind: 'forbidden',
        status: 403,
        detail: 'Customer cannot be deactivated.',
        isRetryable: false,
      }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Deactivate customer' }),
    );

    expect(await screen.findByText('Not allowed')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Administrators cannot deactivate themselves or another administrator/i,
      ),
    ).toBeInTheDocument();

    expect(dialog).not.toHaveAttribute('open');
    expect(screen.getByText('Active', { selector: '.badge' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Deactivate' }),
    ).toBeInTheDocument();
  });

  it('handles a 404 safely', async () => {
    deactivateCustomerMock.mockRejectedValue(
      makeError({
        kind: 'unknown',
        status: 404,
        detail: 'Customer not found.',
        isRetryable: false,
      }),
    );

    const { container } = renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Deactivate customer' }),
    );

    expect(await screen.findByText('Customer not found')).toBeInTheDocument();
    expect(
      screen.getByText(
        'This customer no longer exists or has already been deactivated.',
      ),
    ).toBeInTheDocument();
    // Wait for the dialog to close after the error is handled.
    await waitFor(() => {
      const closedDialog = container.querySelector('dialog[open]');
      expect(closedDialog).toBeNull();
    });
  });

  it('handles a network failure safely', async () => {
    deactivateCustomerMock.mockRejectedValue(
      makeError({
        kind: 'network',
        status: undefined,
        detail: 'Network Error',
        isRetryable: true,
      }),
    );

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Deactivate customer' }),
    );

    expect(
      await screen.findByText('Could not deactivate customer'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'We could not reach the server. Check your connection and try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: '.badge' })).toBeInTheDocument();
  });

  it('handles a server failure safely', async () => {
    deactivateCustomerMock.mockRejectedValue(makeError());

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    const dialog = openDeactivateDialog();

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Deactivate customer' }),
    );

    expect(
      await screen.findByText('Could not deactivate customer'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Something went wrong on our side. Please try again.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: '.badge' })).toBeInTheDocument();
  });

  // ========== Activate customer ==========

  it('shows an Activate action for an inactive customer', async () => {
    getAdminCustomerMock.mockResolvedValue(makeCustomer({ isActive: false }));

    renderDetails();

    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    expect(screen.getByRole('button', { name: 'Activate' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Deactivate' }),
    ).not.toBeInTheDocument();
  });

  it('activates an inactive customer after confirmation', async () => {
    getAdminCustomerMock.mockResolvedValue(makeCustomer({ isActive: false }));
    activateCustomerMock.mockResolvedValue(makeCustomer({ isActive: true }));

    const { container } = renderDetails();
    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));

    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();
    expect(
      within(dialog as HTMLElement).getByRole('heading', {
        name: 'Activate this account?',
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Activate account',
      }),
    );

    await waitFor(() => expect(activateCustomerMock).toHaveBeenCalledWith(7));
    expect(await screen.findByText('Account activated')).toBeInTheDocument();
    expect(
      await screen.findByText(/account is active again and can sign in/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: '.badge' })).toHaveClass(
      'badge--success',
    );
  });

  it('shows a safe conflict message when activation is rejected', async () => {
    getAdminCustomerMock.mockResolvedValue(makeCustomer({ isActive: false }));
    activateCustomerMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: 'Another active account already uses this email.',
        isRetryable: false,
      }),
    );

    const { container } = renderDetails();
    await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' });

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
    const dialog = container.querySelector('dialog[open]');
    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Activate account',
      }),
    );

    expect(
      await screen.findByText('Email already in use'),
    ).toBeInTheDocument();
    expect(screen.getByText('Inactive', { selector: '.badge' })).toBeInTheDocument();
  });
});
