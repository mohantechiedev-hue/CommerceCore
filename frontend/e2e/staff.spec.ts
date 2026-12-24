import {
  PRODUCT_IMAGE_FIXTURE,
  TEST_PASSWORD,
  apiLogin,
  createStaffAccount,
  ensureCategoryId,
  expect,
  getAdminApiToken,
  loginAsStaff,
  registerCustomerViaApi,
  seedAddress,
  seedCategory,
  seedOrder,
  seedProduct,
  test,
  uniqueSku,
  uniqueSuffix,
  withApiContext,
} from './test-helpers';
import type { ProductSeed, StaffAccount } from './test-helpers';

/**
 * Staff workflows and permission boundaries.
 *
 * The staff account is created the same way a real one is: an administrator
 * creates it and then sets its password. Every test signs in through the real
 * sign-in form, because the access token only ever lives in browser memory.
 *
 * The permission tests are the interesting part. Hiding a nav link is a
 * convenience, not a security control, so the API assertions below prove the
 * server rejects what the UI hides.
 */

let staff: StaffAccount;
let categoryId: number;

test.beforeAll(async () => {
  await withApiContext(async (api) => {
    const adminToken = await getAdminApiToken(api);
    staff = await createStaffAccount(api, adminToken);
    categoryId = await ensureCategoryId(api, adminToken);
  });
});

test.describe('Staff workflows', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsStaff(page, staff.email, staff.password);
  });

  test('reaches the admin dashboard after signing in', async ({ page }) => {
    await page.goto('/admin');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Products', exact: true }),
    ).toBeVisible();
  });

  test('does not see customer management and cannot open it', async ({
    page,
  }) => {
    await page.goto('/admin');

    const nav = page.getByRole('navigation', { name: 'Admin' });
    await expect(nav.getByRole('link', { name: 'Products' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Orders' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Customers' })).toHaveCount(0);

    // The route guard sends a signed-in staff member to the storefront.
    await page.goto('/admin/customers');
    await expect(page).toHaveURL(/\/$/);
  });

  test('creates a product', async ({ page }) => {
    const name = `S E2E Created ${uniqueSuffix()}`;

    await page.goto('/admin/products/new');
    await page.locator('#product-name').fill(name);
    await page.locator('#product-sku').fill(uniqueSku('STAFF'));
    await page.locator('#product-price').fill('250');
    await page.locator('#product-stock').fill('4');
    await page.locator('#product-category').selectOption(String(categoryId));
    await page.getByRole('button', { name: 'Create product' }).click();

    await expect(page).toHaveURL(/\/admin\/products$/);
    await page.locator('#product-search').fill(name);
    await expect(
      page.locator('.catalogue-card', { hasText: name }).getByText('Active'),
    ).toBeVisible();
  });

  test('edits a product', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const product = await seedProduct(api, adminToken, { categoryId });
    const updatedName = `S E2E Edited ${uniqueSuffix()}`;

    await page.goto(`/admin/products/${product.id}/edit`);
    await page.locator('#product-name').fill(updatedName);
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(/\/admin\/products$/);
    await page.locator('#product-search').fill(updatedName);
    await expect(
      page.locator('.catalogue-card', { hasText: updatedName }),
    ).toBeVisible();
  });

  test('uploads a product image', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const product = await seedProduct(api, adminToken, { categoryId });

    await page.goto(`/admin/products/${product.id}/edit`);
    await page.locator('#product-image').setInputFiles(PRODUCT_IMAGE_FIXTURE);
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(/\/admin\/products$/);

    await page.goto(`/admin/products/${product.id}/edit`);
    const image = page.locator('.catalogue-image__img');
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /\/uploads\/products\/.+\.png$/);
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('deactivates a product', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const product = await seedProduct(api, adminToken, { categoryId });

    await page.goto('/admin/products');
    await page.locator('#product-search').fill(product.name);

    const card = page.locator('.catalogue-card', { hasText: product.name });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Deactivate' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Deactivate product?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Deactivate product' }).click();

    await expect(
      page.locator('.catalogue-card', { hasText: product.name }),
    ).toHaveCount(0);
  });

  test('creates a category', async ({ page }) => {
    const name = `S E2E Category ${uniqueSuffix()}`;

    await page.goto('/admin/categories');
    await page.getByRole('button', { name: 'New category' }).click();
    await page.locator('#category-name').fill(name);
    await page.getByRole('button', { name: 'Create category' }).click();

    await expect(
      page.locator('.catalogue-card__name', { hasText: name }),
    ).toBeVisible();
  });

  test('edits a category', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken);
    const updatedName = `S E2E Category Edited ${uniqueSuffix()}`;

    await page.goto('/admin/categories');
    await page
      .locator('.catalogue-card', { hasText: category.name })
      .getByRole('button', { name: 'Edit' })
      .click();

    await page.locator('#category-name').fill(updatedName);
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(
      page.locator('.catalogue-card__name', { hasText: updatedName }),
    ).toBeVisible();
  });

  test('lists customer orders', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const customer = await registerCustomerViaApi(api);
    const addressId = await seedAddress(api, customer.accessToken);
    const product: ProductSeed = await seedProduct(api, adminToken, {
      categoryId,
    });
    const order = await seedOrder(api, customer.accessToken, {
      productId: product.id,
      addressId,
    });

    await page.goto('/admin/orders');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Orders' }),
    ).toBeVisible();
    await expect(
      page.locator('.order-card__id', { hasText: `Order #${order.id}` }),
    ).toBeVisible();
  });

  test('updates an order status', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const customer = await registerCustomerViaApi(api);
    const addressId = await seedAddress(api, customer.accessToken);
    const product = await seedProduct(api, adminToken, { categoryId });
    const order = await seedOrder(api, customer.accessToken, {
      productId: product.id,
      addressId,
    });

    await page.goto(`/admin/orders/${order.id}`);
    await page.getByRole('button', { name: 'Confirmed', exact: true }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Change order status' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Mark as Confirmed' }).click();

    await expect(page.getByText('Status updated')).toBeVisible();
    await expect(
      page.getByText(`Order #${order.id} is now Confirmed.`),
    ).toBeVisible();
  });
});

test.describe('Staff API permissions', () => {
  test('can read the dashboard and the sales summary', async ({ api }) => {
    const staffAuth = await apiLogin(api, staff.email, staff.password);

    const dashboard = await api.get(
      '/admin/dashboard/summary',
      staffAuth.accessToken,
    );
    expect(dashboard.status).toBe(200);

    const sales = await api.get('/reports/sales-summary', staffAuth.accessToken);
    expect(sales.status).toBe(200);
  });

  test('is rejected by the admin-only customer endpoints', async ({ api }) => {
    const staffAuth = await apiLogin(api, staff.email, staff.password);

    const list = await api.get('/admin/customers', staffAuth.accessToken);
    expect(list.status).toBe(403);

    const create = await api.post(
      '/admin/customers/staff',
      {
        email: `blocked-${uniqueSuffix()}@e2e.commercecore.test`,
        firstName: 'Blocked',
        lastName: 'Staff',
      },
      staffAuth.accessToken,
    );
    expect(create.status).toBe(403);
  });

  test('cannot manage staff accounts or elevate its own role', async ({
    api,
  }) => {
    const staffAuth = await apiLogin(api, staff.email, staff.password);

    const staffList = await api.get(
      '/admin/customers/staff',
      staffAuth.accessToken,
    );
    expect(staffList.status).toBe(403);

    const updateStaff = await api.put(
      `/admin/customers/staff/${staff.id}`,
      { lastName: 'Changed', role: 'Admin' },
      staffAuth.accessToken,
    );
    expect(updateStaff.status).toBe(403);

    const deactivateStaff = await api.delete(
      `/admin/customers/staff/${staff.id}`,
      staffAuth.accessToken,
    );
    expect(deactivateStaff.status).toBe(403);

    const staffPassword = await api.post(
      `/admin/customers/staff/${staff.id}/set-password`,
      { newPassword: 'E2E-Changed-Password-9' },
      staffAuth.accessToken,
    );
    expect(staffPassword.status).toBe(403);

    // The generic admin customer routes must reject a staff caller too.
    const elevate = await api.put(
      `/customers/${staff.id}`,
      {
        firstName: staff.firstName,
        lastName: staff.lastName,
        email: staff.email,
        phone: null,
        role: 'Admin',
      },
      staffAuth.accessToken,
    );
    expect(elevate.status).toBe(403);

    const deactivate = await api.delete(
      `/customers/${staff.id}`,
      staffAuth.accessToken,
    );
    expect(deactivate.status).toBe(403);

    // The rejected attempts changed nothing: the account still signs in as
    // Staff and has not been deactivated.
    const relogin = await apiLogin(api, staff.email, staff.password);
    expect(relogin.customer.role).toBe('Staff');
  });

  test('customer and anonymous callers are rejected too', async ({ api }) => {
    const customer = await registerCustomerViaApi(api);

    const customerSales = await api.get(
      '/reports/sales-summary',
      customer.accessToken,
    );
    expect(customerSales.status).toBe(403);

    const customerDashboard = await api.get(
      '/admin/dashboard/summary',
      customer.accessToken,
    );
    expect(customerDashboard.status).toBe(403);

    const anonymousDashboard = await api.get('/admin/dashboard/summary');
    expect(anonymousDashboard.status).toBe(401);

    const anonymousOrders = await api.get('/orders/me');
    expect(anonymousOrders.status).toBe(401);
  });
});

/**
 * Guard: the staff password is a test-only value and must stay long enough for
 * the backend's 12-character minimum.
 */
test.afterAll(() => {
  expect(TEST_PASSWORD.length).toBeGreaterThanOrEqual(12);
});
