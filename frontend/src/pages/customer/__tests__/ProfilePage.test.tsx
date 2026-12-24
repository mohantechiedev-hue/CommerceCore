import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/customers/customersApi', () => ({
  getMyProfile: vi.fn(),
  updateMyProfile: vi.fn(),
}));

import {
  getMyProfile,
  updateMyProfile,
} from '../../../api/customers/customersApi';
import type { CustomerResponse, CustomerSummary } from '../../../api/types';
import { AuthContext } from '../../../auth/useAuth';
import type { AuthContextValue } from '../../../auth/useAuth';
import { ProfilePage } from '../ProfilePage';

const getMyProfileMock = vi.mocked(getMyProfile);
const updateMyProfileMock = vi.mocked(updateMyProfile);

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

function makeProfile(
  overrides: Partial<CustomerResponse> = {},
): CustomerResponse {
  return {
    id: 1,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    phone: '9876543210',
    role: 'Customer',
    isActive: true,
    createdAtUtc: '2026-12-01T10:00:00Z',
    addresses: [],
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
    refreshSession: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderPage(value: AuthContextValue) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('ProfilePage', () => {
  beforeEach(() => {
    getMyProfileMock.mockReset();
    updateMyProfileMock.mockReset();
  });

  it('shows the signed-in customer profile loaded from the server', async () => {
    getMyProfileMock.mockResolvedValue(makeProfile());
    renderPage(makeAuthValue());

    expect(await screen.findByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('9876543210')).toBeInTheDocument();
    expect(screen.getByText('Customer')).toBeInTheDocument();
    expect(getMyProfileMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to a message when no summary is available', () => {
    renderPage(makeAuthValue({ user: null, isAuthenticated: false }));

    expect(
      screen.getByText(/Sign in again to reload your account details/i),
    ).toBeInTheDocument();
    expect(getMyProfileMock).not.toHaveBeenCalled();
  });

  it('blocks staff accounts without calling the customer profile API', () => {
    renderPage(
      makeAuthValue({ user: makeCustomer({ role: 'Staff' }) }),
    );

    expect(screen.getByText('Customer account required')).toBeInTheDocument();
    expect(getMyProfileMock).not.toHaveBeenCalled();
  });

  it('validates and saves edited profile fields through the typed API', async () => {
    getMyProfileMock.mockResolvedValue(makeProfile());
    updateMyProfileMock.mockResolvedValue(
      makeProfile({
        firstName: 'Augusta',
        lastName: 'King',
        phone: null,
      }),
    );
    const refreshSession = vi.fn().mockResolvedValue(undefined);

    renderPage(makeAuthValue({ refreshSession }));
    await screen.findByText(/Ada Lovelace/);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText(/First name/i), {
      target: { value: '  Augusta ' },
    });
    fireEvent.change(screen.getByLabelText(/Last name/i), {
      target: { value: 'King' },
    });
    fireEvent.change(screen.getByLabelText(/Phone/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateMyProfileMock).toHaveBeenCalledWith({
        firstName: 'Augusta',
        lastName: 'King',
        phone: null,
      });
    });

    expect(
      await screen.findByText('Profile updated successfully.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Augusta King/)).toBeInTheDocument();
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('rejects blank names without calling the API', async () => {
    getMyProfileMock.mockResolvedValue(makeProfile());
    renderPage(makeAuthValue());
    await screen.findByText(/Ada Lovelace/);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText(/First name/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Enter your first name.'),
    ).toBeInTheDocument();
    expect(updateMyProfileMock).not.toHaveBeenCalled();
  });

  it('keeps the success message when refreshing the session fails after save', async () => {
    getMyProfileMock.mockResolvedValue(makeProfile());
    updateMyProfileMock.mockResolvedValue(
      makeProfile({ firstName: 'Augusta' }),
    );
    const refreshSession = vi
      .fn()
      .mockRejectedValue(new Error('refresh failed'));

    renderPage(makeAuthValue({ refreshSession }));
    await screen.findByText(/Ada Lovelace/);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText(/First name/i), {
      target: { value: 'Augusta' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Profile updated successfully.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Error')).not.toBeInTheDocument();
  });

  it('shows a load failure with a retry action', async () => {
    getMyProfileMock
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(makeProfile());
    renderPage(makeAuthValue());

    expect(
      await screen.findByText('Could not load profile'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(getMyProfileMock).toHaveBeenCalledTimes(2);
  });
});
