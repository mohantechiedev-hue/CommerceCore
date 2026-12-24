import type { SelectHTMLAttributes } from 'react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  describedBy?: string;
}

/** A native select. Native is used on purpose: it is keyboard and screen
 *  reader friendly without any custom code. */
export function Select({
  invalid = false,
  describedBy,
  className = '',
  children,
  ...rest
}: SelectProps) {
  const classes = ['form-control', className].filter(Boolean).join(' ');

  return (
    <select
      className={classes}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...rest}
    >
      {children}
    </select>
  );
}
