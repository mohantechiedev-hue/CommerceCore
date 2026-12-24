import { Badge } from '../ui/Badge/Badge';
import type { BadgeVariant } from '../ui/Badge/Badge';

interface StockState {
  variant: BadgeVariant;
  label: string;
}

/**
 * Turns the backend's stock quantity into a short, honest label. The colour is
 * only a hint; the text always says what the state is.
 */
function getStockState(stockQuantity: number): StockState {
  if (stockQuantity <= 0) {
    return { variant: 'danger', label: 'Out of stock' };
  }

  if (stockQuantity <= 5) {
    return { variant: 'warning', label: `Only ${stockQuantity} left` };
  }

  return { variant: 'success', label: 'In stock' };
}

export function StockBadge({ stockQuantity }: { stockQuantity: number }) {
  const state = getStockState(stockQuantity);

  return <Badge variant={state.variant}>{state.label}</Badge>;
}
