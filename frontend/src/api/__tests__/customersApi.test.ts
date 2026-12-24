import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosError,
  type AxiosResponse,
} from 'axios';
import { apiClient } from '../client';
import {
  changeMyPassword,
  getMyProfile,
  updateMyProfile,
} from '../customers/customersApi';
import type {
  ApiProblemDetails,
  CustomerResponse,
} from '../types';

function makeResponse<T>(status: number, data: T, url = ''): AxiosResponse<T> {
  return {
    status,
    statusText: '',
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders(), url },
  };
}

function makeAxiosError<T>(status: number, data: T, url = ''): AxiosError<T> {
  return new axios.AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      status,
      statusText: '',
      data,
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders(), url },
    },
  );
}

function makeProfile(
  overrides: Partial<CustomerResponse> = {},
): CustomerResponse {
  return {
    id: 1,
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    phone: '9876543210',
    role: 'Customer',
    isActive: true,
    createdAtUtc: '2026-12-01T10:00:00Z',
    addresses: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('customersApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getMyProfile', () => {
    it('fetches the signed-in customer profile', async () => {
      const profile = makeProfile();
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, profile, '/customers/me'));

      const result = await getMyProfile();

      expect(getSpy).toHaveBeenCalledWith('/customers/me');
      expect(result).toEqual(profile);
    });
  });

  describe('updateMyProfile', () => {
    it('updates the profile and returns the updated customer', async () => {
      const updated = makeProfile({ firstName: 'Augusta', phone: null });
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, updated, '/customers/me'));

      const result = await updateMyProfile({
        firstName: 'Augusta',
        lastName: 'Lovelace',
        phone: null,
      });

      expect(putSpy).toHaveBeenCalledWith('/customers/me', {
        firstName: 'Augusta',
        lastName: 'Lovelace',
        phone: null,
      });
      expect(result).toEqual(updated);
    });

    it('normalizes backend conflict errors', async () => {
      const problem: ApiProblemDetails = {
        title: 'Customer email already exists.',
        status: 409,
      };
      vi.spyOn(apiClient, 'put').mockRejectedValue(
        makeAxiosError(409, problem),
      );

      await expect(
        updateMyProfile({ firstName: 'Augusta' }),
      ).rejects.toMatchObject({ kind: 'conflict' });
    });
  });

  describe('changeMyPassword', () => {
    it('sends the password change request with the CSRF-protected client', async () => {
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, undefined, '/customers/me/password'));

      await changeMyPassword({
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123',
      });

      expect(putSpy).toHaveBeenCalledWith('/customers/me/password', {
        currentPassword: 'OldPassword123',
        newPassword: 'NewPassword123',
      });
    });
  });
});
