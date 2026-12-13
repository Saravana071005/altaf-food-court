import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Pencil,
  Phone,
  QrCode,
  User,
  Utensils,
} from 'lucide-react';
import { BRAND, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { PAYMENT_METHODS } from '../../../../shared/constants/payment.js';
import {
  formatCurrency,
  formatTableNoBadge,
  resolveImageUrl,
} from '../../../../shared/utils/formatters.js';
import {
  normalizeIndianMobile,
  validateCustomerName,
} from '../../../../shared/utils/phoneValidation.js';
import { API_BASE_URL } from '../api/client';
import CouponSection from '../components/CouponSection';
import CustomerLayout from '../components/CustomerLayout';
import QrCodeDisplay from '../components/QrCodeDisplay';
import { useOrdering } from '../context/OrderingContext';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const {
    activeTable,
    settings,
    getCartForTable,
    getCompiledTableNote,
    getPricingSummaryForTable,
    applyCouponForTable,
    removeCouponForTable,
    placeOrder,
    showToast,
  } = useOrdering();

  // Step 1: Mandatory CUSTOMER DETAILS gate before Step 2: Payment & Order confirmation
  const [checkoutStep, setCheckoutStep] = useState('details');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [orderUpdatesConsent, setOrderUpdatesConsent] = useState(true);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [detailsAttempted, setDetailsAttempted] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS.CASH);
  const [customerNote, setCustomerNote] = useState(() =>
    activeTable ? getCompiledTableNote(activeTable) : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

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
  const subtotalAmount = pricing.subtotalAmount;
  const taxAmount = pricing.taxAmount;
  const totalAmount = pricing.totalAmount;
  const brandName = formatBrandDisplayName(settings?.restaurantName);

  const nameValidation = useMemo(() => validateCustomerName(customerName), [customerName]);
  const mobileValidation = useMemo(() => normalizeIndianMobile(customerMobile), [customerMobile]);

  const upiUri = useMemo(() => {
    const id = settings?.upiId || 'altaffoodcourt@upi';
    const name = settings?.upiMerchantName || BRAND.name;
    return `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(name)}&am=${totalAmount.toFixed(2)}&cu=INR`;
  }, [settings, totalAmount]);

  if (!activeTable || cartItems.length === 0) {
    if (submitting) {
      return (
        <CustomerLayout hasValidSession={Boolean(activeTable)} activeTable={activeTable} cartCount={0}>
          <div className="container" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
            <div className="card" style={{ padding: '2rem', maxWidth: 480, margin: '0 auto' }}>
              Sending your order to the kitchen...
            </div>
          </div>
        </CustomerLayout>
      );
    }
    return (
      <CustomerLayout hasValidSession={Boolean(activeTable)} activeTable={activeTable} cartCount={0}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <h2 className="empty-state__title">No items in cart</h2>
            {activeTable ? (
              <Link to="/order" state={{ skipWelcome: true }} className="btn btn-primary">
                Return to Menu
              </Link>
            ) : (
              <p className="empty-state__desc">Please scan the QR code placed on your dining table.</p>
            )}
          </div>
        </div>
      </CustomerLayout>
    );
  }

  const handleContinueToPayment = async (e) => {
    e.preventDefault();
    setDetailsAttempted(true);
    setErrorMsg('');
    if (!nameValidation.valid || !mobileValidation.valid) {
      return;
    }
    if (pricing.appliedCoupon?.code) {
      try {
        await applyCouponForTable(activeTable, pricing.appliedCoupon.code, mobileValidation.normalized);
      } catch (err) {
        setErrorMsg(err.message || 'Coupon cannot be used for this mobile number.');
        return;
      }
    }
    setCustomerName(nameValidation.name);
    setCheckoutStep('payment');
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!nameValidation.valid || !mobileValidation.valid) {
      setDetailsAttempted(true);
      setCheckoutStep('details');
      setErrorMsg('Valid customer name and 10-digit Indian mobile number are required before payment.');
      return;
    }

    setSubmitting(true);
    try {
      const order = await placeOrder({
        tableNumber: activeTable,
        customerName: nameValidation.name,
        customerMobile: mobileValidation.normalized,
        paymentMethod,
        customerNote,
        couponCode: pricing.appliedCoupon?.code || '',
        orderUpdatesConsent,
        marketingConsent,
        privacyAccepted: true,
      });
      showToast(`Order ${order.orderCode} created!`, 'success');
      navigate(`/order-success?orderId=${encodeURIComponent(order.orderCode)}`, { state: { order } });
    } catch (err) {
      setErrorMsg(err.message || 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerLayout hasValidSession={true} activeTable={activeTable} cartCount={totalItems}>
      <div className="container" style={{ padding: '1.5rem 1rem 3.5rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1.2rem' }}>
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)' }}>
              Dine-In Checkout
            </h1>
            <p style={{ margin: '0.15rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              {brandName} • {formatTableNoBadge(activeTable)} • DINING
            </p>
          </div>
          <Link to="/cart" className="btn btn-outline btn-sm">
            <ArrowLeft size={15} /> Back to Cart
          </Link>
        </div>

        {/* Step Indicator */}
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '1.15rem' }}>
          <span className={`badge ${checkoutStep === 'details' ? 'badge-navy' : 'badge-available'}`}>
            {checkoutStep === 'payment' ? <CheckCircle2 size={12} /> : null}
            1. Customer Details
          </span>
          <span className={`badge ${checkoutStep === 'payment' ? 'badge-navy' : 'badge-silver'}`}>
            2. Payment &amp; Confirmation
          </span>
        </div>

        <div className="two-col-layout">
          {checkoutStep === 'details' ? (
            <form onSubmit={handleContinueToPayment} className="card" style={{ padding: '1.45rem' }} noValidate>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)', letterSpacing: '0.02em' }}>
                  CUSTOMER DETAILS
                </h2>
                <span className="badge badge-navy"><Utensils size={11} /> {formatTableNoBadge(activeTable)}</span>
              </div>
              <p style={{ margin: '0 0 1.2rem', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                Please provide your Name and 10-digit Indian Mobile Number to continue to payment selection.
              </p>

              {errorMsg ? (
                <div role="alert" style={{ marginBottom: '1rem', padding: '0.8rem', borderRadius: 8, background: 'var(--status-unavailable-bg)', border: '1px solid var(--status-unavailable-border)', color: 'var(--status-unavailable-text)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertCircle size={17} /> {errorMsg}
                </div>
              ) : null}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem', marginBottom: '1.35rem' }}>
                <div>
                  <label htmlFor="ck-customer-name" className="form-label">
                    Name <span style={{ color: 'var(--status-unavailable-text)' }}>*</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <User
                      size={16}
                      style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}
                      aria-hidden="true"
                    />
                    <input
                      id="ck-customer-name"
                      type="text"
                      className="input-field"
                      style={{ paddingLeft: '2.45rem' }}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Enter your name"
                      autoComplete="name"
                      aria-invalid={detailsAttempted && !nameValidation.valid}
                      required
                    />
                  </div>
                  {detailsAttempted && !nameValidation.valid ? (
                    <div id="ck-name-error" className="form-error" role="alert">
                      {nameValidation.error}
                    </div>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="ck-customer-mobile" className="form-label">
                    Mobile Number <span style={{ color: 'var(--status-unavailable-text)' }}>*</span>
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'stretch',
                      border: `1px solid ${detailsAttempted && !mobileValidation.valid ? 'var(--status-unavailable-text)' : 'var(--border-strong)'}`,
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                      backgroundColor: 'var(--color-surface)',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0 0.85rem',
                        backgroundColor: 'var(--brand-navy-tint)',
                        borderRight: '1px solid var(--border-default)',
                        color: 'var(--brand-navy)',
                        fontFamily: 'var(--font-button)',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Phone size={14} aria-hidden="true" /> +91
                    </span>
                    <input
                      id="ck-customer-mobile"
                      type="tel"
                      inputMode="tel"
                      className="input-field"
                      style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}
                      value={customerMobile}
                      onChange={(e) => setCustomerMobile(e.target.value)}
                      placeholder="Enter 10-digit mobile number"
                      autoComplete="tel"
                      aria-invalid={detailsAttempted && !mobileValidation.valid}
                      required
                    />
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.32rem' }}>
                    Supports 10 digits, 5+5 space/hyphen, or +91 prefix (starts with 6, 7, 8, or 9).
                  </div>
                  {detailsAttempted && !mobileValidation.valid ? (
                    <div id="ck-mobile-error" className="form-error" role="alert">
                      {mobileValidation.error}
                    </div>
                  ) : null}
                </div>

                {/* Privacy Disclosure & Consent Checkboxes */}
                <div
                  style={{
                    padding: '0.8rem 0.95rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--brand-navy-tint)',
                    border: '1px solid var(--border-default)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.55rem',
                    fontSize: '0.82rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', cursor: 'pointer' }}>
                    <input
                      id="ck-consent-order-updates"
                      type="checkbox"
                      checked={orderUpdatesConsent}
                      onChange={(e) => setOrderUpdatesConsent(e.target.checked)}
                      style={{ marginTop: 2 }}
                    />
                    <span>
                      Receive order status updates and dine-in billing receipts for this mobile number.
                    </span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', cursor: 'pointer' }}>
                    <input
                      id="ck-consent-marketing"
                      type="checkbox"
                      checked={marketingConsent}
                      onChange={(e) => setMarketingConsent(e.target.checked)}
                      style={{ marginTop: 2 }}
                    />
                    <span>
                      Optional: Send me special combo offers and seasonal menu announcements from ALTHAF FOOD COURT.
                    </span>
                  </label>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', paddingLeft: '1.4rem' }}>
                    Your Name and Mobile Number are stored securely in our private kitchen database solely for order management and receipts, and are never shown on public menus.
                  </div>
                </div>
              </div>

              <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }}>
                Continue to Payment <ArrowRight size={18} />
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmitOrder} className="card" style={{ padding: '1.35rem' }}>
              {/* Verified Customer Summary Strip */}
              <div
                style={{
                  padding: '0.8rem 1rem',
                  marginBottom: '1.15rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--brand-navy-tint)',
                  border: '1px solid var(--brand-silver)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                }}
              >
                <div style={{ fontSize: '0.88rem', color: 'var(--brand-navy)' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                    Verified Customer Details
                  </div>
                  <strong>{nameValidation.name}</strong> • {mobileValidation.formattedWithCode}
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setCheckoutStep('details')}
                >
                  <Pencil size={13} /> Edit Details
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)' }}>
                  Payment Method
                </h2>
                <span className="badge badge-navy"><Utensils size={11} /> {formatTableNoBadge(activeTable)}</span>
              </div>

              {errorMsg ? (
                <div role="alert" style={{ marginBottom: '1rem', padding: '0.8rem', borderRadius: 8, background: 'var(--status-unavailable-bg)', border: '1px solid var(--status-unavailable-border)', color: 'var(--status-unavailable-text)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertCircle size={17} /> {errorMsg}
                </div>
              ) : null}

              <div style={{ display: 'grid', gap: '0.85rem', marginBottom: '1rem' }}>
                <button
                  type="button"
                  className={`payment-option-card ${paymentMethod === PAYMENT_METHODS.CASH ? 'payment-option-card--selected' : ''}`}
                  onClick={() => setPaymentMethod(PAYMENT_METHODS.CASH)}
                >
                  <span className="payment-option-card__icon"><Banknote size={20} /></span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: 'var(--brand-navy)' }}>Cash Payment at Billing Counter</strong>
                      {paymentMethod === PAYMENT_METHODS.CASH ? <CheckCircle2 size={18} color="#172947" /> : null}
                    </div>
                    <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                      Generates your order code (e.g. #5612). Payment remains NOT PAID until verified at counter.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  className={`payment-option-card ${paymentMethod === PAYMENT_METHODS.UPI ? 'payment-option-card--selected' : ''}`}
                  onClick={() => setPaymentMethod(PAYMENT_METHODS.UPI)}
                >
                  <span className="payment-option-card__icon"><QrCode size={20} /></span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: 'var(--brand-navy)' }}>UPI QR Payment</strong>
                      {paymentMethod === PAYMENT_METHODS.UPI ? <CheckCircle2 size={18} color="#172947" /> : null}
                    </div>
                    <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                      Scan restaurant UPI QR with your UPI app. Staff confirms receipt and updates payment status.
                    </p>
                  </div>
                </button>
              </div>

              {paymentMethod === PAYMENT_METHODS.UPI ? (
                <div className="upi-preview-panel">
                  <span className="badge badge-limited">Payment Pending • Restaurant UPI QR</span>
                  {settings?.upiQrImageUrl ? (
                    <img
                      src={resolveImageUrl(settings.upiQrImageUrl, API_BASE_URL)}
                      alt="Restaurant UPI QR"
                      style={{ width: 176, height: 176, objectFit: 'contain', background: '#FFFFFF', padding: 6, borderRadius: 10, border: '1px solid var(--border-default)' }}
                    />
                  ) : (
                    <QrCodeDisplay value={upiUri} size={172} alt="UPI QR" />
                  )}
                  <strong style={{ color: 'var(--brand-navy)' }}>
                    Pay {formatCurrency(totalAmount)} • UPI ID: {settings?.upiId || 'altaffoodcourt@upi'}
                  </strong>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Scan with any UPI app. Staff verifies and marks your order PAID.
                  </p>
                </div>
              ) : null}

              <div>
                <label htmlFor="ck-note" className="form-label">Kitchen Customization / Note (Optional)</label>
                <textarea
                  id="ck-note"
                  rows={2}
                  className="textarea-field"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Spice preference or preparation instructions..."
                />
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={submitting} style={{ width: '100%', marginTop: '1.15rem' }}>
                {submitting
                  ? 'Validating & Sending to Kitchen...'
                  : paymentMethod === PAYMENT_METHODS.CASH
                    ? 'Confirm Cash Order & Get Code'
                    : 'Place UPI Order (Payment Pending)'}
              </button>
            </form>
          )}

          <aside className="card" style={{ padding: '1.35rem' }}>
            <h2 style={{ margin: '0 0 1rem', fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)' }}>Order Summary</h2>
            <div className="summary-line"><span>Order Type</span><strong>DINING</strong></div>
            <div className="summary-line"><span>Dining Table</span><strong>{formatTableNoBadge(activeTable)}</strong></div>
            {nameValidation.valid && mobileValidation.valid ? (
              <div className="summary-line">
                <span>Customer</span>
                <strong>{nameValidation.name} ({mobileValidation.normalized})</strong>
              </div>
            ) : null}
            <div style={{ borderTop: '1px solid var(--border-default)', borderBottom: '1px solid var(--border-default)', padding: '0.65rem 0', margin: '0.4rem 0', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {cartItems.map((i) => (
                <div key={i.productMongoId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                  <span>
                    {i.productName} × {i.quantity}
                    {i.hasActiveOffer ? (
                      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--status-available-text)' }}>
                        <s>{formatCurrency(i.originalPrice)}</s> → {formatCurrency(i.price)} each
                      </span>
                    ) : null}
                  </span>
                  <strong>{formatCurrency(i.subtotal)}</strong>
                </div>
              ))}
            </div>

            {pricing.productOfferDiscountAmount > 0 ? (
              <>
                <div className="summary-line"><span>Original Total</span><span>{formatCurrency(pricing.originalSubtotalAmount)}</span></div>
                <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 600 }}>
                  <span>Product Offer Savings</span>
                  <span>−{formatCurrency(pricing.productOfferDiscountAmount)}</span>
                </div>
              </>
            ) : null}

            <div className="summary-line"><span>Subtotal</span><span>{formatCurrency(subtotalAmount)}</span></div>

            <CouponSection
              appliedCoupon={pricing.appliedCoupon}
              couponDiscountAmount={pricing.couponDiscountAmount}
              couponError={pricing.couponError}
              validating={pricing.couponValidating}
              onApply={(code) =>
                applyCouponForTable(
                  activeTable,
                  code,
                  mobileValidation.valid ? mobileValidation.normalized : ''
                )
              }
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

            <div className="summary-line"><span>Charges / Tax</span><span>Included ({formatCurrency(taxAmount)})</span></div>
            <div className="summary-line summary-line--total"><span>Final Bill Amount</span><span>{formatCurrency(totalAmount)}</span></div>
          </aside>
        </div>
      </div>
    </CustomerLayout>
  );
}
