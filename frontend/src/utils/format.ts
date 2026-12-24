/**
 * The backend stores a decimal price but has no currency field. The storefront
 * therefore presents prices with a single display convention: Indian rupees
 * (INR), formatted for the en-IN locale. This helper keeps that decision in one
 * place.
 */
const priceFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});

export function formatPrice(price: number): string {
  return priceFormatter.format(price);
}

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Format a backend ISO-8601 UTC timestamp for display in the en-IN locale. */
export function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate);

  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }

  return dateTimeFormatter.format(date);
}
