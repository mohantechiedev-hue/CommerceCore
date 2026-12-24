import { describe, it, expect } from 'vitest';
import axios, { AxiosHeaders, type AxiosError, type AxiosResponse } from 'axios';
import { normalizeError, isUnauthorizedError, isValidationError } from '../errors';
import type { ApiErrorKind, ApiProblemDetails, NormalizedApiError } from '../types';

function makeAxiosError<T = unknown>(
  message: string,
  code: string,
  response?: AxiosResponse<T>
): AxiosError<T> {
  return new axios.AxiosError(message, code, undefined, undefined, response);
}

function makeResponse<T>(status: number, data: T): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders(), url: '' },
  };
}

describe('normalizeError', () => {
  it('handles ASP.NET Core ProblemDetails with status 400', () => {
    const problem: ApiProblemDetails = {
      type: 'https://tools.ietf.org/html/rfc7231#section-6.5.1',
      title: 'One or more validation errors occurred.',
      status: 400,
      detail: 'See the errors property for details.',
      instance: '/api/v1/auth/register',
      errors: {
        Email: ['The Email field is required.'],
        Password: ['The Password field is required.'],
      },
      traceId: '00-1234567890abcdef-1234567890abcdef-00',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 400',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(400, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('validation');
    expect(result.status).toBe(400);
    expect(result.title).toBe('One or more validation errors occurred.');
    expect(result.detail).toBe('See the errors property for details.');
    expect(result.fieldErrors).toEqual(problem.errors);
    expect(result.requestId).toBe('00-1234567890abcdef-1234567890abcdef-00');
    expect(result.isRetryable).toBe(false);
  });

  it('handles ASP.NET Core ProblemDetails with status 401', () => {
    const problem: ApiProblemDetails = {
      title: 'Unauthorized',
      status: 401,
      detail: 'Invalid credentials.',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(401, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('unauthorized');
    expect(result.status).toBe(401);
    expect(result.detail).toBe('Invalid credentials.');
    expect(result.isRetryable).toBe(false);
  });

  it('handles ASP.NET Core ProblemDetails with status 403', () => {
    const problem: ApiProblemDetails = {
      title: 'Forbidden',
      status: 403,
      detail: 'CSRF validation failed.',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 403',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(403, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('forbidden');
    expect(result.isRetryable).toBe(false);
  });

  it('handles ASP.NET Core ProblemDetails with status 409', () => {
    const problem: ApiProblemDetails = {
      title: 'Conflict',
      status: 409,
      detail: 'An account with this email already exists.',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 409',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(409, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('conflict');
    expect(result.isRetryable).toBe(false);
  });

  it('handles ASP.NET Core ProblemDetails with status 429', () => {
    const problem: ApiProblemDetails = {
      title: 'Too Many Requests',
      status: 429,
      detail: 'Rate limit exceeded.',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 429',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(429, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('rateLimited');
    expect(result.isRetryable).toBe(false);
  });

  it('handles ASP.NET Core ProblemDetails with status 500', () => {
    const problem: ApiProblemDetails = {
      title: 'Internal Server Error',
      status: 500,
      detail: 'An unexpected error occurred.',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 500',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(500, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('server');
    expect(result.isRetryable).toBe(true);
  });

  it('handles HTTP error without ProblemDetails', () => {
    const axiosError = makeAxiosError('Not Found', 'ERR_BAD_REQUEST', makeResponse(404, 'Not Found'));

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('unknown');
    expect(result.status).toBe(404);
    expect(result.detail).toBe('Not Found');
    expect(result.isRetryable).toBe(false);
  });

  it('handles network error (no response)', () => {
    const axiosError = makeAxiosError('Network Error', 'ERR_NETWORK');

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('network');
    expect(result.detail).toBe('Network Error');
    expect(result.isRetryable).toBe(true);
  });

  it('handles timeout error (ECONNABORTED)', () => {
    const axiosError = makeAxiosError('timeout of 10000ms exceeded', 'ECONNABORTED');

    const result = normalizeError(axiosError);

    expect(result.kind).toBe('timeout');
    expect(result.detail).toBe('Request timed out');
    expect(result.isRetryable).toBe(true);
  });

  it('handles plain Error', () => {
    const error = new Error('Something went wrong');

    const result = normalizeError(error);

    expect(result.kind).toBe('unknown');
    expect(result.detail).toBe('Something went wrong');
    expect(result.isRetryable).toBe(false);
  });

  it('handles unknown error value', () => {
    const result = normalizeError('string error');

    expect(result.kind).toBe('unknown');
    expect(result.detail).toBe('An unexpected error occurred');
    expect(result.isRetryable).toBe(false);
  });

  it('does not include sensitive data in normalized error', () => {
    const problem: ApiProblemDetails = {
      title: 'Unauthorized',
      status: 401,
      detail: 'Invalid credentials.',
    };

    const axiosError = makeAxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      makeResponse<ApiProblemDetails>(401, problem)
    );

    const result = normalizeError(axiosError);

    expect(result.detail).not.toContain('secret-token');
    expect(result.detail).not.toContain('cc_refresh');
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});

describe('normalizeError idempotence', () => {
  it('returns an existing NormalizedApiError unchanged', () => {
    const normalized: NormalizedApiError & { traceId: string } = {
      kind: 'forbidden',
      status: 403,
      title: 'Forbidden',
      detail: 'Admin role required.',
      fieldErrors: { role: ['Admin role required.'] },
      requestId: '00-trace-id-00',
      traceId: '00-trace-id-00',
      isRetryable: false,
    };

    const result = normalizeError(normalized);

    expect(result).toBe(normalized);
    expect(result.kind).toBe('forbidden');
    expect(result.status).toBe(403);
    expect(result.fieldErrors).toEqual({ role: ['Admin role required.'] });
    expect(result.requestId).toBe('00-trace-id-00');
    expect((result as NormalizedApiError & { traceId: string }).traceId).toBe(
      '00-trace-id-00',
    );
  });

  it('keeps HTTP 403 forbidden after repeated normalization', () => {
    const problem: ApiProblemDetails = {
      title: 'Forbidden',
      status: 403,
      detail: 'Admin role required.',
    };

    const first = normalizeError(
      makeAxiosError(
        'Request failed with status code 403',
        'ERR_BAD_RESPONSE',
        makeResponse<ApiProblemDetails>(403, problem),
      ),
    );
    const second = normalizeError(first);

    expect(first.kind).toBe('forbidden');
    expect(second).toBe(first);
    expect(second.kind).toBe('forbidden');
    expect(second.status).toBe(403);
    expect(second.isRetryable).toBe(false);
  });

  it('keeps HTTP 500 server and retryable after repeated normalization', () => {
    const problem: ApiProblemDetails = {
      title: 'Internal Server Error',
      status: 500,
      detail: 'An unexpected error occurred.',
    };

    const first = normalizeError(
      makeAxiosError(
        'Request failed with status code 500',
        'ERR_BAD_RESPONSE',
        makeResponse<ApiProblemDetails>(500, problem),
      ),
    );
    const second = normalizeError(first);

    expect(first.kind).toBe('server');
    expect(second).toBe(first);
    expect(second.kind).toBe('server');
    expect(second.status).toBe(500);
    expect(second.isRetryable).toBe(true);
  });

  it('keeps validation field errors and status after repeated normalization', () => {
    const problem: ApiProblemDetails = {
      title: 'One or more validation errors occurred.',
      status: 400,
      errors: { pageSize: ['The pageSize field is invalid.'] },
      traceId: '00-validation-trace-00',
    };

    const first = normalizeError(
      makeAxiosError(
        'Request failed with status code 400',
        'ERR_BAD_REQUEST',
        makeResponse<ApiProblemDetails>(400, problem),
      ),
    );
    const second = normalizeError(first);

    expect(first.kind).toBe('validation');
    expect(second).toBe(first);
    expect(second.kind).toBe('validation');
    expect(second.status).toBe(400);
    expect(second.fieldErrors).toEqual(problem.errors);
    expect(second.requestId).toBe('00-validation-trace-00');
    expect(second.isRetryable).toBe(false);
  });

  it('preserves every existing error kind through a second normalization', () => {
    const kinds: ApiErrorKind[] = [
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

    for (const kind of kinds) {
      const first: NormalizedApiError = {
        kind,
        detail: `${kind} detail`,
        isRetryable: kind === 'server',
      };

      expect(normalizeError(first)).toBe(first);
    }
  });
});

describe('isUnauthorizedError', () => {
  it('returns true for unauthorized kind', () => {
    const error: NormalizedApiError = { kind: 'unauthorized', detail: 'Unauthorized', isRetryable: false };
    expect(isUnauthorizedError(error)).toBe(true);
  });

  it('returns false for other kinds', () => {
    const error: NormalizedApiError = { kind: 'validation', detail: 'Invalid', isRetryable: false };
    expect(isUnauthorizedError(error)).toBe(false);
  });
});

describe('isValidationError', () => {
  it('returns true for validation kind', () => {
    const error: NormalizedApiError = { kind: 'validation', detail: 'Invalid', isRetryable: false };
    expect(isValidationError(error)).toBe(true);
  });

  it('returns false for other kinds', () => {
    const error: NormalizedApiError = { kind: 'unauthorized', detail: 'Unauthorized', isRetryable: false };
    expect(isValidationError(error)).toBe(false);
  });
});