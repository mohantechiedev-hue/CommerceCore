import type { NormalizedApiError, ApiProblemDetails, ApiErrorKind } from './types';
import axios, { type AxiosError } from 'axios';

/**
 * Check whether a value is an AxiosError.
 */
function isAxiosError(error: unknown): error is AxiosError<ApiProblemDetails> {
  return axios.isAxiosError(error);
}

/**
 * Check whether an Axios response looks like an ASP.NET Core ProblemDetails payload.
 */
function isProblemDetails(response: unknown): response is ApiProblemDetails {
  return typeof response === 'object' && response !== null && ('title' in response || 'detail' in response || 'status' in response);
}

/**
 * Determine error kind from HTTP status code.
 */
function kindFromStatus(status: number): ApiErrorKind {
  switch (status) {
    case 400:
    case 422:
      return 'validation';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 409:
      return 'conflict';
    case 429:
      return 'rateLimited';
    default:
      if (status >= 500 && status < 600) {
        return 'server';
      }
      return 'unknown';
  }
}

/**
 * Determine if an error kind is retryable by default.
 */
function isRetryableByKind(kind: ApiErrorKind): boolean {
  return kind === 'network' || kind === 'timeout' || kind === 'server';
}

const API_ERROR_KINDS: readonly ApiErrorKind[] = [
  'network',
  'timeout',
  'unauthorized',
  'forbidden',
  'validation',
  'conflict',
  'rateLimited',
  'server',
  'unknown',
];

/**
 * Check whether a value is already a NormalizedApiError.
 * Guards against re-normalizing an error that the Axios interceptor or a
 * previous call has already normalized, which would otherwise lose the
 * original kind, status, detail and field errors.
 */
export function isNormalizedApiError(error: unknown): error is NormalizedApiError {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const candidate = error as Partial<NormalizedApiError>;

  return (
    typeof candidate.kind === 'string' &&
    API_ERROR_KINDS.includes(candidate.kind as ApiErrorKind) &&
    typeof candidate.detail === 'string' &&
    typeof candidate.isRetryable === 'boolean'
  );
}

/**
 * Normalize any error into a NormalizedApiError.
 * Never includes sensitive request data (Authorization headers, cookies, passwords, tokens).
 */
export function normalizeError(error: unknown): NormalizedApiError {
  if (isNormalizedApiError(error)) {
    return error;
  }

  if (isAxiosError(error)) {
    const response = error.response;
    const status = response?.status;
    const data = response?.data;

    if (status && isProblemDetails(data)) {
      const kind = kindFromStatus(status);
      return {
        kind,
        status,
        title: data.title,
        detail: data.detail ?? 'Request failed',
        fieldErrors: data.errors,
        requestId: data.traceId,
        isRetryable: isRetryableByKind(kind),
      };
    }

    if (status) {
      const kind = kindFromStatus(status);
      return {
        kind,
        status,
        title: data?.title,
        detail: typeof data?.detail === 'string' ? data.detail : error.message,
        isRetryable: isRetryableByKind(kind),
      };
    }

    if (error.code === 'ECONNABORTED') {
      return {
        kind: 'timeout',
        detail: 'Request timed out',
        isRetryable: true,
      };
    }

    if (!error.response) {
      return {
        kind: 'network',
        detail: error.message ?? 'Network error',
        isRetryable: true,
      };
    }

    return {
      kind: 'unknown',
      detail: error.message ?? 'Unknown Axios error',
      isRetryable: false,
    };
  }

  if (error instanceof Error) {
    return {
      kind: 'unknown',
      detail: error.message,
      isRetryable: false,
    };
  }

  return {
    kind: 'unknown',
    detail: 'An unexpected error occurred',
    isRetryable: false,
  };
}

/**
 * Type guard to check if an error is a normalized unauthorized error.
 */
export function isUnauthorizedError(error: NormalizedApiError): boolean {
  return error.kind === 'unauthorized';
}

/**
 * Type guard to check if an error is a normalized validation error.
 */
export function isValidationError(error: NormalizedApiError): boolean {
  return error.kind === 'validation';
}