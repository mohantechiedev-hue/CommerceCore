import { Package } from 'lucide-react';
import { Link } from 'react-router-dom';

import type { ProductResponse } from '../../api/types';
import { productDetailsPath } from '../../routes/paths';
import { formatPrice } from '../../utils/format';
import { parseProductMetadata } from '../../utils/productMetadata';
import { Card, CardBody } from '../ui/Card/Card';
import { StockBadge } from './StockBadge';
import './ProductCard.css';

export interface ProductCardProps {
  product: ProductResponse;
}

/**
 * One product in the catalogue grid.
 *
 * An admin-uploaded image is shown when the product has one; otherwise a
 * neutral package placeholder keeps the grid layout consistent. The product
 * name is the real link, so the media area is decorative when it is an icon.
 */
export function ProductCard({ product }: ProductCardProps) {
  const metadata = parseProductMetadata(product.description);
  const hasStructuredMetadata = Boolean(
    metadata.brand || metadata.subcategory || metadata.specs.length > 0,
  );

  return (
    <Card className="product-card">
      {product.imageUrl ? (
        <div className="product-card__media">
          <img
            src={product.imageUrl}
            alt={product.name}
            className="product-card__img"
            loading="lazy"
          />
          <span className="product-card__index" aria-hidden="true">
            {product.sku}
          </span>
        </div>
      ) : (
        <div
          className="product-card__media product-card__media--placeholder"
          aria-hidden="true"
        >
          <span className="product-card__grid" />
          <Package size={38} strokeWidth={1.4} />
          <span className="product-card__index">{product.sku}</span>
        </div>
      )}

      <CardBody>
        <div className="product-card__body">
          <div className="product-card__tags">
            <p className="product-card__category">{product.categoryName}</p>
            {metadata.subcategory ? (
              <span className="product-card__subcategory">
                {metadata.subcategory}
              </span>
            ) : null}
          </div>

          {hasStructuredMetadata && metadata.brand ? (
            <p className="product-card__brand">
              <span>{metadata.brand}</span>
              {metadata.model ? (
                <span className="product-card__model">{metadata.model}</span>
              ) : null}
            </p>
          ) : null}

          <h2 className="product-card__name">
            <Link to={productDetailsPath(product.id)}>{product.name}</Link>
          </h2>

          {metadata.specs.length > 0 ? (
            <ul className="product-card__specs" aria-label="Key specifications">
              {metadata.specs.slice(0, 2).map((spec) => (
                <li key={`${spec.label}-${spec.value}`}>
                  <span>{spec.label}</span>
                  {spec.value}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="product-card__meta">
            <span className="product-card__price">
              {formatPrice(product.price)}
            </span>
            <span className="product-card__stock">
              <StockBadge stockQuantity={product.stockQuantity} />
              {metadata.demoStock ? (
                <span className="product-card__demo">Demo qty</span>
              ) : null}
            </span>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
