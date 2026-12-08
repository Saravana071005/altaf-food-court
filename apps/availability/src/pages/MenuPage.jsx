import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Search, X } from 'lucide-react';
import { AVAILABILITY } from '../../../../shared/constants/availability.js';
import ProductCard, { ProductCardSkeleton } from '../components/ProductCard';
import { useAvailability } from '../context/AvailabilityContext';
import { getCategory } from '../lib/menu';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'in-stock', label: 'In stock' },
  { id: 'limited', label: 'Limited' },
  { id: 'out', label: 'Out of stock' },
];

function matchesStatus(product, filter) {
  if (filter === 'in-stock') return product.availability !== AVAILABILITY.UNAVAILABLE;
  if (filter === 'limited') return product.availability === AVAILABILITY.LIMITED;
  if (filter === 'out') return product.availability === AVAILABILITY.UNAVAILABLE;
  return true;
}

export default function MenuPage() {
  const { products, categories, summary, status, error, lastSyncedAt, live, refresh } = useAvailability();
  const [params, setParams] = useSearchParams();

  const query = params.get('q') || '';
  const categorySlug = params.get('category') || '';
  const statusFilter = STATUS_FILTERS.some((s) => s.id === params.get('status')) ? params.get('status') : 'all';

  const updateParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  // Only show category chips that actually have visible dishes.
  const usedCategoryIds = useMemo(() => new Set(products.map((p) => getCategory(p).id)), [products]);
  const visibleCategories = categories.filter((c) => usedCategoryIds.has(c._id));
  const activeCategory = visibleCategories.find((c) => c.slug === categorySlug) || null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      const cat = getCategory(p);
      if (activeCategory && cat.id !== activeCategory._id) return false;
      if (!matchesStatus(p, statusFilter)) return false;
      if (!q) return true;
      return [p.productName, p.description, cat.name].some((v) => String(v || '').toLowerCase().includes(q));
    });
    // Available dishes first, out-of-stock last, otherwise keep backend order.
    const rank = (p) => (p.availability === AVAILABILITY.UNAVAILABLE ? 1 : 0);
    return list.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([p]) => p);
  }, [products, query, activeCategory, statusFilter]);

  const hasFilters = Boolean(query || activeCategory || statusFilter !== 'all');
  const clearAll = () => setParams(new URLSearchParams(), { replace: true });
  const inStock = (summary.available || 0) + (summary.limited || 0);

  return (
    <>
      <section className="page-band">
        <div className="site-container page-band__inner">
          <div>
            <span className="eyebrow">
              <span className={`live-dot ${live ? 'is-live' : ''}`} aria-hidden="true" />
              {live ? 'Live from our kitchen' : 'Today at the kitchen'}
            </span>
            <h1 className="page-band__title">
              Today&apos;s <span className="text-accent">Menu</span>
            </h1>
            <p className="page-band__lead">See what&apos;s fresh and available right now at ALTHAF FOOD COURT.</p>
          </div>
          {status === 'ready' ? (
            <dl className="stock-summary">
              <div>
                <dt>In stock</dt>
                <dd>{inStock}</dd>
              </div>
              <div>
                <dt>Limited</dt>
                <dd>{summary.limited || 0}</dd>
              </div>
              <div>
                <dt>Out of stock</dt>
                <dd>{summary.unavailable || 0}</dd>
              </div>
            </dl>
          ) : null}
        </div>
      </section>

      <section className="menu-section" aria-label="Menu availability">
        <div className="filter-bar">
          <div className="site-container filter-bar__inner">
            <div className="search-box">
              <Search size={18} className="search-box__icon" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => updateParam('q', e.target.value)}
                placeholder="Search dishes"
                aria-label="Search dishes"
                className="search-box__input"
              />
              {query ? (
                <button type="button" className="search-box__clear" onClick={() => updateParam('q', '')} aria-label="Clear search">
                  <X size={16} />
                </button>
              ) : null}
            </div>

            <div className="chip-row" role="group" aria-label="Categories">
              <button
                type="button"
                className={`chip ${!activeCategory ? 'is-active' : ''}`}
                aria-pressed={!activeCategory}
                onClick={() => updateParam('category', '')}
              >
                All dishes
              </button>
              {visibleCategories.map((c) => (
                <button
                  key={c._id}
                  type="button"
                  className={`chip ${activeCategory?._id === c._id ? 'is-active' : ''}`}
                  aria-pressed={activeCategory?._id === c._id}
                  onClick={() => updateParam('category', c.slug)}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="segmented" role="group" aria-label="Availability">
              {STATUS_FILTERS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`segmented__btn ${statusFilter === s.id ? 'is-active' : ''}`}
                  aria-pressed={statusFilter === s.id}
                  onClick={() => updateParam('status', s.id === 'all' ? '' : s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="site-container menu-section__body">
          {error && status === 'ready' ? (
            <div className="notice notice--warn" role="status">
              Couldn&apos;t refresh just now — showing the last update
              {lastSyncedAt ? ` from ${lastSyncedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}.
              <button type="button" className="notice__action" onClick={refresh}>
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          ) : null}

          {status === 'loading' ? (
            <div className="dish-grid" aria-busy="true" aria-label="Loading menu">
              {Array.from({ length: 8 }).map((_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          ) : status === 'error' ? (
            <div className="state-card" role="alert">
              <h2 className="state-card__title">We couldn&apos;t load the menu</h2>
              <p className="state-card__desc">Please check your connection and try again.</p>
              <button type="button" className="btn-solid" onClick={refresh}>
                <RefreshCw size={16} /> Try again
              </button>
            </div>
          ) : products.length === 0 ? (
            <div className="state-card">
              <h2 className="state-card__title">Menu coming soon</h2>
              <p className="state-card__desc">Our kitchen hasn&apos;t published today&apos;s dishes yet. Please check back shortly.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="state-card">
              <h2 className="state-card__title">No dishes match</h2>
              <p className="state-card__desc">Try a different search or category.</p>
              {hasFilters ? (
                <button type="button" className="btn-solid" onClick={clearAll}>
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <p className="result-count" aria-live="polite">
                {filtered.length} {filtered.length === 1 ? 'dish' : 'dishes'}
                {activeCategory ? ` in ${activeCategory.name}` : ''}
                {hasFilters ? (
                  <button type="button" className="link-btn" onClick={clearAll}>
                    Clear filters
                  </button>
                ) : null}
              </p>
              <div className="dish-grid">
                {filtered.map((p) => (
                  <ProductCard key={p._id} product={p} />
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}
