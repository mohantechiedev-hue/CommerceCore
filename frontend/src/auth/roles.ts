import type { CustomerSummary } from '../api/types';

/**
 * Small role helpers shared by route guards and customer-only pages.
 * The backend remains the authorization authority; these helpers keep the UI
 * consistent with the backend policies (Customer, Staff, Admin).
 */
export function isCustomerAccount(
  user: Pick<CustomerSummary, 'role'> | null | undefined,
): boolean {
  return user?.role === 'Customer';
}

export function isAdminAccount(
  user: Pick<CustomerSummary, 'role'> | null | undefined,
): boolean {
  return user?.role === 'Admin';
}

export function isStaffAccount(
  user: Pick<CustomerSummary, 'role'> | null | undefined,
): boolean {
  return user?.role === 'Staff';
}
