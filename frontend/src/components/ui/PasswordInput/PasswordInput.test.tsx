import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { PasswordInput } from './PasswordInput';

describe('PasswordInput', () => {
  it('renders hidden by default', () => {
    render(<PasswordInput aria-label="Password" />);

    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(
      screen.getByRole('button', { name: 'Show password' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows and hides the value without changing it', () => {
    const onChange = vi.fn();
    render(<PasswordInput aria-label="Password" onChange={onChange} />);

    const input = screen.getByLabelText('Password') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'correct horse battery' } });
    expect(input.value).toBe('correct horse battery');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));

    expect(input).toHaveAttribute('type', 'text');
    expect(input.value).toBe('correct horse battery');
    expect(
      screen.getByRole('button', { name: 'Hide password' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));

    expect(input).toHaveAttribute('type', 'password');
    expect(input.value).toBe('correct horse battery');
  });

  it('passes validation and accessibility props through to the input', () => {
    render(
      <PasswordInput
        id="new-password"
        aria-label="New password"
        autoComplete="new-password"
        invalid
        describedBy="new-password-error"
      />,
    );

    const input = screen.getByLabelText('New password');
    expect(input).toHaveAttribute('id', 'new-password');
    expect(input).toHaveAttribute('autocomplete', 'new-password');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'new-password-error');
    expect(
      screen.getByRole('button', { name: 'Show password' }),
    ).toHaveAttribute('aria-controls', 'new-password');
  });

  it('disables the toggle while the field is disabled', () => {
    render(<PasswordInput aria-label="Password" disabled />);

    expect(screen.getByLabelText('Password')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Show password' })).toBeDisabled();
  });
});
