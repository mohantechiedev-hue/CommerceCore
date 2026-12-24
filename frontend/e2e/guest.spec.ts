import {
  PRODUCT_IMAGE_FIXTURE,
  expect,
  getAdminApiToken,
  seedCategory,
  seedProduct,
  test,
  uniqueSuffix,
  uploadProductImageViaApi,
  withApiContext,
} from './test-helpers';
import type { ProductSeed } from './test-helpers';

/**
 * Guest browsing.
 *
 * The catalogue is data-driven: each run creates its own category and two
 * products (one with a real PNG image) through the API, then verifies that the
 * public storefront renders them. That keeps the assertions exact without
 * depending on whatever seed data happens to be in the database.
 */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});

let categoryId: number;
let categoryName: string;
let cheap: ProductSeed;
let withImage: ProductSeed;

test.beforeAll(async () => {
  const suffix = uniqueSuffix();
  categoryName = `E2E Guest Category ${suffix}`;

  await withApiContext(async (api) => {
    const adminToken = await getAdminApiToken(api);
    const category = await seedCategory(api, adminToken, categoryName);
    categoryId = category.id;

    cheap = await seedProduct(api, adminToken, {
      name: `E2E Guest Basic ${suffix}`,
      sku: `E2E-GUEST-A-${suffix}`,
      price: 111,
      stockQuantity: 8,
      categoryId,
    });

    withImage = await seedProduct(api, adminToken, {
      name: `E2E Guest Deluxe ${suffix}`,
      sku: `E2E-GUEST-B-${suffix}`,
      price: 5555,
      stockQuantity: 8,
      categoryId,
    });

    withImage = await uploadProductImageViaApi(
      api,
      adminToken,
      withImage.id,
      PRODUCT_IMAGE_FIXTURE,
    );
  });
});

test.describe('Guest workflows', () => {
  test('opens the homepage', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/CommerceCore/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Power Your Next Innovation.',
    );
    await expect(
      page.getByRole('link', { name: 'Browse products' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Create an account' }),
    ).toBeVisible();
  });

  test('browses the product catalogue and filters by category', async ({
    page,
  }) => {
    await page.goto('/products');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Products' }),
    ).toBeVisible();
    await expect(page.locator('.product-grid .product-card')).not.toHaveCount(0);

    // The category filter is the real, server-backed filter, not a URL guess.
    await page.locator('#product-category').selectOption({ label: categoryName });

    await expect(page.locator('.product-card')).toHaveCount(2);
    await expect(
      page.getByRole('link', { name: cheap.name, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: withImage.name, exact: true }),
    ).toBeVisible();
  });

  test('views product details with the formatted price', async ({ page }) => {
    await page.goto(`/products/${cheap.id}`);

    await expect(page.locator('.product-detail__name')).toHaveText(cheap.name);
    await expect(page.locator('.product-detail__price')).toContainText(
      inr.format(cheap.price),
    );
    await expect(
      page.getByRole('button', { name: 'Add to cart' }),
    ).toHaveCount(0);
    await expect(page.getByText('Sign in to add to cart')).toBeVisible();
  });

  test('loads a product image from the uploads path', async ({ page }) => {
    await page.goto(`/products/${withImage.id}`);

    const image = page.locator('.product-detail__img');
    await expect(image).toBeVisible();

    const src = await image.getAttribute('src');
    expect(src).toMatch(/^\/uploads\/products\/[a-f0-9]+\.(png|jpg|jpeg|webp)$/);

    // A broken image still has a src attribute, so assert the browser decoded it.
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('sorts the filtered catalogue by price', async ({ page }) => {
    await page.goto('/products');
    await page.locator('#product-category').selectOption({ label: categoryName });

    await page.locator('#product-sort').selectOption('price,asc');
    await expect(page.locator('.product-card__name a').first()).toHaveText(
      cheap.name,
    );

    await page.locator('#product-sort').selectOption('price,desc');
    await expect(page.locator('.product-card__name a').first()).toHaveText(
      withImage.name,
    );
  });

  test('searches products by name', async ({ page }) => {
    await page.goto('/products');

    await page.locator('#product-search').fill(cheap.name);
    await page.getByRole('button', { name: 'Search' }).click();

    await expect(page.locator('.product-card')).toHaveCount(1);
    await expect(
      page.getByRole('link', { name: cheap.name, exact: true }),
    ).toBeVisible();
  });

  test('redirects guests from protected customer pages', async ({ page }) => {
    for (const path of ['/cart', '/checkout', '/orders', '/profile']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('redirects guests from the admin area', async ({ page }) => {
    await page.goto('/admin');

    await expect(page).toHaveURL(/\/login$/);
  });

  test('shows the guest cart notice instead of an add-to-cart form', async ({
    page,
  }) => {
    await page.goto(`/products/${withImage.id}`);

    await expect(
      page.getByRole('status').filter({ hasText: 'Sign in to add to cart' }),
    ).toBeVisible();
  });

  test('shows an empty state for a search with no matches', async ({ page }) => {
    await page.goto('/products');

    await page
      .locator('#product-search')
      .fill(`no-such-product-${uniqueSuffix()}`);
    await page.getByRole('button', { name: 'Search' }).click();

    await expect(page.getByText('No products match your search')).toBeVisible();
  });
});
