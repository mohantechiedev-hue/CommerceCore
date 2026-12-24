import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { ArrowLeft, Minus, Package, Plus } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { getProductById, getProducts } from '../../api/catalog/catalogApi';
import { addCartItem } from '../../api/cart/cartApi';
import { normalizeError } from '../../api/errors';
import type {
  NormalizedApiError,
  ProductResponse,
} from '../../api/types';
import { isAdminAccount, isCustomerAccount } from '../../auth/roles';
import { useAuth } from '../../auth/useAuth';
import { ProductCard } from '../../components/product/ProductCard';
import { StockBadge } from '../../components/product/StockBadge';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import { getCartErrorMessage } from '../../utils/cartError';
import { formatPrice } from '../../utils/format';
import { parseQuantity } from '../../utils/quantity';
import { parseProductMetadata } from '../../utils/productMetadata';
import './product-catalog.css';

interface LoadedProduct {
  id: number;
  data: ProductResponse;
}

interface ProductError {
  id: number;
  error: NormalizedApiError;
}

/**
 * The purchase controls for one product.
 *
 * The backend cart is customer-only, so signed-out visitors are asked to sign in
 * and administrators are told the cart is not available to them. Quantities are
 * checked against the stock returned by the product endpoint; the backend checks
 * the combined cart quantity again when the request arrives.
 */
function AddToCartForm({ product }: { product: ProductResponse }) {
  const { isAuthenticated, user } = useAuth();
  const [quantityInput, setQuantityInput] = useState('1');
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isAdmin = isAdminAccount(user);
  const isOutOfStock = product.stockQuantity <= 0;

  if (!isAuthenticated) {
    return (
      <Alert variant="info" title="Sign in to add to cart">
        <p>
          You need a customer account to add products to your cart.{' '}
          <Link to={paths.login}>Sign in</Link> or{' '}
          <Link to={paths.register}>create an account</Link>.
        </p>
      </Alert>
    );
  }

  if (!isCustomerAccount(user)) {
    return (
      <Alert variant="info" title="Customer cart">
        {isAdmin ? 'Administrator' : 'Staff'} accounts cannot use the customer
        shopping cart.
      </Alert>
    );
  }

  if (isOutOfStock) {
    return (
      <Alert variant="warning" title="Out of stock">
        This product is currently out of stock, so it cannot be added to your
        cart.
      </Alert>
    );
  }

  const parsedCurrent = Number.parseInt(quantityInput, 10);
  const stepperValue = Number.isFinite(parsedCurrent) ? parsedCurrent : 1;

  const stepQuantity = (delta: -1 | 1) => {
    const next = Math.min(
      product.stockQuantity,
      Math.max(1, stepperValue + delta),
    );
    setQuantityInput(String(next));
    setQuantityError(null);
    setSubmitError(null);
    setSuccessMessage(null);
  };

  const handleQuantityChange = (event: ChangeEvent<HTMLInputElement>) => {
    setQuantityInput(event.target.value);
    setQuantityError(null);
    setSubmitError(null);
    setSuccessMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const result = parseQuantity(quantityInput, product.stockQuantity);

    if (result.error || result.quantity === undefined) {
      setQuantityError(result.error ?? 'Enter a quantity.');
      return;
    }

    const quantity = result.quantity;

    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMessage(null);

    try {
      await addCartItem({ productId: product.id, quantity });
      setSuccessMessage(`Added ${quantity} × ${product.name} to your cart.`);
    } catch (requestError) {
      setSubmitError(
        getCartErrorMessage(
          normalizeError(requestError),
          'We could not add this product to your cart. Please try again.',
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="product-detail__purchase">
      <form className="add-to-cart" onSubmit={handleSubmit} noValidate>
        <Field
          label="Quantity"
          htmlFor="product-quantity"
          hint={`${product.stockQuantity} available`}
          error={quantityError ?? undefined}
          className="add-to-cart__quantity"
        >
          <div className="quantity-stepper">
            <button
              type="button"
              className="quantity-stepper__button"
              aria-label="Decrease quantity"
              onClick={() => stepQuantity(-1)}
              disabled={isSubmitting || stepperValue <= 1}
            >
              <Minus size={15} aria-hidden="true" />
            </button>
            <Input
              id="product-quantity"
              name="quantity"
              type="number"
              min={1}
              max={product.stockQuantity}
              step={1}
              value={quantityInput}
              onChange={handleQuantityChange}
              invalid={Boolean(quantityError)}
              describedBy={
                quantityError
                  ? 'product-quantity-error'
                  : 'product-quantity-hint'
              }
              disabled={isSubmitting}
              className="quantity-stepper__input"
            />
            <button
              type="button"
              className="quantity-stepper__button"
              aria-label="Increase quantity"
              onClick={() => stepQuantity(1)}
              disabled={isSubmitting || stepperValue >= product.stockQuantity}
            >
              <Plus size={15} aria-hidden="true" />
            </button>
          </div>
        </Field>

        <Button type="submit" isLoading={isSubmitting}>
          Add to cart
        </Button>
      </form>

      {submitError ? (
        <Alert variant="danger" title="Could not add to cart">
          {submitError}
        </Alert>
      ) : null}

      {successMessage ? (
        <Alert variant="success" title="Added to cart">
          <p>
            {successMessage} <Link to={paths.cart}>View cart</Link>
          </p>
        </Alert>
      ) : null}
    </div>
  );
}

/**
 * Product details for one active product.
 *
 * State is keyed by product id, so navigating from one product to another shows
 * a loading state instead of the previous product. The backend DTO has one
 * image URL, so the media frame shows that real image when present and a
 * neutral placeholder otherwise. Related products are fetched from the same
 * category and omitted quietly if that request fails.
 */
export function ProductDetailsPage() {
  const { productId } = useParams();
  const parsedId = Number(productId);
  const isValidId = Number.isInteger(parsedId) && parsedId > 0;

  const [loaded, setLoaded] = useState<LoadedProduct | null>(null);
  const [failed, setFailed] = useState<ProductError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [relatedState, setRelatedState] = useState<{
    productId: number;
    items: ProductResponse[];
  } | null>(null);

  const product = loaded?.id === parsedId ? loaded.data : null;
  const related =
    product && relatedState?.productId === product.id
      ? relatedState.items
      : [];
  const error = failed?.id === parsedId ? failed.error : null;
  const isLoading = isValidId && !product && !error;

  useDocumentTitle(product?.name ?? 'Product details');

  useEffect(() => {
    if (!isValidId) {
      return;
    }

    let active = true;

    getProductById(parsedId)
      .then((data) => {
        if (active) {
          setLoaded({ id: parsedId, data });
          setFailed(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setFailed({ id: parsedId, error: normalizeError(requestError) });
        }
      });

    return () => {
      active = false;
    };
  }, [parsedId, isValidId, reloadKey]);

  // Related products from the same category. Optional content: failures and
  // missing mocks simply leave the section out instead of blocking the page.
  useEffect(() => {
    if (!product) {
      return;
    }

    let active = true;

    getProducts({
      categoryId: product.categoryId,
      sortBy: 'createdAtUtc',
      sortOrder: 'desc',
      page: 1,
      pageSize: 5,
    })
      .then((page) => {
        if (active && page && Array.isArray(page.items)) {
          setRelatedState({
            productId: product.id,
            items: page.items
              .filter((item) => item.id !== product.id)
              .slice(0, 4),
          });
        }
      })
      .catch(() => {
        // Related products are optional; leave the section out.
      });

    return () => {
      active = false;
    };
  }, [product]);

  const handleRetry = () => {
    setFailed(null);
    setReloadKey((current) => current + 1);
  };

  if (!isValidId) {
    return (
      <div className="container page">
        <PageHeader
          title="Product not found"
          description="That product link is not valid."
        />
        <p className="detail-back">
          <Link to={paths.products}>Back to products</Link>
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div
        className="container page"
        role="status"
        aria-busy="true"
        aria-label="Loading product"
      >
        <div className="product-detail">
          <Skeleton height="390px" className="catalog__skeleton" />
          <div className="product-detail__loading">
            <Skeleton height="0.75rem" width="30%" />
            <Skeleton height="2rem" width="70%" />
            <Skeleton height="1.5rem" width="25%" />
            <Skeleton height="5rem" />
            <Skeleton height="3rem" width="60%" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    const notFound = error.status === 404;

    return (
      <div className="container page">
        <PageHeader title={notFound ? 'Product not found' : 'Product details'} />

        <div className="stack">
          <Alert
            variant={notFound ? 'warning' : 'danger'}
            title={notFound ? 'Product unavailable' : 'Could not load product'}
          >
            <p>
              {notFound
                ? 'We could not find that product. It may have been removed from the catalogue.'
                : 'We could not load this product. Please try again.'}
            </p>
            {notFound ? null : (
              <div className="catalog__error-actions">
                <Button variant="secondary" onClick={handleRetry}>
                  Try again
                </Button>
              </div>
            )}
          </Alert>

          <p className="detail-back">
            <Link to={paths.products}>Back to products</Link>
          </p>
        </div>
      </div>
    );
  }

  if (!product) {
    return null;
  }

  const metadata = parseProductMetadata(product.description);
  const hasStructuredMetadata = Boolean(
    metadata.brand ||
      metadata.model ||
      metadata.subcategory ||
      metadata.specs.length > 0 ||
      metadata.sourceUrl,
  );
  return (
    <div className="container page product-details-page">
      <p className="detail-back">
        <Link to={paths.products}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to products
        </Link>
      </p>

      <div className="product-detail">
        <div className="product-detail__gallery">
          <div className="product-detail__media">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                className="product-detail__img"
              />
            ) : (
              <div className="product-detail__placeholder" aria-hidden="true">
                <Package size={64} strokeWidth={1.25} />
                <span>Product image not provided</span>
              </div>
            )}
            <span className="product-detail__sku-stamp">SKU {product.sku}</span>
          </div>
        </div>

        <div className="product-detail__info">
          <div className="product-detail__tags">
            <p className="product-detail__category">{product.categoryName}</p>
            {metadata.subcategory ? (
              <span className="product-detail__subcategory">
                {metadata.subcategory}
              </span>
            ) : null}
          </div>

          <h1 className="product-detail__name">{product.name}</h1>

          {hasStructuredMetadata && (metadata.brand || metadata.model) ? (
            <div className="product-detail__manufacturer">
              <span className="product-detail__manufacturer-label">
                Manufacturer
              </span>
              <strong className="product-detail__manufacturer-name">
                {metadata.brand ?? metadata.model}
              </strong>
              {metadata.brand && metadata.model ? (
                <span className="product-detail__manufacturer-model">
                  Model: {metadata.model}
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="row product-detail__price-row">
            <span className="product-detail__price">
              {formatPrice(product.price)}
            </span>
            <StockBadge stockQuantity={product.stockQuantity} />
            {metadata.demoStock ? (
              <span className="product-detail__demo-pill">Demo stock</span>
            ) : null}
          </div>

          <p className="product-detail__description">
            {metadata.summary ?? product.description ?? 'No description provided.'}
          </p>

          <dl className="product-detail__facts">
            <div>
              <dt>SKU</dt>
              <dd>{product.sku}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{product.categoryName}</dd>
            </div>
            <div>
              <dt>Availability</dt>
              <dd>
                {product.stockQuantity > 0
                  ? `${product.stockQuantity} in stock`
                  : 'Out of stock'}
              </dd>
            </div>
          </dl>

          {metadata.specs.length > 0 ? (
            <section
              className="product-detail__specs"
              aria-labelledby="product-specs-heading"
            >
              <h2
                id="product-specs-heading"
                className="product-detail__specs-title"
              >
                Specifications
              </h2>
              <dl className="product-detail__spec-list">
                {metadata.specs.map((spec) => (
                  <div key={`${spec.label}-${spec.value}`}>
                    <dt>{spec.label}</dt>
                    <dd>{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {metadata.sourceUrl ? (
            <p className="product-detail__source">
              Reference source:{' '}
              <a
                href={metadata.sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                {metadata.sourceUrl}
              </a>
            </p>
          ) : null}

          {metadata.demoStock ? (
            <p className="product-detail__demo-note">
              Demo stock quantity — seeded catalogue data, not live warehouse
              inventory.
            </p>
          ) : null}

          <AddToCartForm key={product.id} product={product} />
        </div>
      </div>

      {related.length > 0 ? (
        <section
          className="product-related"
          aria-labelledby="related-products-heading"
        >
          <div className="product-related__head">
            <div>
              <h2
                id="related-products-heading"
                className="product-related__title"
              >
                Related products
              </h2>
              <p className="product-related__subtitle">
                More from {product.categoryName}.
              </p>
            </div>
            <Link
              to={`${paths.products}?category=${product.categoryId}`}
              className="product-related__link"
            >
              View category
            </Link>
          </div>
          <ul className="product-grid product-related__grid">
            {related.map((relatedProduct) => (
              <li key={relatedProduct.id}>
                <ProductCard product={relatedProduct} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
