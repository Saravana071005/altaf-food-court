import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, X, RotateCcw, AlertTriangle, RefreshCw, Utensils, SlidersHorizontal } from 'lucide-react';
import { isOrderBlockedAvailability } from '../../../../shared/constants/availability.js';
import { BRAND, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { formatCurrency, formatTableNoBadge, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { evaluateProductOffer } from '../../../../shared/utils/pricing.js';
import { API_BASE_URL } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import CustomerLayout from '../components/CustomerLayout';
import PreparingMenuLoader from '../components/PreparingMenuLoader';
import ProductCard, { AvailabilityBadge } from '../components/ProductCard';
import StickyMiniCart from '../components/StickyMiniCart';
import { useOrdering } from '../context/OrderingContext';

const MIN_PREP_DISPLAY_MS = 1150;
const SPICE_OPTIONS = ['Regular', 'Mild', 'Extra Spicy'];

export default function OrderPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const {
    products,
    categories,
    settings,
    loading,
    apiError,
    activeTable,
    customerQrValidation,
    loadSharedMenuData,
    lockTableFromQr,
    verifyCustomerQrStatus,
    getCartForTable,
    getPricingSummaryForTable,
    getItemPreference,
    setItemPreference,
    addToCart,
    updateCartQuantity,
    showToast,
  } = useOrdering();

  const rawTableParam = searchParams.get('table');
  const rawCtParam = searchParams.get('ct');
  const rawWaiterTokenParam = searchParams.get('t');
  const skipWelcome = Boolean(location.state?.skipWelcome);
  const [resolvedTable, setResolvedTable] = useState(activeTable);
  const [minDelayElapsed, setMinDelayElapsed] = useState(skipWelcome);
  const lastScanKeyRef = useRef('');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');

  const [inspectedProduct, setInspectedProduct] = useState(null);
  const [spiceChoice, setSpiceChoice] = useState('Regular');
  const [customNote, setCustomNote] = useState('');

  useEffect(() => {
    if (rawWaiterTokenParam && !rawCtParam) {
      setResolvedTable(null);
      return;
    }

    const result = lockTableFromQr(rawTableParam, rawCtParam || '');
    setResolvedTable(result.table);

    if (result.table || result.ct) {
      verifyCustomerQrStatus({
        tableNumber: result.table,
        ctToken: result.ct || '',
      }).then((res) => {
        if (res?.valid && res?.tableNumber) {
          setResolvedTable(Number(res.tableNumber));
        }
      });
    }

    if (result.tamperedAttempt) {
      showToast('Active dine-in session preserved.', 'info');
      navigate('/order', { replace: true, state: { skipWelcome: true } });
    }
  }, [rawTableParam, rawCtParam, rawWaiterTokenParam, lockTableFromQr, verifyCustomerQrStatus, navigate, showToast]);

  useEffect(() => {
    if (!resolvedTable) return undefined;
    if (skipWelcome) {
      setMinDelayElapsed(true);
      return undefined;
    }

    const scanKey = `${resolvedTable}:${rawTableParam || 'resume'}`;
    if (lastScanKeyRef.current !== scanKey) {
      lastScanKeyRef.current = scanKey;
      setMinDelayElapsed(false);
    }

    const timer = window.setTimeout(() => {
      setMinDelayElapsed(true);
    }, MIN_PREP_DISPLAY_MS);

    return () => window.clearTimeout(timer);
  }, [resolvedTable, rawTableParam, skipWelcome]);

  const cartItems = useMemo(
    () => (resolvedTable ? getCartForTable(resolvedTable) : []),
    [resolvedTable, getCartForTable]
  );

  const cartPricing = useMemo(
    () => (resolvedTable ? getPricingSummaryForTable(resolvedTable) : null),
    [resolvedTable, getPricingSummaryForTable]
  );

  const cartCount = cartItems.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = cartPricing ? cartPricing.totalAmount : cartItems.reduce((s, i) => s + i.subtotal, 0);

  const inspectedOffer = useMemo(
    () => (inspectedProduct ? evaluateProductOffer(inspectedProduct) : null),
    [inspectedProduct]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const catId = p.categoryId?._id || p.categoryId;
      const catName = p.categoryId?.name || '';
      const matchCat = selectedCategory === 'ALL' || catId === selectedCategory;
      const isUnavailable = isOrderBlockedAvailability(p.availability);
      const matchAvail =
        availabilityFilter === 'all' ||
        (availabilityFilter === 'available' && !isUnavailable) ||
        (availabilityFilter === 'unavailable' && isUnavailable);
      const matchSearch =
        !q ||
        p.productName.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q);
      return matchCat && matchAvail && matchSearch;
    });
  }, [products, searchQuery, selectedCategory, availabilityFilter]);

  const openDishCustomization = (product) => {
    const existingPref = resolvedTable ? getItemPreference(resolvedTable, product._id) : null;
    setSpiceChoice(existingPref?.spiceLevel || 'Regular');
    setCustomNote(existingPref?.note || '');
    setInspectedProduct(product);
  };

  const handleSaveDishCustomization = () => {
    if (!inspectedProduct || !resolvedTable) return;
    const isDefault = spiceChoice === 'Regular' && !customNote.trim();
    setItemPreference(
      resolvedTable,
      inspectedProduct._id,
      inspectedProduct.productName,
      isDefault ? null : { spiceLevel: spiceChoice, note: customNote }
    );
    const inCart = cartItems.some((c) => c.productMongoId === inspectedProduct._id);
    if (!inCart && !isOrderBlockedAvailability(inspectedProduct.availability)) {
      addToCart(resolvedTable, inspectedProduct);
    } else {
      showToast(`Saved preparation preference for ${inspectedProduct.productName}.`, 'success');
    }
    setInspectedProduct(null);
  };

  if (rawWaiterTokenParam && !rawCtParam) {
    return (
      <CustomerLayout hasValidSession={false} showCartLink={false}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <div className="empty-state__icon"><AlertTriangle size={26} /></div>
            <h2 className="empty-state__title">Authorized Staff Only</h2>
            <p className="empty-state__desc">
              This QR code is available for authorized staff only.
            </p>
          </div>
        </div>
      </CustomerLayout>
    );
  }

  if (!customerQrValidation.valid && !customerQrValidation.checking && (resolvedTable || rawCtParam)) {
    const statusLabel =
      customerQrValidation.status === 'REVOKED'
        ? 'Table QR Revoked'
        : customerQrValidation.status === 'DISABLED'
        ? 'Table QR Disabled'
        : 'Invalid Table QR';

    return (
      <CustomerLayout hasValidSession={false} showCartLink={false}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <div className="empty-state__icon"><AlertTriangle size={26} /></div>
            <h2 className="empty-state__title">{statusLabel}</h2>
            <p className="empty-state__desc">
              {customerQrValidation.message ||
                `Please ask ${BRAND.name} staff for an active dining table QR code.`}
            </p>
          </div>
        </div>
      </CustomerLayout>
    );
  }

  if (!resolvedTable) {
    return (
      <CustomerLayout hasValidSession={false} showCartLink={false}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <div className="empty-state__icon"><AlertTriangle size={26} /></div>
            <h2 className="empty-state__title">Table QR Scan Required</h2>
            <p className="empty-state__desc">
              Please scan the QR code placed on your dining table at {BRAND.name} to view our live menu.
            </p>
          </div>
        </div>
      </CustomerLayout>
    );
  }

  if (!minDelayElapsed || loading) {
    return (
      <CustomerLayout hasValidSession={false} activeTable={resolvedTable} showCartLink={false}>
        <PreparingMenuLoader
          heading={`Welcome to ${BRAND.name}`}
          message="Preparing Your Menu..."
        />
      </CustomerLayout>
    );
  }

  if (apiError && products.length === 0) {
    return (
      <CustomerLayout hasValidSession={true} activeTable={resolvedTable} cartCount={cartCount}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <div className="empty-state__icon"><AlertTriangle size={26} /></div>
            <h2 className="empty-state__title">Unable to Load Menu</h2>
            <p className="empty-state__desc">{apiError}</p>
            <button type="button" className="btn btn-primary" onClick={loadSharedMenuData}>
              <RefreshCw size={16} /> Retry Loading Menu
            </button>
          </div>
        </div>
      </CustomerLayout>
    );
  }

  const hasFilters =
    searchQuery.trim() !== '' || selectedCategory !== 'ALL' || availabilityFilter !== 'all';
  const brandName = formatBrandDisplayName(settings?.restaurantName);
  const tableBadgeText = formatTableNoBadge(resolvedTable);

  return (
    <CustomerLayout hasValidSession={true} activeTable={resolvedTable} cartCount={cartCount}>
      <div className="container" style={{ paddingTop: '1.15rem', paddingBottom: '6.5rem' }}>
        <div className="dining-table-banner">
          <div className="dining-table-banner__left">
            <span className="dining-table-banner__chip">{tableBadgeText}</span>
            <div>
              <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: '0.98rem', color: '#FFFFFF' }}>
                Dine-In Table Service Active
              </div>
              <div className="dining-table-banner__meta">
                {brandName} • {settings?.openingHours || BRAND.defaultHours}
              </div>
            </div>
          </div>
          <span className="badge badge-silver">
            <Utensils size={12} /> Fresh Kitchen Sync
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.9rem' }}>
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.65rem', color: 'var(--brand-navy)' }}>
              Dine-In Menu
            </h1>
            <p style={{ margin: '0.15rem 0 0', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
              Tap any dish image to inspect details or customize spice level before adding to cart.
            </p>
          </div>
        </div>

        {apiError ? (
          <div className="card" style={{ padding: '0.9rem 1rem', marginBottom: '1rem', background: 'var(--status-unavailable-bg)', borderColor: 'var(--status-unavailable-border)', color: 'var(--status-unavailable-text)', fontWeight: 600 }}>
            {apiError}
          </div>
        ) : null}

        <section className="card" style={{ padding: '1rem 1.15rem', marginBottom: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center' }}>
            <div className="search-input-wrap">
              <Search size={17} className="search-input-wrap__icon" />
              <input
                type="search"
                className="input-field search-input-wrap__input"
                placeholder="Search Biryani, Fried Rice, Noodles, Beverages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button type="button" className="search-input-wrap__clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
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
                  setAvailabilityFilter('all');
                }}
              >
                <RotateCcw size={14} /> Clear Filters
              </button>
            ) : null}
          </div>

          <div className="filter-pills-scroll">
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
                className={`filter-pill ${availabilityFilter === 'all' ? 'filter-pill--active' : ''}`}
                onClick={() => setAvailabilityFilter('all')}
              >
                All ({products.length})
              </button>
              <button
                type="button"
                className={`filter-pill ${availabilityFilter === 'available' ? 'filter-pill--active' : ''}`}
                onClick={() => setAvailabilityFilter('available')}
              >
                Available Only
              </button>
              <button
                type="button"
                className={`filter-pill ${availabilityFilter === 'unavailable' ? 'filter-pill--active' : ''}`}
                onClick={() => setAvailabilityFilter('unavailable')}
              >
                Unavailable
              </button>
            </div>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
              Showing {filteredProducts.length} dish(es)
            </span>
          </div>
        </section>

        {filteredProducts.length === 0 ? (
          <div className="empty-state">
            <h3 className="empty-state__title">No dishes available matching your filter</h3>
            <p className="empty-state__desc">Clear your search or try another category.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('ALL');
                setAvailabilityFilter('all');
              }}
            >
              Show All Dishes
            </button>
          </div>
        ) : (
          <div className="menu-grid">
            {filteredProducts.map((product) => {
              const entry = cartItems.find((c) => c.productMongoId === product._id);
              return (
                <ProductCard
                  key={product._id}
                  product={product}
                  quantityInCart={entry ? entry.quantity : 0}
                  onInspect={openDishCustomization}
                  onAdd={() => addToCart(resolvedTable, product)}
                  onIncrement={() => updateCartQuantity(resolvedTable, product._id, 1)}
                  onDecrement={() => updateCartQuantity(resolvedTable, product._id, -1)}
                />
              );
            })}
          </div>
        )}
      </div>

      {inspectedProduct ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customize-dish-title"
          onClick={() => setInspectedProduct(null)}
        >
          <div className="modal-card modal-card--sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title-row">
                <BrandLogo size="xs" showWordmark={false} />
                <h3 id="customize-dish-title" className="modal-title">
                  {inspectedProduct.productName}
                </h3>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setInspectedProduct(null)}
                aria-label="Close customization"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ borderRadius: 'var(--radius-md)', overflow: 'hidden', aspectRatio: '16 / 10', background: 'var(--brand-silver-soft)' }}>
                <img
                  src={resolveImageUrl(inspectedProduct.imageUrl, API_BASE_URL)}
                  alt={inspectedProduct.productName}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className={`diet-dot ${inspectedProduct.isVeg ? 'diet-dot--veg' : 'diet-dot--nonveg'}`} />
                  {inspectedOffer?.hasActiveOffer ? (
                    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.4rem' }}>
                      <strong style={{ color: 'var(--brand-navy)' }}>{formatCurrency(inspectedOffer.effectivePrice)}</strong>
                      <s style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{formatCurrency(inspectedOffer.originalPrice)}</s>
                      <span className="badge badge-available" style={{ fontSize: '0.7rem' }}>
                        Save {formatCurrency(inspectedOffer.offerSavings)}
                      </span>
                    </span>
                  ) : (
                    <strong style={{ color: 'var(--brand-navy)' }}>{formatCurrency(inspectedProduct.price)}</strong>
                  )}
                </div>
                <AvailabilityBadge availability={inspectedProduct.availability} />
              </div>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                {inspectedProduct.description}
              </p>

              {!isOrderBlockedAvailability(inspectedProduct.availability) ? (
                <>
                  <div>
                    <div className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <SlidersHorizontal size={14} /> Spice Level Preference
                    </div>
                    <div className="availability-pills">
                      {SPICE_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className={`filter-pill ${spiceChoice === opt ? 'filter-pill--active' : ''}`}
                          onClick={() => setSpiceChoice(opt)}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="dish-custom-note" className="form-label">Special Request (Optional)</label>
                    <input
                      id="dish-custom-note"
                      type="text"
                      className="input-field"
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder="e.g. Less oil, no onions..."
                    />
                  </div>
                </>
              ) : null}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setInspectedProduct(null)}>
                Close
              </button>
              {!isOrderBlockedAvailability(inspectedProduct.availability) ? (
                <button type="button" className="btn btn-primary" onClick={handleSaveDishCustomization}>
                  Save &amp; Add to Cart
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <StickyMiniCart itemCount={cartCount} totalAmount={cartTotal} to="/cart" />
    </CustomerLayout>
  );
}
