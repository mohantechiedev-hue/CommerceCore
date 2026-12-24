import { useEffect, useState } from 'react';
import { Package, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  deactivateProduct,
  getAdminProducts,
  reactivateProduct,
} from '../../api/admin/adminApi';
import { getCategories } from '../../api/catalog/catalogApi';
import type {
  CategoryResponse,
  NormalizedApiError,
  ProductResponse,
} from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Pagination } from '../../components/ui/Pagination/Pagination';
import { Select } from '../../components/ui/Select/Select';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminProductEditPath, paths } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import './catalogue.css';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

type ProductTab = 'active' | 'inactive' | 'all';

const TABS: Array<{ value: ProductTab; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'all', label: 'All products' },
];

/**
 * Admin product list built on GET /products/admin, which returns both active
 * and inactive products. The status tabs let staff view active and inactive
 * products separately while keeping the current search, category and sort.
 *
 * Deactivation is the backend's soft delete: the row, stock and image stay in
 * the database. Reactivation restores it to the storefront.
 */
export function AdminProductsPage() {
  useDocumentTitle('Admin products');

  const [products, setProducts] = useState<ProductResponse[] | null>(null);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [actionError, setActionError] = useState<NormalizedApiError | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // The text field updates on every keystroke; the API only sees the value
  // after the user pauses, which avoids a request per character.
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'price' | 'createdAtUtc'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [tab, setTab] = useState<ProductTab>('active');

  const [productToDeactivate, setProductToDeactivate] =
    useState<ProductResponse | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [productToReactivate, setProductToReactivate] =
    useState<ProductResponse | null>(null);
  const [isReactivating, setIsReactivating] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // The filter needs category names, so they are loaded once. If this call
  // fails the product list still works; only the filter stays empty.
  useEffect(() => {
    let active = true;

    getCategories()
      .then((data) => {
        if (active) {
          setCategories([...data]);
        }
      })
      .catch(() => {
        if (active) {
          setCategories([]);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    getAdminProducts({
      page,
      pageSize: PAGE_SIZE,
      search: search === '' ? undefined : search,
      categoryId:
        categoryFilter === '' ? undefined : Number(categoryFilter),
      sortBy,
      sortOrder,
      isActive: tab === 'all' ? undefined : tab === 'active',
    })
      .then((data) => {
        if (active) {
          setProducts([...data.items]);
          setTotalPages(data.totalPages);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      })
      .finally(() => {
        if (active) {
          setIsRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [page, search, categoryFilter, sortBy, sortOrder, tab, reloadKey]);

  const changeTab = (next: ProductTab) => {
    if (next === tab) {
      return;
    }
    setTab(next);
    setPage(1);
    setActionError(null);
    setStatusMessage(null);
  };

  const goToPage = (nextPage: number) => {
    setIsRefreshing(true);
    setPage(nextPage);
  };

  const retry = () => {
    setError(null);
    setIsRefreshing(true);
    // Bump a key so the effect re-runs even when nothing else changed.
    setReloadKey((current) => current + 1);
  };

  const confirmDeactivate = async () => {
    if (!productToDeactivate || isDeactivating) {
      return;
    }

    setIsDeactivating(true);
    setActionError(null);

    try {
      await deactivateProduct(productToDeactivate.id);
      setStatusMessage({
        title: 'Product deactivated',
        text: `"${productToDeactivate.name}" is now inactive and hidden from the storefront.`,
      });
      setProductToDeactivate(null);
      setReloadKey((current) => current + 1);
    } catch (requestError: unknown) {
      setActionError(normalizeError(requestError));
      setProductToDeactivate(null);
    } finally {
      setIsDeactivating(false);
    }
  };

  const confirmReactivate = async () => {
    if (!productToReactivate || isReactivating) {
      return;
    }

    setIsReactivating(true);
    setActionError(null);

    try {
      await reactivateProduct(productToReactivate.id);
      setStatusMessage({
        title: 'Product reactivated',
        text: `"${productToReactivate.name}" is active again and visible in the storefront.`,
      });
      setProductToReactivate(null);
      setReloadKey((current) => current + 1);
    } catch (requestError: unknown) {
      setActionError(normalizeError(requestError));
      setProductToReactivate(null);
    } finally {
      setIsReactivating(false);
    }
  };

  const hasFilters = search !== '' || categoryFilter !== '';

  const emptyTitle = hasFilters
    ? 'No matching products'
    : tab === 'inactive'
      ? 'No inactive products'
      : 'No products yet';

  const emptyDescription = hasFilters
    ? 'Try a different search term or choose another category.'
    : tab === 'inactive'
      ? 'Deactivated products will appear here so they can be reactivated later.'
      : 'Products will appear here once you create one.';

  return (
    <div className="container page admin-catalogue-page">
      <PageHeader
        title="Products"
        description="Add, edit, deactivate and reactivate catalogue items."
        actions={
          <Link to={paths.adminProductNew} className="btn btn--primary btn--md">
            New product
          </Link>
        }
      />

      <div className="catalogue-tabs" role="tablist" aria-label="Product status">
        {TABS.map((item) => (
          <Button
            key={item.value}
            variant={tab === item.value ? 'primary' : 'secondary'}
            size="sm"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => changeTab(item.value)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <div className="catalogue-toolbar">
        <div className="catalogue-toolbar__search">
          <label className="field__label" htmlFor="product-search">
            Search
          </label>
          <Input
            id="product-search"
            type="search"
            placeholder="Name, SKU or description"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>

        <div className="catalogue-toolbar__filter">
          <label className="field__label" htmlFor="product-category-filter">
            Category
          </label>
          <Select
            id="product-category-filter"
            value={categoryFilter}
            onChange={(event) => {
              setCategoryFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="catalogue-toolbar__sort">
          <label className="field__label" htmlFor="product-sort">
            Sort by
          </label>
          <Select
            id="product-sort"
            value={`${sortBy},${sortOrder}`}
            onChange={(event) => {
              const [newSortBy, newSortOrder] = event.target.value.split(',');
              setSortBy(newSortBy as 'name' | 'price' | 'createdAtUtc');
              setSortOrder(newSortOrder as 'asc' | 'desc');
              setPage(1);
            }}
          >
            <option value="name,asc">Name (A–Z)</option>
            <option value="name,desc">Name (Z–A)</option>
            <option value="price,asc">Price (Low–High)</option>
            <option value="price,desc">Price (High–Low)</option>
            <option value="createdAtUtc,desc">Newest first</option>
            <option value="createdAtUtc,asc">Oldest first</option>
          </Select>
        </div>
      </div>

      {statusMessage ? (
        <Alert
          variant="success"
          title={statusMessage.title}
          onDismiss={() => setStatusMessage(null)}
        >
          <p>{statusMessage.text}</p>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert
          variant="danger"
          title="Could not update product"
          onDismiss={() => setActionError(null)}
        >
          <p>
            {actionError.detail ||
              'The change could not be saved. Please try again.'}
          </p>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="danger" title="Could not load products">
          <p>{error.detail}</p>
          {error.isRetryable ? (
            <div className="catalogue-error-actions">
              <Button variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : null}

      {products === null && error === null ? (
        <div
          className="catalogue-loading"
          role="status"
          aria-busy="true"
          aria-label="Loading products"
        >
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
        </div>
      ) : !products || products.length === 0 ? (
        <EmptyState
          icon={<Package size={22} />}
          title={emptyTitle}
          description={emptyDescription}
          action={
            <Link
              to={paths.adminProductNew}
              className="btn btn--secondary btn--md"
            >
              Add a product
            </Link>
          }
        />
      ) : (
        <>
          <ul className="catalogue-list">
            {products.map((product) => (
              <li className="catalogue-card" key={product.id}>
                <div className="catalogue-card__main">
                  <div className="catalogue-card__heading">
                    {product.isActive ? (
                      <Link
                        to={adminProductEditPath(product.id)}
                        className="catalogue-card__name"
                      >
                        {product.name}
                      </Link>
                    ) : (
                      <span className="catalogue-card__name">
                        {product.name}
                      </span>
                    )}
                    <Badge variant={product.isActive ? 'success' : 'neutral'}>
                      {product.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                    <Badge variant="info">{product.categoryName}</Badge>
                  </div>

                  <p className="catalogue-card__meta">
                    SKU {product.sku} · {formatPrice(product.price)}
                  </p>
                  <p className="catalogue-card__meta">
                    {product.stockQuantity} in stock
                  </p>
                </div>

                <div className="catalogue-card__side">
                  {product.isActive ? (
                    <>
                      <Link
                        to={adminProductEditPath(product.id)}
                        className="btn btn--secondary btn--sm"
                      >
                        Edit
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setProductToDeactivate(product)}
                      >
                        Deactivate
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setProductToReactivate(product)}
                    >
                      <RotateCcw size={14} className="mr-1" aria-hidden="true" />
                      Reactivate
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {totalPages > 1 ? (
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={goToPage}
              disabled={isRefreshing}
            />
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={productToDeactivate !== null}
        title="Deactivate product?"
        message={
          productToDeactivate
            ? `"${productToDeactivate.name}" will be hidden from the storefront and public lists. Its stock, image and record stay saved and it can be reactivated later.`
            : ''
        }
        confirmLabel="Deactivate product"
        isConfirming={isDeactivating}
        onConfirm={confirmDeactivate}
        onCancel={() => setProductToDeactivate(null)}
      />

      <ConfirmDialog
        open={productToReactivate !== null}
        title="Reactivate product?"
        message={
          productToReactivate
            ? `"${productToReactivate.name}" will be restored to the storefront. Its category must still be active and its SKU must not be in use by another active product.`
            : ''
        }
        confirmLabel="Reactivate product"
        isConfirming={isReactivating}
        onConfirm={confirmReactivate}
        onCancel={() => setProductToReactivate(null)}
      />
    </div>
  );
}
