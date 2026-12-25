import {
  PRODUCT_IMAGE_FIXTURE,
  TEST_PASSWORD,
  clearCart,
  ensureCategoryId,
  ensureProductId,
  expect,
  getAdminApiToken,
  loginAsAdmin,
  loginAsCustomer,
  registerCustomerViaApi,
  registerViaUi,
  seedAddress,
  seedOrder,
  seedProduct,
  test,
  uniqueEmail,
  uniqueSku,
  uniqueSuffix,
  uploadProductImageViaApi,
} from './test-helpers';

/**
 * Persistence checks.
 *
 * These tests answer one question: after the browser reloads and the whole SPA
 * boots again (which also re-runs the session refresh), is the data still
 * there? Every assertion is made against a fresh page load, never against the
 * state the browser already had in memory.
 */

test.describe('Persistence across reloads', () => {
  test('a product created in the admin UI is still listed after a reload', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const name = `P E2E Product ${uniqueSuffix()}`;

    await loginAsAdmin(page);
    await page.goto('/admin/products/new');
    await page.locator('#product-name').fill(name);
    await page.locator('#product-sku').fill(uniqueSku('PERSIST'));
    await page.locator('#product-price').fill('777');
    await page.locator('#product-stock').fill('6');
    await page.locator('#product-category').selectOption(String(categoryId));
    await page.getByRole('button', { name: 'Create product' }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);

    await page.reload();
    await expect(page).toHaveURL(/\/admin\/products$/);

    await page.locator('#product-search').fill(name);
    await expect(
      page.locator('.catalogue-card', { hasText: name }).getByText('Active'),
    ).toBeVisible();
  });

  test('a category created in the admin UI survives a reload', async ({
    page,
  }) => {
    const name = `P E2E Category ${uniqueSuffix()}`;

    await loginAsAdmin(page);
    await page.goto('/admin/categories');
    await page.getByRole('button', { name: 'New category' }).click();
    await page.locator('#category-name').fill(name);
    await page.getByRole('button', { name: 'Create category' }).click();
    await expect(
      page.locator('.catalogue-card__name', { hasText: name }),
    ).toBeVisible();

    await page.reload();

    await expect(
      page.locator('.catalogue-card__name', { hasText: name }),
    ).toBeVisible();
  });

  test('an uploaded product image is served and still loads after a reload', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const product = await seedProduct(api, adminToken, { categoryId });
    await uploadProductImageViaApi(
      api,
      adminToken,
      product.id,
      PRODUCT_IMAGE_FIXTURE,
    );

    await page.goto(`/products/${product.id}`);

    const image = page.locator('.product-detail__img');
    await expect(image).toBeVisible();

    const src = await image.getAttribute('src');
    expect(src).toMatch(/^\/uploads\/products\/.+\.png$/);

    // The file itself is served from disk, not embedded in the database.
    const direct = await page.request.get(src ?? '');
    expect(direct.status()).toBe(200);
    expect(direct.headers()['content-type']).toContain('image/png');

    await page.reload();
    const reloaded = page.locator('.product-detail__img');
    await expect(reloaded).toBeVisible();
    await expect
      .poll(() => reloaded.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('a registered customer session is restored after a reload', async ({
    page,
  }) => {
    const email = uniqueEmail('persist-session');

    await registerViaUi(page, {
      fullName: 'E2E Persist',
      email,
      password: TEST_PASSWORD,
    });
    await expect(page).toHaveURL(/\/$/);

    // A full reload throws away the in-memory token; the HttpOnly refresh
    // cookie plus the startup refresh must restore the session.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText('Name:')).toBeVisible();
    await expect(page.getByText('E2E Persist')).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('a customer profile change persists after a reload', async ({
    page,
  }) => {
    const email = uniqueEmail('persist-profile');

    await registerViaUi(page, {
      fullName: 'E2E Profile Before',
      email,
      password: TEST_PASSWORD,
    });
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/profile');
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.locator('#profile-first-name').fill('Persisted');
    await page.locator('#profile-last-name').fill('Shopper');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Profile updated successfully.')).toBeVisible();

    await page.reload();
    // StartupGate restores the HttpOnly-cookie session asynchronously before
    // protected routes render. Wait for the restored authenticated shell rather
    // than racing the profile assertion against the refresh request.
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Profile' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.locator('#profile-first-name')).toHaveValue('Persisted');
    await expect(page.locator('#profile-last-name')).toHaveValue('Shopper');
  });

  test('an order status change persists after a reload', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const customer = await registerCustomerViaApi(api);
    const addressId = await seedAddress(api, customer.accessToken);
    const productId = await ensureProductId(api, adminToken);
    const order = await seedOrder(api, customer.accessToken, {
      productId,
      addressId,
    });

    await loginAsAdmin(page);
    await page.goto(`/admin/orders/${order.id}`);
    await page.getByRole('button', { name: 'Confirmed', exact: true }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: 'Mark as Confirmed' }).click();
    await expect(
      page.getByText(`Order #${order.id} is now Confirmed.`),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      `Order #${order.id}`,
    );
    await expect(
      page.locator('.badge', { hasText: 'Confirmed' }).first(),
    ).toBeVisible();
    // A Confirmed order can still move forward; the status stayed persisted.
    await expect(
      page.getByRole('button', { name: 'Shipped', exact: true }),
    ).toBeVisible();
  });

  test('an order placed through checkout is still there after a reload', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const productId = await ensureProductId(api, adminToken);
    const customer = await registerCustomerViaApi(api);
    await seedAddress(api, customer.accessToken);

    await clearCart(api, customer.accessToken);
    const added = await api.post(
      '/cart/me/items',
      { productId, quantity: 1 },
      customer.accessToken,
    );
    expect(added.status).toBe(201);

    await loginAsCustomer(page, customer.email, customer.password);
    await page.goto('/checkout');
    await page.locator('input[name="shippingAddress"]').first().check();
    await page.getByRole('button', { name: 'Place order' }).click();

    await expect(page).toHaveURL(/\/orders\/\d+$/);
    const orderUrl = page.url();
    const orderId = Number(orderUrl.split('/').pop());
    expect(Number.isInteger(orderId)).toBe(true);

    await page.reload();

    await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `Order #${orderId}`,
    );

    await page.goto('/orders');
    await expect(
      page.locator('.order-card__id', { hasText: `Order #${orderId}` }),
    ).toBeVisible();
  });

  test('an admin-created product appears on the storefront after a reload', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const name = `P E2E Public ${uniqueSuffix()}`;

    await loginAsAdmin(page);
    await page.goto('/admin/products/new');
    await page.locator('#product-name').fill(name);
    await page.locator('#product-sku').fill(uniqueSku('PUBLIC'));
    await page.locator('#product-price').fill('321');
    await page.locator('#product-stock').fill('9');
    await page.locator('#product-category').selectOption(String(categoryId));
    await page.getByRole('button', { name: 'Create product' }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);

    // Public page, fresh load: the product must be readable by a guest.
    await page.goto('/products');
    await page.locator('#product-search').fill(name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();

    const card = page.locator('.product-card', { hasText: name });
    await expect(card).toBeVisible();

    // A reload drops the in-memory search box, so type the same search again:
    // the product must still be found in the persisted catalogue.
    await page.reload();
    await page.locator('#product-search').fill(name);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('.product-card', { hasText: name })).toBeVisible();

    // Its public details page must also load after a reload.
    await page.locator('.product-card__name a', { hasText: name }).click();
    await expect(page.locator('.product-detail__name')).toHaveText(name);
    await page.reload();
    await expect(page.locator('.product-detail__name')).toHaveText(name);
  });
});
