import { describe, it, expect } from 'vitest';
import { formatPrice } from '../format';

describe('formatPrice', () => {
  it('formats prices as Indian rupees with the en-IN locale', () => {
    expect(formatPrice(1499)).toBe('₹1,499.00');
    expect(formatPrice(24.5)).toBe('₹24.50');
    expect(formatPrice(0)).toBe('₹0.00');
  });
});
