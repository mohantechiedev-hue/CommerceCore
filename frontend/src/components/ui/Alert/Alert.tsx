import type { ReactNode } from 'react';
import {
  CircleCheck,
  CircleX,
  Info,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import { IconButton } from '../IconButton/IconButton';
import './Alert.css';

export type AlertVariant = 'info' | 'success' | 'warning' | 'danger';

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  /** Shows a dismiss button when provided. */
  onDismiss?: () => void;
  className?: string;
}

const icons: Record<AlertVariant, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
};

/**
 * A message about the state of something. Errors use role="alert" so they are
 * announced immediately; everything else uses role="status".
 */
export function Alert({
  variant = 'info',
  title,
  children,
  onDismiss,
  className = '',
}: AlertProps) {
  const Icon = icons[variant];
  const classes = ['alert', `alert--${variant}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} role={variant === 'danger' ? 'alert' : 'status'}>
      <Icon className="alert__icon" size={18} aria-hidden="true" />

      <div className="alert__body">
        {title ? <p className="alert__title">{title}</p> : null}
        <div className="alert__message">{children}</div>
      </div>

      {onDismiss ? (
        <IconButton
          label="Dismiss message"
          className="alert__dismiss"
          onClick={onDismiss}
        >
          <X size={16} aria-hidden="true" />
        </IconButton>
      ) : null}
    </div>
  );
}
