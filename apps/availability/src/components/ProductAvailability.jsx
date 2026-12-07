import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  MapPin,
  Navigation,
  Phone,
  RotateCcw,
  Search,
  Utensils,
  X,
  XCircle,
} from 'lucide-react';
import { AVAILABILITY } from '../../../../shared/constants/availability.js';
import { BRAND, DEMO_LOCALITIES, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { formatCurrency, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL } from '../api/client';
import { AVAILABILITY_SECTION_COPY } from '../data/foodProduct';
import BrandLogo from './BrandLogo';

function AvailabilityBadge({ availability }) {
  if (availability === AVAILABILITY.UNAVAILABLE) {
    return (
      <span className="badge badge-unavailable">
        <XCircle size={12} /> Unavailable
      </span>
    );
  }
  if (availability === AVAILABILITY.LIMITED) {
    return (
      <span className="badge badge-limited">
        <AlertTriangle size={12} /> Limited Stock
      </span>
    );
  }
  return (
    <span className="badge badge-available">
      <CheckCircle2 size={12} /> Available
    </span>
  );
}

export default function ProductAvailability({
  revealed,
  loading,
  apiError,
  restaurant,
  summary,
  products,
  categories,
  filteredProducts,
  searchQuery,
  setSearchQuery,
  selectedCategory,
  setSelectedCategory,
  statusFilter,
  setStatusFilter,
  selectedLocality,
  setSelectedLocality,
  showLocalityPicker,
  setShowLocalityPicker,
  lastSyncedAt,
}) {
  const [selectedDish, setSelectedDish] = useState(null);

  const radiusKm = Number(restaurant?.serviceRadiusKm || BRAND.defaultRadiusKm);
  const withinRadius = selectedLocality && selectedLocality.distanceKm <= radiusKm;
  const hasFilters = searchQuery.trim() !== '' || selectedCategory !== 'ALL' || statusFilter !== 'all';
  const brandName = formatBrandDisplayName(restaurant?.restaurantName);

  return (
    <main
      id="availability-section"
      className={`container avail-main-section ${
        revealed ? 'avail-main-section--revealed' : 'avail-main-section--waiting'
      }`}
    >
      <div className="avail-section-intro">
        <span className="badge badge-navy">{AVAILABILITY_SECTION_COPY.eyebrow}</span>
        <h2 className="avail-section-intro__title">{AVAILABILITY_SECTION_COPY.headline}</h2>
        <p className="avail-section-intro__desc">{AVAILABILITY_SECTION_COPY.paragraph}</p>
      </div>

      <section className="avail-overview-section">
        <div className="availability-overview__grid">
          <div className="card availability-overview__card">
            <div>
              <span className="badge badge-silver">
                Synced Live from Kitchen • Dine-In Discovery
              </span>
              <h3 className="availability-overview__title">Check Today&apos;s Food Availability</h3>
              <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: '54ch', fontSize: '0.94rem' }}>
                Verify live dish availability at{' '}
                <strong style={{ color: 'var(--brand-navy)' }}>{brandName}</strong>{' '}
                before visiting or scanning your table QR code.
              </p>

              <div className="availability-hero__meta">
                <span><MapPin size={15} color="#172947" /> {restaurant?.address || BRAND.defaultAddress}</span>
                <span><Clock size={15} color="#172947" /> {restaurant?.openingHours || BRAND.defaultHours}</span>
                <span><Phone size={15} color="#172947" /> {restaurant?.phone || BRAND.defaultPhone}</span>
              </div>
            </div>

            <div className="availability-stats-row">
              <div className="avail-stat-pill">
                <strong>{summary.available}</strong>
                <span>Available Now</span>
              </div>
              <div className="avail-stat-pill">
                <strong>{summary.limited}</strong>
                <span>Limited Stock</span>
              </div>
              <div className="avail-stat-pill">
                <strong>{summary.unavailable}</strong>
                <span>Unavailable</span>
              </div>
            </div>
          </div>

          <aside id="service-radius" className="location-demo-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.14rem', color: 'var(--brand-navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={18} color="#172947" /> {radiusKm} KM Service Radius
              </h3>
              <span className="badge badge-silver">Visit Guide</span>
            </div>

            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--brand-navy)' }}>Address:</strong>{' '}
              {restaurant?.address || BRAND.defaultAddress}
            </div>

            <div className="radius-meter">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 700, color: 'var(--brand-navy)' }}>
                <span>Dine-In Proximity</span>
                <span>{radiusKm} KM Zone</span>
              </div>
              <div className="radius-meter__bar">
                <div
                  className="radius-meter__fill"
                  style={{
                    width: selectedLocality ? `${Math.min(100, Math.round((selectedLocality.distanceKm / 4) * 100))}%` : '50%',
                    backgroundColor: !selectedLocality ? '#172947' : withinRadius ? '#15803D' : '#991B1B',
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              onClick={() => {
                setShowLocalityPicker(true);
                if (!selectedLocality) setSelectedLocality(DEMO_LOCALITIES[1]);
              }}
            >
              <Navigation size={15} /> Check My Distance
            </button>

            {showLocalityPicker ? (
              <div style={{ marginTop: '0.8rem' }}>
                <label htmlFor="loc-select" className="form-label" style={{ fontSize: '0.78rem' }}>
                  Select Nearby Area:
                </label>
                <select
                  id="loc-select"
                  className="select-field"
                  style={{ padding: '0.45rem 0.65rem', fontSize: '0.86rem' }}
                  value={selectedLocality?.id || ''}
                  onChange={(e) => setSelectedLocality(DEMO_LOCALITIES.find((l) => l.id === e.target.value) || null)}
                >
                  {DEMO_LOCALITIES.map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name} — {loc.distanceKm} km</option>
                  ))}
                </select>
              </div>
            ) : null}

            {selectedLocality ? (
              <div
                style={{
                  marginTop: '0.75rem',
                  padding: '0.65rem 0.8rem',
                  borderRadius: 'var(--radius-sm)',
                  background: withinRadius ? 'var(--status-available-bg)' : 'var(--status-unavailable-bg)',
                  color: withinRadius ? 'var(--status-available-text)' : 'var(--status-unavailable-text)',
                  border: `1px solid ${withinRadius ? 'var(--status-available-border)' : 'var(--status-unavailable-border)'}`,
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {withinRadius ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                <span>
                  {selectedLocality.name} ({selectedLocality.distanceKm} km) —{' '}
                  {withinRadius ? `Within ${radiusKm} KM area!` : `Outside ${radiusKm} KM radius.`}
                </span>
              </div>
            ) : null}

            <p style={{ margin: '0.75rem 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Info size={13} /> Reference distance checker without automatic GPS prompts.
            </p>
          </aside>
        </div>
      </section>

      {apiError ? (
        <div
          className="card"
          style={{
            padding: '0.9rem 1rem',
            marginBottom: '1rem',
            background: 'var(--status-unavailable-bg)',
            borderColor: 'var(--status-unavailable-border)',
            color: 'var(--status-unavailable-text)',
            fontWeight: 600,
          }}
        >
          Shared Backend Connection Notice: {apiError}
        </div>
      ) : null}

      <div className="card avail-sync-banner">
        <span>
          <strong>Live Kitchen Feed:</strong> Connected to shared {brandName} menu API
          {lastSyncedAt ? ` (Updated ${lastSyncedAt.toLocaleTimeString()})` : ''}.
        </span>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span className="badge badge-available">AVAILABLE</span>
          <span className="badge badge-limited">LIMITED</span>
          <span className="badge badge-unavailable">UNAVAILABLE</span>
        </div>
      </div>

      <section className="card" style={{ padding: '1rem 1.15rem', marginBottom: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center' }}>
          <div className="search-input-wrap">
            <Search size={17} className="search-input-wrap__icon" />
            <input
              type="search"
              className="input-field search-input-wrap__input"
              placeholder="Search dishes (e.g. Biryani, Chicken 65, Fresh Lime Juice...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery ? (
              <button
                type="button"
                className="search-input-wrap__clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
          {hasFilters ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('ALL');
                setStatusFilter('all');
              }}
            >
              <RotateCcw size={14} /> Clear Filters
            </button>
          ) : null}
        </div>

        <div className="filter-pills-scroll" role="tablist" aria-label="Dish categories">
          <button
            type="button"
            className={`filter-pill ${selectedCategory === 'ALL' ? 'filter-pill--active' : ''}`}
            onClick={() => setSelectedCategory('ALL')}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat._id}
              type="button"
              className={`filter-pill ${selectedCategory === cat._id ? 'filter-pill--active' : ''}`}
              onClick={() => setSelectedCategory(cat._id)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="availability-filter-row">
          <div className="availability-pills">
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'all' ? 'filter-pill--active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              All Dishes ({products.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'available' ? 'filter-pill--active' : ''}`}
              onClick={() => setStatusFilter('available')}
            >
              Available Only
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'limited' ? 'filter-pill--active' : ''}`}
              onClick={() => setStatusFilter('limited')}
            >
              Limited Stock
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'unavailable' ? 'filter-pill--active' : ''}`}
              onClick={() => setStatusFilter('unavailable')}
            >
              Unavailable
            </button>
          </div>
          <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {loading ? 'Loading availability...' : `Showing ${filteredProducts.length} dish(es)`}
          </span>
        </div>
      </section>

      {filteredProducts.length === 0 && !loading ? (
        <div className="empty-state">
          <h3 className="empty-state__title">No matching dishes</h3>
          <p className="empty-state__desc">Clear your search or select another food category.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('ALL');
              setStatusFilter('all');
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="avail-showcase-grid">
          {filteredProducts.map((p) => {
            const isUnavailable = p.availability === AVAILABILITY.UNAVAILABLE;
            return (
              <article key={p._id} className={`card avail-dish-card ${isUnavailable ? 'avail-dish-card--unavailable' : ''}`}>
                <div className="avail-dish-card__media">
                  <img
                    src={resolveImageUrl(p.imageUrl, API_BASE_URL)}
                    alt={p.productName}
                    loading="lazy"
                    className="avail-dish-card__img"
                  />
                  <div className="avail-dish-card__top-badges">
                    <span className={`diet-dot ${p.isVeg ? 'diet-dot--veg' : 'diet-dot--nonveg'}`} />
                    <AvailabilityBadge availability={p.availability} />
                  </div>
                </div>
                <div className="avail-dish-card__body">
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)', marginBottom: 4 }}>
                    {p.categoryId?.name || 'Menu'}
                  </div>
                  <h3 style={{ margin: '0 0 0.3rem', fontFamily: 'var(--font-heading)', fontSize: '1.08rem', fontWeight: 700, color: 'var(--brand-navy)' }}>
                    {p.productName}
                  </h3>
                  <p style={{ margin: '0 0 0.85rem', fontSize: '0.84rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', flex: 1 }}>
                    {p.description}
                  </p>
                  <div className="avail-dish-card__footer">
                    <strong style={{ fontSize: '1.1rem', color: 'var(--brand-navy)' }}>
                      {formatCurrency(p.price)}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setSelectedDish(p)}
                    >
                      <Eye size={14} /> Details
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedDish ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dish-detail-title"
          onClick={() => setSelectedDish(null)}
        >
          <div className="modal-card modal-card--sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-row">
                <BrandLogo size="xs" showWordmark={false} />
                <h3 id="dish-detail-title" className="modal-title">
                  {selectedDish.productName}
                </h3>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedDish(null)}
                aria-label="Close dish details"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ borderRadius: 'var(--radius-md)', overflow: 'hidden', aspectRatio: '16 / 10', background: 'var(--brand-silver-soft)' }}>
                <img
                  src={resolveImageUrl(selectedDish.imageUrl, API_BASE_URL)}
                  alt={selectedDish.productName}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className={`diet-dot ${selectedDish.isVeg ? 'diet-dot--veg' : 'diet-dot--nonveg'}`} />
                  <span className="badge badge-silver">{selectedDish.categoryId?.name || 'Signature Dish'}</span>
                </div>
                <AvailabilityBadge availability={selectedDish.availability} />
              </div>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.6 }}>
                {selectedDish.description}
              </p>
              <div style={{ padding: '0.85rem 1rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-primary)', border: '1px solid var(--border-default)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Dine-In Price</div>
                  <strong style={{ fontSize: '1.25rem', color: 'var(--brand-navy)' }}>{formatCurrency(selectedDish.price)}</strong>
                </div>
                <span className="badge badge-navy">
                  <Utensils size={12} /> Served Fresh at Table
                </span>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary" onClick={() => setSelectedDish(null)}>
                Close Details
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
