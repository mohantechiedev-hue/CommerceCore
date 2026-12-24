import { apiClient } from '../client';
import { normalizeError } from '../errors';
import { ADDRESS_PATHS } from '../config';
import type {
  AddressResponse,
  CreateAddressRequest,
  UpdateAddressRequest,
} from '../types';

/**
 * The saved-address API for the signed-in customer.
 *
 * The backend derives the customer id from the JWT and scopes every row by it,
 * so an address belonging to another customer is treated as "not found".
 */

/** Fetch every saved address for the current customer. */
export async function getMyAddresses(): Promise<AddressResponse[]> {
  try {
    const response = await apiClient.get<AddressResponse[]>(
      ADDRESS_PATHS.addresses,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Add an address. The first address automatically becomes the default. */
export async function createAddress(
  request: CreateAddressRequest,
): Promise<AddressResponse> {
  try {
    const response = await apiClient.post<AddressResponse>(
      ADDRESS_PATHS.addresses,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Update an address. All fields are optional.
 * Setting `isDefault: true` moves the default flag from every other address.
 */
export async function updateAddress(
  addressId: number,
  request: UpdateAddressRequest,
): Promise<AddressResponse> {
  try {
    const response = await apiClient.put<AddressResponse>(
      ADDRESS_PATHS.addressById(addressId),
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Delete an address. The backend answers 204 No Content. */
export async function deleteAddress(addressId: number): Promise<void> {
  try {
    await apiClient.delete(ADDRESS_PATHS.addressById(addressId));
  } catch (error) {
    throw normalizeError(error);
  }
}
