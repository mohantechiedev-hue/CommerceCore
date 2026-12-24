import type { NormalizedApiError, AddressResponse } from '../api/types';

/**
 * Turn a normalized address API error into a short, safe message.
 * Validation errors are kept generic because the form already highlights the
 * offending fields; server internals are never shown.
 */
export function getAddressErrorMessage(
  error: NormalizedApiError,
  fallback = 'We could not save that address. Please try again.',
): string {
  switch (error.kind) {
    case 'validation':
      return 'Please check the address fields and try again.';
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account cannot manage customer addresses.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again.';
    default:
      return error.detail || fallback;
  }
}

/** The default address, or the only address when no default is flagged. */
export function getPreferredAddress(
  addresses: readonly AddressResponse[],
): AddressResponse | null {
  return (
    addresses.find((address) => address.isDefault) ??
    (addresses.length === 1 ? addresses[0] : null)
  );
}
