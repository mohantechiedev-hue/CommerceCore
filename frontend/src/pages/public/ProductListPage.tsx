import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Package, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { getCategories, getProducts } from '../../api/catalog/catalogApi';
import { normalizeError } from '../../api/errors';
import type {
  CategoryResponse,
  NormalizedApiError,
  PagedResponse,
  ProductResponse,
} from '../../api/types';
import { ProductCard } from '../../components/product/ProductCard';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Pagination } from '../../components/ui/Pagination/Pagination';
import { Select } from '../../components/ui/Select/Select';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import './product-catalog.css';

const PAGE_SIZE = 12;
const SKELETON_COUNT = 6;

type SortBy = 'name' | 'price' | 'createdAtUtc';
type SortOrder = 'asc' | 'desc';

interface CatalogQuery {
  search: string;
  categoryId: number | undefined;
  minPrice: number | undefined;
  maxPrice: number | undefined;
  page: number;
  sortBy: SortBy;
  sortOrder: SortOrder;
}

interface DraftState {
  key: string;
  search: string;
  minPrice: string;
  maxPrice: string;
}

const SORT_VALUES = new Set([
  'name,asc',
  'name,desc',
  'price,asc',
  'price,desc',
  'createdAtUtc,asc',
  'createdAtUtc,desc',
]);

function parseOptionalPrice(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function parseOptionalId(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/** Reads the catalogue state from a URL query string. */
function parseQuery(search: string): CatalogQuery {
  const params = new URLSearchParams(search);

  const rawSort = params.get('sort') ?? '';
  const [rawSortBy, rawSortOrder] = rawSort.split(',');
  const hasValidSort = SORT_VALUES.has(rawSort);
  const sortBy: SortBy = hasValidSort
    ? (rawSortBy as SortBy)
    : 'name';
  const sortOrder: SortOrder = hasValidSort
    ? (rawSortOrder as SortOrder)
    : 'asc';

  const rawPage = Number(params.get('page') ?? '1');
  const page = Number.isInteger(rawPage) && rawPage > 1 ? rawPage : 1;

  return {
    search: (params.get('search') ?? '').trim(),
    categoryId: parseOptionalId(params.get('category')),
    minPrice: parseOptionalPrice(params.get('minPrice') ?? ''),
    maxPrice: parseOptionalPrice(params.get('maxPrice') ?? ''),
    page,
    sortBy,
    sortOrder,
  };
}

/** Builds the visible URL query for the current catalogue state. */
function buildSearchString(query: CatalogQuery): string {
  const params = new URLSearchParams();

  if (query.search) {
    params.set('search', query.search);
  }
  if (query.categoryId !== undefined) {
    params.set('category', String(query.categoryId));
  }
  if (query.minPrice !== undefined) {
    params.set('minPrice', String(query.minPrice));
  }
  if (query.maxPrice !== undefined) {
    params.set('maxPrice', String(query.maxPrice));
  }
  if (query.sortBy !== 'name' || query.sortOrder !== 'asc') {
    params.set('sort', `${query.sortBy},${query.sortOrder}`);
  }
  if (query.page > 1) {
    params.set('page', String(query.page));
  }

  const value = params.toString();
  return value ? `?${value}` : '';
}

/**
 * Input drafts are stored together with the query key they belong to. When
 * the URL changes (for example through a header search or category link) the
 * old draft no longer matches and the inputs fall back to the URL values,
 * without a synchronising effect.
 */
function draftsFor(query: CatalogQuery, key: string): DraftState {
  return {
    key,
    search: query.search,
    minPrice: query.minPrice !== undefined ? String(query.minPrice) : '',
    maxPrice: query.maxPrice !== undefined ? String(query.maxPrice) : '',
  };
}

/**
 * The public catalogue with search, category, price and sorting support.
 *
 * The backend exposes search across product name, description (including
 * brand metadata) and SKU, category filtering, price range, sorting and
 * pagination. The URL query is the single source of truth so header searches,
 * category links, filter changes and browser navigation all show the same
 * filtered view.
 */
export function ProductListPage() {
  useDocumentTitle('Products');
  const location = useLocation();
  const navigate = useNavigate();

  const query = useMemo(() => parseQuery(location.search), [location.search]);
  const queryKey = buildSearchString(query);

  const [draftState, setDraftState] = useState<DraftState>(() =>
    draftsFor(query, queryKey),
  );
  const draft = draftState.key === queryKey ? draftState : draftsFor(query, queryKey);

  const [resultState, setResultState] = useState<{
    key: string;
    data: PagedResponse<ProductResponse>;
  } | null>(null);
  const [errorState, setErrorState] = useState<{
    key: string;
    error: NormalizedApiError;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const parsedDraftMin = parseOptionalPrice(draft.minPrice);
  const parsedDraftMax = parseOptionalPrice(draft.maxPrice);
  const priceRangeError =
    parsedDraftMin !== undefined &&
    parsedDraftMax !== undefined &&
    parsedDraftMin > parsedDraftMax
      ? 'Minimum price cannot be greater than maximum price.'
      : undefined;

  const requestKey = `${queryKey}#${reloadKey}`;
  const result = resultState?.key === requestKey ? resultState.data : null;
  const error = errorState?.key === requestKey ? errorState.error : null;
  const isLoading =
    resultState?.key !== requestKey && errorState?.key !== requestKey;

  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [categoriesFailed, setCategoriesFailed] = useState(false);

  // Categories are loaded once. A failure is not fatal: the catalogue still
  // works with the "All products" option.
  useEffect(() => {
    let active = true;

    getCategories()
      .then((data) => {
        if (active) {
          setCategories(data);
          setCategoriesFailed(false);
        }
      })
      .catch(() => {
        if (active) {
          setCategories([]);
          setCategoriesFailed(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Every distinct request key (URL query or retry) triggers one request.
  // State is only updated from the async callbacks, never synchronously here.
  useEffect(() => {
    let active = true;

    getProducts({
      search: query.search || undefined,
      categoryId: query.categoryId,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      page: query.page,
      pageSize: PAGE_SIZE,
    })
      .then((data) => {
        if (active) {
          setResultState({ key: requestKey, data });
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setErrorState({
            key: requestKey,
            error: normalizeError(requestError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [query, requestKey]);

  /** Applies a new catalogue query by mirroring it in the URL. */
  const applyQuery = (next: CatalogQuery) => {
    const nextSearch = buildSearchString(next);
    if (nextSearch !== location.search) {
      navigate(
        { pathname: location.pathname, search: nextSearch },
        { replace: true },
      );
    }
  };

  const updateDraft = (changes: Partial<Omit<DraftState, 'key'>>) => {
    setDraftState({ ...draft, ...changes });
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (priceRangeError) {
      return;
    }
    applyQuery({
      ...query,
      search: draft.search.trim(),
      minPrice: parseOptionalPrice(draft.minPrice),
      maxPrice: parseOptionalPrice(draft.maxPrice),
      page: 1,
    });
  };

  const handleCategoryChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    applyQuery({
      ...query,
      categoryId: value === '' ? undefined : Number(value),
      page: 1,
    });
  };

  const handleSortChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const [sortBy, sortOrder] = event.target.value.split(',');
    applyQuery({
      ...query,
      sortBy: sortBy as SortBy,
      sortOrder: sortOrder as SortOrder,
      page: 1,
    });
  };

  const handlePageChange = (page: number) => {
    applyQuery({ ...query, page });
  };

  const handleRetry = () => {
    setReloadKey((current) => current + 1);
  };

  const handleClearFilters = () => {
    applyQuery({
      search: '',
      categoryId: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      page: 1,
      sortBy: 'name',
      sortOrder: 'asc',
    });
  };

  const hasFilters =
    query.search.length > 0 ||
    query.categoryId !== undefined ||
    query.minPrice !== undefined ||
    query.maxPrice !== undefined;

  const selectedCategoryName = categories.find(
    (category) => category.id === query.categoryId,
  )?.name;

  const activeFilters: Array<{
    key: string;
    label: string;
    ariaLabel?: string;
    remove: () => void;
  }> = [];

  if (query.search) {
    activeFilters.push({
      key: 'search',
      label: `Search: "${query.search}"`,
      ariaLabel: `Remove search filter: "${query.search}"`,
      remove: () => applyQuery({ ...query, search: '', page: 1 }),
    });
  }
  if (query.categoryId !== undefined) {
    activeFilters.push({
      key: 'category',
      label: `Category: ${
        selectedCategoryName ?? `#${query.categoryId}`
      }`,
      remove: () => applyQuery({ ...query, categoryId: undefined, page: 1 }),
    });
  }
  if (query.minPrice !== undefined) {
    activeFilters.push({
      key: 'minPrice',
      label: `Min price: ${formatPrice(query.minPrice)}`,
      remove: () => applyQuery({ ...query, minPrice: undefined, page: 1 }),
    });
  }
  if (query.maxPrice !== undefined) {
    activeFilters.push({
      key: 'maxPrice',
      label: `Max price: ${formatPrice(query.maxPrice)}`,
      remove: () => applyQuery({ ...query, maxPrice: undefined, page: 1 }),
    });
  }

  const totalCount = result?.totalCount ?? 0;
  const start = result ? (result.page - 1) * result.pageSize + 1 : 0;
  const end = result ? Math.min(result.page * result.pageSize, totalCount) : 0;

  return (
    <div className="container page">
      <PageHeader
        title="Products"
        description="Explore drones, flight electronics, robotics and development hardware. Search by product, brand or SKU, filter by category or price, then sort to compare."
      />

      <div className="catalog">
        <form className="catalog__toolbar" role="search" onSubmit={handleSearch}>
          <div className="catalog__search">
            <label className="visually-hidden" htmlFor="product-search">
              Search products
            </label>
            <div className="catalog__search-row">
              <Input
                id="product-search"
                type="search"
                placeholder="Search by product, brand, description or SKU"
                value={draft.search}
                onChange={(event) => updateDraft({ search: event.target.value })}
              />
              <Button type="submit" variant="secondary">
                Search
              </Button>
            </div>
          </div>

          <div className="catalog__category">
            <Field label="Category" htmlFor="product-category">
              <Select
                id="product-category"
                value={query.categoryId ?? ''}
                onChange={handleCategoryChange}
              >
                <option value="">All products</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="catalog__price">
            <Field label="Min price (₹)" htmlFor="product-min-price">
              <Input
                id="product-min-price"
                type="number"
                min={0}
                inputMode="decimal"
                placeholder="0"
                value={draft.minPrice}
                onChange={(event) =>
                  updateDraft({ minPrice: event.target.value })
                }
              />
            </Field>
          </div>

          <div className="catalog__price">
            <Field
              label="Max price (₹)"
              htmlFor="product-max-price"
              error={priceRangeError}
            >
              <Input
                id="product-max-price"
                type="number"
                min={0}
                inputMode="decimal"
                placeholder="Any"
                value={draft.maxPrice}
                invalid={Boolean(priceRangeError)}
                describedBy={
                  priceRangeError ? 'product-max-price-error' : undefined
                }
                onChange={(event) =>
                  updateDraft({ maxPrice: event.target.value })
                }
              />
            </Field>
          </div>

          <div className="catalog__sort">
            <Field label="Sort by" htmlFor="product-sort">
              <Select
                id="product-sort"
                value={`${query.sortBy},${query.sortOrder}`}
                onChange={handleSortChange}
              >
                <option value="name,asc">Name (A–Z)</option>
                <option value="name,desc">Name (Z–A)</option>
                <option value="price,asc">Price (Low–High)</option>
                <option value="price,desc">Price (High–Low)</option>
                <option value="createdAtUtc,desc">Newest first</option>
                <option value="createdAtUtc,asc">Oldest first</option>
              </Select>
            </Field>
          </div>
        </form>

        {categoriesFailed ? (
          <Alert variant="warning" title="Categories unavailable">
            We could not load the category list. You can still browse every
            product.
          </Alert>
        ) : null}

        {hasFilters ? (
          <div className="catalog__chips-row">
            <span className="catalog__chips-label" id="active-filters-label">
              Active filters
            </span>
            <ul
              className="catalog__chips"
              aria-labelledby="active-filters-label"
            >
              {activeFilters.map((filter) => (
                <li key={filter.key}>
                  <button
                    type="button"
                    className="catalog__chip"
                    onClick={filter.remove}
                    aria-label={filter.ariaLabel ?? `Remove ${filter.label}`}
                  >
                    {filter.label}
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {isLoading ? (
          <div
            className="product-grid"
            role="status"
            aria-busy="true"
            aria-label="Loading products"
          >
            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
              <div
                key={index}
                className="catalog__skeleton-card"
                aria-hidden="true"
              >
                <Skeleton height="176px" />
                <Skeleton height="0.75rem" width="42%" />
                <Skeleton height="1.2rem" width="86%" />
                <Skeleton height="0.85rem" width="60%" />
                <Skeleton height="1.4rem" width="38%" />
              </div>
            ))}
          </div>
        ) : error ? (
          <Alert variant="danger" title="Could not load products">
            <p>
              We could not load the catalogue. Please check your connection and
              try again.
            </p>
            <div className="catalog__error-actions">
              <Button variant="secondary" onClick={handleRetry}>
                Try again
              </Button>
            </div>
          </Alert>
        ) : !result || result.items.length === 0 ? (
          <EmptyState
            icon={<Package size={22} />}
            title={
              hasFilters ? 'No products match your search' : 'No products yet'
            }
            description={
              hasFilters
                ? 'Try a different search term, price range or category.'
                : 'The catalogue is empty right now. Please check back soon.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={handleClearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Link to={paths.home} className="btn btn--secondary btn--md">
                  Back to home
                </Link>
              )
            }
          />
        ) : (
          <>
            <div className="catalog__summary">
              <p>
                Showing {start}–{end} of {totalCount}{' '}
                {totalCount === 1 ? 'product' : 'products'}
              </p>
              {hasFilters ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>

            <ul className="product-grid">
              {result.items.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>

            {result.totalPages > 1 ? (
              <Pagination
                page={result.page}
                totalPages={result.totalPages}
                onPageChange={handlePageChange}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
