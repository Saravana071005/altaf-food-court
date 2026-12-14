import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Search, Utensils, X } from 'lucide-react';
import { AVAILABILITY } from '../../../../shared/constants/availability.js';
import { formatCurrency, formatTableLabel, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL, validateCustomerTableQr } from '../api/client';
import { SECTION_IDS } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { getCategory, getDisplayPrice, isOutOfStock } from '../lib/menu';
import MapsLink from './MapsLink';
import ProductCard, { ProductCardSkeleton } from './ProductCard';
import StatusBadge, { DietMark } from './StatusBadge';

const STATUS_FILTERS = [
  { id: 'all', label: 'All Dishes' },
  { id: 'available', label: 'Available' },
  { id: 'limited', label: 'Limited Stock' },
  { id: 'unavailable', label: 'Not Available' },
];

function matchesStatus(product, filter) {
  if (filter === 'available') return !isOutOfStock(product);
  if (filter === 'limited') return product.availability === AVAILABILITY.LIMITED;
  if (filter === 'unavailable') return isOutOfStock(product);
  return true;
}

export default function FoodAvailabilitySection({
  selectedCategorySlug: controlledCategorySlug,
  onSelectCategorySlug,
} = {}) {
  const {
    products,
    categories,
    summary,
    status,
    error,
    lastSyncedAt,
    live,
    refresh,
  } = useAvailability();

  const [query, setQuery] = useState('');
  const [internalCategorySlug, setInternalCategorySlug] = useState('');
  const selectedCategorySlug =
    controlledCategorySlug !== undefined ? controlledCategorySlug : internalCategorySlug;
  const setSelectedCategorySlug = (slug) => {
    setInternalCategorySlug(slug);
    if (typeof onSelectCategorySlug === 'function') {
      onSelectCategorySlug(slug);
    }
  };
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [searchParams] = useSearchParams();

  const rawTableParam = searchParams.get('table');
  const rawCtParam = searchParams.get('ct');
  const rawStaffTokenParam = searchParams.get('t') || searchParams.get('token');
  const parsedTableNum = Number(rawTableParam);
  const hasValidTableQuery =
    Number.isInteger(parsedTableNum) && parsedTableNum >= 1 && parsedTableNum <= 6;
  const hasQrQuery = Boolean(rawTableParam || rawCtParam || rawStaffTokenParam);

  const [tableQrState, setTableQrState] = useState({
    tableNumber: hasValidTableQuery ? parsedTableNum : null,
    status: 'IDLE', // 'IDLE' | 'ACTIVE' | 'WARNING'
    message: '',
  });

  useEffect(() => {
    if (!hasQrQuery) {
      setTableQrState({ tableNumber: null, status: 'IDLE', message: '' });
      return undefined;
    }

    let cancelled = false;
    setTableQrState((prev) => ({
      tableNumber: hasValidTableQuery ? parsedTableNum : prev.tableNumber,
      status: hasValidTableQuery ? 'ACTIVE' : 'IDLE',
      message: '',
    }));

    validateCustomerTableQr({
      table: hasValidTableQuery ? parsedTableNum : rawTableParam,
      ct: rawCtParam || '',
      t: rawStaffTokenParam || '',
    })
      .then((res) => {
        if (cancelled) return;
        const validatedTable = Number(res?.tableNumber || parsedTableNum || 0);
        setTableQrState({
          tableNumber:
            Number.isInteger(validatedTable) && validatedTable >= 1 && validatedTable <= 6
              ? validatedTable
              : null,
          status: 'ACTIVE',
          message: '',
        });
      })
      .catch((err) => {
        if (cancelled) return;
        // Only surface an inactive-QR notice on explicit server rejections (400/403/404)
        if (err?.status === 400 || err?.status === 403 || err?.status === 404) {
          setTableQrState({
            tableNumber: hasValidTableQuery ? parsedTableNum : null,
            status: 'WARNING',
            message:
              err.message ||
              'This dining table QR code is inactive or replaced. Browse our live menu below.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hasQrQuery, hasValidTableQuery, parsedTableNum, rawTableParam, rawCtParam, rawStaffTokenParam]);

  useEffect(() => {
    if (!selectedProduct) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedProduct(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProduct]);

  // Only show categories that currently contain visible dishes from backend
  const usedCategoryIds = useMemo(
    () => new Set(products.map((p) => getCategory(p).id)),
    [products]
  );
  const visibleCategories = categories.filter((c) => usedCategoryIds.has(c._id));
  const activeCategory =
    visibleCategories.find((c) => c.slug === selectedCategorySlug) || null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      const cat = getCategory(p);
      if (activeCategory && cat.id !== activeCategory._id) return false;
      if (!matchesStatus(p, statusFilter)) return false;
      if (!q) return true;
      return [p.productName, p.description, cat.name].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q)
      );
    });
    // Available dishes first, Not Available / Out of Stock last while preserving backend sort order
    const rank = (p) => (isOutOfStock(p) ? 1 : 0);
    return list
      .map((p, i) => [p, i])
      .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
      .map(([p]) => p);
  }, [products, query, activeCategory, statusFilter]);

  const hasFilters = Boolean(query || activeCategory || statusFilter !== 'all');
  const clearAll = () => {
    setQuery('');
    setSelectedCategorySlug('');
    setStatusFilter('all');
  };

  const inStockCount = (summary.available || 0) + (summary.limited || 0);
  const outOfStockCount = (summary.unavailable || 0) + (summary.outOfStock || 0);

  return (
    <section
      id={SECTION_IDS.AVAILABILITY}
      className="availability-band"
      aria-labelledby="food-availability-heading"
    >
      <div className="availability-band__header">
        <div className="site-container availability-band__header-inner">
          <div>
            <span className="section-eyebrow">
              <span className={`live-dot ${live ? 'is-live' : ''}`} aria-hidden="true" />
              {live ? 'Live from our kitchen' : 'Live kitchen stock status'}
            </span>
            <h2 id="food-availability-heading" className="section-heading">
              Food Availability
            </h2>
            <p className="section-subcopy">
              Check real-time dish availability updated directly by our kitchen &amp; Admin panel before you dine in.
            </p>
            {tableQrState.status === 'ACTIVE' && tableQrState.tableNumber ? (
              <div className="table-qr-pill" role="status">
                <Utensils size={14} aria-hidden="true" />
                <span>
                  Dining Digital Menu • <strong>{formatTableLabel(tableQrState.tableNumber)}</strong>
                </span>
              </div>
            ) : null}
          </div>

          {status === 'ready' ? (
            <dl className="stock-summary stock-summary--light" aria-label="Stock summary">
              <div>
                <dt>Available</dt>
                <dd>{inStockCount}</dd>
              </div>
              <div>
                <dt>Limited</dt>
                <dd>{summary.limited || 0}</dd>
              </div>
              <div>
                <dt>Not Available</dt>
                <dd>{outOfStockCount}</dd>
              </div>
            </dl>
          ) : null}
        </div>
      </div>

      <div className="menu-section">
        <div className="filter-bar">
          <div className="site-container filter-bar__inner">
            <div className="search-box">
              <Search size={18} className="search-box__icon" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes..."
                aria-label="Search dishes"
                className="search-box__input"
              />
              {query ? (
                <button
                  type="button"
                  className="search-box__clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>

            <div className="chip-row" role="group" aria-label="Food categories">
              <button
                type="button"
                className={`chip ${!activeCategory ? 'is-active' : ''}`}
                aria-pressed={!activeCategory}
                onClick={() => setSelectedCategorySlug('')}
              >
                All dishes
              </button>
              {visibleCategories.map((c) => (
                <button
                  key={c._id}
                  type="button"
                  className={`chip ${activeCategory?._id === c._id ? 'is-active' : ''}`}
                  aria-pressed={activeCategory?._id === c._id}
                  onClick={() => setSelectedCategorySlug(c.slug)}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="segmented" role="group" aria-label="Availability filter">
              {STATUS_FILTERS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`segmented__btn ${statusFilter === s.id ? 'is-active' : ''}`}
                  aria-pressed={statusFilter === s.id}
                  onClick={() => setStatusFilter(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="site-container menu-section__body">
          {tableQrState.status === 'WARNING' && tableQrState.message ? (
            <div className="notice notice--warn" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{tableQrState.message}</span>
            </div>
          ) : null}
          {error && status === 'ready' ? (
            <div className="notice notice--warn" role="status">
              Couldn&apos;t refresh just now — showing last synced kitchen availability
              {lastSyncedAt
                ? ` from ${lastSyncedAt.toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
              .
              <button type="button" className="notice__action" onClick={refresh}>
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          ) : null}

          {status === 'loading' ? (
            <div className="dish-grid" aria-busy="true" aria-label="Loading food availability">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : status === 'error' ? (
            <div className="state-card" role="alert">
              <h3 className="state-card__title">We couldn&apos;t load food availability</h3>
              <p className="state-card__desc">
                {error || 'Please check your connection to the restaurant server and try again.'}
              </p>
              <button type="button" className="btn-solid" onClick={refresh}>
                <RefreshCw size={16} /> Retry
              </button>
            </div>
          ) : products.length === 0 ? (
            <div className="state-card">
              <h3 className="state-card__title">No dishes currently published</h3>
              <p className="state-card__desc">
                Our kitchen hasn&apos;t published today&apos;s dishes yet. Please check back shortly.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="state-card">
              <h3 className="state-card__title">No dishes match your filter</h3>
              <p className="state-card__desc">
                Try searching another dish name or selecting a different category.
              </p>
              {hasFilters ? (
                <button type="button" className="btn-solid" onClick={clearAll}>
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="menu-meta-bar">
                <p className="result-count" aria-live="polite">
                  Showing {filtered.length} {filtered.length === 1 ? 'dish' : 'dishes'}
                  {activeCategory ? ` in ${activeCategory.name}` : ''}
                  {hasFilters ? (
                    <button type="button" className="link-btn" onClick={clearAll}>
                      Clear filters
                    </button>
                  ) : null}
                </p>
                <button type="button" className="refresh-inline-btn" onClick={refresh}>
                  <RefreshCw size={14} /> Sync Status
                </button>
              </div>
              <div className="dish-grid">
                {filtered.map((p) => (
                  <ProductCard key={p._id} product={p} onSelect={setSelectedProduct} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {selectedProduct ? (
        <DishDetailModal product={selectedProduct} onClose={() => setSelectedProduct(null)} />
      ) : null}
    </section>
  );
}

function DishDetailModal({ product, onClose }) {
  const cat = getCategory(product);
  const { price, originalPrice, offerLabel } = getDisplayPrice(product);
  const out = isOutOfStock(product);

  return (
    <div
      className="dish-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dish-modal-title"
      onClick={onClose}
    >
      <div className="dish-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="dish-modal-card__header">
          <div className="dish-card__meta">
            <DietMark isVeg={product.isVeg} />
            <span className="dish-card__category">{cat.name || 'Menu'}</span>
          </div>
          <button
            type="button"
            className="dish-modal-close"
            onClick={onClose}
            aria-label="Close dish details"
          >
            <X size={18} />
          </button>
        </div>

        <div className={`dish-modal-card__media ${out ? 'is-out' : ''}`}>
          <img
            src={resolveImageUrl(product.imageUrl, API_BASE_URL)}
            alt={product.productName}
          />
          <StatusBadge availability={product.availability} className="dish-card__status" />
        </div>

        <div className="dish-modal-card__body">
          <h3 id="dish-modal-title" className="dish-modal-card__title">
            {product.productName}
          </h3>
          {product.description ? (
            <p className="dish-modal-card__desc">{product.description}</p>
          ) : null}

          <div className="dish-modal-card__price-row">
            <div>
              <span className="detail__price-label">Dine-In Price</span>
              <div className="dish-card__price">
                <strong>{formatCurrency(price)}</strong>
                {originalPrice ? <s>{formatCurrency(originalPrice)}</s> : null}
                {offerLabel ? <span className="detail__offer">{offerLabel}</span> : null}
              </div>
            </div>
            <StatusBadge availability={product.availability} className="status-badge--lg" />
          </div>

          <p className="dish-modal-card__note">
            {out
              ? 'This dish is currently marked Not Available by the kitchen.'
              : 'Freshly prepared to order — scan your table QR when dining in.'}
          </p>

          <div className="dish-modal-card__actions">
            <MapsLink className="maps-pill--light maps-pill--compact" />
            <button type="button" className="btn-solid" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
