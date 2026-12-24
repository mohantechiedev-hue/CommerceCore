export interface ParsedQuantity {
  quantity?: number;
  error?: string;
}

/**
 * Parse a quantity typed by a person.
 *
 * The backend is the authority and validates quantities again. This helper only
 * catches obvious mistakes before a request is sent. When `max` is provided it
 * also rejects a quantity above the known available stock.
 */
export function parseQuantity(value: string, max?: number): ParsedQuantity {
  const trimmed = value.trim();

  if (!trimmed) {
    return { error: 'Enter a quantity.' };
  }

  const parsed = Number(trimmed);

  if (!Number.isInteger(parsed)) {
    return { error: 'Enter a whole number.' };
  }

  if (parsed < 1) {
    return { error: 'Quantity must be at least 1.' };
  }

  if (max !== undefined && parsed > max) {
    return { error: `Only ${max} available.` };
  }

  return { quantity: parsed };
}
