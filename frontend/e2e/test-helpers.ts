/* eslint-disable react-hooks/rules-of-hooks */
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  test as base,
  expect,
  request as playwrightRequest,
} from '@playwright/test';
import type {
  APIRequestContext,
  APIResponse,
  Browser,
  BrowserContext,
  Page,
} from '@playwright/test';

/**
 * Shared helpers for the CommerceCore browser end-to-end suite.
 *
 * Two rules shape this file:
 *
 * 1. The browser session is always created through the real UI (the sign-in
 *    and registration forms). The access token lives only in memory, so a
 *    token obtained from the API cannot authenticate the browser: the browser
 *    must perform the login itself.
 * 2. Credentials are never hardcoded and never logged. The bootstrap admin
 *    credentials are read from the repository-root .env file, which is
 *    git-ignored. Helper failures print status codes and response bodies,
 *    which never contain a password.
 */

const API_BASE = 'https://localhost/api/v1';

/** Read the repository-root .env file into a plain key/value map. */
function loadRepositoryEnv(): Record<string, string> {
  const envPath = fileURLToPath(new URL('../../.env', import.meta.url));

  if (!existsSync(envPath)) {
    throw new Error(
      `Missing ${envPath}. Copy .env.example to .env and set the admin bootstrap credentials before running the E2E suite.`,
    );
  }

  const values: Record<string, string> = {};

  for (const rawLine of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();

    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }

    const separator = line.indexOf('=');

    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

const repositoryEnv = loadRepositoryEnv();

/** Bootstrap admin account from .env. Never printed anywhere in this suite. */
export const adminCredentials = {
  email: (repositoryEnv.ADMIN_BOOTSTRAP_EMAIL ?? '').trim(),
  password: repositoryEnv.ADMIN_BOOTSTRAP_PASSWORD ?? '',
};

if (adminCredentials.email === '' || adminCredentials.password === '') {
  throw new Error(
    'ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD must be set in the repository-root .env file.',
  );
}

/** Test-only password. It is not a real credential and is never reused outside the tests. */
export const TEST_PASSWORD = 'E2E-Test-Password-1';

/** A real, valid PNG used by the product image upload tests. */
export const PRODUCT_IMAGE_FIXTURE = fileURLToPath(
  new URL('./fixtures/product-image.png', import.meta.url),
);

let emailSequence = 0;

/** A unique, valid email address for a single test account. */
export function uniqueEmail(prefix: string): string {
  emailSequence += 1;
  return `${prefix}-${Date.now()}-${emailSequence}@e2e.commercecore.test`;
}

/** A short unique suffix used in product, category and address names. */
export function uniqueSuffix(): string {
  emailSequence += 1;
  return `${Date.now()}-${emailSequence}`;
}

/** A deterministic SKU that satisfies the 50-character limit. */
export function uniqueSku(prefix: string): string {
  return `${prefix}-${uniqueSuffix()}`;
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

export interface RegisterViaUiInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
}

/** Fill and submit the real registration form. */
export async function registerViaUi(
  page: Page,
  input: RegisterViaUiInput,
): Promise<void> {
  await page.goto('/register');
  await page.locator('input[name="fullName"]').fill(input.fullName);
  await page.locator('input[name="email"]').fill(input.email);
  await page.locator('input[name="password"]').fill(input.password);

  if (input.phone) {
    await page.locator('input[name="phone"]').fill(input.phone);
  }

  await page.getByRole('button', { name: 'Create account' }).click();
}

/** Fill and submit the real sign-in form. */
export async function submitLoginForm(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Sign in through the UI and wait for the role-based redirect. */
export async function loginAsAdmin(page: Page): Promise<void> {
  await submitLoginForm(page, adminCredentials.email, adminCredentials.password);
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

/** Sign in through the UI as a customer (redirects to the storefront). */
export async function loginAsCustomer(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await submitLoginForm(page, email, password);
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}

/** Sign in through the UI as a staff member (redirects to the storefront). */
export async function loginAsStaff(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await submitLoginForm(page, email, password);
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}

/** Use the header "Sign out" button and wait for the sign-in page. */
export async function logoutViaUi(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

// ---------------------------------------------------------------------------
// API helpers (setup data + direct security assertions)
// ---------------------------------------------------------------------------

export interface ApiResult<TBody = unknown> {
  status: number;
  body: TBody | null;
  text: string;
}

async function toApiResult<TBody>(
  response: APIResponse,
): Promise<ApiResult<TBody>> {
  const text = await response.text();
  let body: TBody | null = null;

  if (text.length > 0) {
    try {
      body = JSON.parse(text) as TBody;
    } catch {
      body = null;
    }
  }

  return { status: response.status(), body, text };
}

/**
 * A small, status-aware API client.
 *
 * Unlike the previous helper it never assumes a JSON body exists (204 No
 * Content is common), and it always returns the HTTP status so tests can
 * assert authorization boundaries (401/403/409/429) directly.
 */
export class ApiClient {
  constructor(private readonly request: APIRequestContext) {}

  async call<TBody = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    options: { data?: unknown; token?: string } = {},
  ): Promise<ApiResult<TBody>> {
    const response = await this.request.fetch(`${API_BASE}${path}`, {
      method,
      failOnStatusCode: false,
      headers: {
        Accept: 'application/json',
        // The refresh and logout endpoints require this header; sending it on
        // every request is harmless and keeps the helpers uniform.
        'X-CSRF-Protection': '1',
        ...(options.data === undefined
          ? {}
          : { 'Content-Type': 'application/json' }),
        ...(options.token
          ? { Authorization: `Bearer ${options.token}` }
          : {}),
      },
      data: options.data,
    });

    return toApiResult<TBody>(response);
  }

  get<TBody = unknown>(path: string, token?: string) {
    return this.call<TBody>('GET', path, { token });
  }

  post<TBody = unknown>(path: string, data: unknown, token?: string) {
    return this.call<TBody>('POST', path, { data, token });
  }

  put<TBody = unknown>(path: string, data: unknown, token?: string) {
    return this.call<TBody>('PUT', path, { data, token });
  }

  delete<TBody = unknown>(path: string, token?: string) {
    return this.call<TBody>('DELETE', path, { token });
  }

  /** Upload a file as multipart/form-data under the field name "file". */
  async upload<TBody = unknown>(
    path: string,
    token: string,
    filePath: string,
    mimeType: string,
  ): Promise<ApiResult<TBody>> {
    const response = await this.request.fetch(`${API_BASE}${path}`, {
      method: 'POST',
      failOnStatusCode: false,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      multipart: {
        file: {
          name: basename(filePath),
          mimeType,
          buffer: readFileSync(filePath),
        },
      },
    });

    return toApiResult<TBody>(response);
  }
}

/** Human-readable failure context that never contains a password. */
export function describeFailure(
  label: string,
  result: ApiResult,
): string {
  return `${label} failed with HTTP ${result.status}: ${result.text}`;
}

export interface AuthResponseBody {
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
  customer: {
    id: number;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
  };
}

/** Sign in through the JSON API (used only to obtain setup tokens). */
export async function apiLogin(
  api: ApiClient,
  email: string,
  password: string,
): Promise<AuthResponseBody> {
  const result = await api.post<AuthResponseBody>('/auth/login', {
    email,
    password,
  });

  expect(result.status, describeFailure(`API login for ${email}`, result)).toBe(
    200,
  );

  return result.body as AuthResponseBody;
}

let cachedAdminToken: { token: string; acquiredAt: number } | null = null;

/** A cached admin access token for API-only setup work. */
export async function getAdminApiToken(api: ApiClient): Promise<string> {
  const now = Date.now();

  if (cachedAdminToken && now - cachedAdminToken.acquiredAt < 10 * 60 * 1000) {
    return cachedAdminToken.token;
  }

  const auth = await apiLogin(
    api,
    adminCredentials.email,
    adminCredentials.password,
  );

  cachedAdminToken = { token: auth.accessToken, acquiredAt: now };
  return auth.accessToken;
}

export interface CustomerAccount {
  id: number;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  accessToken: string;
}

/** Register a customer through the public API (setup data only). */
export async function registerCustomerViaApi(
  api: ApiClient,
  overrides: Partial<Pick<CustomerAccount, 'email' | 'password' | 'firstName' | 'lastName'>> = {},
): Promise<CustomerAccount> {
  const email = overrides.email ?? uniqueEmail('customer');
  const password = overrides.password ?? TEST_PASSWORD;
  const firstName = overrides.firstName ?? 'E2E';
  const lastName = overrides.lastName ?? 'Customer';

  const result = await api.post<AuthResponseBody>('/auth/register', {
    email,
    firstName,
    lastName,
    password,
    phone: '9876543210',
  });

  expect(
    result.status,
    describeFailure(`Registration for ${email}`, result),
  ).toBe(201);

  const body = result.body as AuthResponseBody;

  return {
    id: body.customer.id,
    email,
    password,
    firstName,
    lastName,
    accessToken: body.accessToken,
  };
}

export interface StaffAccount {
  id: number;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

/**
 * Create a staff account and set its password.
 *
 * The staff endpoint deliberately does not accept a password: an admin creates
 * the account first and sets the password in a second, auditable step.
 */
export async function createStaffAccount(
  api: ApiClient,
  adminToken: string,
  overrides: Partial<Pick<StaffAccount, 'email' | 'password' | 'firstName' | 'lastName'>> = {},
): Promise<StaffAccount> {
  const email = overrides.email ?? uniqueEmail('staff');
  const password = overrides.password ?? TEST_PASSWORD;
  const firstName = overrides.firstName ?? 'E2E';
  const lastName = overrides.lastName ?? 'Staff';

  const created = await api.post<{ id: number }>(
    '/admin/customers/staff',
    { email, firstName, lastName },
    adminToken,
  );

  expect(
    created.status,
    describeFailure(`Staff creation for ${email}`, created),
  ).toBe(201);

  const id = (created.body as { id: number }).id;

  const passwordResult = await api.post(
    `/admin/customers/staff/${id}/set-password`,
    { newPassword: password },
    adminToken,
  );

  // The endpoint answers 200 OK with a small confirmation body.
  expect(
    passwordResult.status,
    describeFailure(`Staff password for ${email}`, passwordResult),
  ).toBe(200);

  return { id, email, password, firstName, lastName };
}

export interface CategorySeed {
  id: number;
  name: string;
}

/** Create a category and return it. */
export async function seedCategory(
  api: ApiClient,
  adminToken: string,
  name = `E2E Category ${uniqueSuffix()}`,
): Promise<CategorySeed> {
  const result = await api.post<CategorySeed>(
    '/categories',
    { name, description: `Created by the E2E suite (${name})` },
    adminToken,
  );

  expect(result.status, describeFailure(`Category creation "${name}"`, result)).toBe(
    201,
  );

  return result.body as CategorySeed;
}

/** Return the id of any active category, creating one only when none exist. */
export async function ensureCategoryId(
  api: ApiClient,
  adminToken: string,
): Promise<number> {
  const categories = await api.get<Array<{ id: number }>>('/categories');
  expect(
    categories.status,
    describeFailure('Category list', categories),
  ).toBe(200);

  const list = categories.body ?? [];

  if (list.length > 0) {
    return list[0].id;
  }

  const created = await seedCategory(api, adminToken);
  return created.id;
}

/**
 * Create a fresh in-stock product for a test that needs an orderable item.
 *
 * Earlier versions reused the first product in the public catalogue. That made
 * tests depend on whichever product happened to be first and could fail with
 * "Insufficient stock" once that product's stock had been used up by earlier
 * runs. A dedicated product per call keeps each test isolated.
 */
export async function ensureProductId(
  api: ApiClient,
  adminToken: string,
): Promise<number> {
  const categoryId = await ensureCategoryId(api, adminToken);
  const created = await seedProduct(api, adminToken, { categoryId });
  return created.id;
}

export interface ProductSeed {
  id: number;
  name: string;
  sku: string;
  price: number;
  categoryId: number;
  imageUrl: string | null;
}

export interface SeedProductInput {
  name?: string;
  sku?: string;
  price?: number;
  stockQuantity?: number;
  categoryId: number;
  description?: string;
}

/** Create an active product and return the server's response. */
export async function seedProduct(
  api: ApiClient,
  adminToken: string,
  input: SeedProductInput,
): Promise<ProductSeed> {
  const name = input.name ?? `E2E Product ${uniqueSuffix()}`;
  const sku = input.sku ?? uniqueSku('E2E');

  const result = await api.post<ProductSeed>(
    '/products',
    {
      name,
      sku,
      price: input.price ?? 499.5,
      stockQuantity: input.stockQuantity ?? 25,
      categoryId: input.categoryId,
      description: input.description ?? 'Created by the CommerceCore E2E suite.',
    },
    adminToken,
  );

  expect(result.status, describeFailure(`Product creation "${name}"`, result)).toBe(
    201,
  );

  return result.body as ProductSeed;
}

/** Attach the shared valid PNG fixture to a product. */
export async function uploadProductImageViaApi(
  api: ApiClient,
  adminToken: string,
  productId: number,
  imagePath: string,
): Promise<ProductSeed> {
  const result = await api.upload<ProductSeed>(
    `/products/${productId}/image`,
    adminToken,
    imagePath,
    'image/png',
  );

  expect(
    result.status,
    describeFailure(`Product image upload for product ${productId}`, result),
  ).toBe(200);

  return result.body as ProductSeed;
}

/** Add an address for the signed-in customer and return its id. */
export async function seedAddress(
  api: ApiClient,
  customerToken: string,
  overrides: Record<string, unknown> = {},
): Promise<number> {
  const result = await api.post<{ id: number }>(
    '/customers/me/addresses',
    {
      label: `E2E Home ${uniqueSuffix()}`,
      street: '12 Test Lane',
      city: 'Mumbai',
      state: 'MH',
      postalCode: '400001',
      country: 'India',
      isDefault: true,
      ...overrides,
    },
    customerToken,
  );

  expect(result.status, describeFailure('Address creation', result)).toBe(201);

  return (result.body as { id: number }).id;
}

/** Empty the customer's cart so seeded orders are deterministic. */
export async function clearCart(
  api: ApiClient,
  customerToken: string,
): Promise<void> {
  const result = await api.delete('/cart/me/items', customerToken);
  expect(result.status, describeFailure('Cart clear', result)).toBe(204);
}

export interface OrderSeed {
  id: number;
  status: string;
  customerId: number;
}

/** Place a real order through the customer API for a single product. */
export async function seedOrder(
  api: ApiClient,
  customerToken: string,
  input: { productId: number; addressId: number; quantity?: number },
): Promise<OrderSeed> {
  const quantity = input.quantity ?? 1;

  await clearCart(api, customerToken);

  const added = await api.post(
    '/cart/me/items',
    { productId: input.productId, quantity },
    customerToken,
  );

  expect(added.status, describeFailure('Cart item add', added)).toBe(201);

  const order = await api.post<OrderSeed>(
    '/orders/me',
    { shippingAddressId: input.addressId },
    customerToken,
  );

  expect(order.status, describeFailure('Order creation', order)).toBe(201);

  return order.body as OrderSeed;
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

interface Fixtures {
  api: ApiClient;
}

/** The shared `test` object. `api` is a status-aware client for setup calls. */
export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    await use(new ApiClient(request));
  },
});

export { expect };

/** Run work against a short-lived API context (usable inside beforeAll). */
export async function withApiContext<T>(
  run: (api: ApiClient) => Promise<T>,
): Promise<T> {
  const context = await playwrightRequest.newContext({
    baseURL: 'https://localhost',
    ignoreHTTPSErrors: true,
  });

  try {
    return await run(new ApiClient(context));
  } finally {
    await context.dispose();
  }
}

/** Run work against a short-lived browser page (usable inside beforeAll). */
export async function withBrowserPage(
  browser: Browser,
  run: (page: Page, context: BrowserContext) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({
    baseURL: 'https://localhost',
    ignoreHTTPSErrors: true,
  });

  const page = await context.newPage();

  try {
    await run(page, context);
  } finally {
    await context.close();
  }
}
