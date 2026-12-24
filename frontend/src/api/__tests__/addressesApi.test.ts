import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios, {
  AxiosHeaders,
  type AxiosError,
  type AxiosResponse,
} from 'axios';
import { apiClient } from '../client';
import {
  createAddress,
  deleteAddress,
  getMyAddresses,
  updateAddress,
} from '../customers/addressesApi';
import type { AddressResponse, ApiProblemDetails } from '../types';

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

function makeAddress(
  overrides: Partial<AddressResponse> = {},
): AddressResponse {
  return {
    id: 5,
    label: 'Home',
    street: '1 Test Street',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560001',
    country: 'India',
    isDefault: true,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('addressesApi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getMyAddresses', () => {
    it('fetches the current customer addresses', async () => {
      const addresses = [makeAddress()];
      const getSpy = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValue(makeResponse(200, addresses, '/customers/me/addresses'));

      const result = await getMyAddresses();

      expect(getSpy).toHaveBeenCalledWith('/customers/me/addresses');
      expect(result).toEqual(addresses);
    });
  });

  describe('createAddress', () => {
    it('posts the address and returns the created row', async () => {
      const address = makeAddress({ id: 6, label: 'Office', isDefault: false });
      const postSpy = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue(makeResponse(201, address));

      const result = await createAddress({
        label: 'Office',
        street: '2 Work Road',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400001',
        country: 'India',
        isDefault: false,
      });

      expect(postSpy).toHaveBeenCalledWith('/customers/me/addresses', {
        label: 'Office',
        street: '2 Work Road',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '400001',
        country: 'India',
        isDefault: false,
      });
      expect(result).toEqual(address);
    });

    it('normalizes backend validation errors', async () => {
      const problem: ApiProblemDetails = {
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { Label: ['The Label field is required.'] },
      };
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        makeAxiosError(400, problem),
      );

      await expect(
        createAddress({
          label: '',
          street: '2 Work Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          postalCode: '400001',
        }),
      ).rejects.toMatchObject({
        kind: 'validation',
        status: 400,
        fieldErrors: { Label: ['The Label field is required.'] },
      });
    });
  });

  describe('updateAddress', () => {
    it('puts only the changed fields to the address endpoint', async () => {
      const address = makeAddress({ isDefault: true });
      const putSpy = vi
        .spyOn(apiClient, 'put')
        .mockResolvedValue(makeResponse(200, address));

      const result = await updateAddress(5, { isDefault: true });

      expect(putSpy).toHaveBeenCalledWith('/customers/me/addresses/5', {
        isDefault: true,
      });
      expect(result).toEqual(address);
    });

    it('normalizes another customer address as a 404', async () => {
      const problem: ApiProblemDetails = {
        title: 'Address not found.',
        status: 404,
      };
      vi.spyOn(apiClient, 'put').mockRejectedValue(
        makeAxiosError(404, problem),
      );

      await expect(updateAddress(999, { label: 'Test' })).rejects.toMatchObject({
        status: 404,
        detail: 'Request failed',
      });
    });
  });

  describe('deleteAddress', () => {
    it('deletes the address and resolves without data', async () => {
      const deleteSpy = vi
        .spyOn(apiClient, 'delete')
        .mockResolvedValue(makeResponse(204, undefined));

      const result = await deleteAddress(5);

      expect(deleteSpy).toHaveBeenCalledWith('/customers/me/addresses/5');
      expect(result).toBeUndefined();
    });
  });

  describe('security boundaries', () => {
    it('does not read or write browser storage or cookies', async () => {
      const storageGet = vi.spyOn(Storage.prototype, 'getItem');
      const storageSet = vi.spyOn(Storage.prototype, 'setItem');
      const storageRemove = vi.spyOn(Storage.prototype, 'removeItem');
      const cookieGet = vi.spyOn(document, 'cookie', 'get');
      const cookieSet = vi.spyOn(document, 'cookie', 'set');

      vi.spyOn(apiClient, 'get').mockResolvedValue(
        makeResponse(200, [makeAddress()]),
      );
      vi.spyOn(apiClient, 'post').mockResolvedValue(
        makeResponse(201, makeAddress()),
      );
      vi.spyOn(apiClient, 'put').mockResolvedValue(
        makeResponse(200, makeAddress()),
      );
      vi.spyOn(apiClient, 'delete').mockResolvedValue(
        makeResponse(204, undefined),
      );

      await getMyAddresses();
      await createAddress({
        label: 'Home',
        street: '1 Test Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
      });
      await updateAddress(5, { label: 'Home' });
      await deleteAddress(5);

      expect(storageGet).not.toHaveBeenCalled();
      expect(storageSet).not.toHaveBeenCalled();
      expect(storageRemove).not.toHaveBeenCalled();
      expect(cookieGet).not.toHaveBeenCalled();
      expect(cookieSet).not.toHaveBeenCalled();
    });
  });
});
