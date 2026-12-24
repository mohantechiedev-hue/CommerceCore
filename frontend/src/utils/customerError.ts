import type { NormalizedApiError } from '../api/types';

/**
 * Safe, human messages for the admin customer pages.
 *
 * ProblemDetails `detail` values from this API are written for people (for
 * example "A customer with email '...' already exists."), so validation and
 * conflict messages may be shown directly. Server and network failures always
 * use our own generic wording and never expose internals.
 */

export function getCustomerLoadErrorMessage(error: NormalizedApiError): string {
  switch (error.kind) {
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account is not allowed to view customers.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    default:
      return 'Something went wrong on our side. Please try again.';
  }
}

export function getCustomerSaveErrorTitle(error: NormalizedApiError): string {
  switch (error.kind) {
    case 'validation':
      return 'Check the form';
    case 'conflict':
      return 'Email already in use';
    case 'unauthorized':
      return 'Sign in required';
    case 'forbidden':
      return 'Not allowed';
    default:
      return 'Could not save customer';
  }
}

export function getCustomerSaveErrorMessage(
  error: NormalizedApiError,
  fallback = 'We could not save this customer.',
): string {
  switch (error.kind) {
    case 'validation':
      return error.detail || 'Please check the highlighted fields.';
    case 'conflict':
      return error.detail || 'A customer with this email already exists.';
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account is not allowed to manage customers.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again.';
    default:
      return fallback;
  }
}

export function getPasswordErrorTitle(error: NormalizedApiError): string {
  if (error.status === 404) {
    return 'Customer not found';
  }

  switch (error.kind) {
    case 'validation':
      return 'Password not accepted';
    case 'unauthorized':
      return 'Sign in required';
    case 'forbidden':
      return 'Not allowed';
    default:
      return 'Could not set password';
  }
}

export function getPasswordErrorMessage(error: NormalizedApiError): string {
  if (error.status === 404) {
    return 'This customer no longer exists.';
  }

  switch (error.kind) {
    case 'validation':
      return (
        error.detail ||
        'The password must be between 12 and 128 characters.'
      );
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account is not allowed to set customer passwords.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    default:
      return 'Something went wrong on our side. Please try again.';
  }
}

export function getCustomerActivateErrorTitle(
  error: NormalizedApiError,
): string {
  if (error.status === 404) {
    return 'Account not found';
  }

  if (error.kind === 'conflict') {
    return 'Email already in use';
  }

  switch (error.kind) {
    case 'unauthorized':
      return 'Sign in required';
    case 'forbidden':
      return 'Not allowed';
    default:
      return 'Could not activate account';
  }
}

export function getCustomerActivateErrorMessage(
  error: NormalizedApiError,
): string {
  if (error.status === 404) {
    return 'This account no longer exists.';
  }

  if (error.kind === 'conflict') {
    return (
      error.detail ||
      'Another active account already uses this email address.'
    );
  }

  switch (error.kind) {
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account is not allowed to activate accounts.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again.';
    default:
      return 'We could not activate this account. Please try again.';
  }
}

export function getCustomerDeactivateErrorTitle(
  error: NormalizedApiError,
): string {
  if (error.status === 404) {
    return 'Customer not found';
  }

  switch (error.kind) {
    case 'unauthorized':
      return 'Sign in required';
    case 'forbidden':
      return 'Not allowed';
    default:
      return 'Could not deactivate customer';
  }
}

export function getCustomerDeactivateErrorMessage(
  error: NormalizedApiError,
): string {
  if (error.status === 404) {
    return 'This customer no longer exists or has already been deactivated.';
  }

  switch (error.kind) {
    case 'unauthorized':
      return 'Your session has expired. Please sign in again.';
    case 'forbidden':
      return 'This account cannot be deactivated. Administrators cannot deactivate themselves or another administrator.';
    case 'network':
      return 'We could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request took too long. Please try again.';
    case 'server':
      return 'Something went wrong on our side. Please try again.';
    default:
      return 'We could not deactivate this customer. Please try again.';
  }
}
