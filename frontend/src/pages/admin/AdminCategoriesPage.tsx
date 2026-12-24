import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { RotateCcw, Tags } from 'lucide-react';

import {
  createCategory,
  deactivateCategory,
  getAdminCategories,
  reactivateCategory,
  updateCategory,
} from '../../api/admin/adminApi';
import type { CategoryResponse, NormalizedApiError } from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert/Alert';
import { Badge } from '../../components/ui/Badge/Badge';
import { Button } from '../../components/ui/Button/Button';
import { Card, CardBody } from '../../components/ui/Card/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { Textarea } from '../../components/ui/Textarea/Textarea';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import './catalogue.css';

interface FormValues {
  name: string;
  description: string;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

type CategoryTab = 'active' | 'inactive' | 'all';

const TABS: Array<{ value: CategoryTab; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'all', label: 'All' },
];

const EMPTY_VALUES: FormValues = { name: '', description: '' };

/** Client-side mirror of the backend category rules. */
function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};

  if (values.name.trim() === '') {
    errors.name = 'Name is required.';
  } else if (values.name.trim().length > 100) {
    errors.name = 'Name must be 100 characters or fewer.';
  }

  if (values.description.trim().length > 500) {
    errors.description = 'Description must be 500 characters or fewer.';
  }

  return errors;
}

/** Map backend ProblemDetails field errors (PascalCase) onto our fields. */
function mapServerFieldErrors(
  fieldErrors: Record<string, string[]> | undefined,
): FormErrors {
  const fieldMap: Record<string, keyof FormValues> = {
    name: 'name',
    description: 'description',
  };

  const mapped: FormErrors = {};

  for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
    const field = fieldMap[key.toLowerCase()];

    if (field && messages.length > 0) {
      mapped[field] = messages[0];
    }
  }

  return mapped;
}

/**
 * Category management on one screen: the list plus an inline create/edit form.
 *
 * The admin endpoint returns active and inactive categories so the tabs and
 * counts reflect real backend data. Deactivation is the backend's soft delete,
 * and inactive categories can be reactivated later.
 */
export function AdminCategoriesPage() {
  useDocumentTitle('Admin categories');

  const [categories, setCategories] = useState<CategoryResponse[] | null>(
    null,
  );
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [actionError, setActionError] = useState<NormalizedApiError | null>(
    null,
  );
  const [reloadKey, setReloadKey] = useState(0);

  const [tab, setTab] = useState<CategoryTab>('active');
  const [search, setSearch] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<NormalizedApiError | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [categoryToDeactivate, setCategoryToDeactivate] =
    useState<CategoryResponse | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [categoryToReactivate, setCategoryToReactivate] =
    useState<CategoryResponse | null>(null);
  const [isReactivating, setIsReactivating] = useState(false);

  useEffect(() => {
    let active = true;

    getAdminCategories()
      .then((data) => {
        if (active) {
          setCategories([...data]);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const counts = {
    total: categories?.length ?? 0,
    active: categories?.filter((category) => category.isActive).length ?? 0,
    inactive: categories?.filter((category) => !category.isActive).length ?? 0,
  };
  const tabCounts: Record<CategoryTab, number> = {
    active: counts.active,
    inactive: counts.inactive,
    all: counts.total,
  };

  const normalizedSearch = search.trim().toLowerCase();
  const hasFilters = normalizedSearch !== '';
  const visibleCategories = (categories ?? []).filter((category) => {
    const matchesTab =
      tab === 'all' ||
      (tab === 'active' ? category.isActive : !category.isActive);
    const matchesSearch =
      normalizedSearch === '' ||
      category.name.toLowerCase().includes(normalizedSearch);

    return matchesTab && matchesSearch;
  });

  const changeTab = (nextTab: CategoryTab) => {
    setTab(nextTab);
    setActionError(null);
  };

  const openCreate = () => {
    setEditingId(null);
    setValues(EMPTY_VALUES);
    setFieldErrors({});
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEdit = (category: CategoryResponse) => {
    setEditingId(category.id);
    setValues({
      name: category.name,
      description: category.description ?? '',
    });
    setFieldErrors({});
    setFormError(null);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setValues(EMPTY_VALUES);
    setFieldErrors({});
    setFormError(null);
  };

  const changeValue = (field: keyof FormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSaving) {
      return;
    }

    const nextFieldErrors = validate(values);
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setFormError(null);
      return;
    }

    const payload = {
      name: values.name.trim(),
      description:
        values.description.trim() === '' ? null : values.description.trim(),
    };

    setFieldErrors({});
    setFormError(null);
    setIsSaving(true);

    try {
      if (editingId === null) {
        await createCategory(payload);
        setTab('active');
      } else {
        await updateCategory(editingId, payload);
      }

      closeForm();
      setReloadKey((current) => current + 1);
    } catch (requestError: unknown) {
      const normalized = normalizeError(requestError);
      const serverFieldErrors = mapServerFieldErrors(normalized.fieldErrors);

      if (Object.keys(serverFieldErrors).length > 0) {
        setFieldErrors(serverFieldErrors);
      }

      setFormError(normalized);
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!categoryToDeactivate || isDeactivating) {
      return;
    }

    setIsDeactivating(true);
    setActionError(null);

    try {
      await deactivateCategory(categoryToDeactivate.id);
      setCategoryToDeactivate(null);
      setReloadKey((current) => current + 1);
    } catch (requestError: unknown) {
      setActionError(normalizeError(requestError));
      setCategoryToDeactivate(null);
    } finally {
      setIsDeactivating(false);
    }
  };

  const confirmReactivate = async () => {
    if (!categoryToReactivate || isReactivating) {
      return;
    }

    setIsReactivating(true);
    setActionError(null);

    try {
      await reactivateCategory(categoryToReactivate.id);
      setCategoryToReactivate(null);
      setReloadKey((current) => current + 1);
    } catch (requestError: unknown) {
      setActionError(normalizeError(requestError));
      setCategoryToReactivate(null);
    } finally {
      setIsReactivating(false);
    }
  };

  const emptyTitle = hasFilters
    ? 'No matching categories'
    : tab === 'inactive'
      ? 'No inactive categories'
      : tab === 'active'
        ? 'No active categories'
        : 'No categories yet';

  const emptyDescription = hasFilters
    ? 'Try a different category name or status filter.'
    : tab === 'inactive'
      ? 'Deactivated categories will appear here so they can be reactivated later.'
      : tab === 'active'
        ? 'Create a category or view all categories to see inactive ones.'
        : 'Create a category before adding products.';

  return (
    <div className="container page admin-catalogue-page">
      <PageHeader
        title="Categories"
        description="Group products so shoppers can find them."
        actions={
          <Button onClick={openCreate} disabled={isFormOpen}>
            New category
          </Button>
        }
      />

      {error ? (
        <Alert variant="danger" title="Could not load categories">
          <p>{error.detail}</p>
          {error.isRetryable ? (
            <div className="catalogue-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null);
                  setReloadKey((current) => current + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : null}

      {actionError ? (
        <Alert
          variant="danger"
          title="Could not update category"
          onDismiss={() => setActionError(null)}
        >
          <p>
            {actionError.detail ||
              'The change could not be saved. Please try again.'}
          </p>
        </Alert>
      ) : null}

      {isFormOpen ? (
        <Card>
          <CardBody>
            <form className="catalogue-form" onSubmit={handleSubmit} noValidate>
              <h2 className="catalogue-form__title">
                {editingId === null ? 'New category' : 'Edit category'}
              </h2>

              {formError ? (
                <Alert
                  variant={formError.kind === 'conflict' ? 'warning' : 'danger'}
                  title={
                    formError.kind === 'conflict'
                      ? 'Category not saved'
                      : 'Could not save category'
                  }
                >
                  <p>{formError.detail}</p>
                </Alert>
              ) : null}

              <Field
                label="Name"
                htmlFor="category-name"
                required
                error={fieldErrors.name}
              >
                <Input
                  id="category-name"
                  value={values.name}
                  onChange={(event) => changeValue('name', event.target.value)}
                  invalid={Boolean(fieldErrors.name)}
                  describedBy={
                    fieldErrors.name ? 'category-name-error' : undefined
                  }
                />
              </Field>

              <Field
                label="Description"
                htmlFor="category-description"
                hint="Optional. Up to 500 characters."
                error={fieldErrors.description}
              >
                <Textarea
                  id="category-description"
                  value={values.description}
                  onChange={(event) =>
                    changeValue('description', event.target.value)
                  }
                  invalid={Boolean(fieldErrors.description)}
                  describedBy={
                    fieldErrors.description
                      ? 'category-description-error'
                      : 'category-description-hint'
                  }
                />
              </Field>

              <div className="catalogue-form__actions">
                <Button type="submit" isLoading={isSaving}>
                  {editingId === null ? 'Create category' : 'Save changes'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={closeForm}
                  disabled={isSaving}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      <div
        className="catalogue-tabs"
        role="tablist"
        aria-label="Category status"
      >
        {TABS.map((item) => (
          <Button
            key={item.value}
            variant={tab === item.value ? 'primary' : 'secondary'}
            size="sm"
            role="tab"
            aria-selected={tab === item.value}
            onClick={() => changeTab(item.value)}
          >
            {item.label} ({tabCounts[item.value]})
          </Button>
        ))}
      </div>

      <div className="catalogue-toolbar">
        <div className="catalogue-toolbar__search">
          <label className="field__label" htmlFor="category-search">
            Search
          </label>
          <Input
            id="category-search"
            type="search"
            placeholder="Search categories by name"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      {categories === null && error === null ? (
        <div
          className="catalogue-loading"
          role="status"
          aria-busy="true"
          aria-label="Loading categories"
        >
          <Skeleton height="5rem" />
          <Skeleton height="5rem" />
        </div>
      ) : !categories || categories.length === 0 ? (
        <EmptyState
          icon={<Tags size={22} />}
          title="No categories yet"
          description="Create a category before adding products."
          action={
            <Button variant="secondary" onClick={openCreate} disabled={isFormOpen}>
              Add the first category
            </Button>
          }
        />
      ) : visibleCategories.length === 0 ? (
        <EmptyState
          icon={<Tags size={22} />}
          title={emptyTitle}
          description={emptyDescription}
        />
      ) : (
        <ul className="catalogue-list">
          {visibleCategories.map((category) => (
            <li className="catalogue-card" key={category.id}>
              <div className="catalogue-card__main">
                <div className="catalogue-card__heading">
                  <span className="catalogue-card__name">{category.name}</span>
                  <Badge variant={category.isActive ? 'success' : 'neutral'}>
                    {category.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <p className="catalogue-card__meta">
                  {category.description ?? 'No description'}
                </p>
                <p className="catalogue-card__meta">
                  Category #{category.id}
                </p>
              </div>

              <div className="catalogue-card__side">
                {category.isActive ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openEdit(category)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCategoryToDeactivate(category)}
                    >
                      Deactivate
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setCategoryToReactivate(category)}
                  >
                    <RotateCcw size={14} className="mr-1" aria-hidden="true" />
                    Reactivate
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={categoryToDeactivate !== null}
        title="Deactivate category?"
        message={
          categoryToDeactivate
            ? `"${categoryToDeactivate.name}" will disappear from the category list and the product form. Products already in it keep their existing category. The record stays in the database.`
            : ''
        }
        confirmLabel="Deactivate category"
        isConfirming={isDeactivating}
        onConfirm={confirmDeactivate}
        onCancel={() => setCategoryToDeactivate(null)}
      />

      <ConfirmDialog
        open={categoryToReactivate !== null}
        title="Reactivate category?"
        message={
          categoryToReactivate
            ? `"${categoryToReactivate.name}" will appear in the public category list and product form again. No other active category may already use this name.`
            : ''
        }
        confirmLabel="Reactivate category"
        isConfirming={isReactivating}
        onConfirm={confirmReactivate}
        onCancel={() => setCategoryToReactivate(null)}
      />
    </div>
  );
}
