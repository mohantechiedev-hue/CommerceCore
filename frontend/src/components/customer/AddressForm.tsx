import { useId, useState } from 'react';
import type { FormEvent } from 'react';

import { Button } from '../ui/Button/Button';
import { Field } from '../ui/Field/Field';
import { Input } from '../ui/Input/Input';
import './AddressForm.css';

/**
 * The editable fields of an address, matching the backend request contract.
 * `isDefault` is handled separately so the same values can be sent to both the
 * create and update endpoints.
 */
export interface AddressFormValues {
  label: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

const emptyAddressForm: AddressFormValues = {
  label: '',
  street: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'India',
};

export interface AddressFormProps {
  initialValues?: AddressFormValues;
  initialIsDefault?: boolean;
  submitLabel: string;
  isSubmitting?: boolean;
  serverError?: string | null;
  onSubmit: (values: AddressFormValues, isDefault: boolean) => void;
  onCancel?: () => void;
}

type FieldName = keyof AddressFormValues;
type FieldErrors = Partial<Record<FieldName, string>>;

/** Field limits copied from the backend data annotations. */
const MAX_LENGTHS: Record<FieldName, number> = {
  label: 50,
  street: 200,
  city: 100,
  state: 100,
  postalCode: 20,
  country: 100,
};

/**
 * Validate the address exactly as the backend does:
 * required text fields may not be blank, and every field has a maximum length.
 * Country is optional and falls back to India.
 */
function validate(values: AddressFormValues): FieldErrors {
  const errors: FieldErrors = {};

  (['label', 'street', 'city', 'state', 'postalCode'] as FieldName[]).forEach(
    (field) => {
      if (values[field].trim().length === 0) {
        errors[field] = 'This field is required.';
      } else if (values[field].trim().length > MAX_LENGTHS[field]) {
        errors[field] = `Use ${MAX_LENGTHS[field]} characters or fewer.`;
      }
    },
  );

  if (values.country.trim().length > MAX_LENGTHS.country) {
    errors.country = `Use ${MAX_LENGTHS.country} characters or fewer.`;
  }

  return errors;
}

/**
 * A small, reusable address form used by the address book and by checkout.
 * It only collects values; the caller owns the API request and its errors.
 */
export function AddressForm({
  initialValues = emptyAddressForm,
  initialIsDefault = false,
  submitLabel,
  isSubmitting = false,
  serverError = null,
  onSubmit,
  onCancel,
}: AddressFormProps) {
  const idPrefix = useId();
  const [values, setValues] = useState<AddressFormValues>(initialValues);
  const [isDefault, setIsDefault] = useState(initialIsDefault);
  const [errors, setErrors] = useState<FieldErrors>({});

  const update = (field: FieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = validate(values);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onSubmit(
      {
        label: values.label.trim(),
        street: values.street.trim(),
        city: values.city.trim(),
        state: values.state.trim(),
        postalCode: values.postalCode.trim(),
        country: values.country.trim(),
      },
      isDefault,
    );
  };

  const field = (name: FieldName, label: string) => (
    <Field
      label={label}
      htmlFor={`${idPrefix}-${name}`}
      error={errors[name]}
      required={name !== 'country'}
    >
      <Input
        id={`${idPrefix}-${name}`}
        name={name}
        value={values[name]}
        maxLength={MAX_LENGTHS[name]}
        onChange={(event) => update(name, event.target.value)}
        invalid={Boolean(errors[name])}
        describedBy={errors[name] ? `${idPrefix}-${name}-error` : undefined}
        disabled={isSubmitting}
        required={name !== 'country'}
      />
    </Field>
  );

  return (
    <form className="address-form" onSubmit={handleSubmit} noValidate>
      {serverError ? (
        <p className="address-form__error" role="alert">
          {serverError}
        </p>
      ) : null}

      <div className="address-form__grid">
        {field('label', 'Label')}
        {field('street', 'Street')}
        {field('city', 'City')}
        {field('state', 'State')}
        {field('postalCode', 'Postal code')}
        {field('country', 'Country')}
      </div>

      <label className="address-form__checkbox">
        <input
          type="checkbox"
          checked={isDefault}
          onChange={(event) => setIsDefault(event.target.checked)}
          disabled={isSubmitting}
        />
        <span>Set as default delivery address</span>
      </label>

      <div className="address-form__actions">
        {onCancel ? (
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
        ) : null}

        <Button type="submit" isLoading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
