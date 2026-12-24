import type { CSSProperties } from 'react';
import './Skeleton.css';

export interface SkeletonProps {
  /** Any CSS length, for example "60%" or "12rem". */
  width?: string;
  height?: string;
  className?: string;
}

/**
 * A grey placeholder shown while content loads. It is hidden from assistive
 * technology because it carries no information; the surrounding region should
 * announce that it is busy.
 */
export function Skeleton({
  width = '100%',
  height = '1rem',
  className = '',
}: SkeletonProps) {
  const style: CSSProperties = { width, height };
  const classes = ['skeleton', className].filter(Boolean).join(' ');

  return <span className={classes} style={style} aria-hidden="true" />;
}
