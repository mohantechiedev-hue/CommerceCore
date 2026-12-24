import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { Alert } from './Alert';

describe('Alert', () => {
  it('renders a title and a message', () => {
    render(<Alert title="Heads up">Something happened.</Alert>);

    expect(screen.getByText('Heads up')).toBeInTheDocument();
    expect(screen.getByText('Something happened.')).toBeInTheDocument();
  });

  it('uses role alert for danger messages', () => {
    render(<Alert variant="danger">Could not save.</Alert>);

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save.');
  });

  it('calls onDismiss when the dismiss button is clicked', () => {
    const onDismiss = vi.fn();
    render(<Alert onDismiss={onDismiss}>Info</Alert>);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
