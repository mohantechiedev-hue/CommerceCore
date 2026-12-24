import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import {
  createProduct,
  deleteProductImage,
  updateProduct,
  uploadProductImage,
} from '../../api/admin/adminApi';
import { getCategories, getProductById } from '../../api/catalog/catalogApi';
import type {
  CategoryResponse,
  NormalizedApiError,
  ProductResponse,
} from '../../api/types';
import { normalizeError } from '../../api/errors';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { Card, CardBody } from '../../components/ui/Card/Card';
import { Field } from '../../components/ui/Field/Field';
import { Input } from '../../components/ui/Input/Input';
import { PageHeader } from '../../components/ui/PageHeader/PageHeader';
import { Select } from '../../components/ui/Select/Select';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { Textarea } from '../../components/ui/Textarea/Textarea';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminProductEditPath, paths } from '../../routes/paths';
import './catalogue.css';

interface FormValues {
  name: string;
  sku: string;
  price: string;
  stockQuantity: string;
  categoryId: string;
  description: string;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const EMPTY_VALUES: FormValues = {
  name: '',
  sku: '',
  price: '',
  stockQuantity: '',
  categoryId: '',
  description: '',
};

/**
 * Client-side validation that mirrors the backend rules. The backend still
 * validates everything; this only gives faster, friendlier feedback.
 */
function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};

  if (values.name.trim() === '') {
    errors.name = 'Name is required.';
  } else if (values.name.trim().length > 200) {
    errors.name = 'Name must be 200 characters or fewer.';
  }

  if (values.sku.trim() === '') {
    errors.sku = 'SKU is required.';
  } else if (values.sku.trim().length > 50) {
    errors.sku = 'SKU must be 50 characters or fewer.';
  }

  const price = Number(values.price);
  if (values.price.trim() === '') {
    errors.price = 'Price is required.';
  } else if (!Number.isFinite(price) || price < 0.01) {
    errors.price = 'Price must be at least 0.01.';
  }

  const stock = Number(values.stockQuantity);
  if (values.stockQuantity.trim() === '') {
    errors.stockQuantity = 'Stock quantity is required.';
  } else if (!Number.isInteger(stock) || stock < 0) {
    errors.stockQuantity = 'Stock must be a whole number of zero or more.';
  }

  if (values.categoryId === '') {
    errors.categoryId = 'Choose a category.';
  }

  if (values.description.trim().length > 2000) {
    errors.description = 'Description must be 2000 characters or fewer.';
  }

  return errors;
}

/**
 * Must match the server-side limit in ProductImageOptions. The server checks
 * again; this only gives the user immediate feedback.
 */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Returns an error message for an invalid image, or null when it is fine. */
function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Choose a JPEG, PNG or WebP image.';
  }

  if (file.size === 0) {
    return 'The selected image is empty.';
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image must be 5 MB or smaller.';
  }

  return null;
}

/** Map backend ProblemDetails field errors (PascalCase) onto our fields. */
function mapServerFieldErrors(
  fieldErrors: Record<string, string[]> | undefined,
): FormErrors {
  const fieldMap: Record<string, keyof FormValues> = {
    name: 'name',
    sku: 'sku',
    price: 'price',
    stockquantity: 'stockQuantity',
    categoryid: 'categoryId',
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
 * Create or edit a product. Uses POST /products and PUT /products/{id}, both
 * StaffOrAdmin on the backend. The category list comes from GET /categories.
 */
export function AdminProductFormPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isEditing = Boolean(productId);

  const numericProductId = Number(productId);
  const hasValidProductId =
    !isEditing ||
    (Number.isInteger(numericProductId) && numericProductId > 0);

  useDocumentTitle(isEditing ? 'Edit product' : 'New product');

  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<NormalizedApiError | null>(null);

  const [categories, setCategories] = useState<CategoryResponse[] | null>(
    null,
  );
  const [categoriesError, setCategoriesError] = useState(false);

  // Track which product the current form values belong to. When React Router
  // reuses this component while moving from /products/1/edit to
  // /products/2/edit, the derived isLoading flag becomes true immediately and
  // hides the previous product's values until the new record arrives.
  const [loadedProductId, setLoadedProductId] = useState<number | null>(null);
  const [loadErrorState, setLoadErrorState] = useState<{
    productId: number;
    error: NormalizedApiError;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadError =
    isEditing && loadErrorState?.productId === numericProductId
      ? loadErrorState.error
      : null;
  const isLoading =
    isEditing &&
    hasValidProductId &&
    loadError === null &&
    loadedProductId !== numericProductId;

  // Image state. savedImageUrl is what the server currently holds;
  // selectedFile is a new local choice that has not been uploaded yet.
  const [savedImageUrl, setSavedImageUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageSaveError, setImageSaveError] = useState<string | null>(
    (location.state as { imageError?: string } | null)?.imageError ?? null,
  );

  // Categories are needed for the select in both create and edit mode.
  useEffect(() => {
    let active = true;

    getCategories()
      .then((data) => {
        if (active) {
          setCategories([...data]);
          setCategoriesError(false);
        }
      })
      .catch(() => {
        if (active) {
          setCategoriesError(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isEditing || !hasValidProductId) {
      return;
    }

    let active = true;

    getProductById(numericProductId)
      .then((product: ProductResponse) => {
        if (active) {
          setValues({
            name: product.name,
            sku: product.sku,
            price: String(product.price),
            stockQuantity: String(product.stockQuantity),
            categoryId: String(product.categoryId),
            description: product.description ?? '',
          });
          setSavedImageUrl(product.imageUrl ?? null);
          setSelectedFile(null);
          setPreviewUrl(null);
          setRemoveImage(false);
          setFieldErrors({});
          setFormError(null);
          setLoadErrorState(null);
          setLoadedProductId(numericProductId);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setLoadErrorState({
            productId: numericProductId,
            error: normalizeError(requestError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [isEditing, hasValidProductId, numericProductId, reloadKey]);

  // Revoke the temporary preview URL when it is replaced or the page unmounts.
  // The URL itself is created in the change handler, so this effect only talks
  // to the browser and never sets state.
  useEffect(() => {
    if (!previewUrl) {
      return;
    }

    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const changeValue = (field: keyof FormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
  };

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset the input so choosing the same file again still fires onChange.
    event.target.value = '';

    if (!file) {
      return;
    }

    const error = validateImageFile(file);
    if (error) {
      setImageError(error);
      return;
    }

    setImageError(null);
    setImageSaveError(null);
    setRemoveImage(false);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveImage = () => {
    setImageError(null);
    setImageSaveError(null);

    if (selectedFile) {
      // Still a local choice: discard it and keep whatever the server has.
      // Setting the URL to null also revokes the temporary object URL.
      setSelectedFile(null);
      setPreviewUrl(null);
      return;
    }

    setRemoveImage(true);
  };

  const previewSource =
    previewUrl ?? (removeImage ? null : savedImageUrl);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // A second submit while the first request is running is ignored.
    if (isSubmitting) {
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
      sku: values.sku.trim().toUpperCase(),
      price: Number(values.price),
      stockQuantity: Number(values.stockQuantity),
      categoryId: Number(values.categoryId),
    };

    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(true);

    let imageFailed = false;

    try {
      const savedProduct = isEditing
        ? await updateProduct(numericProductId, payload)
        : await createProduct(payload);

      // The product must exist before an image can be attached. A failure here
      // does not undo the saved product. In edit mode the form stays open with
      // the server's message; after a create we move to the edit page so a
      // retry cannot accidentally create a second product.
      try {
        if (selectedFile) {
          const updatedProduct = await uploadProductImage(savedProduct.id, selectedFile);
          // Update local state to reflect the server response immediately.
          // This ensures the preview matches the saved image if navigation
          // is delayed or fails, and keeps the form consistent in edit mode.
          setSavedImageUrl(updatedProduct.imageUrl ?? null);
          setSelectedFile(null);
          setPreviewUrl(null);
        } else if (isEditing && removeImage) {
          await deleteProductImage(savedProduct.id);
          setSavedImageUrl(null);
          setRemoveImage(false);
        }
      } catch (imageRequestError: unknown) {
        const normalizedImageError = normalizeError(imageRequestError);

        if (isEditing) {
          setImageSaveError(normalizedImageError.detail);
          imageFailed = true;
        } else {
          navigate(adminProductEditPath(savedProduct.id), {
            state: { imageError: normalizedImageError.detail },
          });
          return;
        }
      }

      if (!imageFailed) {
        navigate(paths.adminProducts);
      }
    } catch (requestError: unknown) {
      const normalized = normalizeError(requestError);
      const serverFieldErrors = mapServerFieldErrors(normalized.fieldErrors);

      if (Object.keys(serverFieldErrors).length > 0) {
        setFieldErrors(serverFieldErrors);
      }

      setFormError(normalized);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!hasValidProductId) {
    return (
      <div className="container page admin-catalogue-form-page">
        <PageHeader title="Product not found" />
        <Alert variant="danger" title="Product not found">
          That product number is not valid.
        </Alert>
        <p className="catalogue-back">
          <Link to={paths.adminProducts} className="btn btn--secondary btn--md">
            Back to products
          </Link>
        </p>
      </div>
    );
  }

  if (isEditing && isLoading) {
    return (
      <div
        className="container page admin-catalogue-form-page"
        role="status"
        aria-busy="true"
        aria-label="Loading product"
      >
        <PageHeader title="Edit product" />
        <div className="catalogue-loading">
          <Skeleton height="3rem" />
          <Skeleton height="3rem" />
          <Skeleton height="3rem" />
        </div>
      </div>
    );
  }

  if (isEditing && loadError) {
    return (
      <div className="container page admin-catalogue-form-page">
        <PageHeader title="Edit product" />
        <Alert
          variant="danger"
          title={
            loadError.status === 404 ? 'Product not found' : 'Could not load product'
          }
        >
          <p>
            {loadError.status === 404
              ? 'This product does not exist or has been deactivated.'
              : loadError.detail}
          </p>
          {loadError.isRetryable ? (
            <div className="catalogue-error-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setLoadErrorState(null);
                  setReloadKey((current) => current + 1);
                }}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </Alert>
        <p className="catalogue-back">
          <Link to={paths.adminProducts} className="btn btn--secondary btn--md">
            Back to products
          </Link>
        </p>
      </div>
    );
  }

  const categoriesReady = categories !== null && !categoriesError;
  const hasNoCategories = categories !== null && categories.length === 0;

  return (
    <div className="container page admin-catalogue-form-page">
      <PageHeader
        title={isEditing ? 'Edit product' : 'New product'}
        description={
          isEditing
            ? `Product #${numericProductId}`
            : 'Add an item to the catalogue. It becomes visible on the storefront immediately.'
        }
        actions={
          <Link to={paths.adminProducts} className="btn btn--secondary btn--md">
            Back to products
          </Link>
        }
      />

      {categoriesError ? (
        <Alert variant="danger" title="Could not load categories">
          <p>
            The category list is unavailable, so this product cannot be saved.
            Reload the page to try again.
          </p>
        </Alert>
      ) : null}

      {hasNoCategories ? (
        <Alert variant="warning" title="Create a category first">
          <p>
            Every product needs a category.{' '}
            <Link to={paths.adminCategories}>Create a category</Link> and then
            come back to this form.
          </p>
        </Alert>
      ) : null}

      {formError ? (
        <Alert
          variant={formError.kind === 'conflict' ? 'warning' : 'danger'}
          title={
            formError.kind === 'conflict'
              ? 'Product not saved'
              : 'Could not save product'
          }
        >
          <p>{formError.detail}</p>
        </Alert>
      ) : null}

      {imageSaveError ? (
        <Alert variant="warning" title="Product saved, but the image was not">
          <p>{imageSaveError}</p>
        </Alert>
      ) : null}

      <Card>
        <CardBody>
          <form className="catalogue-form" onSubmit={handleSubmit} noValidate>
            <div className="catalogue-form__row">
              <Field
                label="Name"
                htmlFor="product-name"
                required
                error={fieldErrors.name}
              >
                <Input
                  id="product-name"
                  value={values.name}
                  onChange={(event) => changeValue('name', event.target.value)}
                  invalid={Boolean(fieldErrors.name)}
                  describedBy={
                    fieldErrors.name ? 'product-name-error' : undefined
                  }
                />
              </Field>

              <Field
                label="SKU"
                htmlFor="product-sku"
                hint="Stored in upper case, for example LAMP-001."
                required
                error={fieldErrors.sku}
              >
                <Input
                  id="product-sku"
                  value={values.sku}
                  onChange={(event) =>
                    changeValue('sku', event.target.value.toUpperCase())
                  }
                  invalid={Boolean(fieldErrors.sku)}
                  describedBy={
                    fieldErrors.sku ? 'product-sku-error' : 'product-sku-hint'
                  }
                />
              </Field>
            </div>

            <div className="catalogue-form__row catalogue-form__row--three">
              <Field
                label="Price (INR)"
                htmlFor="product-price"
                hint="At least 0.01."
                required
                error={fieldErrors.price}
              >
                <Input
                  id="product-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={values.price}
                  onChange={(event) =>
                    changeValue('price', event.target.value)
                  }
                  invalid={Boolean(fieldErrors.price)}
                  describedBy={
                    fieldErrors.price ? 'product-price-error' : 'product-price-hint'
                  }
                />
              </Field>

              <Field
                label="Stock quantity"
                htmlFor="product-stock"
                hint="Whole units available."
                required
                error={fieldErrors.stockQuantity}
              >
                <Input
                  id="product-stock"
                  type="number"
                  min="0"
                  step="1"
                  value={values.stockQuantity}
                  onChange={(event) =>
                    changeValue('stockQuantity', event.target.value)
                  }
                  invalid={Boolean(fieldErrors.stockQuantity)}
                  describedBy={
                    fieldErrors.stockQuantity
                      ? 'product-stock-error'
                      : 'product-stock-hint'
                  }
                />
              </Field>

              <Field
                label="Category"
                htmlFor="product-category"
                required
                error={fieldErrors.categoryId}
              >
                <Select
                  id="product-category"
                  value={values.categoryId}
                  onChange={(event) =>
                    changeValue('categoryId', event.target.value)
                  }
                  invalid={Boolean(fieldErrors.categoryId)}
                  describedBy={
                    fieldErrors.categoryId
                      ? 'product-category-error'
                      : undefined
                  }
                  disabled={!categoriesReady}
                >
                  <option value="">Select a category</option>
                  {(categories ?? []).map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field
              label="Description"
              htmlFor="product-description"
              hint="Optional. Up to 2000 characters."
              error={fieldErrors.description}
            >
              <Textarea
                id="product-description"
                value={values.description}
                onChange={(event) =>
                  changeValue('description', event.target.value)
                }
                invalid={Boolean(fieldErrors.description)}
                describedBy={
                  fieldErrors.description
                    ? 'product-description-error'
                    : 'product-description-hint'
                }
              />
            </Field>

            <Field
              label="Product image"
              htmlFor="product-image"
              hint="Optional. JPEG, PNG or WebP, up to 5 MB."
              error={imageError ?? undefined}
            >
              <div className="catalogue-image">
                <div className="catalogue-image__preview">
                  {previewSource ? (
                    <img
                      src={previewSource}
                      alt={
                        values.name.trim()
                          ? `${values.name.trim()} image`
                          : 'Product image'
                      }
                      className="catalogue-image__img"
                    />
                  ) : (
                    <span className="catalogue-image__placeholder">
                      {removeImage
                        ? 'The image will be removed when you save.'
                        : 'No image selected.'}
                    </span>
                  )}
                </div>

                <div className="catalogue-image__actions">
                  <input
                    id="product-image"
                    className="catalogue-image__input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageChange}
                    aria-describedby={
                      imageError
                        ? 'product-image-error'
                        : 'product-image-hint'
                    }
                  />

                  {selectedFile || previewSource ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={handleRemoveImage}
                    >
                      {selectedFile ? 'Clear selection' : 'Remove image'}
                    </Button>
                  ) : null}

                  {removeImage && !selectedFile ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setRemoveImage(false)}
                    >
                      Keep image
                    </Button>
                  ) : null}
                </div>
              </div>
            </Field>

            <div className="catalogue-form__actions">
              <Button
                type="submit"
                isLoading={isSubmitting}
                disabled={!categoriesReady || hasNoCategories}
              >
                {isEditing ? 'Save changes' : 'Create product'}
              </Button>
              <Link
                to={paths.adminProducts}
                className="btn btn--secondary btn--md"
              >
                Cancel
              </Link>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
