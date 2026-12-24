import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  createCustomer: vi.fn(),
  getAdminCustomer: vi.fn(),
  updateCustomer: vi.fn(),
}));

import {
  createCustomer,
  getAdminCustomer,
  updateCustomer,
} from '../../../api/admin/adminApi';
import type {
  CustomerResponse,
  NormalizedApiError,
} from '../../../api/types';
import { AdminCustomerFormPage } from '../AdminCustomerFormPage';

const createCustomerMock = vi.mocked(createCustomer);
const getAdminCustomerMock = vi.mocked(getAdminCustomer);
const updateCustomerMock = vi.mocked(updateCustomer);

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
    addresses: [],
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

function renderNew() {
  return render(
    <MemoryRouter initialEntries={['/admin/customers/new']}>
      <Routes>
        <Route
          path="/admin/customers/new"
          element={<AdminCustomerFormPage />}
        />
        <Route
          path="/admin/customers/:customerId/edit"
          element={<AdminCustomerFormPage />}
        />
        <Route
          path="/admin/customers/:customerId"
          element={<div>Customer details page</div>}
        />
        <Route path="/admin/customers" element={<div>Customer list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderEdit(customerId = '7') {
  return render(
    <MemoryRouter initialEntries={[`/admin/customers/${customerId}/edit`]}>
      <Routes>
        <Route
          path="/admin/customers/new"
          element={<AdminCustomerFormPage />}
        />
        <Route
          path="/admin/customers/:customerId/edit"
          element={<AdminCustomerFormPage />}
        />
        <Route
          path="/admin/customers/:customerId"
          element={<div>Customer details page</div>}
        />
        <Route path="/admin/customers" element={<div>Customer list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fillRequiredFields() {
  fireEvent.change(screen.getByLabelText(/first name/i), {
    target: { value: 'Ada' },
  });
  fireEvent.change(screen.getByLabelText(/last name/i), {
    target: { value: 'Lovelace' },
  });
  fireEvent.change(screen.getByLabelText(/email/i), {
    target: { value: 'ada@example.com' },
  });
}

beforeEach(() => {
  createCustomerMock.mockReset();
  getAdminCustomerMock.mockReset();
  updateCustomerMock.mockReset();
  getAdminCustomerMock.mockResolvedValue(makeCustomer());
});

describe('AdminCustomerFormPage — create', () => {
  it('validates required fields before calling the API', () => {
    renderNew();

    fireEvent.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(screen.getByText('First name is required.')).toBeInTheDocument();
    expect(screen.getByText('Last name is required.')).toBeInTheDocument();
    expect(screen.getByText('Email is required.')).toBeInTheDocument();
    expect(createCustomerMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid email address', () => {
    renderNew();

    fireEvent.change(screen.getByLabelText(/first name/i), {
      target: { value: 'Ada' },
    });
    fireEvent.change(screen.getByLabelText(/last name/i), {
      target: { value: 'Lovelace' },
    });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'not-an-email' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(
      screen.getByText('Enter a valid email address.'),
    ).toBeInTheDocument();
    expect(createCustomerMock).not.toHaveBeenCalled();
  });

  it('creates a customer with trimmed values and shows a success message', async () => {
    createCustomerMock.mockResolvedValue(
      makeCustomer({ id: 9, email: 'ada@example.com' }),
    );

    renderNew();
    fillRequiredFields();

    fireEvent.change(screen.getByLabelText(/first name/i), {
      target: { value: '  Ada  ' },
    });
    fireEvent.change(screen.getByLabelText(/phone/i), {
      target: { value: '   ' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByText('Customer #9 created.')).toBeInTheDocument();

    expect(createCustomerMock).toHaveBeenCalledTimes(1);
    expect(createCustomerMock).toHaveBeenCalledWith({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      phone: null,
    });

    expect(screen.getByRole('link', { name: 'View customer' })).toHaveAttribute(
      'href',
      '/admin/customers/9',
    );
  });

  it('shows the duplicate-email conflict from the backend', async () => {
    createCustomerMock.mockRejectedValue(
      makeError({
        kind: 'conflict',
        status: 409,
        detail: "A customer with email 'ada@example.com' already exists.",
        isRetryable: false,
      }),
    );

    renderNew();
    fillRequiredFields();

    fireEvent.click(screen.getByRole('button', { name: 'Create customer' }));

    expect(await screen.findByText('Email already in use')).toBeInTheDocument();
    expect(
      screen.getByText(
        "A customer with email 'ada@example.com' already exists.",
      ),
    ).toBeInTheDocument();
  });

  it('prevents a duplicate submission while the first is in flight', async () => {
    const pending = deferred<CustomerResponse>();
    createCustomerMock.mockReturnValue(pending.promise);

    renderNew();
    fillRequiredFields();

    const submit = screen.getByRole('button', { name: 'Create customer' });

    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(createCustomerMock).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();

    pending.resolve(makeCustomer({ id: 9 }));

    expect(await screen.findByText('Customer #9 created.')).toBeInTheDocument();
    expect(createCustomerMock).toHaveBeenCalledTimes(1);
  });
});

describe('AdminCustomerFormPage — edit', () => {
  it('shows a loading state while the customer is fetched', () => {
    getAdminCustomerMock.mockReturnValue(
      new Promise<CustomerResponse>(() => {}),
    );

    renderEdit();

    expect(screen.getByLabelText('Loading customer')).toBeInTheDocument();
  });

  it('loads the existing values and updates the customer', async () => {
    updateCustomerMock.mockResolvedValue(
      makeCustomer({ firstName: 'Grace', lastName: 'Hopper' }),
    );

    renderEdit();

    const firstName = (await screen.findByLabelText(
      /first name/i,
    )) as HTMLInputElement;
    expect(firstName.value).toBe('Ada');

    fireEvent.change(firstName, { target: { value: 'Grace' } });
    fireEvent.change(screen.getByLabelText(/last name/i), {
      target: { value: 'Hopper' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Customer #7 updated.')).toBeInTheDocument();

    expect(updateCustomerMock).toHaveBeenCalledWith(7, {
      firstName: 'Grace',
      lastName: 'Hopper',
      email: 'ada@example.com',
      phone: '+91 90000 00000',
    });
  });

  it('shows a not-found message for a missing customer', async () => {
    getAdminCustomerMock.mockRejectedValue(
      makeError({
        kind: 'unknown',
        status: 404,
        detail: 'Customer not found.',
        isRetryable: false,
      }),
    );

    renderEdit();

    expect(await screen.findByText('Customer not found')).toBeInTheDocument();
    expect(
      screen.getByText('This customer does not exist.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Try again' }),
    ).not.toBeInTheDocument();
  });

  it('shows a load error and retries', async () => {
    getAdminCustomerMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce(makeCustomer());

    renderEdit();

    expect(
      await screen.findByText('Could not load customer'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(getAdminCustomerMock).toHaveBeenCalledTimes(2),
    );
    expect(
      await screen.findByLabelText(/first name/i),
    ).toBeInTheDocument();
  });
});
