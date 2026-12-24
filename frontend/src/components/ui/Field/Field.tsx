import type { ReactNode } from 'react';
import './Field.css';

export interface FieldProps {
  /** Visible label text. Every control needs one. */
  label: string;
  /** The `id` of the control this label points at. */
  htmlFor: string;
  /** Short help text shown under the control. */
  hint?: string;
  /** Error text. When present it replaces the hint and is announced. */
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Wraps a form control with its label, hint and error message.
 *
 * The hint and error elements use predictable ids (`<htmlFor>-hint` and
 * `<htmlFor>-error`) so a control can point at them with `aria-describedby`.
 */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  children,
  className = '',
}: FieldProps) {
  const classes = ['field', className].filter(Boolean).join(' ');

  return (
    <div className={classes}>
      <label className="field__label" htmlFor={htmlFor}>
        {label}
        {required ? <span className="field__required"> (required)</span> : null}
      </label>

      {children}

      {hint && !error ? (
        <p className="field__hint" id={`${htmlFor}-hint`}>
          {hint}
        </p>
      ) : null}

      {error ? (
        <p className="field__error" id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
