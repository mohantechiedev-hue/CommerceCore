import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/customers/customersApi', () => ({
  changeMyPassword: vi.fn(),
}));

import { changeMyPassword } from '../../../api/customers/customersApi';
import type { NormalizedApiError } from '../../../api/types';
import { ChangePasswordPage } from '../ChangePasswordPage';

const changeMyPasswordMock = vi.mocked(changeMyPassword);

function renderPage() {
  return render(
    <MemoryRouter>
      <ChangePasswordPage />
    </MemoryRouter>,
  );
}

function fillForm(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
) {
  fireEvent.change(screen.getByLabelText(/Current password/i), {
    target: { value: currentPassword },
  });
  fireEvent.change(screen.getByLabelText(/^New password/i), {
    target: { value: newPassword },
  });
  fireEvent.change(screen.getByLabelText(/Confirm new password/i), {
    target: { value: confirmPassword },
  });
}

describe('ChangePasswordPage', () => {
  beforeEach(() => {
    changeMyPasswordMock.mockReset();
  });

  it('shows validation errors without calling the API', async () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    expect(
      await screen.findByText('Enter your current password.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter a new password.')).toBeInTheDocument();
    expect(screen.getByText('Confirm your new password.')).toBeInTheDocument();
    expect(changeMyPasswordMock).not.toHaveBeenCalled();
  });

  it('rejects a confirmation that does not match', async () => {
    renderPage();
    fillForm('OldPassword123', 'NewPassword123', 'DifferentPassword123');

    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    expect(
      await screen.findByText('The passwords do not match.'),
    ).toBeInTheDocument();
    expect(changeMyPasswordMock).not.toHaveBeenCalled();
  });

  it('submits the password change and confirms success', async () => {
    changeMyPasswordMock.mockResolvedValue(undefined);
    renderPage();
    fillForm('OldPassword123', 'NewPassword123', 'NewPassword123');

    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    await waitFor(() => {
      expect(changeMyPasswordMock).toHaveBeenCalledWith({
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123',
      });
    });

    expect(
      await screen.findByText('Your password has been changed.'),
    ).toBeInTheDocument();
  });

  it('toggles each password field independently and keeps the values', () => {
    renderPage();
    fillForm('OldPassword123', 'NewPassword123', 'NewPassword123');

    const current = document.getElementById(
      'current-password',
    ) as HTMLInputElement;
    const next = document.getElementById('new-password') as HTMLInputElement;
    const confirm = document.getElementById(
      'confirm-password',
    ) as HTMLInputElement;

    expect(current).toHaveAttribute('type', 'password');
    expect(next).toHaveAttribute('type', 'password');
    expect(confirm).toHaveAttribute('type', 'password');

    const toggles = screen.getAllByRole('button', { name: 'Show password' });
    expect(toggles).toHaveLength(3);
    fireEvent.click(toggles[1]);

    expect(current).toHaveAttribute('type', 'password');
    expect(next).toHaveAttribute('type', 'text');
    expect(confirm).toHaveAttribute('type', 'password');
    expect(next.value).toBe('NewPassword123');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-controls',
      'new-password',
    );
  });

  it('shows the backend message when the current password is wrong', async () => {
    const error: NormalizedApiError = {
      kind: 'validation',
      status: 400,
      detail: 'Current password is incorrect.',
      isRetryable: false,
    };
    changeMyPasswordMock.mockRejectedValue(error);
    renderPage();
    fillForm('WrongPassword123', 'NewPassword123', 'NewPassword123');

    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    expect(
      await screen.findByText('Current password is incorrect.'),
    ).toBeInTheDocument();
  });
});
