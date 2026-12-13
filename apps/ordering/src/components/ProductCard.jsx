import React from 'react';
import { Plus, Minus, Ban, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { AVAILABILITY, isOrderBlockedAvailability } from '../../../../shared/constants/availability.js';
import { formatCurrency, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { evaluateProductOffer } from '../../../../shared/utils/pricing.js';
import { API_BASE_URL } from '../api/client';

export function AvailabilityBadge({ availability }) {
  if (availability === AVAILABILITY.OUT_OF_STOCK) {
    return <span className="badge badge-unavailable"><XCircle size={12} /> Out of Stock</span>;
  }
  if (availability === AVAILABILITY.UNAVAILABLE) {
    return <span className="badge badge-unavailable"><XCircle size={12} /> Unavailable</span>;
  }
  if (availability === AVAILABILITY.LIMITED) {
    return <span className="badge badge-limited"><AlertTriangle size={12} /> Limited Stock</span>;
  }
  return <span className="badge badge-available"><CheckCircle2 size={12} /> Available</span>;
}

export default function ProductCard({
  product,
  quantityInCart = 0,
  onAdd,
  onIncrement,
  onDecrement,
  onInspect,
}) {
  const isUnavailable = isOrderBlockedAvailability(product.availability);
  const isOutOfStockStatus = product.availability === AVAILABILITY.OUT_OF_STOCK;
  const offerEval = evaluateProductOffer(product);

  return (
    <article className={`menu-card ${isUnavailable ? 'menu-card--unavailable' : ''}`}>
      <div
        className="menu-card__media"
        onClick={() => (onInspect ? onInspect(product) : undefined)}
      >
        <img
          src={resolveImageUrl(product.imageUrl || '/assets/food/fried-rice.svg', API_BASE_URL)}
          alt={product.productName}
          loading="lazy"
          className="menu-card__image"
        />
        <div className="menu-card__media-top">
          <span className={`diet-dot ${product.isVeg ? 'diet-dot--veg' : 'diet-dot--nonveg'}`} />
          <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {offerEval.hasActiveOffer ? (
              <span className="badge badge-navy" style={{ fontSize: '0.68rem' }}>
                {offerEval.offerLabel || `SAVE ${formatCurrency(offerEval.offerSavings)}`}
              </span>
            ) : null}
            <AvailabilityBadge availability={product.availability} />
          </div>
        </div>
        {isUnavailable ? (
          <div className="menu-card__soldout-overlay">
            <span>{isOutOfStockStatus ? 'Out of Stock' : 'Currently Unavailable'}</span>
          </div>
        ) : null}
      </div>

      <div className="menu-card__body">
        <div className="menu-card__category">{product.categoryId?.name || 'Menu'}</div>
        <h3
          className="menu-card__title"
          onClick={() => (onInspect ? onInspect(product) : undefined)}
        >
          {product.productName}
        </h3>
        <p className="menu-card__desc">{product.description}</p>

        <div className="menu-card__footer">
          <div className="menu-card__price">
            {offerEval.hasActiveOffer ? (
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem' }}>
                  <span>{formatCurrency(offerEval.effectivePrice)}</span>
                  <s style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                    {formatCurrency(offerEval.originalPrice)}
                  </s>
                </div>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--status-available-text)' }}>
                  Save {formatCurrency(offerEval.offerSavings)}
                </span>
              </div>
            ) : (
              formatCurrency(offerEval.originalPrice)
            )}
          </div>

          {isUnavailable ? (
            <button type="button" className="btn btn-outline btn-sm" disabled>
              <Ban size={14} /> {isOutOfStockStatus ? 'Out of Stock' : 'Unavailable'}
            </button>
          ) : quantityInCart > 0 ? (
            <div className="qty-stepper">
              <button type="button" className="qty-stepper__btn" onClick={onDecrement} aria-label="Decrease">
                <Minus size={15} />
              </button>
              <span className="qty-stepper__val">{quantityInCart}</span>
              <button type="button" className="qty-stepper__btn" onClick={onIncrement} aria-label="Increase">
                <Plus size={15} />
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
              <Plus size={15} /> Add to Cart
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
