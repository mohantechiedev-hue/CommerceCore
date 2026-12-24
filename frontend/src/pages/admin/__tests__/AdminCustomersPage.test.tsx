import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  getAdminCustomers: vi.fn(),
  getAdminStaff: vi.fn(),
  activateCustomer: vi.fn(),
  activateStaff: vi.fn(),
  deactivateCustomer: vi.fn(),
  deactivateStaff: vi.fn(),
}));

import {
  activateCustomer,
  deactivateCustomer,
  getAdminCustomers,
} from '../../../api/admin/adminApi';
import type {
  AdminCustomerListItemResponse,
  NormalizedApiError,
  PagedResponse,
} from '../../../api/types';
import { AdminCustomersPage } from '../AdminCustomersPage';

const getAdminCustomersMock = vi.mocked(getAdminCustomers);
const activateCustomerMock = vi.mocked(activateCustomer);
const deactivateCustomerMock = vi.mocked(deactivateCustomer);

function makeCustomer(
  overrides: Partial<AdminCustomerListItemResponse> = {},
): AdminCustomerListItemResponse {
  return {
    id: 7,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    phone: '+91 90000 00000',
    role: 'Customer',
    isActive: true,
    createdAtUtc: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

function makePage(
  overrides: Partial<PagedResponse<AdminCustomerListItemResponse>> = {},
): PagedResponse<AdminCustomerListItemResponse> {
  return {
    items: [makeCustomer()],
    page: 1,
    pageSize: 20,
    totalCount: 1,
    totalPages: 1,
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

function renderCustomers() {
  return render(
    <MemoryRouter initialEntries={['/admin/customers']}>
      <Routes>
        <Route path="/admin/customers" element={<AdminCustomersPage />} />
        <Route
          path="/admin/customers/new"
          element={<div>New customer page</div>}
        />
        <Route
          path="/admin/customers/:customerId"
          element={<div>Customer details page</div>}
        />
        <Route
          path="/admin/customers/:customerId/edit"
          element={<div>Customer edit page</div>}
        />
        <Route path="/admin" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getAdminCustomersMock.mockReset();
  getAdminCustomersMock.mockResolvedValue(makePage());
  activateCustomerMock.mockReset();
  deactivateCustomerMock.mockReset();
});

describe('AdminCustomersPage', () => {
  it('shows a loading state', () => {
    getAdminCustomersMock.mockReturnValue(
      new Promise<PagedResponse<AdminCustomerListItemResponse>>(() => {}),
    );

    renderCustomers();

    expect(screen.getByLabelText('Loading customers')).toBeInTheDocument();
  });

  it('renders customer id, name, email, phone, role and active status', async () => {
    renderCustomers();

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('Customer #7 · ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('Phone +91 90000 00000')).toBeInTheDocument();
    expect(screen.getByText('Customer', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText('Active', { selector: '.badge' })).toHaveClass(
      'badge--success',
    );
  });

  it('shows an inactive customer and a missing phone gracefully', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({
        items: [
          makeCustomer({
            firstName: 'Grace',
            lastName: 'Hopper',
            phone: null,
            isActive: false,
          }),
        ],
      }),
    );

    renderCustomers();

    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.getByText('No phone number')).toBeInTheDocument();
    expect(screen.getByText('Inactive', { selector: '.badge' })).toHaveClass(
      'badge--neutral',
    );
  });

  it('links each customer to view and edit pages', async () => {
    renderCustomers();

    await screen.findByText('Ada Lovelace');

    const viewLink = screen.getByRole('link', { name: 'View' });
    const editLink = screen.getByRole('link', { name: 'Edit' });

    expect(viewLink).toHaveAttribute('href', '/admin/customers/7');
    expect(editLink).toHaveAttribute('href', '/admin/customers/7/edit');

    fireEvent.click(viewLink);
    expect(await screen.findByText('Customer details page')).toBeInTheDocument();
  });

  it('debounces search and sends only the final term', async () => {
    renderCustomers();

    await screen.findByText('Ada Lovelace');
    expect(getAdminCustomersMock).toHaveBeenCalledTimes(1);

    const search = screen.getByLabelText('Search');

    fireEvent.change(search, { target: { value: 'a' } });
    fireEvent.change(search, { target: { value: 'ad' } });
    fireEvent.change(search, { target: { value: 'ada' } });

    // Nothing is sent while the user is still typing.
    expect(getAdminCustomersMock).toHaveBeenCalledTimes(1);

    await waitFor(
      () =>
        expect(getAdminCustomersMock).toHaveBeenLastCalledWith({
          page: 1,
          pageSize: 20,
          search: 'ada',
          isActive: undefined,
        }),
      { timeout: 2000 },
    );

    expect(getAdminCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('filters by active status and resets to page 1', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({ totalCount: 45, totalPages: 3 }),
    );

    renderCustomers();
    await screen.findByText('Ada Lovelace');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() =>
      expect(getAdminCustomersMock).toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 20,
        search: undefined,
        isActive: undefined,
      }),
    );

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'inactive' },
    });

    await waitFor(() =>
      expect(getAdminCustomersMock).toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
        search: undefined,
        isActive: false,
      }),
    );
  });

  it('pages forward and back', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({ totalCount: 45, totalPages: 3 }),
    );

    renderCustomers();
    await screen.findByText('Ada Lovelace');

    fireEvent.click(screen.getByRole('button', { name: /Next/ }));

    await waitFor(() =>
      expect(getAdminCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /Previous/ }));

    await waitFor(() =>
      expect(getAdminCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 }),
      ),
    );
  });

  it('shows an error and retries', async () => {
    getAdminCustomersMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makePage());

    renderCustomers();

    expect(
      await screen.findByText('Could not load customers'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Something went wrong on our side. Please try again.',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(getAdminCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state when there are no customers at all', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({ items: [], totalCount: 0, totalPages: 0 }),
    );

    renderCustomers();

    expect(await screen.findByText('No customers yet')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Customer accounts will appear here once they are created.',
      ),
    ).toBeInTheDocument();
  });

  it('deactivates an active customer after confirmation and refreshes the list', async () => {
    deactivateCustomerMock.mockResolvedValue(undefined);
    const { container } = renderCustomers();
    await screen.findByText('Ada Lovelace');

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();
    expect(
      within(dialog as HTMLElement).getByRole('heading', {
        name: 'Deactivate this customer?',
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Deactivate account',
      }),
    );

    await waitFor(() =>
      expect(deactivateCustomerMock).toHaveBeenCalledWith(7),
    );
    expect(
      await screen.findByText('Account deactivated'),
    ).toBeInTheDocument();
    expect(getAdminCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('activates an inactive customer after confirmation and refreshes the list', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({ items: [makeCustomer({ isActive: false })] }),
    );
    activateCustomerMock.mockResolvedValue({
      ...makeCustomer({ isActive: true }),
      addresses: [],
    });
    const { container } = renderCustomers();
    await screen.findByText('Ada Lovelace');

    expect(
      screen.getByText('Inactive', { selector: '.badge' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Activate' }));
    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();
    expect(
      within(dialog as HTMLElement).getByRole('heading', {
        name: 'Activate this customer?',
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Activate account',
      }),
    );

    await waitFor(() => expect(activateCustomerMock).toHaveBeenCalledWith(7));
    expect(await screen.findByText('Account activated')).toBeInTheDocument();
    expect(getAdminCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('shows a safe error when account activation conflicts', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({ items: [makeCustomer({ isActive: false })] }),
    );
    activateCustomerMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: 'Another active account already uses this email.',
        isRetryable: false,
      }),
    );
    const { container } = renderCustomers();
    await screen.findByText('Ada Lovelace');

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
    expect(
      screen.getByText('Another active account already uses this email.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Inactive', { selector: '.badge' }),
    ).toBeInTheDocument();
  });

  it('shows a different empty state when filters return nothing', async () => {
    getAdminCustomersMock.mockResolvedValue(
      makePage({ items: [], totalCount: 0, totalPages: 0 }),
    );

    renderCustomers();
    await screen.findByText('No customers yet');

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: 'nobody' },
    });

    expect(
      await screen.findByText('No matching customers', undefined, {
        timeout: 2000,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Try a different name or email, or change the status filter.',
      ),
    ).toBeInTheDocument();
  });
});
