import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../Button/Button';
import './Pagination.css';

export interface PaginationProps {
  /** Current page, starting at 1. */
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

/**
 * Previous / Next paging with a page indicator. The API returns `totalPages`
 * in every paged response, so the component does not need to know the totals.
 */
export function Pagination({
  page,
  totalPages,
  onPageChange,
  disabled = false,
}: PaginationProps) {
  const safeTotal = Math.max(1, totalPages);
  const canGoBack = page > 1 && !disabled;
  const canGoForward = page < safeTotal && !disabled;

  return (
    <nav className="pagination" aria-label="Pagination">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onPageChange(page - 1)}
        disabled={!canGoBack}
      >
        <ChevronLeft size={16} aria-hidden="true" />
        Previous
      </Button>

      <p className="pagination__status">
        Page {page} of {safeTotal}
      </p>

      <Button
        variant="secondary"
        size="sm"
        onClick={() => onPageChange(page + 1)}
        disabled={!canGoForward}
      >
        Next
        <ChevronRight size={16} aria-hidden="true" />
      </Button>
    </nav>
  );
}
