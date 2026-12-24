import {
  TEST_PASSWORD,
  expect,
  getAdminApiToken,
  loginAsCustomer,
  logoutViaUi,
  registerCustomerViaApi,
  registerViaUi,
  submitLoginForm,
  test,
  uniqueEmail,
} from './test-helpers';

/**
 * Authentication and authorization boundaries.
 *
 * Every failure path below is exercised through the real forms, except the
 * direct API assertions, which exist to prove that the server enforces the
 * same rules the UI presents. Nothing here depends on a hidden test hook.
 */

const GENERIC_LOGIN_ERROR = 'The email or password is incorrect.';

test.describe('Sign-in and registration security', () => {
  test('shows a generic error for a wrong password', async ({ api, page }) => {
    const customer = await registerCustomerViaApi(api);

    await submitLoginForm(page, customer.email, 'Definitely-Wrong-Pass-9');

    const alert = page.getByRole('alert').filter({ hasText: 'Could not sign in' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(GENERIC_LOGIN_ERROR);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('shows the same generic error for an unknown account', async ({
    page,
  }) => {
    await submitLoginForm(page, uniqueEmail('nobody'), TEST_PASSWORD);

    const alert = page.getByRole('alert').filter({ hasText: 'Could not sign in' });
    await expect(alert).toContainText(GENERIC_LOGIN_ERROR);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('validates the empty sign-in form', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByText('Enter your email address.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('validates the email format', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[name="email"]').fill('not-an-email');
    await page.locator('input[name="password"]').fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('enforces the 12-character password rule on registration', async ({
    page,
  }) => {
    await page.goto('/register');
    await page.locator('input[name="fullName"]').fill('E2E Short Password');
    await page.locator('input[name="email"]').fill(uniqueEmail('short-password'));
    await page.locator('input[name="password"]').fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText('Use at least 12 characters.')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('rejects a duplicate email address', async ({ api, page }) => {
    const customer = await registerCustomerViaApi(api);

    await registerViaUi(page, {
      fullName: 'Duplicate Account',
      email: customer.email,
      password: TEST_PASSWORD,
    });

    const alert = page
      .getByRole('alert')
      .filter({ hasText: 'Could not create your account' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(
      'An account with this email already exists. Try signing in instead.',
    );
    await expect(page).toHaveURL(/\/register$/);
  });

  test('rejects a deactivated account', async ({ api, page }) => {
    const customer = await registerCustomerViaApi(api);
    const adminToken = await getAdminApiToken(api);

    const deactivated = await api.delete(
      `/customers/${customer.id}`,
      adminToken,
    );
    expect(deactivated.status).toBe(204);

    await submitLoginForm(page, customer.email, customer.password);

    const alert = page.getByRole('alert').filter({ hasText: 'Could not sign in' });
    await expect(alert).toContainText(GENERIC_LOGIN_ERROR);
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('Session and route boundaries', () => {
  test('signs out and loses access to protected pages', async ({ page }) => {
    const email = uniqueEmail('signout');

    await registerViaUi(page, {
      fullName: 'Sign Out User',
      email,
      password: TEST_PASSWORD,
    });
    await expect(page).toHaveURL(/\/$/);

    await logoutViaUi(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sign in' }),
    ).toBeVisible();

    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('sends anonymous visitors to the sign-in page', async ({ page }) => {
    for (const path of [
      '/cart',
      '/checkout',
      '/orders',
      '/profile',
      '/addresses',
      '/change-password',
      '/admin',
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('sends a customer away from the admin area', async ({ page, api }) => {
    const customer = await registerCustomerViaApi(api);
    await loginAsCustomer(page, customer.email, customer.password);

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Dashboard' }),
    ).toHaveCount(0);
  });

  test('sends a customer away from customer management', async ({
    page,
    api,
  }) => {
    const customer = await registerCustomerViaApi(api);
    await loginAsCustomer(page, customer.email, customer.password);

    await page.goto('/admin/customers');
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Customers' }),
    ).toHaveCount(0);
  });

  test('stores the refresh token in an HttpOnly cookie only', async ({
    page,
    api,
  }) => {
    const customer = await registerCustomerViaApi(api);
    await loginAsCustomer(page, customer.email, customer.password);

    const cookies = await page.context().cookies();
    const refreshCookie = cookies.find((cookie) => cookie.name === 'cc_refresh');

    expect(refreshCookie, 'the refresh cookie must be set').toBeTruthy();
    expect(refreshCookie?.httpOnly).toBe(true);
    expect(refreshCookie?.secure).toBe(true);
    expect(refreshCookie?.sameSite).toBe('Strict');

    // The access token lives in memory, so no JWT may be left in web storage.
    const stored = await page.evaluate(() => {
      const values: string[] = [];

      for (const storage of [window.localStorage, window.sessionStorage]) {
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);

          if (key !== null) {
            values.push(key, storage.getItem(key) ?? '');
          }
        }
      }

      return values;
    });

    expect(stored.some((value) => value.includes('eyJ'))).toBe(false);
  });
});

test.describe('API authorization boundaries', () => {
  test('rejects anonymous callers with 401', async ({ api }) => {
    const orders = await api.get('/orders/me');
    expect(orders.status).toBe(401);

    const profile = await api.get('/customers/me');
    expect(profile.status).toBe(401);

    const dashboard = await api.get('/admin/dashboard/summary');
    expect(dashboard.status).toBe(401);
  });

  test('rejects customers on admin and staff endpoints with 403', async ({
    api,
  }) => {
    const customer = await registerCustomerViaApi(api);

    const adminCustomers = await api.get(
      '/admin/customers',
      customer.accessToken,
    );
    expect(adminCustomers.status).toBe(403);

    const adminDashboard = await api.get(
      '/admin/dashboard/summary',
      customer.accessToken,
    );
    expect(adminDashboard.status).toBe(403);

    const sales = await api.get('/reports/sales-summary', customer.accessToken);
    expect(sales.status).toBe(403);

    // The customer's own orders stay available to that customer.
    const ownOrders = await api.get('/orders/me', customer.accessToken);
    expect(ownOrders.status).toBe(200);
  });
});
