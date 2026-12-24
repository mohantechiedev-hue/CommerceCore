import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { Input } from './Input';

describe('Input', () => {
  it('renders a text input by default', () => {
    render(<Input aria-label="Email" />);

    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'text');
  });

  it('calls onChange when the value changes', () => {
    const onChange = vi.fn();
    render(<Input aria-label="Email" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'ada@example.com' },
    });

    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('marks itself invalid and links its description', () => {
    render(<Input aria-label="Email" invalid describedBy="email-error" />);

    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'email-error');
  });
});
