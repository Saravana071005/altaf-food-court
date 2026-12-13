import React from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL } from '../api/client';
import { getCategory, getDisplayPrice, isOutOfStock } from '../lib/menu';
import StatusBadge, { DietMark } from './StatusBadge';

export default function ProductCard({ product, onSelect }) {
  const out = isOutOfStock(product);
  const { name: categoryName } = getCategory(product);
  const { price, originalPrice, offerLabel } = getDisplayPrice(product);

  const handleClick = (e) => {
    if (typeof onSelect === 'function') {
      e.preventDefault();
      onSelect(product);
    }
  };

  return (
    <Link
      to={`/menu/${encodeURIComponent(product._id)}`}
      onClick={handleClick}
      className={`dish-card ${out ? 'dish-card--out' : ''}`}
      aria-label={`${product.productName}${out ? ' — Not Available' : ' — Available'}`}
    >
      <div className="dish-card__media">
        <img
          src={resolveImageUrl(product.imageUrl || '/assets/food/fried-rice.svg', API_BASE_URL)}
          alt={product.productName}
          loading="lazy"
          decoding="async"
          className="dish-card__img"
        />
        <StatusBadge availability={product.availability} className="dish-card__status" />
        {offerLabel ? <span className="dish-card__offer">{offerLabel}</span> : null}
      </div>
      <div className="dish-card__body">
        <div className="dish-card__meta">
          <DietMark isVeg={product.isVeg} />
          <span className="dish-card__category">{categoryName || 'Menu'}</span>
        </div>
        <h3 className="dish-card__name">{product.productName}</h3>
        <div className="dish-card__price">
          <strong>{formatCurrency(price)}</strong>
          {originalPrice ? <s>{formatCurrency(originalPrice)}</s> : null}
        </div>
      </div>
    </Link>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="dish-card dish-card--skeleton" aria-hidden="true">
      <div className="dish-card__media skeleton" />
      <div className="dish-card__body">
        <div className="skeleton skeleton--line" style={{ width: '40%' }} />
        <div className="skeleton skeleton--line" style={{ width: '75%', height: 18 }} />
        <div className="skeleton skeleton--line" style={{ width: '30%' }} />
      </div>
    </div>
  );
}
