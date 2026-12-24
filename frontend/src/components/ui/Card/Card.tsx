import type { ReactNode } from 'react';
import './Card.css';

export interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = '' }: CardProps) {
  return (
    <div className={['card', className].filter(Boolean).join(' ')}>{children}</div>
  );
}

export interface CardHeaderProps {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function CardHeader({ children, actions, className = '' }: CardHeaderProps) {
  return (
    <div className={['card__header', className].filter(Boolean).join(' ')}>
      <div className="card__header-text">{children}</div>
      {actions ? <div className="card__header-actions">{actions}</div> : null}
    </div>
  );
}

export interface CardTitleProps {
  children: ReactNode;
  /** Use "h2" for a section inside a page, "h3" for a nested section. */
  as?: 'h2' | 'h3';
}

export function CardTitle({ children, as: Heading = 'h2' }: CardTitleProps) {
  return <Heading className="card__title">{children}</Heading>;
}

export function CardBody({ children }: { children: ReactNode }) {
  return <div className="card__body">{children}</div>;
}

export function CardFooter({ children }: { children: ReactNode }) {
  return <div className="card__footer">{children}</div>;
}
