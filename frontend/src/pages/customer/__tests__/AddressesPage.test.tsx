import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/customers/addressesApi', () => ({
  getMyAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
}));

import {
  createAddress,
  deleteAddress,
  getMyAddresses,
  updateAddress,
} from '../../../api/customers/addressesApi';
import type {
  AddressResponse,
  CustomerSummary,
  NormalizedApiError,
} from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { AddressesPage } from '../AddressesPage';

const getMyAddressesMock = vi.mocked(getMyAddresses);
const createAddressMock = vi.mocked(createAddress);
const updateAddressMock = vi.mocked(updateAddress);
const deleteAddressMock = vi.mocked(deleteAddress);

function makeAddress(
  overrides: Partial<AddressResponse> = {},
): AddressResponse {
  return {
    id: 5,
    label: 'Home',
    street: '1 Test Street',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'India',
    isDefault: true,
    ...overrides,
  };
}

function makeCustomer(
  overrides: Partial<CustomerSummary> = {},
): CustomerSummary {
  return {
    id: 1,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'Customer',
    ...overrides,
  };
}

function makeAuthValue(
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    user: makeCustomer(),
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    restoreSession: vi.fn(),
    refreshSession: vi.fn(),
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

function renderAddresses(authValue: AuthContextValue = makeAuthValue()) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/addresses']}>
        <AddressesPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

beforeEach(() => {
  getMyAddressesMock.mockReset();
  getMyAddressesMock.mockResolvedValue([makeAddress()]);
  createAddressMock.mockReset();
  updateAddressMock.mockReset();
  deleteAddressMock.mockReset();
});

describe('AddressesPage', () => {
  it('shows a loading state', () => {
    getMyAddressesMock.mockReturnValue(new Promise(() => {}));

    renderAddresses();

    expect(screen.getByLabelText('Loading addresses')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    getMyAddressesMock.mockResolvedValue([]);

    renderAddresses();

    expect(await screen.findByText('No addresses saved')).toBeInTheDocument();
  });

  it('lists addresses with a default badge', async () => {
    getMyAddressesMock.mockResolvedValue([
      makeAddress(),
      makeAddress({
        id: 6,
        label: 'Office',
        street: '2 Work Road',
        isDefault: false,
      }),
    ]);

    renderAddresses();

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Home' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
    expect(screen.getByText('1 Test Street')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Office' }),
    ).toBeInTheDocument();
  });

  it('marks an address as default through the update endpoint', async () => {
    getMyAddressesMock.mockResolvedValue([
      makeAddress(),
      makeAddress({ id: 6, label: 'Office', isDefault: false }),
    ]);
    updateAddressMock.mockResolvedValue(
      makeAddress({ id: 6, label: 'Office', isDefault: true }),
    );

    renderAddresses();
    await screen.findByRole('heading', { level: 2, name: 'Office' });

    const officeCard = screen
      .getByRole('heading', { level: 2, name: 'Office' })
      .closest('li');
    expect(officeCard).not.toBeNull();

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Set as default' })[0],
    );

    await waitFor(() =>
      expect(updateAddressMock).toHaveBeenCalledWith(6, { isDefault: true }),
    );
  });

  it('deletes an address after confirmation', async () => {
    deleteAddressMock.mockResolvedValue(undefined);
    getMyAddressesMock
      .mockResolvedValueOnce([makeAddress()])
      .mockResolvedValueOnce([]);

    renderAddresses();
    await screen.findByRole('heading', { level: 2, name: 'Home' });

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete address' }));

    await waitFor(() => expect(deleteAddressMock).toHaveBeenCalledWith(5));
    expect(await screen.findByText('No addresses saved')).toBeInTheDocument();
  });

  it('adds an address through the create endpoint', async () => {
    getMyAddressesMock.mockResolvedValue([]);
    createAddressMock.mockResolvedValue(makeAddress({ id: 9 }));

    renderAddresses();
    await screen.findByText('No addresses saved');

    fireEvent.click(screen.getAllByRole('button', { name: 'Add address' })[0]);

    const dialog = screen.getByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/^Label/), {
      target: { value: 'Home' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Street/), {
      target: { value: '1 Test Street' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^City/), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^State/), {
      target: { value: 'Karnataka' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Postal code/), {
      target: { value: '560001' },
    });

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Add address' }),
    );

    await waitFor(() =>
      expect(createAddressMock).toHaveBeenCalledWith(
        expect.objectContaining({
          label: 'Home',
          city: 'Bengaluru',
          country: 'India',
        }),
      ),
    );
  });

  it('shows a load error and retries', async () => {
    getMyAddressesMock
      .mockRejectedValueOnce(makeError())
      .mockResolvedValueOnce([makeAddress()]);

    renderAddresses();

    expect(
      await screen.findByText('Could not load addresses'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Home' }),
    ).toBeInTheDocument();
  });

  it('explains that administrators cannot manage addresses', () => {
    renderAddresses(makeAuthValue({ user: makeCustomer({ role: 'Admin' }) }));

    expect(screen.getByText('Customer addresses only')).toBeInTheDocument();
    expect(getMyAddressesMock).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor to sign in', () => {
    renderAddresses(makeAuthValue({ isAuthenticated: false, user: null }));

    expect(screen.getByText('Sign in required')).toBeInTheDocument();
    expect(getMyAddressesMock).not.toHaveBeenCalled();
  });
});
