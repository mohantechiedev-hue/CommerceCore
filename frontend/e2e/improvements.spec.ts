import type { Page } from '@playwright/test';

import {
  PRODUCT_IMAGE_FIXTURE,
  createStaffAccount,
  expect,
  getAdminApiToken,
  loginAsAdmin,
  loginAsCustomer,
  loginAsStaff,
  registerCustomerViaApi,
  seedCategory,
  seedProduct,
  test,
  uploadProductImageViaApi,
} from './test-helpers';
import type { ProductSeed } from './test-helpers';

/**
 * Coverage for the improvement pass: role-aware navigation and homepage
 * state, the Reports UI, account activation workflows, product reactivation,
 * Clear Cart and responsive layouts.
 *
 * Every test creates its own accounts/products/categories with unique names so
 * it does not depend on or mutate existing data.
 */

function header(page: Page) {
  return page.locator('.site-header');
}

function mainNav(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('Role-aware homepage and navigation', () => {
  test('guest sees public navigation, real catalogue data and auth actions', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(
      page.getByRole('heading', { level: 1 }),
    ).toContainText('Power Your Next Innovation.');

    const nav = mainNav(page);
    await expect(nav.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Products' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Cart' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'My orders' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Customers' })).toHaveCount(0);

    await expect(
      header(page).getByRole('link', { name: 'Sign in' }),
    ).toBeVisible();
    await expect(
      header(page).getByRole('link', { name: 'Create account' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Sign out' }),
    ).toHaveCount(0);

    await expect(
      page.getByRole('link', { name: 'Browse products' }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Create an account' }),
    ).toBeVisible();

    // Real featured products and categories from the public API.
    await expect(
      page.locator('.home-product-grid .product-card').first(),
    ).toBeVisible();
    const categoryLink = page.locator('.home-category-card').first();
    await expect(categoryLink).toBeVisible();
    const categoryHref = await categoryLink.getAttribute('href');
    expect(categoryHref).toMatch(/^\/products\?category=\d+$/);

    // Following a category card opens the catalogue pre-filtered.
    const categoryId = new URL(categoryHref!, 'https://localhost').searchParams.get(
      'category',
    );
    await categoryLink.click();
    await expect(page).toHaveURL(
      new RegExp(`/products\\?category=${categoryId}$`),
    );
    await expect(
      page.getByRole('heading', { level: 1, name: 'Products' }),
    ).toBeVisible();
    await expect(page.locator('#product-category')).toHaveValue(categoryId!);

    // The footer is role-aware too.
    const footer = page.getByRole('navigation', { name: 'Footer' });
    await expect(footer.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(
      footer.getByRole('link', { name: 'Create account' }),
    ).toBeVisible();
  });

  test('customer sees shopper navigation and the session is restored after reload', async ({
    page,
    api,
  }) => {
    const customer = await registerCustomerViaApi(api);
    await loginAsCustomer(page, customer.email, customer.password);

    const nav = mainNav(page);
    await expect(nav.getByRole('link', { name: 'Cart' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'My orders' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Profile' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Dashboard' })).toHaveCount(0);

    const siteHeader = header(page);
    await expect(
      siteHeader.getByRole('button', { name: 'Sign out' }),
    ).toBeVisible();
    await expect(siteHeader.getByRole('link', { name: 'Sign in' })).toHaveCount(
      0,
    );
    await expect(
      siteHeader.getByRole('link', { name: 'Create account' }),
    ).toHaveCount(0);

    // Auth-aware hero call to action for a customer.
    await expect(
      page.getByRole('link', { name: 'View my orders' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Create an account' }),
    ).toHaveCount(0);

    // Reload restores the real session before the header is rendered.
    await page.reload();
    await expect(
      mainNav(page).getByRole('link', { name: 'Cart' }),
    ).toBeVisible();
    await expect(
      header(page).getByRole('button', { name: 'Sign out' }),
    ).toBeVisible();
    await expect(
      header(page).getByRole('link', { name: 'Sign in' }),
    ).toHaveCount(0);

    // The same role state is used on other public pages.
    await page.goto('/products');
    await expect(
      header(page).getByRole('button', { name: 'Sign out' }),
    ).toBeVisible();
    await expect(mainNav(page).getByRole('link', { name: 'Cart' })).toBeVisible();
    await expect(
      header(page).getByRole('link', { name: 'Create account' }),
    ).toHaveCount(0);
  });

  test('staff sees dashboard navigation without customer management', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const staff = await createStaffAccount(api, adminToken);

    await loginAsStaff(page, staff.email, staff.password);

    const nav = mainNav(page);
    await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Products' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Customers' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'My orders' })).toHaveCount(0);

    await expect(
      header(page).getByRole('button', { name: 'Sign out' }),
    ).toBeVisible();
    await expect(
      header(page).getByRole('link', { name: 'Create account' }),
    ).toHaveCount(0);
    await expect(
      header(page).getByRole('link', { name: 'Sign in' }),
    ).toHaveCount(0);

    // Staff hero call to action points to the dashboard.
    await expect(
      page.getByRole('link', { name: /Open dashboard/ }),
    ).toBeVisible();

    await page.goto('/admin');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toBeVisible();
    const adminNav = page.getByRole('navigation', { name: 'Admin' });
    await expect(adminNav.getByRole('link', { name: 'Reports' })).toBeVisible();
    await expect(adminNav.getByRole('link', { name: 'Products' })).toBeVisible();
    await expect(adminNav.getByRole('link', { name: 'Customers' })).toHaveCount(
      0,
    );
    await expect(page.locator('.admin-header')).toContainText(
      'CommerceCore staff',
    );
  });

  test('admin sees dashboard and customer management navigation', async ({
    page,
  }) => {
    await loginAsAdmin(page);

    const adminNav = page.getByRole('navigation', { name: 'Admin' });
    await expect(adminNav.getByRole('link', { name: 'Customers' })).toBeVisible();
    await expect(adminNav.getByRole('link', { name: 'Reports' })).toBeVisible();
    await expect(page.locator('.admin-header')).toContainText(
      'CommerceCore admin',
    );

    await page.goto('/');
    const nav = mainNav(page);
    await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Customers' })).toBeVisible();
    await expect(
      header(page).getByRole('button', { name: 'Sign out' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Open dashboard/ }),
    ).toBeVisible();
  });
});

test.describe('Reports UI', () => {
  test('admin opens the reports page, sees real API data and refreshes it', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const summaryResult = await api.get<{
      totalOrders: number;
      ordersByStatus: Record<string, number>;
    }>('/reports/sales-summary', adminToken);
    expect(summaryResult.status).toBe(200);
    const summary = summaryResult.body!;

    await loginAsAdmin(page);
    await page
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'Reports' })
      .click();

    await expect(page).toHaveURL(/\/admin\/reports$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Reports' }),
    ).toBeVisible();

    const ordersCard = page.locator('.dashboard-card', {
      hasText: 'Total orders',
    });
    await expect(ordersCard).toBeVisible();
    await expect(ordersCard.locator('.dashboard-card__value')).toHaveText(
      String(summary.totalOrders),
    );
    await expect(
      page.locator('.dashboard-card', { hasText: 'Total revenue' }),
    ).toBeVisible();

    if (summary.totalOrders > 0) {
      await expect(page.locator('.reports-status-row')).toHaveCount(5);
      await expect(page.getByText(/Generated/)).toBeVisible();
    } else {
      await expect(page.getByText('No orders to report yet')).toBeVisible();
    }

    const refresh = page.getByRole('button', { name: 'Refresh' });
    await expect(refresh).toBeVisible();
    await refresh.click();
    await expect(refresh).toBeEnabled();
    await expect(
      page.getByRole('navigation', { name: 'Admin' }).getByRole('link', {
        name: 'Reports',
      }),
    ).toHaveClass(/is-active/);
  });

  test('staff can open reports while customers and guests cannot read them', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const staff = await createStaffAccount(api, adminToken);
    const customer = await registerCustomerViaApi(api);

    await loginAsStaff(page, staff.email, staff.password);
    await page.goto('/admin');

    const adminNav = page.getByRole('navigation', { name: 'Admin' });
    await expect(adminNav.getByRole('link', { name: 'Customers' })).toHaveCount(
      0,
    );
    await adminNav.getByRole('link', { name: 'Reports' }).click();

    await expect(page).toHaveURL(/\/admin\/reports$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Reports' }),
    ).toBeVisible();
    await expect(
      page.locator('.dashboard-card', { hasText: 'Total orders' }),
    ).toBeVisible();

    // The backend remains the authority for report permissions.
    const forbidden = await api.get(
      '/reports/sales-summary',
      customer.accessToken,
    );
    expect(forbidden.status).toBe(403);

    const anonymous = await api.get('/reports/sales-summary');
    expect(anonymous.status).toBe(401);
  });
});

test.describe('Account activation workflows', () => {
  test('admin deactivates and reactivates a customer from the details page', async ({
    page,
    api,
  }) => {
    const customer = await registerCustomerViaApi(api);
    const fullName = `${customer.firstName} ${customer.lastName}`;
    await loginAsAdmin(page);

    await page.goto(`/admin/customers/${customer.id}`);
    await expect(
      page.getByRole('heading', { level: 1, name: fullName }),
    ).toBeVisible();
    await expect(page.getByText(`Customer #${customer.id}`)).toBeVisible();
    await expect(
      page.locator('.badge').filter({ hasText: /^Active$/ }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Deactivate', exact: true }).click();
    const deactivateDialog = page.locator('dialog[open]');
    await expect(
      deactivateDialog.getByRole('heading', {
        name: 'Deactivate this customer?',
      }),
    ).toBeVisible();
    await deactivateDialog
      .getByRole('button', { name: 'Deactivate customer' })
      .click();

    await expect(page.getByText('Customer deactivated')).toBeVisible();
    await expect(
      page.getByText(`${fullName}'s account has been deactivated.`),
    ).toBeVisible();
    await expect(
      page.locator('.badge').filter({ hasText: /^Inactive$/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Deactivate', exact: true }),
    ).toHaveCount(0);

    const blockedLogin = await api.post('/auth/login', {
      email: customer.email,
      password: customer.password,
    });
    expect(blockedLogin.status).toBe(401);

    await page.getByRole('button', { name: 'Activate', exact: true }).click();
    const activateDialog = page.locator('dialog[open]');
    await expect(
      activateDialog.getByRole('heading', { name: 'Activate this account?' }),
    ).toBeVisible();
    await activateDialog
      .getByRole('button', { name: 'Activate account' })
      .click();

    await expect(page.getByText('Account activated')).toBeVisible();
    await expect(
      page.getByText(`${fullName}'s account is active again and can sign in.`),
    ).toBeVisible();
    await expect(
      page.locator('.badge').filter({ hasText: /^Active$/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Activate', exact: true }),
    ).toHaveCount(0);

    const restoredLogin = await api.post<{
      customer: { role: string };
    }>('/auth/login', {
      email: customer.email,
      password: customer.password,
    });
    expect(restoredLogin.status).toBe(200);
    expect(restoredLogin.body?.customer.role).toBe('Customer');
  });

  test('admin deactivates and reactivates a customer from the customer list', async ({
    page,
    api,
  }) => {
    const customer = await registerCustomerViaApi(api);
    const fullName = `${customer.firstName} ${customer.lastName}`;
    await loginAsAdmin(page);

    await page.goto('/admin/customers');
    await page.locator('#customer-search').fill(customer.email);

    let card = page.locator('.customer-card', { hasText: customer.email });
    await expect(card).toBeVisible();
    await expect(card.getByText(fullName)).toBeVisible();

    await card.getByRole('button', { name: 'Deactivate' }).click();
    let dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Deactivate this customer?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Deactivate account' }).click();

    await expect(page.getByText('Account deactivated')).toBeVisible();
    await expect(
      page.getByText(`${fullName}'s account has been deactivated.`),
    ).toBeVisible();

    card = page.locator('.customer-card', { hasText: customer.email });
    await expect(
      card.locator('.badge').filter({ hasText: /^Inactive$/ }),
    ).toBeVisible();

    await card.getByRole('button', { name: 'Activate' }).click();
    dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Activate this customer?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Activate account' }).click();

    await expect(page.getByText('Account activated')).toBeVisible();
    await expect(
      page.getByText(`${fullName}'s account is active again and can sign in.`),
    ).toBeVisible();

    card = page.locator('.customer-card', { hasText: customer.email });
    await expect(
      card.locator('.badge').filter({ hasText: /^Active$/ }),
    ).toBeVisible();
    // The search term is preserved while the list refreshes from the server.
    await expect(page.locator('#customer-search')).toHaveValue(customer.email);
  });

  test('admin reactivates a deactivated staff account from the details page', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const staff = await createStaffAccount(api, adminToken);
    const fullName = `${staff.firstName} ${staff.lastName}`;

    const deactivated = await api.delete(
      `/admin/customers/staff/${staff.id}`,
      adminToken,
    );
    expect(deactivated.status).toBe(204);

    const blockedLogin = await api.post('/auth/login', {
      email: staff.email,
      password: staff.password,
    });
    expect(blockedLogin.status).toBe(401);

    await loginAsAdmin(page);
    await page.goto(`/admin/customers/${staff.id}`);

    await expect(
      page.getByRole('heading', { level: 1, name: fullName }),
    ).toBeVisible();
    await expect(page.getByText(`Staff #${staff.id}`)).toBeVisible();
    await expect(
      page.locator('.badge').filter({ hasText: /^Inactive$/ }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Activate', exact: true }).click();
    const dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Activate this account?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Activate account' }).click();

    await expect(page.getByText('Account activated')).toBeVisible();
    await expect(
      page.locator('.badge').filter({ hasText: /^Active$/ }),
    ).toBeVisible();
    await expect(page.getByText(`Staff #${staff.id}`)).toBeVisible();

    const restoredLogin = await api.post<{
      customer: { role: string };
    }>('/auth/login', {
      email: staff.email,
      password: staff.password,
    });
    expect(restoredLogin.status).toBe(200);
    expect(restoredLogin.body?.customer.role).toBe('Staff');
  });
});

test.describe('Product reactivation workflow', () => {
  test('admin deactivates a product and reactivates it from the Inactive tab while keeping stock and image', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken);
    const product = await seedProduct(api, adminToken, {
      categoryId: category.id,
      stockQuantity: 17,
    });
    const uploaded: ProductSeed = await uploadProductImageViaApi(
      api,
      adminToken,
      product.id,
      PRODUCT_IMAGE_FIXTURE,
    );
    expect(uploaded.imageUrl).toBeTruthy();

    await loginAsAdmin(page);
    await page.goto('/admin/products');
    await expect(
      page.getByRole('tab', { name: 'Active', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');

    await page.locator('#product-search').fill(product.name);
    const card = page.locator('.catalogue-card', { hasText: product.name });
    await expect(card).toBeVisible();
    await expect(
      card.locator('.badge').filter({ hasText: /^Active$/ }),
    ).toBeVisible();

    await card.getByRole('button', { name: 'Deactivate' }).click();
    const deactivateDialog = page.locator('dialog[open]');
    await expect(
      deactivateDialog.getByRole('heading', { name: 'Deactivate product?' }),
    ).toBeVisible();
    await deactivateDialog
      .getByRole('button', { name: 'Deactivate product' })
      .click();

    await expect(
      page.locator('.catalogue-card', { hasText: product.name }),
    ).toHaveCount(0);
    await expect(page.getByText('Product deactivated')).toBeVisible();

    const hiddenFromPublic = await api.get(`/products/${product.id}`);
    expect(hiddenFromPublic.status).toBe(404);

    await page.getByRole('tab', { name: 'Inactive', exact: true }).click();
    await expect(
      page.getByRole('tab', { name: 'Inactive', exact: true }),
    ).toHaveAttribute('aria-selected', 'true');

    const inactiveCard = page.locator('.catalogue-card', {
      hasText: product.name,
    });
    await expect(inactiveCard).toBeVisible();
    await expect(
      inactiveCard.locator('.badge').filter({ hasText: /^Inactive$/ }),
    ).toBeVisible();
    await expect(
      inactiveCard.getByRole('link', { name: 'Edit' }),
    ).toHaveCount(0);
    // Search is preserved when the status tab changes.
    await expect(page.locator('#product-search')).toHaveValue(product.name);

    await inactiveCard.getByRole('button', { name: 'Reactivate' }).click();
    const reactivateDialog = page.locator('dialog[open]');
    await expect(
      reactivateDialog.getByRole('heading', { name: 'Reactivate product?' }),
    ).toBeVisible();
    await reactivateDialog
      .getByRole('button', { name: 'Reactivate product' })
      .click();

    await expect(page.getByText('Product reactivated')).toBeVisible();
    await expect(
      page.locator('.catalogue-card', { hasText: product.name }),
    ).toHaveCount(0);

    const publicAgain = await api.get<{
      id: number;
      isActive: boolean;
      stockQuantity: number;
      imageUrl: string | null;
    }>(`/products/${product.id}`);
    expect(publicAgain.status).toBe(200);
    expect(publicAgain.body?.isActive).toBe(true);
    expect(publicAgain.body?.stockQuantity).toBe(17);
    expect(publicAgain.body?.imageUrl).toBe(uploaded.imageUrl);

    const imageUrl = publicAgain.body!.imageUrl!;
    const imageResponse = await page.request.get(
      imageUrl.startsWith('http') ? imageUrl : `https://localhost${imageUrl}`,
    );
    expect(imageResponse.status()).toBe(200);

    await page.getByRole('tab', { name: 'Active', exact: true }).click();
    const activeCard = page.locator('.catalogue-card', {
      hasText: product.name,
    });
    await expect(activeCard).toBeVisible();
    await expect(
      activeCard.locator('.badge').filter({ hasText: /^Active$/ }),
    ).toBeVisible();
    await expect(activeCard.getByRole('link', { name: 'Edit' })).toBeVisible();
  });
});

test.describe('Clear cart', () => {
  test('customer can cancel and then confirm clearing the cart', async ({
    page,
    api,
  }) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken);
    const product = await seedProduct(api, adminToken, {
      categoryId: category.id,
    });
    const customer = await registerCustomerViaApi(api);

    const added = await api.post(
      '/cart/me/items',
      { productId: product.id, quantity: 2 },
      customer.accessToken,
    );
    expect(added.status).toBe(201);

    await loginAsCustomer(page, customer.email, customer.password);
    await page.goto('/cart');

    await expect(
      page.getByRole('heading', { level: 2, name: product.name }),
    ).toBeVisible();

    // Cancel keeps every item.
    await page.getByRole('button', { name: 'Clear cart' }).click();
    let dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Clear cart?' }),
    ).toBeVisible();
    await expect(dialog).toContainText('2 items');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(
      page.getByRole('heading', { level: 2, name: product.name }),
    ).toBeVisible();

    const stillPopulated = await api.get<{ itemCount: number }>(
      '/cart/me',
      customer.accessToken,
    );
    expect(stillPopulated.body?.itemCount).toBe(2);

    // Confirm clears the cart and shows the empty state plus success alert.
    await page.getByRole('button', { name: 'Clear cart' }).click();
    dialog = page.locator('dialog[open]');
    await expect(
      dialog.getByRole('heading', { name: 'Clear cart?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear cart' }).click();

    await expect(page.getByText('Your cart is empty')).toBeVisible();
    await expect(page.getByText('Cart cleared')).toBeVisible();
    await expect(
      page.getByText('Your cart has been cleared.'),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: product.name }),
    ).toHaveCount(0);

    const cleared = await api.get<{ items: unknown[]; itemCount: number }>(
      '/cart/me',
      customer.accessToken,
    );
    expect(cleared.status).toBe(200);
    expect(cleared.body?.items).toHaveLength(0);
    expect(cleared.body?.itemCount).toBe(0);

    await page.reload();
    await expect(page.getByText('Your cart is empty')).toBeVisible();
  });
});

test.describe('Responsive layout', () => {
  test('storefront works at mobile, tablet and desktop widths without horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(
      page.locator('.home-product-grid .product-card').first(),
    ).toBeVisible();

    // Mobile
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
    await expect(
      page.getByRole('heading', { level: 1 }),
    ).toContainText('Power Your Next Innovation.');
    await expect(page.locator('.site-nav')).toBeHidden();
    const mobileMenuButton = page.locator('.site-header__burger');
    await expect(mobileMenuButton).toBeVisible();
    await mobileMenuButton.click();

    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    const mobileNav = drawer.getByRole('navigation', { name: 'Mobile' });
    await expect(mobileNav.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: 'Products' })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(
      mobileNav.getByRole('link', { name: 'Create account' }),
    ).toBeVisible();
    await drawer.getByRole('button', { name: 'Close menu' }).click();
    await expect(drawer).toBeHidden();

    await page.goto('/products');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Products' }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expect(page.locator('#product-category')).toBeVisible();
    await expect(page.locator('.product-card').first()).toBeVisible();

    // Tablet
    await page.setViewportSize({ width: 768, height: 1024 });
    await expectNoHorizontalOverflow(page);
    await expect(page.locator('.site-header__burger')).toBeVisible();

    // Desktop
    await page.setViewportSize({ width: 1440, height: 900 });
    await expectNoHorizontalOverflow(page);
    await expect(mainNav(page)).toBeVisible();
    await expect(page.locator('.site-header__burger')).toBeHidden();
  });

  test('admin pages use the mobile drawer on a narrow screen', async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/products');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Products' }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expect(page.locator('.admin-sidebar')).toBeHidden();

    const burger = page
      .locator('.admin-header')
      .getByRole('button', { name: 'Open menu' });
    await expect(burger).toBeVisible();
    await burger.click();

    const drawer = page.getByRole('dialog', { name: 'Admin menu' });
    await expect(drawer).toBeVisible();
    const mobileNav = drawer.getByRole('navigation', { name: 'Admin mobile' });
    await expect(mobileNav.getByRole('link', { name: 'Products' })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: 'Reports' })).toBeVisible();
    await expect(
      mobileNav.getByRole('link', { name: 'Customers' }),
    ).toBeVisible();
    await drawer.getByRole('button', { name: 'Close menu' }).click();
    await expect(drawer).toBeHidden();
  });
});
