import type { ReactNode } from 'react';
import './Badge.css';

export type BadgeVariant =
  | 'neutral'
  | 'accent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

/**
 * A small status label. The text always says what the state is, so the colour
 * is a hint rather than the only signal.
 */
export function Badge({
  variant = 'neutral',
  children,
  className = '',
}: BadgeProps) {
  const classes = ['badge', `badge--${variant}`, className]
    .filter(Boolean)
    .join(' ');

  return <span className={classes}>{children}</span>;
}
