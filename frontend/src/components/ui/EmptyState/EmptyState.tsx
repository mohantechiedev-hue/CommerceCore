import type { ReactNode } from 'react';
import './EmptyState.css';

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** An icon from lucide-react, or any small decorative element. */
  icon?: ReactNode;
  /** The next thing the person can do. Usually a link or a button. */
  action?: ReactNode;
}

/**
 * Shown when a list has nothing in it. It always says what is missing and
 * offers a way forward, instead of leaving a blank area.
 */
export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="empty-state" role="status">
      {icon ? (
        <div className="empty-state__icon" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <h3 className="empty-state__title">{title}</h3>
      {description ? (
        <p className="empty-state__description">{description}</p>
      ) : null}
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}
