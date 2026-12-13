import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Banknote,
  QrCode,
  ArrowRight,
  XCircle,
  AlertTriangle,
  X,
} from 'lucide-react';
import { BRAND } from '../../../../shared/constants/brand.js';
import {
  normalizeOrderStatus,
  ORDER_STATUS,
  toCustomerDisplayStatus,
} from '../../../../shared/constants/orderStatus.js';
import { PAYMENT_METHODS, PAYMENT_STATUS } from '../../../../shared/constants/payment.js';
import {
  formatCurrency,
  formatOrderDateTime,
  formatOrderType,
  formatTableNoBadge,
  resolveImageUrl,
} from '../../../../shared/utils/formatters.js';
import { API_BASE_URL, apiRequest, createRealtimeSocket } from '../api/client';
import BrandLogo from '../components/BrandLogo';
import CustomerLayout from '../components/CustomerLayout';
import QrCodeDisplay from '../components/QrCodeDisplay';
import { useOrdering } from '../context/OrderingContext';

const ORDER_POLL_INTERVAL_MS = 3500;

const STATUS_PROGRESSION_RANK = {
  [ORDER_STATUS.NEW]: 1,
  [ORDER_STATUS.PENDING]: 2,
  [ORDER_STATUS.ACCEPTED]: 3,
  [ORDER_STATUS.PREPARING]: 4,
  [ORDER_STATUS.READY]: 5,
  [ORDER_STATUS.SERVED]: 6,
  [ORDER_STATUS.COMPLETED]: 6,
  [ORDER_STATUS.REJECTED]: 7,
  [ORDER_STATUS.CANCELLED]: 7,
};

function normalizeOrderSnapshot(order) {
  if (!order) return null;
  return {
    ...order,
    orderStatus: normalizeOrderStatus(order.orderStatus, order.paymentStatus),
  };
}

function pickFresherOrder(current, incoming) {
  const next = normalizeOrderSnapshot(incoming);
  if (!next) return current;
  if (!current) return next;

  const curTime = Date.parse(current.updatedAt || current.createdAt || 0);
  const incTime = Date.parse(next.updatedAt || next.createdAt || 0);
  if (Number.isFinite(curTime) && Number.isFinite(incTime) && incTime !== curTime) {
    return incTime > curTime ? next : current;
  }

  const curPaid = current.paymentStatus === PAYMENT_STATUS.PAID ? 1 : 0;
  const incPaid = next.paymentStatus === PAYMENT_STATUS.PAID ? 1 : 0;
  if (incPaid !== curPaid) {
    return incPaid > curPaid ? next : current;
  }

  const curRank = STATUS_PROGRESSION_RANK[current.orderStatus] || 0;
  const incRank = STATUS_PROGRESSION_RANK[next.orderStatus] || 0;
  return incRank >= curRank ? next : current;
}

export default function OrderSuccessPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const {
    lastOrderCode,
    activeTable,
    settings,
    showToast,
    getCancellationToken,
    cancelCustomerOrder,
  } = useOrdering();

  const targetCode =
    searchParams.get('orderId') || location.state?.order?.orderCode || lastOrderCode;

  const [order, setOrder] = useState(() => normalizeOrderSnapshot(location.state?.order || null));
  const [loading, setLoading] = useState(!location.state?.order);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const orderRef = useRef(order);
  orderRef.current = order;

  const pollInFlightRef = useRef(false);

  const fetchLatestOrder = useCallback(
    async (signal) => {
      if (!targetCode || pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const data = await apiRequest(
          `/api/orders/${encodeURIComponent(targetCode)}`,
          signal ? { signal } : undefined
        );
        if (!signal?.aborted) {
          setOrder((prev) => pickFresherOrder(prev, data));
        }
      } catch {
        // retain latest snapshot if transient poll fails
      } finally {
        pollInFlightRef.current = false;
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [targetCode]
  );

  useEffect(() => {
    if (!targetCode) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    const abortController = new AbortController();

    fetchLatestOrder(abortController.signal);

    const socket = createRealtimeSocket();
    const normalizedTarget = targetCode.startsWith('#') ? targetCode : `#${targetCode}`;

    const subscribeToOrder = () => {
      if (!active) return;
      socket.emit('order:subscribe', {
        orderCode: normalizedTarget,
        orderId: orderRef.current?._id || undefined,
      });
      fetchLatestOrder(abortController.signal);
    };

    const handleOrderUpdated = (payload) => {
      const incoming = payload?.order;
      if (!incoming || !active) return;

      const matchesOrder =
        incoming.orderCode === targetCode ||
        incoming.orderCode === normalizedTarget ||
        incoming._id === targetCode ||
        (orderRef.current?._id && incoming._id === orderRef.current._id);

      if (matchesOrder) {
        setOrder((prev) => pickFresherOrder(prev, incoming));
      }
    };

    socket.on('connect', subscribeToOrder);
    socket.on('order_updated', handleOrderUpdated);
    socket.on('order:updated', handleOrderUpdated);

    if (socket.connected) {
      subscribeToOrder();
    }

    const pollTimer = window.setInterval(() => {
      if (!active) return;
      fetchLatestOrder(abortController.signal);
    }, ORDER_POLL_INTERVAL_MS);

    return () => {
      active = false;
      abortController.abort();
      socket.off('connect', subscribeToOrder);
      socket.off('order_updated', handleOrderUpdated);
      socket.off('order:updated', handleOrderUpdated);
      socket.disconnect();
      window.clearInterval(pollTimer);
    };
  }, [targetCode, fetchLatestOrder]);

  const upiUri = useMemo(() => {
    if (!order) return '';
    return `upi://pay?pa=${encodeURIComponent(settings?.upiId || 'altaffoodcourt@upi')}&pn=${encodeURIComponent(settings?.upiMerchantName || BRAND.name)}&am=${Number(order.totalAmount || 0).toFixed(2)}&cu=INR&tn=${encodeURIComponent(order.orderCode)}`;
  }, [order, settings]);

  const effectiveTable = order?.tableNumber || activeTable;

  if (loading) {
    return (
      <CustomerLayout hasValidSession={false} activeTable={effectiveTable} showCartLink={false}>
        <div className="container" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
          <div className="card" style={{ padding: '2rem', maxWidth: 480, margin: '0 auto' }}>
            Loading order confirmation...
          </div>
        </div>
      </CustomerLayout>
    );
  }

  if (!order) {
    return (
      <CustomerLayout hasValidSession={false} showCartLink={false}>
        <div className="container" style={{ padding: '3rem 1rem' }}>
          <div className="empty-state">
            <h2 className="empty-state__title">Order Not Found</h2>
            <Link to="/" className="btn btn-primary">
              Back to Home
            </Link>
          </div>
        </div>
      </CustomerLayout>
    );
  }

  const normalizedStatus = normalizeOrderStatus(order.orderStatus, order.paymentStatus);
  const customerStatus = toCustomerDisplayStatus(normalizedStatus);
  const isPaid = order.paymentStatus === PAYMENT_STATUS.PAID;
  const isPending = customerStatus === ORDER_STATUS.PENDING && !isPaid;
  const isAccepted = customerStatus === ORDER_STATUS.ACCEPTED;
  const isServed = customerStatus === ORDER_STATUS.SERVED;
  const isCancelled = customerStatus === ORDER_STATUS.CANCELLED;

  const hasCancelToken = Boolean(getCancellationToken(order));
  const canSelfCancel = isPending && hasCancelToken;

  const handleConfirmCancellation = async () => {
    if (cancelling) return;
    setCancelError('');
    setCancelling(true);
    try {
      const updated = await cancelCustomerOrder(order);
      setOrder((prev) => pickFresherOrder(prev, updated));
      setCancelModalOpen(false);
    } catch (err) {
      const msg = err?.message || 'Unable to cancel this order.';
      setCancelError(msg);
      showToast(msg, 'error');
      setCancelModalOpen(false);
      fetchLatestOrder();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <CustomerLayout hasValidSession={true} activeTable={effectiveTable} showCartLink={false}>
      <div className="container" style={{ padding: '1.5rem 1rem 3.5rem' }}>
        <div className="card" style={{ maxWidth: 720, margin: '0 auto', padding: '1.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '0.6rem' }}>
            <BrandLogo size="sm" />
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: '50%',
                background: isCancelled
                  ? 'var(--status-unavailable-bg)'
                  : 'var(--status-available-bg)',
                color: isCancelled
                  ? 'var(--status-unavailable-text)'
                  : 'var(--status-available-text)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 4,
              }}
            >
              {isCancelled ? <XCircle size={28} /> : <CheckCircle2 size={28} />}
            </div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-heading)', color: 'var(--brand-navy)' }}>
              {isCancelled ? 'Order Cancelled' : isServed ? 'Order Served' : 'Order Confirmed'}
            </h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {isCancelled
                ? 'This dine-in order has been cancelled.'
                : isServed
                  ? 'Your order has been served. Enjoy your meal!'
                  : isAccepted
                    ? 'Your order has been accepted by the kitchen.'
                    : 'Your dine-in order has been recorded.'}
            </p>
          </div>

          <div className="order-code-spotlight">
            <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--brand-silver)', fontWeight: 700 }}>
              Order Code • {formatTableNoBadge(order.tableNumber, order.orderType)}
            </div>
            <div className="order-code-spotlight__code">{order.orderCode}</div>
            <div style={{ fontSize: '0.92rem', color: 'var(--brand-silver)' }}>
              Total: <strong style={{ color: '#FFFFFF' }}>{formatCurrency(order.totalAmount)}</strong> • {formatOrderDateTime(order.createdAt)}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'center', marginBottom: '1.15rem' }}>
            <span className="badge badge-silver">{formatOrderType(order.orderType)}</span>
            <span className="badge badge-navy">
              {order.paymentMethod === PAYMENT_METHODS.CASH ? <Banknote size={13} /> : <QrCode size={13} />}
              {order.paymentMethod}
            </span>
            <span className={`badge ${isPaid ? 'badge-available' : 'badge-unavailable'}`}>
              {isPaid ? 'PAID' : 'NOT PAID'}
            </span>
            {isAccepted ? (
              <span className="badge badge-silver">ACCEPTED</span>
            ) : null}
            {isServed ? (
              <span className="badge badge-available">SERVED</span>
            ) : null}
          </div>

          {isCancelled && isPaid ? (
            <div
              style={{
                padding: '0.95rem 1rem',
                borderRadius: 'var(--radius-md)',
                background: 'var(--status-unavailable-bg)',
                border: '1px solid var(--status-unavailable-border)',
                color: 'var(--status-unavailable-text)',
                marginBottom: '1rem',
                fontSize: '0.88rem',
                fontWeight: 600,
              }}
            >
              This paid order was cancelled by restaurant staff. Please check with the billing counter regarding manual refund assistance.
            </div>
          ) : null}

          {order.paymentMethod === PAYMENT_METHODS.CASH && isPending ? (
            <div style={{ padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--brand-navy-tint)', border: '1px solid var(--brand-silver)', color: 'var(--brand-navy)', marginBottom: '1rem' }}>
              <strong>Cash Payment — Code {order.orderCode}</strong>
              <div style={{ fontSize: '0.9rem', marginTop: 2, color: 'var(--text-secondary)' }}>
                Please visit the billing counter and share your order code to complete cash payment.
              </div>
            </div>
          ) : null}

          {order.paymentMethod === PAYMENT_METHODS.UPI && isPending ? (
            <div className="upi-preview-panel">
              {settings?.upiQrImageUrl ? (
                <img
                  src={resolveImageUrl(settings.upiQrImageUrl, API_BASE_URL)}
                  alt="UPI QR"
                  style={{ width: 168, height: 168, objectFit: 'contain', background: '#FFFFFF', padding: 6, borderRadius: 10, border: '1px solid var(--border-default)' }}
                />
              ) : (
                <QrCodeDisplay value={upiUri} size={164} />
              )}
              <strong style={{ color: 'var(--brand-navy)' }}>Scan &amp; pay {formatCurrency(order.totalAmount)}</strong>
            </div>
          ) : null}

          <div style={{ border: '1px solid var(--border-default)', borderRadius: 'var(--radius-md)', padding: '1rem', background: 'var(--bg-primary)' }}>
            <h2 style={{ margin: '0 0 0.7rem', fontFamily: 'var(--font-heading)', fontSize: '1.12rem', color: 'var(--brand-navy)' }}>
              Ordered Items
            </h2>
            {order.customerName ? (
              <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '0.55rem' }}>
                Guest: <strong style={{ color: 'var(--brand-navy)' }}>{order.customerName}</strong>
                {order.customerMobile ? ` (${order.customerMobile})` : ''}
              </div>
            ) : null}
            {order.items.map((i, idx) => (
              <div key={`${i.productId}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', marginBottom: 4, color: 'var(--text-primary)' }}>
                <span>
                  {i.productName} × {i.quantity} (
                  {i.originalUnitPrice && Number(i.originalUnitPrice) > Number(i.unitPrice) ? (
                    <>
                      <s style={{ color: 'var(--text-secondary)', marginRight: 4 }}>{formatCurrency(i.originalUnitPrice)}</s>
                      {formatCurrency(i.unitPrice)}
                    </>
                  ) : (
                    formatCurrency(i.unitPrice)
                  )}{' '}
                  each)
                </span>
                <strong>{formatCurrency(i.lineTotal)}</strong>
              </div>
            ))}
            {order.customerNote ? (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--border-strong)', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--brand-navy)' }}>Note:</strong> {order.customerNote}
              </div>
            ) : null}
            {Number(order.productOfferDiscountAmount || 0) > 0 ? (
              <>
                <div className="summary-line" style={{ marginTop: 8, borderTop: '1px solid var(--border-default)' }}>
                  <span>Original Subtotal</span>
                  <span>{formatCurrency(order.originalSubtotalAmount ?? order.subtotalAmount)}</span>
                </div>
                <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 600 }}>
                  <span>Product Offer Discount</span>
                  <span>−{formatCurrency(order.productOfferDiscountAmount)}</span>
                </div>
              </>
            ) : null}
            <div
              className="summary-line"
              style={
                Number(order.productOfferDiscountAmount || 0) > 0
                  ? undefined
                  : { marginTop: 8, borderTop: '1px solid var(--border-default)' }
              }
            >
              <span>Subtotal</span>
              <span>{formatCurrency(order.subtotalAmount ?? order.totalAmount)}</span>
            </div>
            {Number(order.couponDiscountAmount || 0) > 0 ? (
              <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 600 }}>
                <span>
                  Coupon Applied ({order.appliedCoupon?.code || 'COUPON'})
                </span>
                <span>−{formatCurrency(order.couponDiscountAmount)}</span>
              </div>
            ) : null}
            {Number(order.totalSavingsAmount || 0) > 0 ? (
              <div className="summary-line" style={{ color: 'var(--status-available-text)', fontWeight: 700 }}>
                <span>Total Savings</span>
                <span>{formatCurrency(order.totalSavingsAmount)}</span>
              </div>
            ) : null}
            <div className="summary-line">
              <span>Charges / Tax</span>
              <span>{formatCurrency(order.taxAmount || 0)}</span>
            </div>
            <div className="summary-line summary-line--total">
              <span>Final Bill Amount</span>
              <span>{formatCurrency(order.totalAmount)}</span>
            </div>
          </div>

          {cancelError ? (
            <div
              role="alert"
              style={{
                marginTop: '1rem',
                padding: '0.75rem 0.95rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--status-unavailable-bg)',
                border: '1px solid var(--status-unavailable-border)',
                color: 'var(--status-unavailable-text)',
                fontSize: '0.88rem',
                fontWeight: 600,
              }}
            >
              {cancelError}
            </div>
          ) : null}

          {!isCancelled && !isServed ? (
            <div
              style={{
                marginTop: '1.1rem',
                padding: '0.9rem 1rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-default)',
                background: 'var(--color-surface)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              {canSelfCancel ? (
                <>
                  <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    Need to cancel before your payment is verified?
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={cancelling}
                    onClick={() => setCancelModalOpen(true)}
                  >
                    <XCircle size={15} /> {cancelling ? 'Cancelling...' : 'Cancel Order'}
                  </button>
                </>
              ) : isPending && !hasCancelToken ? (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Self-cancellation is available only on the device session that placed this order.
                </div>
              ) : (
                <>
                  <div style={{ fontSize: '0.86rem', color: 'var(--brand-navy)', fontWeight: 600 }}>
                    Please contact restaurant staff to cancel this paid order.
                  </div>
                  <button type="button" className="btn btn-outline btn-sm" disabled>
                    <XCircle size={15} /> Cancel Order
                  </button>
                </>
              )}
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
            <Link to="/order" state={{ skipWelcome: true }} className="btn btn-primary">
              Order More Items <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>

      {cancelModalOpen ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cancel-order-title">
          <div className="modal-card modal-card--sm">
            <div className="modal-header">
              <div className="modal-title-row">
                <span className="modal-icon-circle" style={{ background: 'var(--status-unavailable-bg)', color: 'var(--status-unavailable-text)' }}>
                  <AlertTriangle size={20} />
                </span>
                <h3 id="cancel-order-title" className="modal-title">Cancel Order {order.orderCode}?</h3>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setCancelModalOpen(false)}
                aria-label="Close confirmation"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Are you sure you want to cancel your dine-in order <strong>{order.orderCode}</strong>? Once cancelled, it will not be sent to the kitchen.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-outline"
                disabled={cancelling}
                onClick={() => setCancelModalOpen(false)}
              >
                Keep Order
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={cancelling}
                onClick={handleConfirmCancellation}
              >
                {cancelling ? 'Cancelling...' : 'Yes, Cancel Order'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </CustomerLayout>
  );
}
