import { apiClient } from '../client';
import { normalizeError } from '../errors';
import { CUSTOMER_PATHS } from '../config';
import type {
  ChangePasswordRequest,
  CustomerResponse,
  UpdateCustomerRequest,
} from '../types';

/**
 * Fetch the signed-in customer's full profile, including phone and addresses.
 * The backend derives the customer id from the JWT.
 */
export async function getMyProfile(): Promise<CustomerResponse> {
  try {
    const response = await apiClient.get<CustomerResponse>(CUSTOMER_PATHS.me);
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Update the signed-in customer's profile. Only provided fields change.
 * Returns the updated customer record.
 */
export async function updateMyProfile(
  request: UpdateCustomerRequest,
): Promise<CustomerResponse> {
  try {
    const response = await apiClient.put<CustomerResponse>(
      CUSTOMER_PATHS.me,
      request,
    );
    return response.data;
  } catch (error) {
    throw normalizeError(error);
  }
}

/**
 * Change the signed-in customer's password.
 *
 * The current password proves ownership of the account. The backend answers
 * 200 on success and 400 when the current password is wrong or the new one is
 * invalid, so the caller only needs to display the normalized error.
 */
export async function changeMyPassword(
  request: ChangePasswordRequest,
): Promise<void> {
  try {
    await apiClient.put(CUSTOMER_PATHS.changePassword, request);
  } catch (error) {
    throw normalizeError(error);
  }
}
