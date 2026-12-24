import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ShoppingCart } from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from '../../api/cart/cartApi';
import { normalizeError } from '../../api/errors';
import type {
  CartItemResponse,
  CartResponse,
  NormalizedApiError,
} from '../../api/types';
import { isAdminAccount, isCustomerAccount } from '../../auth/roles';
import { useAuth } from '../../auth/useAuth';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths, productDetailsPath } from '../../routes/paths';
import { getCartErrorMessage } from '../../utils/cartError';
import { formatPrice } from '../../utils/format';
import { parseQuantity } from '../../utils/quantity';
import './cart.css';

interface CartItemRowProps {
  item: CartItemResponse;
  disabled: boolean;
  onChanged: () => void;
}

/**
 * One cart line: product details, a quantity form and a remove action.
 *
 * The row is keyed by the item id and quantity in the parent, so a successful
 * update remounts it with the quantity the server returned.
 */
function CartItemRow({ item, disabled, onChanged }: CartItemRowProps) {
  const [quantityInput, setQuantityInput] = useState(String(item.quantity));
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  const isBusy = disabled || isSaving || isRemoving;

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const result = parseQuantity(quantityInput);

    if (result.error || result.quantity === undefined) {
      setQuantityError(result.error ?? 'Enter a quantity.');
      return;
    }

    setIsSaving(true);
    setQuantityError(null);
    setActionError(null);

    try {
      await updateCartItem(item.id, { quantity: result.quantity });
      setIsSaving(false);
      onChanged();
    } catch (requestError) {
      setActionError(getCartErrorMessage(normalizeError(requestError)));
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    setIsRemoving(true);
    setActionError(null);

    try {
      await removeCartItem(item.id);
      setIsRemoving(false);
      onChanged();
    } catch (requestError) {
      setActionError(getCartErrorMessage(normalizeError(requestError)));
      setIsRemoving(false);
    }
  };

  return (
    <li className="cart-item">
      <div className="cart-item__main">
        <h2 className="cart-item__name">
          <Link to={productDetailsPath(item.productId)}>
            {item.productName}
          </Link>
        </h2>
        <p className="cart-item__sku">SKU {item.productSku}</p>

        <div className="cart-item__prices">
          <span>Unit price: {formatPrice(item.currentPrice)}</span>
          <span className="cart-item__line-total">
            Line total: {formatPrice(item.lineTotal)}
          </span>
        </div>

        {actionError ? (
          <p className="cart-item__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </div>

      <div className="cart-item__controls">
        <form className="cart-item__update" onSubmit={handleUpdate} noValidate>
          <Field
            label="Quantity"
            htmlFor={`cart-quantity-${item.id}`}
            error={quantityError ?? undefined}
            className="cart-item__quantity"
          >
            <Input
              id={`cart-quantity-${item.id}`}
              name={`quantity-${item.id}`}
              type="number"
              min={1}
              step={1}
              value={quantityInput}
              onChange={(event) => {
                setQuantityInput(event.target.value);
                setQuantityError(null);
                setActionError(null);
              }}
              invalid={Boolean(quantityError)}
              describedBy={
                quantityError ? `cart-quantity-${item.id}-error` : undefined
              }
              disabled={isBusy}
            />
          </Field>

          <Button
            type="submit"
            variant="secondary"
            size="sm"
            isLoading={isSaving}
            disabled={isBusy}
          >
            Update
          </Button>
        </form>

        <Button
          variant="ghost"
          size="sm"
          onClick={handleRemove}
          isLoading={isRemoving}
          disabled={isBusy}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}

/**
 * The signed-in customer's shopping cart.
 *
 * The cart is fetched once on mount and again after every successful update or
 * removal, because the add and update endpoints return one item rather than the
 * whole cart. The backend derives the customer from the JWT, so this page never
 * sends a customer id.
 */
export function CartPage() {
  useDocumentTitle('Cart');

  const { isAuthenticated, user } = useAuth();
  const isAdmin = isAdminAccount(user);
  const canUseCart = isAuthenticated && isCustomerAccount(user);

  const [cart, setCart] = useState<CartResponse | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [isClearOpen, setIsClearOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!canUseCart) {
      return;
    }

    let active = true;

    getCart()
      .then((data) => {
        if (active) {
          setCart(data);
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
  }, [canUseCart, reloadKey]);

  const refresh = () => {
    setIsRefreshing(true);
    setStatusMessage(null);
    setClearError(null);
    setReloadKey((current) => current + 1);
  };

  const retry = () => {
    setError(null);
    setReloadKey((current) => current + 1);
  };

  const handleClearCart = async () => {
    if (isClearing) {
      return;
    }

    setIsClearing(true);
    setClearError(null);
    setStatusMessage(null);

    try {
      await clearCart();
      setIsClearOpen(false);
      setCart((current) =>
        current
          ? {
              ...current,
              items: [],
              subtotal: 0,
              itemCount: 0,
              uniqueItemCount: 0,
            }
          : current,
      );
      setStatusMessage('Your cart has been cleared.');
    } catch (requestError: unknown) {
      setClearError(getCartErrorMessage(normalizeError(requestError)));
      setIsClearOpen(false);
    } finally {
      setIsClearing(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="container page cart-page">
        <PageHeader title="Your cart" />

        <Alert variant="info" title="Sign in required">
          <p>
            Sign in to view your cart. <Link to={paths.login}>Sign in</Link>
          </p>
        </Alert>
      </div>
    );
  }

  if (!isCustomerAccount(user)) {
    return (
      <div className="container page cart-page">
        <PageHeader
          title="Your cart"
          description="Items you have added but not ordered yet."
        />

        <Alert variant="warning" title="Customer cart only">
          {isAdmin ? 'Administrator' : 'Staff'} accounts cannot use the customer
          shopping cart. Sign in with a customer account to shop.
        </Alert>
      </div>
    );
  }

  const isInitialLoading = canUseCart && cart === null && error === null;

  if (isInitialLoading) {
    return (
      <div
        className="container page cart-page"
        role="status"
        aria-busy="true"
        aria-label="Loading cart"
      >
        <PageHeader title="Your cart" />

        <div className="cart-loading">
          <Skeleton height="7rem" />
          <Skeleton height="7rem" />
        </div>
      </div>
    );
  }

  if (error && !cart) {
    return (
      <div className="container page cart-page">
        <PageHeader title="Your cart" />

        <Alert variant="danger" title="Could not load cart">
          <p>{getCartErrorMessage(error, 'We could not load your cart.')}</p>

          {error.isRetryable ? (
            <div className="cart-error-actions">
              <Button variant="secondary" onClick={retry}>
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>

        <p>
          <Link to={paths.products}>Continue shopping</Link>
        </p>
      </div>
    );
  }

  if (!cart) {
    return null;
  }

  if (cart.items.length === 0) {
    return (
      <div className="container page cart-page">
        <PageHeader
          title="Your cart"
          description="Items you have added but not ordered yet."
        />

        {statusMessage ? (
          <Alert
            variant="success"
            title="Cart cleared"
            onDismiss={() => setStatusMessage(null)}
          >
            <p>{statusMessage}</p>
          </Alert>
        ) : null}

        <EmptyState
          icon={<ShoppingCart size={22} />}
          title="Your cart is empty"
          description="Add a product to see it here."
          action={
            <Link to={paths.products} className="btn btn--primary btn--md">
              Browse products
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container page cart-page">
      <PageHeader
        title="Your cart"
        description={`${cart.itemCount} ${
          cart.itemCount === 1 ? 'item' : 'items'
        } in your cart.`}
      />

      {error ? (
        <Alert variant="warning" title="Could not refresh cart">
          {getCartErrorMessage(error)}
        </Alert>
      ) : null}

      {clearError ? (
        <Alert
          variant="danger"
          title="Could not clear cart"
          onDismiss={() => setClearError(null)}
        >
          <p>{clearError}</p>
        </Alert>
      ) : null}

      <div className="cart-layout">
        <ul className="cart-list">
          {cart.items.map((item) => (
            <CartItemRow
              key={`${item.id}-${item.quantity}`}
              item={item}
              disabled={isRefreshing}
              onChanged={refresh}
            />
          ))}
        </ul>

        <aside className="cart-summary" aria-label="Order summary">
          <h2 className="cart-summary__title">Order summary</h2>

          <dl className="cart-summary__rows">
            <div className="cart-summary__row">
              <dt>Subtotal</dt>
              <dd>{formatPrice(cart.subtotal)}</dd>
            </div>
            <div className="cart-summary__row cart-summary__row--total">
              <dt>Total</dt>
              <dd>{formatPrice(cart.subtotal)}</dd>
            </div>
          </dl>

          <p className="cart-summary__note">
            Shipping and taxes are not included.
          </p>

          <div className="cart-summary__actions">
            <Link to={paths.checkout} className="btn btn--primary btn--md">
              Proceed to checkout
            </Link>

            <Link to={paths.products} className="btn btn--secondary btn--md">
              Continue shopping
            </Link>

            <Button
              variant="ghost"
              size="md"
              onClick={() => setIsClearOpen(true)}
              disabled={isRefreshing || isClearing}
            >
              Clear cart
            </Button>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={isClearOpen}
        title="Clear cart?"
        message={`This removes all ${cart.itemCount} ${
          cart.itemCount === 1 ? 'item' : 'items'
        } from your cart. Your orders and account are not affected.`}
        confirmLabel="Clear cart"
        isConfirming={isClearing}
        onConfirm={handleClearCart}
        onCancel={() => {
          if (!isClearing) {
            setIsClearOpen(false);
          }
        }}
      />
    </div>
  );
}
