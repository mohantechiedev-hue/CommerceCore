import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

import { Input } from '../Input/Input';

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Marks the field as invalid for assistive technology. */
  invalid?: boolean;
  /** Ids of the hint and/or error elements, for example "password-error". */
  describedBy?: string;
}

/**
 * A password field with a show/hide toggle.
 *
 * The value stays in the parent form throughout; toggling only changes the
 * input's `type` between "password" and "text". That means validation,
 * autocomplete and form submission behave exactly like a normal password
 * input. The toggle is a native button, so Enter and Space work out of the box.
 */
export function PasswordInput({
  invalid = false,
  describedBy,
  className = '',
  disabled = false,
  id,
  ...rest
}: PasswordInputProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="password-input">
      <Input
        {...rest}
        id={id}
        type={isVisible ? 'text' : 'password'}
        className={['password-input__control', className]
          .filter(Boolean)
          .join(' ')}
        invalid={invalid}
        describedBy={describedBy}
        disabled={disabled}
      />
      <button
        type="button"
        className="password-input__toggle"
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        aria-pressed={isVisible}
        aria-controls={id}
        disabled={disabled}
        onClick={() => setIsVisible((current) => !current)}
      >
        {isVisible ? (
          <EyeOff size={18} aria-hidden="true" />
        ) : (
          <Eye size={18} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
