import { useEffect, useRef, useState } from 'react';
import { CreditCard, ShoppingCart } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { getCart } from '../../api/cart/cartApi';
import {
  createAddress,
  getMyAddresses,
} from '../../api/customers/addressesApi';
import { normalizeError } from '../../api/errors';
import { createOrder } from '../../api/orders/ordersApi';
import type {
  AddressResponse,
  CartResponse,
  NormalizedApiError,
} from '../../api/types';
import { isAdminAccount, isCustomerAccount } from '../../auth/roles';
import { useAuth } from '../../auth/useAuth';
import { AddressForm } from '../../components/customer/AddressForm';
import type { AddressFormValues } from '../../components/customer/AddressForm';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { orderDetailsPath, paths } from '../../routes/paths';
import { getAddressErrorMessage, getPreferredAddress } from '../../utils/addressError';
import { formatPrice } from '../../utils/format';
import {
  getCheckoutErrorTitle,
  getOrderErrorMessage,
} from '../../utils/orderError';
import './checkout.css';

/**
 * Checkout: review the server-owned cart, choose a delivery address and place
 * the order.
 *
 * The backend calculates prices, totals and stock, so this page only displays
 * the cart it was given and never sends a total. Order placement is not
 * retried automatically; the button is disabled while a request is in flight.
 */
export function CheckoutPage() {
  useDocumentTitle('Checkout');

  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const isAdmin = isAdminAccount(user);
  const canCheckout = isAuthenticated && isCustomerAccount(user);

  const [cart, setCart] = useState<CartResponse | null>(null);
  const [addresses, setAddresses] = useState<AddressResponse[] | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(
    null,
  );
  const [loadError, setLoadError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [isPlacing, setIsPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<NormalizedApiError | null>(
    null,
  );
  const [selectionError, setSelectionError] = useState<string | null>(null);

  // Closes the small window before React re-renders and disables the button,
  // so a rapid double click cannot start two order requests.
  const placeInFlight = useRef(false);

  const [showAddressForm, setShowAddressForm] = useState(false);
  const [isCreatingAddress, setIsCreatingAddress] = useState(false);
  const [addressFormError, setAddressFormError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!canCheckout) {
      return;
    }

    let active = true;

    Promise.all([getCart(), getMyAddresses()])
      .then(([cartData, addressData]) => {
        if (!active) {
          return;
        }

        setCart(cartData);
        setAddresses(addressData);
        setSelectedAddressId(getPreferredAddress(addressData)?.id ?? null);
        setLoadError(null);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setLoadError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [canCheckout, reloadKey]);

  const refreshCart = async () => {
    try {
      const freshCart = await getCart();
      setCart(freshCart);
      return freshCart;
    } catch {
      return null;
    }
  };

  const handleCreateAddress = async (
    values: AddressFormValues,
    isDefault: boolean,
  ) => {
    setIsCreatingAddress(true);
    setAddressFormError(null);

    try {
      const created = await createAddress({
        ...values,
        // The backend already makes the first address the default; sending
        // true keeps that intent explicit.
        isDefault: isDefault || (addresses?.length ?? 0) === 0,
      });

      setAddresses((current) => [...(current ?? []), created]);
      setSelectedAddressId(created.id);
      setShowAddressForm(false);
      setSelectionError(null);
    } catch (requestError) {
      setAddressFormError(getAddressErrorMessage(normalizeError(requestError)));
    } finally {
      setIsCreatingAddress(false);
    }
  };

  const handlePlaceOrder = async () => {
    // Guard against a double click even if the disabled attribute is bypassed.
    if (placeInFlight.current || !cart || cart.items.length === 0) {
      return;
    }

    if ((addresses?.length ?? 0) > 0 && selectedAddressId === null) {
      setSelectionError('Choose a delivery address before placing your order.');
      return;
    }

    placeInFlight.current = true;
    setIsPlacing(true);
    setCheckoutError(null);
    setSelectionError(null);

    try {
      const order = await createOrder(
        selectedAddressId === null
          ? {}
          : { shippingAddressId: selectedAddressId },
      );

      // Navigate to the real order. The confirmation page refetches it, so a
      // refresh (or a lost router state) still shows the order.
      navigate(orderDetailsPath(order.id), {
        state: { justPlaced: true },
      });
    } catch (requestError) {
      const normalized = normalizeError(requestError);
      setCheckoutError(normalized);

      // Stock and duplicate-checkout conflicts mean the cart may have changed.
      // Refresh it so the customer sees the current server state.
      if (normalized.kind === 'conflict') {
        await refreshCart();
      }

      placeInFlight.current = false;
      setIsPlacing(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="container page checkout-page">
        <PageHeader title="Checkout" />
        <Alert variant="info" title="Sign in required">
          <p>
            Sign in to check out. <Link to={paths.login}>Sign in</Link>
          </p>
        </Alert>
      </div>
    );
  }

  if (!isCustomerAccount(user)) {
    return (
      <div className="container page checkout-page">
        <PageHeader title="Checkout" />
        <Alert variant="warning" title="Customer checkout only">
          {isAdmin ? 'Administrator' : 'Staff'} accounts cannot place customer
          orders. Sign in with a customer account to check out.
        </Alert>
      </div>
    );
  }

  const isLoading = canCheckout && cart === null && !loadError;

  if (isLoading) {
    return (
      <div
        className="container page checkout-page"
        role="status"
        aria-busy="true"
        aria-label="Loading checkout"
      >
        <PageHeader
          title="Checkout"
          description="Review your cart and confirm your order."
        />
        <div className="checkout-loading">
          <Skeleton height="10rem" />
          <Skeleton height="10rem" />
        </div>
      </div>
    );
  }

  if (loadError && !cart) {
    return (
      <div className="container page checkout-page">
        <PageHeader title="Checkout" />
        <Alert variant="danger" title="Could not load checkout">
          <p>
            {getOrderErrorMessage(
              loadError,
              'We could not load your cart and addresses.',
            )}
          </p>
          {loadError.isRetryable ? (
            <div className="checkout-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadError(null);
                  setReloadKey((current) => current + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
        <p>
          <Link to={paths.cart}>Back to cart</Link>
        </p>
      </div>
    );
  }

  if (!cart) {
    return null;
  }

  if (cart.items.length === 0) {
    return (
      <div className="container page checkout-page">
        <PageHeader
          title="Checkout"
          description="Review your cart and confirm your order."
        />
        <EmptyState
          icon={<ShoppingCart size={22} />}
          title="Your cart is empty"
          description="Add a product before checking out."
          action={
            <Link to={paths.products} className="btn btn--primary btn--md">
              Browse products
            </Link>
          }
        />
      </div>
    );
  }

  const hasAddresses = (addresses?.length ?? 0) > 0;
  const canPlaceOrder =
    hasAddresses && selectedAddressId !== null && !isPlacing;

  return (
    <div className="container page checkout-page">
      <PageHeader
        title="Checkout"
        description="Review your cart, choose an address and confirm your order."
      />

      {checkoutError ? (
        <Alert
          variant={checkoutError.kind === 'conflict' ? 'warning' : 'danger'}
          title={getCheckoutErrorTitle(checkoutError)}
          onDismiss={() => setCheckoutError(null)}
        >
          {getOrderErrorMessage(checkoutError)}
        </Alert>
      ) : null}

      {selectionError ? (
        <Alert variant="warning" title="Delivery address required">
          {selectionError}
        </Alert>
      ) : null}

      <div className="checkout-layout">
        <div className="checkout-main">
          <section
            className="checkout-section"
            aria-labelledby="checkout-items-heading"
          >
            <h2 className="checkout-section__title" id="checkout-items-heading">
              Order items
            </h2>

            <ul className="checkout-items">
              {cart.items.map((item) => (
                <li className="checkout-item" key={item.id}>
                  <div className="checkout-item__main">
                    <h3 className="checkout-item__name">{item.productName}</h3>
                    <p className="checkout-item__meta">
                      SKU {item.productSku} · Qty {item.quantity}
                    </p>
                  </div>

                  <div className="checkout-item__prices">
                    <span>{formatPrice(item.currentPrice)} each</span>
                    <span className="checkout-item__line">
                      {formatPrice(item.lineTotal)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section
            className="checkout-section"
            aria-labelledby="checkout-address-heading"
          >
            <h2 className="checkout-section__title" id="checkout-address-heading">
              Delivery address
            </h2>

            {hasAddresses ? (
              <>
                <fieldset className="checkout-addresses">
                  <legend className="visually-hidden">
                    Choose a delivery address
                  </legend>

                  {addresses?.map((address) => (
                    <label
                      className="checkout-address-option"
                      key={address.id}
                    >
                      <input
                        type="radio"
                        name="shippingAddress"
                        value={address.id}
                        checked={selectedAddressId === address.id}
                        onChange={() => {
                          setSelectedAddressId(address.id);
                          setSelectionError(null);
                        }}
                      />

                      <span className="checkout-address-option__body">
                        <span className="checkout-address-option__title">
                          {address.label}
                          {address.isDefault ? (
                            <Badge variant="success">Default</Badge>
                          ) : null}
                        </span>
                        <span className="checkout-address-option__line">
                          {address.street}
                        </span>
                        <span className="checkout-address-option__line">
                          {address.city}, {address.state} {address.postalCode}
                        </span>
                        <span className="checkout-address-option__line">
                          {address.country}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>

                <p className="checkout-addresses__manage">
                  <Link to={paths.addresses}>Manage addresses</Link>
                </p>
              </>
            ) : (
              <div className="checkout-no-address">
                <Alert variant="warning" title="No delivery address yet">
                  Add a delivery address before placing your order.
                </Alert>

                {showAddressForm ? (
                  <AddressForm
                    submitLabel="Save address"
                    isSubmitting={isCreatingAddress}
                    serverError={addressFormError}
                    onSubmit={handleCreateAddress}
                    onCancel={() => {
                      if (!isCreatingAddress) {
                        setShowAddressForm(false);
                        setAddressFormError(null);
                      }
                    }}
                  />
                ) : (
                  <Button onClick={() => setShowAddressForm(true)}>
                    Add delivery address
                  </Button>
                )}
              </div>
            )}
          </section>

          <section
            className="checkout-section checkout-payment-note"
            aria-labelledby="checkout-payment-heading"
          >
            <h2 className="checkout-section__title" id="checkout-payment-heading">
              Payment
            </h2>

            <p className="checkout-payment-note__text">
              <CreditCard size={18} aria-hidden="true" />
              <span>
                Orders are placed without online payment. No payment is collected at checkout.
              </span>
            </p>
          </section>
        </div>

        <aside className="checkout-summary" aria-label="Order summary">
          <h2 className="checkout-summary__title">Order summary</h2>

          <dl className="checkout-summary__rows">
            <div className="checkout-summary__row">
              <dt>Subtotal</dt>
              <dd>{formatPrice(cart.subtotal)}</dd>
            </div>
            <div className="checkout-summary__row checkout-summary__row--total">
              <dt>Total</dt>
              <dd>{formatPrice(cart.subtotal)}</dd>
            </div>
          </dl>

          <p className="checkout-summary__note">
            Shipping and taxes are not included.
          </p>

          <Button
            fullWidth
            onClick={handlePlaceOrder}
            isLoading={isPlacing}
            disabled={!canPlaceOrder}
          >
            Place order
          </Button>

          <p className="checkout-summary__note">
            The server recalculates prices and stock when the order is placed.
          </p>

          <Link to={paths.cart} className="checkout-summary__back">
            Back to cart
          </Link>
        </aside>
      </div>
    </div>
  );
}
