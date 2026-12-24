import type { Page } from '@playwright/test';

import {
  TEST_PASSWORD,
  apiLogin,
  clearCart,
  expect,
  getAdminApiToken,
  ensureCategoryId,
  loginAsCustomer,
  logoutViaUi,
  registerViaUi,
  registerCustomerViaApi,
  seedAddress,
  seedOrder,
  seedProduct,
  test,
  uniqueEmail,
  uniqueSuffix,
  withApiContext,
  withBrowserPage,
} from './test-helpers';
import type { CustomerAccount, ProductSeed } from './test-helpers';

/**
 * Customer shopping journeys.
 *
 * The account is created once through the real registration form; every test
 * then signs in through the real sign-in form. Only setup data (addresses,
 * cart contents, orders) is created through the API, so the browser assertions
 * stay focused on what the UI actually does.
 */

let shopper: CustomerAccount;
let product: ProductSeed;

test.beforeAll(async ({ browser }) => {
  const email = uniqueEmail('e2e-shopper');

  await withBrowserPage(browser, async (page) => {
    await registerViaUi(page, {
      fullName: 'E2E Shopper',
      email,
      password: TEST_PASSWORD,
      phone: '9876543210',
    });
    await expect(page).toHaveURL(/\/$/);
  });

  await withApiContext(async (api) => {
    // The registration above created the account; a normal API login returns
    // the account id and a token for setup calls in the tests.
    const auth = await apiLogin(api, email, TEST_PASSWORD);

    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);

    product = await seedProduct(api, adminToken, {
      name: `E2E Shopper Product ${uniqueSuffix()}`,
      price: 749,
      stockQuantity: 20,
      categoryId,
    });

    shopper = {
      id: auth.customer.id,
      email,
      password: TEST_PASSWORD,
      firstName: auth.customer.firstName,
      lastName: auth.customer.lastName,
      accessToken: auth.accessToken,
    };
  });
});

test.describe('Customer workflows', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsCustomer(page, shopper.email, shopper.password);
  });

  test('signs in through the sign-in form', async ({ page }) => {
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'My orders' }),
    ).toBeVisible();
  });

  test('signs out and loses access to protected pages', async ({ page }) => {
    await logoutViaUi(page);

    await page.goto('/cart');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('edits the profile', async ({ page }) => {
    await page.goto('/profile');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Profile' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Edit' }).click();
    await page.locator('#profile-first-name').fill('E2E-Updated');
    await page.locator('#profile-last-name').fill('Shopper-Name');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Profile updated successfully.')).toBeVisible();

    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.locator('#profile-first-name')).toHaveValue('E2E-Updated');
    await expect(page.locator('#profile-last-name')).toHaveValue('Shopper-Name');
  });

  test('adds a delivery address', async ({ page }) => {
    const label = `E2E Home ${uniqueSuffix()}`;

    await page.goto('/addresses');
    // The page shows an "Add address" button in the header and another in the
    // empty state; both open the same dialog.
    await page.getByRole('button', { name: 'Add address' }).first().click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('heading', { name: 'Add address' })).toBeVisible();

    await dialog.locator('input[name="label"]').fill(label);
    await dialog.locator('input[name="street"]').fill('12 Test Lane');
    await dialog.locator('input[name="city"]').fill('Mumbai');
    await dialog.locator('input[name="state"]').fill('MH');
    await dialog.locator('input[name="postalCode"]').fill('400001');
    await dialog.locator('input[name="country"]').fill('India');
    await dialog.getByRole('button', { name: 'Add address' }).click();

    await expect(page.getByText('Address added.')).toBeVisible();
    await expect(
      page.locator('.address-card__label', { hasText: label }),
    ).toBeVisible();
  });

  test('edits an address and makes it the default', async ({ page, api }) => {
    const label = `E2E Work ${uniqueSuffix()}`;
    const updatedLabel = `${label} Updated`;
    const auth = await apiLogin(api, shopper.email, shopper.password);

    const addressId = await seedAddress(api, auth.accessToken, {
      label,
      isDefault: false,
    });
    expect(addressId).toBeGreaterThan(0);

    await page.goto('/addresses');

    const card = page.locator('.address-card', { hasText: label });
    await card.getByRole('button', { name: 'Edit' }).click();

    const dialog = page.locator('dialog[open]');
    await dialog.locator('input[name="label"]').fill(updatedLabel);
    await dialog.getByRole('button', { name: 'Save changes' }).click();

    await expect(page.getByText('Address updated.')).toBeVisible();
    await expect(
      page.locator('.address-card__label', { hasText: updatedLabel }),
    ).toBeVisible();

    await page
      .locator('.address-card', { hasText: updatedLabel })
      .getByRole('button', { name: 'Set as default' })
      .click();

    await expect(
      page.getByText('Default delivery address updated.'),
    ).toBeVisible();
    await expect(
      page.locator('.address-card', { hasText: updatedLabel }).getByText('Default'),
    ).toBeVisible();
  });

  test('deletes an address', async ({ page, api }) => {
    const label = `E2E Delete ${uniqueSuffix()}`;
    const auth = await apiLogin(api, shopper.email, shopper.password);
    await seedAddress(api, auth.accessToken, { label, isDefault: false });

    await page.goto('/addresses');

    const card = page.locator('.address-card', { hasText: label });
    await card.getByRole('button', { name: 'Delete' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Delete address' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete address' }).click();

    await expect(page.getByText('Address deleted.')).toBeVisible();
    await expect(
      page.locator('.address-card__label', { hasText: label }),
    ).toHaveCount(0);
  });

  test('adds a product to the cart from the product page', async ({
    page,
    api,
  }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    await clearCart(api, auth.accessToken);

    await page.goto(`/products/${product.id}`);
    await page.getByRole('button', { name: 'Add to cart' }).click();

    await expect(page.getByText('Added to cart')).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Added to cart' }),
    ).toContainText(`Added 1 × ${product.name} to your cart.`);
    await expect(page.getByRole('link', { name: 'View cart' })).toBeVisible();
  });

  test('updates the cart quantity', async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    await clearCart(api, auth.accessToken);
    await api.post(
      '/cart/me/items',
      { productId: product.id, quantity: 1 },
      auth.accessToken,
    );

    await page.goto('/cart');

    const quantity = page.locator('input[name^="quantity-"]').first();
    await expect(quantity).toHaveValue('1');

    await quantity.fill('3');
    await page.getByRole('button', { name: 'Update' }).click();

    await expect(page.locator('input[name^="quantity-"]').first()).toHaveValue(
      '3',
    );
  });

  test('removes an item and shows the empty cart', async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    await clearCart(api, auth.accessToken);
    await api.post(
      '/cart/me/items',
      { productId: product.id, quantity: 1 },
      auth.accessToken,
    );

    await page.goto('/cart');
    await page.getByRole('button', { name: 'Remove' }).click();

    await expect(page.getByText('Your cart is empty')).toBeVisible();
  });

  test('completes checkout', async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    await clearCart(api, auth.accessToken);
    await api.post(
      '/cart/me/items',
      { productId: product.id, quantity: 2 },
      auth.accessToken,
    );
    await seedAddress(api, auth.accessToken);

    await page.goto('/checkout');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Checkout' }),
    ).toBeVisible();
    await page.locator('input[name="shippingAddress"]').first().check();
    await page.getByRole('button', { name: 'Place order' }).click();

    await expect(page).toHaveURL(/\/orders\/\d+$/);
    await expect(page.getByText('Order placed')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Order #',
    );
  });

  test('shows the order in the order history', async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    const addressId = await seedAddress(api, auth.accessToken);
    const order = await seedOrder(api, auth.accessToken, {
      productId: product.id,
      addressId,
    });

    await page.goto('/orders');

    await expect(
      page.getByRole('heading', { level: 1, name: 'My orders' }),
    ).toBeVisible();
    await expect(
      page.locator('.order-card__id', { hasText: `Order #${order.id}` }),
    ).toBeVisible();
  });

  test('opens the order details', async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    const addressId = await seedAddress(api, auth.accessToken);
    const order = await seedOrder(api, auth.accessToken, {
      productId: product.id,
      addressId,
    });

    await page.goto(`/orders/${order.id}`);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `Order #${order.id}`,
    );
    await expect(page.getByText(product.name).first()).toBeVisible();
  });

  test('cancels a pending order', async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    const addressId = await seedAddress(api, auth.accessToken);
    const order = await seedOrder(api, auth.accessToken, {
      productId: product.id,
      addressId,
    });

    await page.goto(`/orders/${order.id}`);
    await page.getByRole('button', { name: 'Cancel order' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('heading', { name: 'Cancel order' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel order' }).click();

    await expect(
      page.locator('.badge', { hasText: 'Cancelled' }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Cancel order' }),
    ).toHaveCount(0);
  });

  test('restores product stock when a pending order is cancelled', async ({
    page,
    api,
  }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const stocked = await seedProduct(api, adminToken, {
      name: `E2E Stock Product ${uniqueSuffix()}`,
      stockQuantity: 5,
      categoryId,
    });
    const addressId = await seedAddress(api, auth.accessToken);

    const stockOf = async (): Promise<number> => {
      const response = await api.get<{ stockQuantity: number }>(
        `/products/${stocked.id}`,
      );
      expect(response.status).toBe(200);
      return (response.body as { stockQuantity: number }).stockQuantity;
    };

    expect(await stockOf()).toBe(5);

    const order = await seedOrder(api, auth.accessToken, {
      productId: stocked.id,
      addressId,
      quantity: 1,
    });
    expect(await stockOf()).toBe(4);

    await page.goto(`/orders/${order.id}`);
    await page.getByRole('button', { name: 'Cancel order' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: 'Cancel order' }).click();
    await expect(
      page.locator('.badge', { hasText: 'Cancelled' }).first(),
    ).toBeVisible();

    await expect.poll(stockOf).toBe(5);
  });
});

test.describe('Customer account security', () => {
  test('registers through the sign-up form', async ({ page }) => {
    const email = uniqueEmail('e2e-register');

    await registerViaUi(page, {
      fullName: 'E2E Registered',
      email,
      password: TEST_PASSWORD,
    });

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText('E2E Registered')).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('changes the password and signs in with the new one', async ({
    page,
  }) => {
    const email = uniqueEmail('e2e-password');
    const newPassword = 'E2E-New-Password-2';

    await registerViaUi(page, {
      fullName: 'E2E Password',
      email,
      password: TEST_PASSWORD,
    });
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/change-password');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Change password' }),
    ).toBeVisible();

    await page.locator('input[name="currentPassword"]').fill(TEST_PASSWORD);
    await page.locator('input[name="newPassword"]').fill(newPassword);
    await page.locator('input[name="confirmPassword"]').fill(newPassword);
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByText('Your password has been changed.')).toBeVisible();

    await logoutViaUi(page);

    await passwordLogin(page, email, newPassword);
    await expect(page).toHaveURL(/\/$/);

    await logoutViaUi(page);

    await passwordLogin(page, email, TEST_PASSWORD);
    await expect(page.getByText('The email or password is incorrect.')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("cannot open another customer's order", async ({ page, api }) => {
    const auth = await apiLogin(api, shopper.email, shopper.password);
    const addressId = await seedAddress(api, auth.accessToken);
    const order = await seedOrder(api, auth.accessToken, {
      productId: product.id,
      addressId,
    });

    const outsider = await registerCustomerViaApi(api);
    expect(outsider.id).not.toBe(shopper.id);

    await page.goto('/login');
    await page.locator('input[name="email"]').fill(outsider.email);
    await page.locator('input[name="password"]').fill(outsider.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto(`/orders/${order.id}`);

    await expect(page.getByText('Order not found')).toBeVisible();
    await expect(
      page.getByText('This order does not exist or does not belong to your account.'),
    ).toBeVisible();
  });
});

/** Sign-in helper that does not assert the landing page (used for negative cases). */
async function passwordLogin(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
