import { describe, it, expect } from 'vitest';
import { parseQuantity } from '../quantity';

describe('parseQuantity', () => {
  it('accepts a whole number within the available stock', () => {
    expect(parseQuantity('3', 8)).toEqual({ quantity: 3 });
    expect(parseQuantity(' 8 ', 8)).toEqual({ quantity: 8 });
  });

  it('rejects a blank value', () => {
    expect(parseQuantity('   ', 8)).toEqual({ error: 'Enter a quantity.' });
  });

  it('rejects a decimal value', () => {
    expect(parseQuantity('1.5', 8)).toEqual({
      error: 'Enter a whole number.',
    });
  });

  it('rejects zero and negative values', () => {
    expect(parseQuantity('0', 8)).toEqual({
      error: 'Quantity must be at least 1.',
    });
    expect(parseQuantity('-2', 8)).toEqual({
      error: 'Quantity must be at least 1.',
    });
  });

  it('rejects a value above the available stock when a maximum is known', () => {
    expect(parseQuantity('9', 8)).toEqual({ error: 'Only 8 available.' });
  });

  it('does not apply a maximum when none is provided', () => {
    expect(parseQuantity('99')).toEqual({ quantity: 99 });
  });
});
