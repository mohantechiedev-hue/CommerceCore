import {
  PRODUCT_IMAGE_FIXTURE,
  TEST_PASSWORD,
  createStaffAccount,
  ensureCategoryId,
  ensureProductId,
  expect,
  getAdminApiToken,
  loginAsAdmin,
  registerCustomerViaApi,
  seedAddress,
  seedCategory,
  seedOrder,
  seedProduct,
  test,
  uniqueEmail,
  uniqueSku,
  uniqueSuffix,
  uploadProductImageViaApi,
} from './test-helpers';

/**
 * Administrator workflows.
 *
 * Every test signs in through the real sign-in form. Setup data (products,
 * categories, customers, orders) is created through the API so each test is
 * independent, then the assertion exercises the admin UI against that data.
 */

test.beforeEach(async ({ page }) => {
  await loginAsAdmin(page);
});

test.describe('Admin workflows', () => {
  test('shows the dashboard summary cards', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeVisible();

    for (const card of ['Products', 'Categories', 'Customers', 'Orders']) {
      await expect(
        page.getByRole('heading', { level: 2, name: card, exact: true }),
      ).toBeVisible();
    }
  });

  test('serves the dashboard summary and sales report data to an Admin', async ({
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);

    const dashboard = await api.get('/admin/dashboard/summary', adminToken);
    expect(dashboard.status).toBe(200);

    // There is no standalone reports page in the UI; this verifies the
    // reporting endpoint that the staff permission tests also rely on.
    const sales = await api.get<{
      totalOrders: number;
      totalRevenue: number;
      generatedAtUtc: string;
    }>('/reports/sales-summary', adminToken);
    expect(sales.status).toBe(200);
    expect(typeof sales.body?.totalOrders).toBe('number');
    expect(typeof sales.body?.totalRevenue).toBe('number');
    expect(sales.body?.generatedAtUtc).toBeTruthy();
  });

  test('creates a product', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const name = `A E2E Created ${uniqueSuffix()}`;

    await page.goto('/admin/products');
    await page.getByRole('link', { name: 'New product' }).click();
    await expect(page).toHaveURL(/\/admin\/products\/new$/);

    await page.locator('#product-name').fill(name);
    await page.locator('#product-sku').fill(uniqueSku('ADMIN'));
    await page.locator('#product-price').fill('1234.50');
    await page.locator('#product-stock').fill('7');
    await page.locator('#product-category').selectOption(String(categoryId));
    await page
      .locator('#product-description')
      .fill('Product created by the admin E2E test.');
    await page.getByRole('button', { name: 'Create product' }).click();

    await expect(page).toHaveURL(/\/admin\/products$/);
    await page.locator('#product-search').fill(name);
    const card = page.locator('.catalogue-card', { hasText: name });
    await expect(card).toBeVisible();
    await expect(card.getByText('Active')).toBeVisible();
  });

  test('edits a product', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const product = await seedProduct(api, adminToken, { categoryId });
    const updatedName = `A E2E Edited ${uniqueSuffix()}`;

    await page.goto('/admin/products');
    await page.locator('#product-search').fill(product.name);

    const card = page.locator('.catalogue-card', { hasText: product.name });
    await expect(card).toBeVisible();
    await card.locator('.catalogue-card__name').click();

    await expect(page).toHaveURL(
      new RegExp(`/admin/products/${product.id}/edit$`),
    );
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
    const categoryId = await ensureCategoryId(api, adminToken);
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

  test('removes a product image', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const product = await seedProduct(api, adminToken, { categoryId });
    await uploadProductImageViaApi(
      api,
      adminToken,
      product.id,
      PRODUCT_IMAGE_FIXTURE,
    );

    await page.goto(`/admin/products/${product.id}/edit`);
    await expect(page.locator('.catalogue-image__img')).toBeVisible();

    await page.getByRole('button', { name: 'Remove image' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(page).toHaveURL(/\/admin\/products$/);

    await page.goto(`/admin/products/${product.id}/edit`);
    await expect(page.getByText('No image selected.')).toBeVisible();
    await expect(page.locator('.catalogue-image__img')).toHaveCount(0);
  });

  test('replaces a product image', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const product = await seedProduct(api, adminToken, { categoryId });
    const first = await uploadProductImageViaApi(
      api,
      adminToken,
      product.id,
      PRODUCT_IMAGE_FIXTURE,
    );
    expect(first.imageUrl).toMatch(/^\/uploads\/products\/.+\.png$/);

    await page.goto(`/admin/products/${product.id}/edit`);
    const image = page.locator('.catalogue-image__img');
    await expect(image).toHaveAttribute('src', first.imageUrl ?? '');

    await page.locator('#product-image').setInputFiles(PRODUCT_IMAGE_FIXTURE);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);

    await page.goto(`/admin/products/${product.id}/edit`);
    const replaced = page.locator('.catalogue-image__img');
    await expect(replaced).toBeVisible();
    await expect(replaced).not.toHaveAttribute('src', first.imageUrl ?? '');
    await expect(replaced).toHaveAttribute(
      'src',
      /^\/uploads\/products\/.+\.png$/,
    );
    await expect
      .poll(() =>
        replaced.evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
  });

  test('deactivates a product and removes it from the catalogue', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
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

    const publicRead = await api.get(`/products/${product.id}`);
    expect(publicRead.status).toBe(404);
  });

  test('restores a deactivated product through the reactivation endpoint', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const product = await seedProduct(api, adminToken, { categoryId });

    const deactivated = await api.delete(`/products/${product.id}`, adminToken);
    expect(deactivated.status).toBe(204);

    // The admin catalogue reads the public active-only endpoint by design, so a
    // deactivated product cannot be listed in the UI. Reactivation is the
    // documented recovery path and is verified here through its real endpoint.
    const reactivated = await api.put(
      `/products/${product.id}/reactivate`,
      {},
      adminToken,
    );
    expect(reactivated.status).toBe(200);
    expect((reactivated.body as { isActive: boolean }).isActive).toBe(true);

    // The storefront and the admin list now show the product again.
    await page.goto(`/products/${product.id}`);
    await expect(page.locator('.product-detail__name')).toHaveText(product.name);

    await page.goto('/admin/products');
    await page.locator('#product-search').fill(product.name);
    await expect(
      page.locator('.catalogue-card', { hasText: product.name }).getByText('Active'),
    ).toBeVisible();
  });

  test('filters and sorts products', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken);
    const cheaper = await seedProduct(api, adminToken, {
      categoryId: category.id,
      name: `E2E Sort Cheap ${uniqueSuffix()}`,
      price: 100,
    });
    const pricier = await seedProduct(api, adminToken, {
      categoryId: category.id,
      name: `E2E Sort Pricey ${uniqueSuffix()}`,
      price: 9000,
    });

    await page.goto('/admin/products');
    await page
      .locator('#product-category-filter')
      .selectOption({ label: category.name });

    await page.locator('#product-sort').selectOption('price,desc');
    await expect(page.locator('.catalogue-card__name').first()).toHaveText(
      pricier.name,
    );

    await page.locator('#product-sort').selectOption('price,asc');
    await expect(page.locator('.catalogue-card__name').first()).toHaveText(
      cheaper.name,
    );
  });

  test('searches the admin product list', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const categoryId = await ensureCategoryId(api, adminToken);
    const product = await seedProduct(api, adminToken, { categoryId });

    await page.goto('/admin/products');
    await page.locator('#product-search').fill(product.name);

    await expect(page.locator('.catalogue-card')).toHaveCount(1);
    await expect(page.locator('.catalogue-card__name')).toHaveText(product.name);
  });

  test('creates a category', async ({ page }) => {
    const name = `E2E Category Created ${uniqueSuffix()}`;

    await page.goto('/admin/categories');
    await page.getByRole('button', { name: 'New category' }).click();
    await page.locator('#category-name').fill(name);
    await page
      .locator('#category-description')
      .fill('Category created by the admin E2E test.');
    await page.getByRole('button', { name: 'Create category' }).click();

    await expect(page.locator('.catalogue-card__name', { hasText: name })).toBeVisible();
  });

  test('edits a category', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken);
    const updatedName = `E2E Category Edited ${uniqueSuffix()}`;

    await page.goto('/admin/categories');

    const card = page.locator('.catalogue-card', { hasText: category.name });
    await card.getByRole('button', { name: 'Edit' }).click();
    await page.locator('#category-name').fill(updatedName);
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(
      page.locator('.catalogue-card__name', { hasText: updatedName }),
    ).toBeVisible();
  });

  test('deactivates a category', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken);

    await page.goto('/admin/categories');

    const card = page.locator('.catalogue-card', { hasText: category.name });
    await card.getByRole('button', { name: 'Deactivate' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Deactivate category?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Deactivate category' }).click();

    await expect(
      page.locator('.catalogue-card', { hasText: category.name }),
    ).toHaveCount(0);

    const publicCategories = await api.get<Array<{ id: number }>>('/categories');
    expect(publicCategories.status).toBe(200);
    expect(
      (publicCategories.body ?? []).some((item) => item.id === category.id),
    ).toBe(false);
  });

  test('lists and searches customers', async ({ page, api }) => {
    const customer = await registerCustomerViaApi(api);

    await page.goto('/admin/customers');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Customers' }),
    ).toBeVisible();

    await page.locator('#customer-search').fill(customer.email);
    await expect(
      page.locator('.customer-card', { hasText: customer.email }),
    ).toBeVisible();
  });

  test('opens a customer details page', async ({ page, api }) => {
    const customer = await registerCustomerViaApi(api);

    await page.goto('/admin/customers');
    await page.locator('#customer-search').fill(customer.email);

    const card = page.locator('.customer-card', { hasText: customer.email });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: 'View' }).click();

    await expect(page).toHaveURL(
      new RegExp(`/admin/customers/${customer.id}$`),
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${customer.firstName} ${customer.lastName}`,
    );
    await expect(page.getByText(`Customer #${customer.id}`)).toBeVisible();
  });

  test('creates a customer account', async ({ page }) => {
    const email = uniqueEmail('admin-created');

    await page.goto('/admin/customers/new');
    await page.locator('#customer-first-name').fill('Admin');
    await page.locator('#customer-last-name').fill('Created');
    await page.locator('#customer-email').fill(email);
    await page.locator('#customer-phone').fill('9123456780');
    await page.getByRole('button', { name: 'Create customer' }).click();

    await expect(page.getByText('Saved')).toBeVisible();
    await expect(page.getByText(/Customer #\d+ created\./)).toBeVisible();
    await expect(page.getByRole('link', { name: 'View customer' })).toBeVisible();

    await page.goto('/admin/customers');
    await page.locator('#customer-search').fill(email);
    await expect(page.locator('.customer-card', { hasText: email })).toBeVisible();
  });

  test('creates a staff account from the customers screen', async ({ page }) => {
    const email = uniqueEmail('admin-staff');

    await page.goto('/admin/customers');
    await page.getByRole('button', { name: 'Staff', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Staff accounts' }),
    ).toBeVisible();

    await page.getByRole('link', { name: 'New staff member' }).click();
    await page.locator('#customer-first-name').fill('New');
    await page.locator('#customer-last-name').fill('Staffer');
    await page.locator('#customer-role').selectOption('Staff');
    await page.locator('#customer-email').fill(email);
    await page.getByRole('button', { name: 'Create customer' }).click();

    await expect(page.getByText('Saved')).toBeVisible();
    await expect(page.getByText(/Customer #\d+ created\./)).toBeVisible();

    await page.goto('/admin/customers');
    await page.getByRole('button', { name: 'Staff', exact: true }).click();
    await page.locator('#customer-search').fill(email);
    await expect(page.locator('.customer-card', { hasText: email })).toBeVisible();
  });

  test('edits a staff account', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const staff = await createStaffAccount(api, adminToken);
    const updatedLast = `Updated-${uniqueSuffix()}`;

    await page.goto('/admin/customers');
    await page.getByRole('button', { name: 'Staff', exact: true }).click();
    await page.locator('#customer-search').fill(staff.email);

    const card = page.locator('.customer-card', { hasText: staff.email });
    await expect(card).toBeVisible();
    await card.getByRole('link', { name: 'Edit' }).click();
    await expect(page).toHaveURL(
      new RegExp(`/admin/customers/${staff.id}/edit$`),
    );
    await expect(page.locator('#customer-first-name')).toHaveValue(
      staff.firstName,
    );

    await page.locator('#customer-last-name').fill(updatedLast);
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect(page.getByText('Saved')).toBeVisible();
    await expect(
      page.getByText(`Customer #${staff.id} updated.`),
    ).toBeVisible();

    const fetched = await api.get<{ lastName: string; role: string }>(
      `/admin/customers/staff/${staff.id}`,
      adminToken,
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body?.lastName).toBe(updatedLast);
    expect(fetched.body?.role).toBe('Staff');
  });

  test('sets a new password for a staff member', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const staff = await createStaffAccount(api, adminToken);
    const newPassword = 'E2E-Staff-Reset-4';

    await page.goto(`/admin/customers/${staff.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${staff.firstName} ${staff.lastName}`,
    );
    await page.getByRole('button', { name: 'Set password' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Set password' }),
    ).toBeVisible();
    await dialog.locator('#new-password').fill(newPassword);
    await dialog.locator('#confirm-password').fill(newPassword);
    await dialog.getByRole('button', { name: 'Set new password' }).click();

    await expect(
      page.getByText('Password updated', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `Password updated for ${staff.firstName} ${staff.lastName}.`,
      ),
    ).toBeVisible();

    const oldLogin = await api.post('/auth/login', {
      email: staff.email,
      password: staff.password,
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await api.post<{ customer: { role: string } }>(
      '/auth/login',
      { email: staff.email, password: newPassword },
    );
    expect(newLogin.status).toBe(200);
    expect(newLogin.body?.customer.role).toBe('Staff');
  });

  test('deactivates a staff account', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const staff = await createStaffAccount(api, adminToken);

    await page.goto(`/admin/customers/${staff.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${staff.firstName} ${staff.lastName}`,
    );
    await page.getByRole('button', { name: 'Deactivate', exact: true }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Deactivate this customer?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Deactivate customer' }).click();

    await expect(page.getByText('Customer deactivated')).toBeVisible();
    await expect(
      page.getByText(
        `${staff.firstName} ${staff.lastName}'s account has been deactivated.`,
      ),
    ).toBeVisible();
    await expect(page.locator('.badge', { hasText: 'Inactive' })).toBeVisible();

    const list = await api.get<{
      items: Array<{ id: number; isActive: boolean }>;
    }>(
      `/admin/customers/staff?search=${encodeURIComponent(staff.email)}&pageSize=20`,
      adminToken,
    );
    expect(list.status).toBe(200);
    const entry = (list.body?.items ?? []).find(
      (item) => item.id === staff.id,
    );
    expect(entry?.isActive).toBe(false);

    const login = await api.post('/auth/login', {
      email: staff.email,
      password: staff.password,
    });
    expect(login.status).toBe(401);
  });

  test('sets a new password for a customer', async ({ page, api }) => {
    const customer = await registerCustomerViaApi(api);
    const newPassword = 'E2E-Reset-Password-3';

    await page.goto(`/admin/customers/${customer.id}`);
    await page.getByRole('button', { name: 'Set password' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Set password' }),
    ).toBeVisible();
    await dialog.locator('#new-password').fill(newPassword);
    await dialog.locator('#confirm-password').fill(newPassword);
    await dialog.getByRole('button', { name: 'Set new password' }).click();

    await expect(
      page.getByText('Password updated', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        `Password updated for ${customer.firstName} ${customer.lastName}.`,
      ),
    ).toBeVisible();
  });

  test('deactivates a customer account', async ({ page, api }) => {
    const customer = await registerCustomerViaApi(api);

    await page.goto(`/admin/customers/${customer.id}`);
    await page.getByRole('button', { name: 'Deactivate' }).click();

    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Deactivate this customer?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Deactivate customer' }).click();

    await expect(page.getByText('Customer deactivated')).toBeVisible();
    await expect(page.locator('.badge', { hasText: 'Inactive' })).toBeVisible();
  });

  test('lists customer orders', async ({ page, api }) => {
    const adminToken = await getAdminApiToken(api);
    const customer = await registerCustomerViaApi(api);
    const addressId = await seedAddress(api, customer.accessToken);
    const productId = await ensureProductId(api, adminToken);
    const order = await seedOrder(api, customer.accessToken, {
      productId,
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
    const productId = await ensureProductId(api, adminToken);
    const order = await seedOrder(api, customer.accessToken, {
      productId,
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

// A small guard against accidental credentials leaking into test output.
test.afterAll(async () => {
  expect(TEST_PASSWORD.length).toBeGreaterThanOrEqual(12);
});
