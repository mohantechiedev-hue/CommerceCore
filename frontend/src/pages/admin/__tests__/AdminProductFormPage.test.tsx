import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../../../api/catalog/catalogApi', () => ({
  getCategories: vi.fn(),
  getProductById: vi.fn(),
}));

vi.mock('../../../api/admin/adminApi', () => ({
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  uploadProductImage: vi.fn(),
  deleteProductImage: vi.fn(),
}));

import {
  createProduct,
  deleteProductImage,
  updateProduct,
  uploadProductImage,
} from '../../../api/admin/adminApi';
import {
  getCategories,
  getProductById,
} from '../../../api/catalog/catalogApi';
import type {
  CategoryResponse,
  NormalizedApiError,
  ProductResponse,
} from '../../../api/types';
import { AdminProductFormPage } from '../AdminProductFormPage';

const createProductMock = vi.mocked(createProduct);
const updateProductMock = vi.mocked(updateProduct);
const uploadProductImageMock = vi.mocked(uploadProductImage);
const deleteProductImageMock = vi.mocked(deleteProductImage);
const getCategoriesMock = vi.mocked(getCategories);
const getProductByIdMock = vi.mocked(getProductById);

function makeProduct(overrides: Partial<ProductResponse> = {}): ProductResponse {
  return {
    id: 42,
    name: 'Desk Lamp',
    description: null,
    sku: 'LAMP-001',
    price: 24.5,
    stockQuantity: 8,
    categoryId: 2,
    categoryName: 'Lighting',
    isActive: true,
    createdAtUtc: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeCategory(): CategoryResponse {
  return {
    id: 2,
    name: 'Lighting',
    description: 'Lamps and bulbs.',
    isActive: true,
  };
}

function renderForm(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/admin/products" element={<div>Products list</div>} />
        <Route path="/admin/products/new" element={<AdminProductFormPage />} />
        <Route
          path="/admin/products/:productId/edit"
          element={<AdminProductFormPage />}
        />
        <Route path="/admin/categories" element={<div>Categories page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function waitForCategories() {
  await waitFor(() =>
    expect(screen.getByLabelText(/category/i)).toBeEnabled(),
  );
}

function fillCreateForm() {
  fireEvent.change(screen.getByLabelText(/name/i), {
    target: { value: 'Desk Lamp' },
  });
  fireEvent.change(screen.getByLabelText(/sku/i), {
    target: { value: 'lamp-001' },
  });
  fireEvent.change(screen.getByLabelText(/price/i), {
    target: { value: '24.5' },
  });
  fireEvent.change(screen.getByLabelText(/stock quantity/i), {
    target: { value: '8' },
  });
  fireEvent.change(screen.getByLabelText(/category/i), {
    target: { value: '2' },
  });
  fireEvent.change(screen.getByLabelText(/description/i), {
    target: { value: 'A sturdy metal desk lamp.' },
  });
}

beforeEach(() => {
  createProductMock.mockReset();
  updateProductMock.mockReset();
  uploadProductImageMock.mockReset();
  deleteProductImageMock.mockReset();
  getCategoriesMock.mockReset();
  getProductByIdMock.mockReset();

  getCategoriesMock.mockResolvedValue([makeCategory()]);
  createProductMock.mockResolvedValue(makeProduct());
  updateProductMock.mockResolvedValue(makeProduct());
  uploadProductImageMock.mockResolvedValue(
    makeProduct({ imageUrl: '/uploads/products/new.png' }),
  );
  deleteProductImageMock.mockResolvedValue(makeProduct({ imageUrl: null }));
  getProductByIdMock.mockResolvedValue(makeProduct());

  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:preview-image'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

describe('AdminProductFormPage', () => {
  it('validates required fields before calling the API', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();

    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('SKU is required.')).toBeInTheDocument();
    expect(screen.getByText('Price is required.')).toBeInTheDocument();
    expect(screen.getByText('Stock quantity is required.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(createProductMock).not.toHaveBeenCalled();
  });

  it('creates a product with trimmed values and upper-case SKU, then navigates', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();

    fillCreateForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    await waitFor(() =>
      expect(createProductMock).toHaveBeenCalledWith({
        name: 'Desk Lamp',
        description: 'A sturdy metal desk lamp.',
        sku: 'LAMP-001',
        price: 24.5,
        stockQuantity: 8,
        categoryId: 2,
      }),
    );

    expect(await screen.findByText('Products list')).toBeInTheDocument();
  });

  it('sends null for a blank description', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();

    fillCreateForm();
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    await waitFor(() =>
      expect(createProductMock).toHaveBeenCalledWith(
        expect.objectContaining({ description: null }),
      ),
    );
  });

  it('loads an existing product and updates it', async () => {
    renderForm('/admin/products/42/edit');

    const name = await screen.findByLabelText(/name/i);
    expect(name).toHaveValue('Desk Lamp');
    expect(screen.getByLabelText(/sku/i)).toHaveValue('LAMP-001');
    expect(screen.getByLabelText(/price/i)).toHaveValue(24.5);

    fireEvent.change(screen.getByLabelText(/price/i), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateProductMock).toHaveBeenCalledWith(42, {
        name: 'Desk Lamp',
        description: null,
        sku: 'LAMP-001',
        price: 30,
        stockQuantity: 8,
        categoryId: 2,
      }),
    );

    expect(await screen.findByText('Products list')).toBeInTheDocument();
  });

  it('shows server field errors and a conflict message', async () => {
    const conflict: NormalizedApiError = {
      kind: 'conflict',
      status: 409,
      detail: "A product with SKU 'LAMP-001' already exists.",
      fieldErrors: { Sku: ['A product with SKU LAMP-001 already exists.'] },
      isRetryable: false,
    };
    createProductMock.mockRejectedValue(conflict);

    renderForm('/admin/products/new');
    await waitForCategories();

    fillCreateForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    expect(
      await screen.findByText('A product with SKU LAMP-001 already exists.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Product not saved')).toBeInTheDocument();
    expect(
      screen.getByText("A product with SKU 'LAMP-001' already exists."),
    ).toBeInTheDocument();
  });

  it('blocks saving when no category exists', async () => {
    getCategoriesMock.mockResolvedValue([]);

    renderForm('/admin/products/new');

    expect(
      await screen.findByText('Create a category first'),
    ).toBeInTheDocument();

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Create product' }),
      ).toBeDisabled(),
    );
  });

  it('shows a not-found message for a missing product', async () => {
    getProductByIdMock.mockRejectedValue({
      kind: 'unknown',
      status: 404,
      detail: 'Product not found.',
      isRetryable: false,
    });

    renderForm('/admin/products/999/edit');

    expect(
      await screen.findByText(
        'This product does not exist or has been deactivated.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Product not found')).toBeInTheDocument();
  });

  function selectImageFile(file: File) {
    fireEvent.change(screen.getByLabelText(/product image/i), {
      target: { files: [file] },
    });
  }

  it('rejects a file type other than JPEG, PNG or WebP', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();

    selectImageFile(
      new File(['<svg />'], 'vector.svg', { type: 'image/svg+xml' }),
    );

    expect(
      screen.getByText('Choose a JPEG, PNG or WebP image.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('rejects an image larger than 5 MB', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();

    const oversized = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'huge.png',
      { type: 'image/png' },
    );
    selectImageFile(oversized);

    expect(screen.getByText('Image must be 5 MB or smaller.')).toBeInTheDocument();
  });

  it('previews a selected image with a temporary object URL', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();
    fillCreateForm();

    const file = new File(['png-bytes'], 'lamp.png', { type: 'image/png' });
    selectImageFile(file);

    expect(URL.createObjectURL).toHaveBeenCalledWith(file);
    expect(
      await screen.findByRole('img', { name: 'Desk Lamp image' }),
    ).toHaveAttribute('src', 'blob:preview-image');
  });

  it('uploads a chosen image after creating the product, then navigates', async () => {
    renderForm('/admin/products/new');
    await waitForCategories();
    fillCreateForm();

    const file = new File(['png-bytes'], 'lamp.png', { type: 'image/png' });
    selectImageFile(file);
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));

    await waitFor(() =>
      expect(uploadProductImageMock).toHaveBeenCalledWith(42, file),
    );
    expect(createProductMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Products list')).toBeInTheDocument();
  });

  it('shows the saved image on the edit page', async () => {
    getProductByIdMock.mockResolvedValue(
      makeProduct({ imageUrl: '/uploads/products/abc.png' }),
    );

    renderForm('/admin/products/42/edit');

    expect(
      await screen.findByRole('img', { name: 'Desk Lamp image' }),
    ).toHaveAttribute('src', '/uploads/products/abc.png');
  });

  it('deletes the image when it is removed and the product is saved', async () => {
    getProductByIdMock.mockResolvedValue(
      makeProduct({ imageUrl: '/uploads/products/abc.png' }),
    );

    renderForm('/admin/products/42/edit');

    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove image' }),
    );
    expect(
      screen.getByText('The image will be removed when you save.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(deleteProductImageMock).toHaveBeenCalledWith(42),
    );
    expect(await screen.findByText('Products list')).toBeInTheDocument();
  });

  it('keeps the form open and shows the API message when the image upload fails', async () => {
    uploadProductImageMock.mockRejectedValue({
      kind: 'validation',
      status: 400,
      detail: 'Only JPEG, PNG or WebP images are allowed.',
      isRetryable: false,
    } satisfies NormalizedApiError);

    renderForm('/admin/products/42/edit');
    await screen.findByLabelText(/name/i);

    selectImageFile(
      new File(['not-really'], 'lamp.png', { type: 'image/png' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Product saved, but the image was not'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Only JPEG, PNG or WebP images are allowed.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Products list')).not.toBeInTheDocument();
  });
});
