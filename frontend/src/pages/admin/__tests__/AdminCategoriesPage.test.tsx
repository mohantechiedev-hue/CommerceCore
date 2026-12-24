import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api/admin/adminApi', () => ({
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deactivateCategory: vi.fn(),
  getAdminCategories: vi.fn(),
  reactivateCategory: vi.fn(),
}));

import {
  createCategory,
  deactivateCategory,
  getAdminCategories,
  reactivateCategory,
  updateCategory,
} from '../../../api/admin/adminApi';
import type { CategoryResponse, NormalizedApiError } from '../../../api/types';
import { AdminCategoriesPage } from '../AdminCategoriesPage';

const getAdminCategoriesMock = vi.mocked(getAdminCategories);
const createCategoryMock = vi.mocked(createCategory);
const updateCategoryMock = vi.mocked(updateCategory);
const deactivateCategoryMock = vi.mocked(deactivateCategory);
const reactivateCategoryMock = vi.mocked(reactivateCategory);

function makeCategory(overrides: Partial<CategoryResponse> = {}): CategoryResponse {
  return {
    id: 2,
    name: 'Lighting',
    description: 'Lamps and bulbs.',
    isActive: true,
    ...overrides,
  };
}

function renderCategories() {
  return render(
    <MemoryRouter>
      <AdminCategoriesPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  getAdminCategoriesMock.mockReset();
  createCategoryMock.mockReset();
  updateCategoryMock.mockReset();
  deactivateCategoryMock.mockReset();
  reactivateCategoryMock.mockReset();

  getAdminCategoriesMock.mockResolvedValue([makeCategory()]);
  createCategoryMock.mockResolvedValue(makeCategory());
  updateCategoryMock.mockResolvedValue(makeCategory());
  deactivateCategoryMock.mockResolvedValue(undefined);
  reactivateCategoryMock.mockResolvedValue(
    makeCategory({ id: 4, name: 'Old', isActive: true }),
  );
});

describe('AdminCategoriesPage', () => {
  it('shows a loading state', () => {
    getAdminCategoriesMock.mockReturnValue(
      new Promise<CategoryResponse[]>(() => {}),
    );

    renderCategories();

    expect(screen.getByLabelText('Loading categories')).toBeInTheDocument();
  });

  it('renders category names, descriptions and ids', async () => {
    getAdminCategoriesMock.mockResolvedValue([
      makeCategory(),
      makeCategory({ id: 3, name: 'Storage', description: null }),
    ]);

    renderCategories();

    expect(await screen.findByText('Lighting')).toBeInTheDocument();
    expect(screen.getByText('Lamps and bulbs.')).toBeInTheDocument();
    expect(screen.getByText('Category #2')).toBeInTheDocument();
    expect(screen.getByText('Storage')).toBeInTheDocument();
    expect(screen.getByText('No description')).toBeInTheDocument();
  });

  it('shows real active, inactive and total counts and filters by tab', async () => {
    getAdminCategoriesMock.mockResolvedValue([
      makeCategory(),
      makeCategory({ id: 3, name: 'Storage' }),
      makeCategory({
        id: 4,
        name: 'Archive',
        description: null,
        isActive: false,
      }),
    ]);

    renderCategories();

    await screen.findByText('Lighting');
    expect(screen.getByRole('tab', { name: 'Active (2)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: 'Inactive (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'All (3)' })).toBeInTheDocument();
    expect(screen.queryByText('Archive')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Inactive (1)' }));

    expect(screen.getByText('Archive')).toBeInTheDocument();
    expect(screen.queryByText('Lighting')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reactivate/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'All (3)' }));

    expect(screen.getByText('Archive')).toBeInTheDocument();
    expect(screen.getByText('Lighting')).toBeInTheDocument();
    expect(screen.getByText('Storage')).toBeInTheDocument();
  });

  it('searches categories by name across the current tab', async () => {
    getAdminCategoriesMock.mockResolvedValue([
      makeCategory(),
      makeCategory({ id: 3, name: 'Storage' }),
      makeCategory({ id: 4, name: 'Cables', isActive: false }),
    ]);

    renderCategories();
    await screen.findByText('Lighting');

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: '  lig ' },
    });

    expect(screen.getByText('Lighting')).toBeInTheDocument();
    expect(screen.queryByText('Storage')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search'), {
      target: { value: 'missing' },
    });

    expect(screen.getByText('No matching categories')).toBeInTheDocument();
    expect(
      screen.getByText('Try a different category name or status filter.'),
    ).toBeInTheDocument();
  });

  it('shows an error state with retry when loading fails', async () => {
    const error: NormalizedApiError = {
      kind: 'server',
      status: 500,
      detail: 'An unexpected error occurred.',
      isRetryable: true,
    };
    getAdminCategoriesMock
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce([makeCategory()]);

    renderCategories();

    expect(await screen.findByText('Could not load categories')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Lighting')).toBeInTheDocument();
    expect(getAdminCategoriesMock).toHaveBeenCalledTimes(2);
  });

  it('creates a category and refreshes the list', async () => {
    renderCategories();

    await screen.findByText('Lighting');
    expect(getAdminCategoriesMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'New category' }));

    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: '  Footwear  ' },
    });
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: 'Shoes and boots.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));

    await waitFor(() =>
      expect(createCategoryMock).toHaveBeenCalledWith({
        name: 'Footwear',
        description: 'Shoes and boots.',
      }),
    );

    await waitFor(() => expect(getAdminCategoriesMock).toHaveBeenCalledTimes(2));
    expect(
      screen.queryByRole('heading', { name: 'New category' }),
    ).not.toBeInTheDocument();
  });

  it('validates the name before saving', async () => {
    renderCategories();
    await screen.findByText('Lighting');

    fireEvent.click(screen.getByRole('button', { name: 'New category' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(createCategoryMock).not.toHaveBeenCalled();
  });

  it('edits an existing category', async () => {
    renderCategories();
    await screen.findByText('Lighting');

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const name = screen.getByLabelText(/name/i);
    expect(name).toHaveValue('Lighting');
    expect(screen.getByLabelText(/description/i)).toHaveValue(
      'Lamps and bulbs.',
    );

    fireEvent.change(name, { target: { value: 'Lamps' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateCategoryMock).toHaveBeenCalledWith(2, {
        name: 'Lamps',
        description: 'Lamps and bulbs.',
      }),
    );
  });

  it('shows a duplicate-name conflict without closing the form', async () => {
    const conflict: NormalizedApiError = {
      kind: 'conflict',
      status: 409,
      detail: "A category named 'Lighting' already exists.",
      isRetryable: false,
    };
    createCategoryMock.mockRejectedValue(conflict);

    renderCategories();
    await screen.findByText('Lighting');

    fireEvent.click(screen.getByRole('button', { name: 'New category' }));
    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: 'Lighting' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));

    expect(
      await screen.findByText("A category named 'Lighting' already exists."),
    ).toBeInTheDocument();
    expect(screen.getByText('Category not saved')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'New category' }),
    ).toBeInTheDocument();
  });

  it('deactivates a category after confirmation and refreshes the list', async () => {
    const { container } = renderCategories();

    await screen.findByText('Lighting');
    expect(getAdminCategoriesMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Deactivate' }));

    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();

    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Deactivate category',
      }),
    );

    await waitFor(() =>
      expect(deactivateCategoryMock).toHaveBeenCalledWith(2),
    );
    await waitFor(() => expect(getAdminCategoriesMock).toHaveBeenCalledTimes(2));
  });

  it('reactivates an inactive category after confirmation', async () => {
    getAdminCategoriesMock.mockResolvedValue([
      makeCategory({ id: 4, name: 'Old', isActive: false }),
    ]);

    const { container } = renderCategories();
    await screen.findByRole('tab', { name: 'Inactive (1)' });
    fireEvent.click(screen.getByRole('tab', { name: 'Inactive (1)' }));

    expect(screen.getByText('Old')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reactivate/i }));

    const dialog = container.querySelector('dialog[open]');
    expect(dialog).not.toBeNull();
    fireEvent.click(
      within(dialog as HTMLElement).getByRole('button', {
        name: 'Reactivate category',
      }),
    );

    await waitFor(() =>
      expect(reactivateCategoryMock).toHaveBeenCalledWith(4),
    );
  });

  it('shows an empty state with no categories', async () => {
    getAdminCategoriesMock.mockResolvedValue([]);

    renderCategories();

    expect(await screen.findByText('No categories yet')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add the first category' }),
    ).toBeInTheDocument();
  });
});
