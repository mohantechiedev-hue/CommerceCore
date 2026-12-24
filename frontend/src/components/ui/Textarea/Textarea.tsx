import type { TextareaHTMLAttributes } from 'react';

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  describedBy?: string;
}

export function Textarea({
  invalid = false,
  describedBy,
  className = '',
  rows = 4,
  ...rest
}: TextareaProps) {
  const classes = ['form-control', className].filter(Boolean).join(' ');

  return (
    <textarea
      className={classes}
      rows={rows}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...rest}
    />
  );
}
