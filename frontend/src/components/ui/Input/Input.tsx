import type { InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Marks the field as invalid for assistive technology. */
  invalid?: boolean;
  /** Ids of the hint and/or error elements, for example "email-error". */
  describedBy?: string;
}

export function Input({
  invalid = false,
  describedBy,
  className = '',
  type = 'text',
  ...rest
}: InputProps) {
  const classes = ['form-control', className].filter(Boolean).join(' ');

  return (
    <input
      type={type}
      className={classes}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...rest}
    />
  );
}
