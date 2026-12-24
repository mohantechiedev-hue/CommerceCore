import './Spinner.css';

export type SpinnerSize = 'sm' | 'md' | 'lg';

export interface SpinnerProps {
  size?: SpinnerSize;
  /** Announced by screen readers while the spinner is visible. */
  label?: string;
  className?: string;
}

export function Spinner({
  size = 'md',
  label = 'Loading',
  className = '',
}: SpinnerProps) {
  const classes = ['spinner', `spinner--${size}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} role="status" aria-label={label}>
      <span className="spinner__circle" aria-hidden="true" />
    </span>
  );
}
