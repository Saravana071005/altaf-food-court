import React, { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { formatCurrency, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL } from '../api/client';
import MapsLink from '../components/MapsLink';
import ProductCard from '../components/ProductCard';
import StatusBadge, { DietMark } from '../components/StatusBadge';
import { useAvailability } from '../context/AvailabilityContext';
import { getCategory, getDisplayPrice, isOutOfStock } from '../lib/menu';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { search } = useLocation();
  const { products, status, refresh } = useAvailability();
  const product = products.find((p) => p._id === id || p.productId === id);
  const backMenuUrl = `/${search || ''}#availability`;

  useEffect(() => {
    if (product) document.title = `${product.productName} — ALTHAF FOOD COURT`;
    return () => {
      document.title = 'ALTHAF FOOD COURT — Taste the Tradition, Love Every Bite!';
    };
  }, [product]);

  if (status === 'loading') {
    return (
      <div className="site-container detail detail--loading" aria-busy="true">
        <div className="detail__media skeleton" />
        <div className="detail__info">
          <div className="skeleton skeleton--line" style={{ width: '30%' }} />
          <div className="skeleton skeleton--line" style={{ width: '70%', height: 32 }} />
          <div className="skeleton skeleton--line" style={{ width: '90%' }} />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="site-container detail-missing">
        <div className="state-card">
          <h1 className="state-card__title">Dish not found</h1>
          <p className="state-card__desc">
            {status === 'error'
              ? 'We couldn’t reach the menu right now.'
              : 'This dish isn’t on the menu at the moment.'}
          </p>
          <div className="state-card__actions">
            {status === 'error' ? (
              <button type="button" className="btn-solid" onClick={refresh}>Try again</button>
            ) : null}
            <Link to={backMenuUrl} className="btn-outline">Back to menu</Link>
          </div>
        </div>
      </div>
    );
  }

  const cat = getCategory(product);
  const { price, originalPrice, offerLabel } = getDisplayPrice(product);
  const out = isOutOfStock(product);
  const related = products
    .filter((p) => p._id !== product._id && getCategory(p).id === cat.id)
    .sort((a, b) => Number(isOutOfStock(a)) - Number(isOutOfStock(b)))
    .slice(0, 4);

  return (
    <>
      <div className="site-container detail">
        <Link to={backMenuUrl} className="back-link">
          <ArrowLeft size={16} /> Back to menu
        </Link>

        <div className={`detail__media ${out ? 'is-out' : ''}`}>
          <img src={resolveImageUrl(product.imageUrl, API_BASE_URL)} alt={product.productName} />
        </div>

        <div className="detail__info">
          <div className="detail__meta">
            <DietMark isVeg={product.isVeg} />
            {cat.slug ? (
              <Link to={`/menu?category=${encodeURIComponent(cat.slug)}`} className="detail__category">
                {cat.name}
              </Link>
            ) : (
              <span className="detail__category">{cat.name || 'Menu'}</span>
            )}
          </div>
          <h1 className="detail__name">{product.productName}</h1>
          <StatusBadge availability={product.availability} className="status-badge--lg" />
          {product.description ? <p className="detail__desc">{product.description}</p> : null}

          <div className="detail__price">
            <span className="detail__price-label">Price</span>
            <strong>{formatCurrency(price)}</strong>
            {originalPrice ? <s>{formatCurrency(originalPrice)}</s> : null}
            {offerLabel ? <span className="detail__offer">{offerLabel}</span> : null}
          </div>

          <p className="detail__note">
            {out
              ? 'This dish is sold out right now. Availability updates live from our kitchen.'
              : 'Available to enjoy at our food court. Availability updates live from our kitchen.'}
          </p>

          <MapsLink />
        </div>
      </div>

      {related.length ? (
        <section className="site-container related" aria-labelledby="related-title">
          <h2 id="related-title" className="related__title">More from {cat.name}</h2>
          <div className="dish-grid dish-grid--compact">
            {related.map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
