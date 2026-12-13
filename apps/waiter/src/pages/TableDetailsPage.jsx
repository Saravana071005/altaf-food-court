import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Minus,
  Plus,
  QrCode,
  Search,
  Send,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AVAILABILITY, AVAILABILITY_LABELS, isOrderBlockedAvailability } from '../../../../shared/constants/availability.js';
import { ORDER_STATUS, ORDER_STATUS_LABELS } from '../../../../shared/constants/orderStatus.js';
import { TABLE_ENGAGEMENT_LABELS } from '../../../../shared/constants/tables.js';
import {
  formatCurrency,
  formatOrderTime,
  formatTableLabel,
  resolveImageUrl,
} from '../../../../shared/utils/formatters.js';
import { API_BASE_URL, apiRequest, createWaiterSocket } from '../api/client';
import WaiterShell from '../components/WaiterShell';
import { useWaiter } from '../context/WaiterContext';

function createClientRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function TableDetailsPage() {
  const { tableNumber } = useParams();
  const { user, assignedTables, refreshTables, showToast } = useWaiter();

  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [tableData, setTableData] = useState(null);
  const [activeOrders, setActiveOrders] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  const [mobileSection, setMobileSection] = useState('MENU'); // MENU | ORDERS
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showOrderSheet, setShowOrderSheet] = useState(false);

  // Draft order cart with persistent clientRequestId per draft attempt (prevents duplicate submissions)
  const [cartMap, setCartMap] = useState({});
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [submitting, setSubmitting] = useState(false);
  const [servingId, setServingId] = useState('');
  const clientRequestIdRef = useRef(createClientRequestId());

  const loadTableDetails = useCallback(async () => {
    try {
      const data = await apiRequest(`/api/waiter/tables/${encodeURIComponent(tableNumber)}`);
      setAccessError('');
      setTableData(data.table);
      setActiveOrders(data.activeOrders || []);
      setRecentOrders(data.recentOrders || []);
      setCategories(data.categories || []);
      setProducts(data.products || []);
    } catch (err) {
      setAccessError(err.message || 'Unable to load table details.');
    } finally {
      setLoading(false);
    }
  }, [tableNumber]);

  useEffect(() => {
    setLoading(true);
    setCartMap({});
    setShowOrderSheet(false);
    loadTableDetails();

    const socket = createWaiterSocket();
    const syncIfRelevant = (payload) => {
      if (!payload?.tableNumber || Number(payload.tableNumber) === Number(tableNumber)) {
        loadTableDetails();
      }
    };

    socket.on('connect', loadTableDetails);
    socket.on('new_order', (p) => syncIfRelevant(p?.order));
    socket.on('order_updated', (p) => syncIfRelevant(p?.order));
    socket.on('order:updated', (p) => syncIfRelevant(p?.order));
    socket.on('kitchen:order:updated', (p) => syncIfRelevant(p?.order));
    socket.on('menu:updated', loadTableDetails);
    socket.on('table:monitoring:updated', syncIfRelevant);
    socket.on('waiter:assignment:changed', loadTableDetails);

    const timer = window.setInterval(loadTableDetails, 4000);
    return () => {
      socket.off('connect', loadTableDetails);
      socket.off('new_order');
      socket.off('order_updated');
      socket.off('order:updated');
      socket.off('kitchen:order:updated');
      socket.off('menu:updated');
      socket.off('table:monitoring:updated');
      socket.off('waiter:assignment:changed');
      socket.disconnect();
      window.clearInterval(timer);
    };
  }, [tableNumber, loadTableDetails]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.categoryId?.name !== selectedCategory) return false;
      if (q && !p.productName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, selectedCategory, searchQuery]);

  const cartItems = useMemo(() => {
    return Object.entries(cartMap)
      .map(([pid, qty]) => {
        const prod = products.find((p) => p._id === pid);
        if (!prod || qty <= 0) return null;
        const unitPrice = Number(prod.effectivePrice ?? prod.price);
        const originalUnit = Number(prod.price || unitPrice);
        return {
          ...prod,
          quantity: qty,
          unitPrice,
          originalUnit,
          lineTotal: unitPrice * qty,
          originalLineTotal: originalUnit * qty,
        };
      })
      .filter(Boolean);
  }, [cartMap, products]);

  const totalItemsCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const originalSubtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.originalLineTotal, 0),
    [cartItems]
  );

  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.lineTotal, 0),
    [cartItems]
  );

  const offerSavings = Math.max(0, originalSubtotal - cartTotal);

  const adjustQty = (prod, delta) => {
    if (delta > 0 && isOrderBlockedAvailability(prod.availability)) {
      showToast(`${prod.productName} is currently unavailable.`, 'warning');
      return;
    }
    setCartMap((prev) => {
      const nextQty = Math.max(0, Number(prev[prod._id] || 0) + delta);
      if (nextQty === 0) {
        const copy = { ...prev };
        delete copy[prod._id];
        return copy;
      }
      return { ...prev, [prod._id]: nextQty };
    });
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (cartItems.length === 0) {
      showToast('Add at least one food item to send an order.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest(`/api/waiter/tables/${encodeURIComponent(tableNumber)}/orders`, {
        method: 'POST',
        body: JSON.stringify({
          items: cartItems.map((it) => ({ productId: it._id, quantity: it.quantity })),
          customerName: customerName.trim(),
          customerMobile: customerMobile.trim(),
          customerNote: customerNote.trim(),
          paymentMethod,
          clientRequestId: clientRequestIdRef.current,
        }),
      });
      showToast(`Order ${res.orderCode} sent to Admin & Kitchen!`, 'success');
      setCartMap({});
      setCustomerNote('');
      setShowOrderSheet(false);
      clientRequestIdRef.current = createClientRequestId();
      await Promise.all([loadTableDetails(), refreshTables()]);
    } catch (err) {
      showToast(err.message || 'Failed to place waiter order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkServed = async (order) => {
    setServingId(order._id);
    try {
      await apiRequest(`/api/waiter/orders/${order._id}/serve`, { method: 'PATCH' });
      showToast(`Order ${order.orderCode} marked SERVED.`, 'success');
      await Promise.all([loadTableDetails(), refreshTables()]);
    } catch (err) {
      showToast(err.message || 'Could not mark order served.', 'error');
    } finally {
      setServingId('');
    }
  };

  const orderStatusClass = (status) => {
    if (status === ORDER_STATUS.PREPARING) return 'status-pill status-pill--preparing';
    if (status === ORDER_STATUS.READY) return 'status-pill status-pill--ready';
    if (status === ORDER_STATUS.SERVED) return 'status-pill status-pill--served';
    return 'status-pill status-pill--active';
  };

  const renderOrderComposerForm = () => (
    <form onSubmit={handleSubmitOrder} style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {cartItems.map((it) => (
          <div
            key={it._id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.45rem 0.55rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-primary)',
            }}
          >
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--brand-navy)' }}>
                {it.productName}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                {formatCurrency(it.unitPrice)} × {it.quantity}
              </div>
            </div>
            <div className="waiter-qty-stepper">
              <button
                type="button"
                className="waiter-qty-btn"
                aria-label={`Decrease ${it.productName}`}
                onClick={() => adjustQty(it, -1)}
              >
                <Minus size={14} />
              </button>
              <strong style={{ minWidth: 18, textAlign: 'center', fontSize: '0.86rem' }}>{it.quantity}</strong>
              <button
                type="button"
                className="waiter-qty-btn waiter-qty-btn--plus"
                aria-label={`Increase ${it.productName}`}
                onClick={() => adjustQty(it, 1)}
              >
                <Plus size={14} />
              </button>
            </div>
            <strong style={{ minWidth: 58, textAlign: 'right', fontSize: '0.88rem', color: 'var(--brand-navy)' }}>
              {formatCurrency(it.lineTotal)}
            </strong>
          </div>
        ))}
      </div>

      <div
        style={{
          borderTop: '1px solid var(--border-default)',
          borderBottom: '1px solid var(--border-default)',
          padding: '0.6rem 0',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.3rem',
          fontSize: '0.86rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
          <span>Subtotal ({totalItemsCount} items)</span>
          <span>{formatCurrency(originalSubtotal)}</span>
        </div>
        {offerSavings > 0 ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--status-available-text)', fontWeight: 600 }}>
            <span>Offer Savings</span>
            <span>−{formatCurrency(offerSavings)}</span>
          </div>
        ) : null}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.02rem', color: 'var(--brand-navy)' }}>
          <span>Order Total</span>
          <span>{formatCurrency(cartTotal)}</span>
        </div>
      </div>

      <input
        type="text"
        className="input-field"
        placeholder="Guest Name (optional)"
        value={customerName}
        onChange={(e) => setCustomerName(e.target.value)}
      />
      <input
        type="tel"
        inputMode="numeric"
        className="input-field"
        placeholder="Guest Mobile (optional 10-digit)"
        value={customerMobile}
        onChange={(e) => setCustomerMobile(e.target.value)}
      />
      <input
        type="text"
        className="input-field"
        placeholder="Kitchen note (e.g. less spicy)"
        value={customerNote}
        onChange={(e) => setCustomerNote(e.target.value)}
      />

      <div style={{ display: 'flex', gap: '0.5rem' }}>
        {['CASH', 'UPI'].map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setPaymentMethod(m)}
            className={`btn btn-touch ${paymentMethod === m ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1 }}
          >
            {m}
          </button>
        ))}
      </div>

      <button type="submit" className="btn btn-primary btn-touch" disabled={submitting} style={{ width: '100%' }}>
        <Send size={16} /> {submitting ? 'Sending Order...' : `Send to Kitchen (${formatCurrency(cartTotal)})`}
      </button>
    </form>
  );

  const renderActiveOrdersList = () => (
    <section className="card" style={{ padding: '0.95rem' }}>
      <h2 className="waiter-section-title" style={{ marginBottom: '0.75rem' }}>
        <ChefHat size={17} /> Table Orders ({activeOrders.length})
      </h2>

      {activeOrders.length === 0 ? (
        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          No active orders on {formatTableLabel(Number(tableNumber))} yet.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          {activeOrders.map((ord) => (
            <div
              key={ord._id}
              style={{
                border: '1px solid var(--border-default)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.75rem',
                background: 'var(--bg-primary)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ color: 'var(--brand-navy)' }}>{ord.orderCode}</strong>
                <span className={orderStatusClass(ord.orderStatus)}>
                  {ORDER_STATUS_LABELS[ord.orderStatus] || ord.orderStatus}
                </span>
              </div>

              <div style={{ fontSize: '0.84rem', marginBottom: 6 }}>
                {(ord.items || []).map((i, idx) => (
                  <div key={idx}>
                    {i.productName} × {i.quantity}
                  </div>
                ))}
              </div>

              {ord.customerNote ? (
                <div style={{ fontSize: '0.76rem', color: '#92400e', marginBottom: 4 }}>
                  Note: {ord.customerNote}
                </div>
              ) : null}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <span>
                  {ord.paymentMethod} • {ord.paymentStatus} • {formatOrderTime(ord.createdAt)}
                </span>
                <strong style={{ color: 'var(--brand-navy)' }}>{formatCurrency(ord.totalAmount)}</strong>
              </div>

              {ord.orderStatus === ORDER_STATUS.READY ? (
                <button
                  type="button"
                  className="btn btn-primary btn-touch"
                  style={{ width: '100%', marginTop: 8 }}
                  disabled={servingId === ord._id}
                  onClick={() => handleMarkServed(ord)}
                >
                  <CheckCircle2 size={15} />
                  {servingId === ord._id ? 'Updating...' : 'Mark Served'}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {recentOrders.length > 0 ? (
        <div style={{ marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-default)' }}>
          <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.9rem', color: 'var(--brand-navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <UtensilsCrossed size={14} /> Recent History
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.8rem' }}>
            {recentOrders.slice(0, 5).map((ord) => (
              <div key={ord._id} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>
                  {ord.orderCode} ({ord.orderStatus})
                </span>
                <strong>{formatCurrency(ord.totalAmount)}</strong>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );

  if (loading) {
    return (
      <WaiterShell>
        <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading Table 0{tableNumber} details...
        </div>
      </WaiterShell>
    );
  }

  if (accessError) {
    return (
      <WaiterShell>
        <div className="card" style={{ maxWidth: 480, margin: '1rem auto', padding: '1.5rem', textAlign: 'center' }}>
          <AlertCircle size={36} color="#b91c1c" style={{ margin: '0 auto 0.6rem' }} />
          <h2 style={{ margin: '0 0 0.45rem', color: 'var(--brand-navy)' }}>Table Access Restricted</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.1rem' }}>
            {accessError}
          </p>
          <div style={{ display: 'flex', gap: '0.55rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/scan" className="btn btn-primary btn-touch">
              <QrCode size={15} /> Scan Table QR
            </Link>
            <Link to="/tables" className="btn btn-secondary btn-touch">
              <ArrowLeft size={15} /> All Tables
            </Link>
          </div>
        </div>
      </WaiterShell>
    );
  }

  return (
    <WaiterShell hasCartBar={cartItems.length > 0 && !showOrderSheet}>
      {/* Quick Table Switcher Strip if multiple tables unlocked */}
      {assignedTables.length > 1 ? (
        <div className="waiter-scroll-chips" style={{ marginBottom: '0.7rem' }}>
          {assignedTables.map((t) => (
            <Link
              key={t.tableNumber}
              to={`/table/${t.tableNumber}`}
              className={`btn btn-sm ${Number(t.tableNumber) === Number(tableNumber) ? 'btn-primary' : 'btn-secondary'}`}
              style={{ whiteSpace: 'nowrap', minHeight: 36 }}
            >
              {formatTableLabel(t.tableNumber)}
            </Link>
          ))}
        </div>
      ) : null}

      {/* Table Status Banner */}
      <section
        className="card"
        style={{
          padding: '0.9rem 1rem',
          marginBottom: '0.85rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.65rem',
        }}
      >
        <div>
          <Link
            to="/tables"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              fontWeight: 600,
              marginBottom: 4,
            }}
          >
            <ArrowLeft size={13} /> All Tables
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--font-heading)',
                fontSize: '1.25rem',
                color: 'var(--brand-navy)',
              }}
            >
              {formatTableLabel(tableData?.tableNumber || Number(tableNumber))}
            </h1>
            <span className="status-pill status-pill--assigned">
              {TABLE_ENGAGEMENT_LABELS[tableData?.engagementStatus] || tableData?.engagementStatus}
            </span>
          </div>
          <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', marginTop: 3 }}>
            Waiter:{' '}
            <strong style={{ color: 'var(--brand-navy)' }}>
              {tableData?.assignedWaiter?.name || user?.name} (
              {tableData?.assignedWaiter?.waiterId || user?.adminId})
            </strong>
            {tableData?.waiterScannedAt ? ` • ${formatOrderTime(tableData.waiterScannedAt)}` : ''}
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Table Running Bill</div>
          <strong style={{ fontSize: '1.15rem', color: 'var(--brand-navy)' }}>
            {formatCurrency(tableData?.totalActiveAmount || 0)}
          </strong>
        </div>
      </section>

      {/* Mobile Sub-Tabs: Menu vs Active Orders */}
      <div
        className="waiter-mobile-mode-tabs"
        style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem' }}
      >
        <button
          type="button"
          className={`btn btn-touch ${mobileSection === 'MENU' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1 }}
          onClick={() => setMobileSection('MENU')}
        >
          <UtensilsCrossed size={15} /> Menu ({filteredProducts.length})
        </button>
        <button
          type="button"
          className={`btn btn-touch ${mobileSection === 'ORDERS' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1 }}
          onClick={() => setMobileSection('ORDERS')}
        >
          <ChefHat size={15} /> Orders ({activeOrders.length})
        </button>
      </div>

      <div className="waiter-table-workspace">
        {/* Menu Column (always visible on desktop >=960px; toggled via Menu/Orders tabs on mobile) */}
        <div className={mobileSection === 'ORDERS' ? 'waiter-hide-on-mobile' : ''}>
          <div className="card" style={{ padding: '0.85rem', marginBottom: '0.85rem' }}>
            <div style={{ position: 'relative', marginBottom: '0.65rem' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-secondary)',
                }}
              />
              <input
                type="text"
                className="input-field"
                style={{ paddingLeft: 34 }}
                placeholder="Search dishes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="waiter-scroll-chips">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`btn btn-sm ${selectedCategory === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: 36 }}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.name)}
                  className={`btn btn-sm ${selectedCategory === cat.name ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minHeight: 36 }}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="menu-cards-grid">
            {filteredProducts.map((prod) => {
              const qty = Number(cartMap[prod._id] || 0);
              const unavailable = isOrderBlockedAvailability(prod.availability);
              const effectivePrice = Number(prod.effectivePrice ?? prod.price);
              return (
                <article
                  key={prod._id}
                  className={`waiter-product-card ${unavailable ? 'waiter-product-card--unavailable' : ''}`}
                >
                  <img
                    src={resolveImageUrl(prod.imageUrl || '/assets/food/fried-rice.svg', API_BASE_URL)}
                    alt={prod.productName}
                    className="waiter-product-card__img"
                    loading="lazy"
                  />
                  <div className="waiter-product-card__body">
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                        <strong style={{ fontSize: '0.9rem', color: 'var(--brand-navy)', lineHeight: 1.25 }}>
                          {prod.productName}
                        </strong>
                        <span
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: 700,
                            padding: '0.14rem 0.42rem',
                            borderRadius: '999px',
                            flexShrink: 0,
                            background: unavailable ? '#fef2f2' : '#ecfdf5',
                            color: unavailable ? '#991b1b' : '#065f46',
                          }}
                        >
                          {AVAILABILITY_LABELS[prod.availability] || prod.availability}
                        </span>
                      </div>
                    </div>

                    <div className="waiter-product-card__actions">
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flexWrap: 'wrap' }}>
                        <strong style={{ color: 'var(--brand-navy)', fontSize: '0.96rem' }}>
                          {formatCurrency(effectivePrice)}
                        </strong>
                        {prod.hasActiveOffer ? (
                          <span style={{ textDecoration: 'line-through', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                            {formatCurrency(prod.price)}
                          </span>
                        ) : null}
                      </div>

                      {qty === 0 ? (
                        <button
                          type="button"
                          disabled={unavailable}
                          onClick={() => adjustQty(prod, 1)}
                          className="btn btn-primary btn-sm"
                          style={{ minHeight: 38, padding: '0.42rem 0.8rem' }}
                        >
                          <Plus size={14} /> {unavailable ? 'Out' : 'Add'}
                        </button>
                      ) : (
                        <div className="waiter-qty-stepper">
                          <button
                            type="button"
                            className="waiter-qty-btn"
                            aria-label={`Remove ${prod.productName}`}
                            onClick={() => adjustQty(prod, -1)}
                          >
                            <Minus size={14} />
                          </button>
                          <strong style={{ minWidth: 18, textAlign: 'center', fontSize: '0.88rem' }}>{qty}</strong>
                          <button
                            type="button"
                            className="waiter-qty-btn waiter-qty-btn--plus"
                            aria-label={`Add ${prod.productName}`}
                            onClick={() => adjustQty(prod, 1)}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {mobileSection === 'ORDERS' ? (
          <div className="waiter-mobile-only-orders">{renderActiveOrdersList()}</div>
        ) : null}

        {/* Right Column on Desktop (Hidden on narrow screens where mobile drawer + Orders tab handles it) */}
        <div className="waiter-desktop-cart-col waiter-desktop-cart-panel">
          <section className="card" style={{ padding: '1rem' }}>
            <h2 className="waiter-section-title" style={{ marginBottom: '0.75rem' }}>
              <ShoppingBag size={17} /> New Table Order ({totalItemsCount})
            </h2>
            {cartItems.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                Tap Add on dishes to build an order for {formatTableLabel(Number(tableNumber))}.
              </p>
            ) : (
              renderOrderComposerForm()
            )}
          </section>

          {renderActiveOrdersList()}
        </div>
      </div>

      {/* Sticky Floating Mobile Cart Summary Bar */}
      {cartItems.length > 0 && !showOrderSheet ? (
        <div className="waiter-sticky-cart-bar">
          <div>
            <div style={{ fontSize: '0.76rem', color: 'var(--brand-silver)' }}>
              {formatTableLabel(Number(tableNumber))} • {totalItemsCount}{' '}
              {totalItemsCount === 1 ? 'item' : 'items'}
            </div>
            <strong style={{ fontSize: '1.05rem', color: '#ffffff' }}>
              {formatCurrency(cartTotal)}
            </strong>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 42, padding: '0.5rem 0.9rem' }}
            onClick={() => setShowOrderSheet(true)}
          >
            Review Order <ArrowRight size={15} />
          </button>
        </div>
      ) : null}

      {/* Mobile Order Summary Bottom Sheet */}
      {showOrderSheet ? (
        <div
          className="waiter-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Review and Send Order"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowOrderSheet(false);
          }}
        >
          <div className="waiter-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <h2 className="waiter-section-title">
                <ShoppingBag size={17} /> {formatTableLabel(Number(tableNumber))} Order
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close order summary"
                onClick={() => setShowOrderSheet(false)}
              >
                <X size={16} />
              </button>
            </div>
            {cartItems.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Your draft order is empty.
              </p>
            ) : (
              renderOrderComposerForm()
            )}
          </div>
        </div>
      ) : null}
    </WaiterShell>
  );
}
