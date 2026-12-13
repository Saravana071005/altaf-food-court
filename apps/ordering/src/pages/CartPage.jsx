import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Minus, Plus, ShoppingBag, Trash2, AlertTriangle, Utensils } from 'lucide-react';
import { formatCurrency, formatTableNoBadge, resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL } from '../api/client';
import CouponSection from '../components/CouponSection';
import CustomerLayout from '../components/CustomerLayout';
import { AvailabilityBadge } from '../components/ProductCard';
import { useOrdering } from '../context/OrderingContext';

export default function CartPage() {
  const navigate = useNavigate();
  const {
    activeTable,
    getCartForTable,
    getItemPreference,
    getPricingSummaryForTable,
    applyCouponForTable,
    removeCouponForTable,
    updateCartQuantity,
    removeFromCart,
  } = useOrdering();

  const cartItems = useMemo(
    () => (activeTable ? getCartForTable(activeTable) : []),
    [activeTable, getCartForTable]
  );

  const pricing = useMemo(
    () =>
      activeTable
        ? getPricingSummaryForTable(activeTable)
        : {
            totalItems: 0,
            originalSubtotalAmount: 0,
            productOfferDiscountAmount: 0,
            subtotalAmount: 0,
            appliedCoupon: null,
            couponDiscountAmount: 0,
            totalSavingsAmount: 0,
            taxAmount: 0,
            totalAmount: 0,
            couponError: '',
            couponValidating: false,
          },
    [activeTable, getPricingSummaryForTable]
  );

  const totalItems = pricing.totalItems;
  const totalAmount = pricing.totalAmount;
  const hasUnavailable = cartItems.some((i) => i.isUnavailable);

  if (!activeTable) {
    return (
      <CustomerLayout hasValidSession={false} showCartLink={false}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <h2 className="empty-state__title">No Active Dining Session</h2>
            <p className="empty-state__desc">Please scan the QR code at your dining table first.</p>
          </div>
        </div>
      </CustomerLayout>
    );
  }

  return (
    <CustomerLayout hasValidSession={true} activeTable={activeTable} cartCount={totalItems} showCartLink={false}>
      <div className="container" style={{ padding: '1.5rem 1rem 3.5rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1.2rem' }}>
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)' }}>Your Dine-In Cart</h1>
            <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Review dishes for <strong>{formatTableNoBadge(activeTable)}</strong> before checkout
            </p>
          </div>
          <Link to="/order" state={{ skipWelcome: true }} className="btn btn-outline btn-sm">
            <ArrowLeft size={15} /> Add More Items
          </Link>
        </div>

        {cartItems.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state__icon"><ShoppingBag size={26} /></div>
            <h3 className="empty-state__title">Your cart is empty</h3>
            <p className="empty-state__desc">Browse our live menu to add freshly prepared dishes.</p>
            <Link to="/order" state={{ skipWelcome: true }} className="btn btn-primary">Browse Menu</Link>
          </div>
        ) : (
          <div className="two-col-layout">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {hasUnavailable ? (
                <div className="card" style={{ padding: '0.9rem 1rem', background: 'var(--status-unavailable-bg)', borderColor: 'var(--status-unavailable-border)', color: 'var(--status-unavailable-text)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={18} /> An item in your cart became UNAVAILABLE. Please remove it to proceed.
                </div>
              ) : null}

              {cartItems.map((item) => {
                const pref = getItemPreference(activeTable, item.productMongoId);
                return (
                  <div key={item.productMongoId} className="card cart-row">
                    <img src={resolveImageUrl(item.imageUrl, API_BASE_URL)} alt={item.productName} className="cart-row__img" loading="lazy" />
                    <div>
                      <strong style={{ color: 'var(--brand-navy)' }}>{item.productName}</strong>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }}>
                        {item.hasActiveOffer ? (
                          <>
                            <s style={{ color: 'var(--text-secondary)' }}>{formatCurrency(item.originalPrice)}</s>
                            <span>→</span>
                            <strong style={{ color: 'var(--status-available-text)' }}>{formatCurrency(item.price)}</strong>
                            <span>each •</span>
                          </>
                        ) : (
                          <span>{formatCurrency(item.price)} each •</span>
                        )}
                        <span>{item.categoryName}</span>
                      </div>
                      {pref ? (
                        <div style={{ marginTop: 4, fontSize: '0.78rem', color: 'var(--brand-navy)', fontWeight: 600 }}>
                          Preference: {[pref.spiceLevel, pref.note].filter(Boolean).join(' • ')}
                        </div>
                      ) : null}
                      {item.isUnavailable ? <div style={{ marginTop: 4 }}><AvailabilityBadge availability="UNAVAILABLE" /></div> : null}
                    </div>
                    <div className="cart-row__actions">
                      <div className="qty-stepper">
                        <button type="button" className="qty-stepper__btn" onClick={() => updateCartQuantity(activeTable, item.productMongoId, -1)} aria-label="Decrease quantity"><Minus size={14} /></button>
                        <span className="qty-stepper__val">{item.quantity}</span>
                        <button type="button" className="qty-stepper__btn" disabled={item.isUnavailable} onClick={() => updateCartQuantity(activeTable, item.productMongoId, 1)} aria-label="Increase quantity"><Plus size={14} /></button>
                      </div>
                      <strong style={{ minWidth: 70, textAlign: 'right', color: 'var(--brand-navy)' }}>{formatCurrency(item.subtotal)}</strong>
                      <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--status-unavailable-text)' }} onClick={() => removeFromCart(activeTable, item.productMongoId)} aria-label="Remove item">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <aside className="card" style={{ padding: '1.35rem' }}>
              <h2 style={{ margin: '0 0 1rem', fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)' }}>Order Summary</h2>
              <div className="summary-line">
                <span>Dining Table</span>
                <span className="badge badge-navy"><Utensils size={11} /> {formatTableNoBadge(activeTable)}</span>
              </div>

              {pricing.productOfferDiscountAmount > 0 ? (
                <>
                  <div className="summary-line">
                    <span>Original Price ({totalItems})</span>
                    <span>{formatCurrency(pricing.originalSubtotalAmount)}</span>
                  </div>
                  <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 600 }}>
                    <span>Product Offer Savings</span>
                    <span>−{formatCurrency(pricing.productOfferDiscountAmount)}</span>
                  </div>
                </>
              ) : null}

              <div className="summary-line">
                <span>{pricing.productOfferDiscountAmount > 0 ? 'Offer Subtotal' : `Items Subtotal (${totalItems})`}</span>
                <span>{formatCurrency(pricing.subtotalAmount)}</span>
              </div>

              <CouponSection
                appliedCoupon={pricing.appliedCoupon}
                couponDiscountAmount={pricing.couponDiscountAmount}
                couponError={pricing.couponError}
                validating={pricing.couponValidating}
                onApply={(code) => applyCouponForTable(activeTable, code)}
                onRemove={() => removeCouponForTable(activeTable)}
              />

              {pricing.couponDiscountAmount > 0 ? (
                <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 600 }}>
                  <span>Coupon Discount ({pricing.appliedCoupon?.code})</span>
                  <span>−{formatCurrency(pricing.couponDiscountAmount)}</span>
                </div>
              ) : null}

              {pricing.totalSavingsAmount > 0 ? (
                <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 700 }}>
                  <span>Total Savings</span>
                  <span>{formatCurrency(pricing.totalSavingsAmount)}</span>
                </div>
              ) : null}

              <div className="summary-line summary-line--total"><span>Total Payable</span><span>{formatCurrency(totalAmount)}</span></div>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                style={{ width: '100%', marginTop: '1rem' }}
                disabled={hasUnavailable}
                onClick={() => navigate('/checkout')}
              >
                Proceed to Checkout <ArrowRight size={18} />
              </button>
            </aside>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
