import { describe, it, expect } from 'vitest';

import { getValidNextStatuses, isFinalOrderStatus } from '../orderStatus';

describe('getValidNextStatuses', () => {
  it('allows Pending to move to Confirmed or Cancelled', () => {
    expect(getValidNextStatuses('Pending')).toEqual(['Confirmed', 'Cancelled']);
  });

  it('allows Confirmed to move to Shipped or Cancelled', () => {
    expect(getValidNextStatuses('Confirmed')).toEqual(['Shipped', 'Cancelled']);
  });

  it('allows Shipped to move to Delivered only', () => {
    expect(getValidNextStatuses('Shipped')).toEqual(['Delivered']);
  });

  it('allows no transitions from Delivered', () => {
    expect(getValidNextStatuses('Delivered')).toEqual([]);
  });

  it('allows no transitions from Cancelled', () => {
    expect(getValidNextStatuses('Cancelled')).toEqual([]);
  });

  it('allows no transitions for an unknown status', () => {
    expect(getValidNextStatuses('SomethingElse')).toEqual([]);
  });

  it('returns a fresh array so callers cannot mutate the rules', () => {
    getValidNextStatuses('Pending').push('Delivered');

    expect(getValidNextStatuses('Pending')).toEqual(['Confirmed', 'Cancelled']);
  });
});

describe('isFinalOrderStatus', () => {
  it('treats Delivered and Cancelled as final', () => {
    expect(isFinalOrderStatus('Delivered')).toBe(true);
    expect(isFinalOrderStatus('Cancelled')).toBe(true);
  });

  it('treats the working statuses as non-final', () => {
    expect(isFinalOrderStatus('Pending')).toBe(false);
    expect(isFinalOrderStatus('Confirmed')).toBe(false);
    expect(isFinalOrderStatus('Shipped')).toBe(false);
  });
});
