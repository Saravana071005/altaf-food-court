import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  AlertCircle,
  UtensilsCrossed,
} from 'lucide-react';
import { AVAILABILITY } from '../../../../shared/constants/availability.js';
import { ORDER_STATUS, ORDER_STATUS_LABELS } from '../../../../shared/constants/orderStatus.js';
import { TABLE_ENGAGEMENT_LABELS } from '../../../../shared/constants/tables.js';
import {
  formatCurrency,
  formatOrderTime,
  formatTableLabel,
  resolveImageUrl,
} from '../../../../shared/utils/formatters.js';
import { API_BASE_URL, apiRequest, createWaiterSocket } from '../api/client';
import WaiterHeader from '../components/WaiterHeader';
import { useWaiter } from '../context/WaiterContext';

function createClientRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function TableDetailsPage() {
  const { tableNumber } = useParams();
  const { user, showToast } = useWaiter();

  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [tableData, setTableData] = useState(null);
  const [activeOrders, setActiveOrders] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Draft order cart with persistent clientRequestId per draft attempt (prevents duplicates on retry)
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
        return {
          ...prod,
          quantity: qty,
          unitPrice,
          lineTotal: unitPrice * qty,
        };
      })
      .filter(Boolean);
  }, [cartMap, products]);

  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.lineTotal, 0),
    [cartItems]
  );

  const adjustQty = (prod, delta) => {
    if (delta > 0 && prod.availability === AVAILABILITY.UNAVAILABLE) {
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
      clientRequestIdRef.current = createClientRequestId();
      await loadTableDetails();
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
      await loadTableDetails();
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

  if (loading) {
    return (
      <div className="waiter-shell">
        <WaiterHeader />
        <main className="waiter-main">
          <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
            Loading Table {tableNumber} details...
          </div>
        </main>
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="waiter-shell">
        <WaiterHeader />
        <main className="waiter-main">
          <div className="card" style={{ maxWidth: 520, margin: '2rem auto', padding: '1.75rem', textAlign: 'center' }}>
            <AlertCircle size={36} color="#b91c1c" style={{ marginBottom: '0.6rem' }} />
            <h2 style={{ margin: '0 0 0.5rem', color: 'var(--color-navy)' }}>Table Access Restricted</h2>
            <p style={{ color: 'var(--color-muted)', marginBottom: '1.15rem' }}>{accessError}</p>
            <Link to="/scan" className="btn btn-primary">
              <ArrowLeft size={15} /> Return to QR Scanner
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="waiter-shell">
      <WaiterHeader />

      <main className="waiter-main">
        {/* Table Status Banner */}
        <div
          className="card"
          style={{
            padding: '1rem 1.2rem',
            marginBottom: '1.1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <Link
              to="/scan"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: '0.82rem',
                color: 'var(--color-muted)',
                textDecoration: 'none',
                marginBottom: 4,
              }}
            >
              <ArrowLeft size={14} /> Back to Scanner
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.45rem', color: 'var(--color-navy)' }}>
                {formatTableLabel(tableData?.tableNumber || Number(tableNumber))}
              </h1>
              <span className="status-pill status-pill--assigned">
                {TABLE_ENGAGEMENT_LABELS[tableData?.engagementStatus] || tableData?.engagementStatus}
              </span>
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--color-muted)', marginTop: 3 }}>
              Waiter:{' '}
              <strong>
                {tableData?.assignedWaiter?.name || user?.name} (
                {tableData?.assignedWaiter?.waiterId || user?.adminId})
              </strong>
              {tableData?.waiterScannedAt ? ` • Scanned ${formatOrderTime(tableData.waiterScannedAt)}` : ''}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--color-muted)' }}>Active Table Total</div>
            <strong style={{ fontSize: '1.25rem', color: 'var(--color-navy)' }}>
              {formatCurrency(tableData?.totalActiveAmount || 0)}
            </strong>
          </div>
        </div>

        <div className="waiter-table-workspace">
          {/* Left column: Menu selection */}
          <div>
            <div className="card" style={{ padding: '1rem', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                  <Search
                    size={15}
                    style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-muted)' }}
                  />
                  <input
                    type="text"
                    className="input-field"
                    style={{ paddingLeft: 32 }}
                    placeholder="Search food items..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.45rem', overflowX: 'auto', paddingBottom: 4 }}>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`btn btn-sm ${selectedCategory === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat._id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={`btn btn-sm ${selectedCategory === cat.name ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="menu-cards-grid">
              {filteredProducts.map((prod) => {
                const qty = Number(cartMap[prod._id] || 0);
                const unavailable = prod.availability === AVAILABILITY.UNAVAILABLE;
                const effectivePrice = Number(prod.effectivePrice ?? prod.price);
                return (
                  <article key={prod._id} className="waiter-product-card">
                    <div>
                      <img
                        src={resolveImageUrl(prod.imageUrl, API_BASE_URL)}
                        alt={prod.productName}
                        className="waiter-product-card__img"
                      />
                      <div style={{ padding: '0.7rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                          <strong style={{ fontSize: '0.92rem', color: 'var(--color-navy)' }}>
                            {prod.productName}
                          </strong>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '0.15rem 0.42rem',
                              borderRadius: '999px',
                              background: unavailable ? '#fef2f2' : '#ecfdf5',
                              color: unavailable ? '#991b1b' : '#065f46',
                            }}
                          >
                            {prod.availability}
                          </span>
                        </div>

                        <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong style={{ color: 'var(--color-navy)', fontSize: '0.96rem' }}>
                            {formatCurrency(effectivePrice)}
                          </strong>
                          {prod.hasActiveOffer ? (
                            <span style={{ textDecoration: 'line-through', color: 'var(--color-muted)', fontSize: '0.78rem' }}>
                              {formatCurrency(prod.price)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div style={{ padding: '0 0.7rem 0.7rem' }}>
                      {qty === 0 ? (
                        <button
                          type="button"
                          disabled={unavailable}
                          onClick={() => adjustQty(prod, 1)}
                          className="btn btn-primary btn-sm"
                          style={{ width: '100%' }}
                        >
                          <Plus size={14} /> {unavailable ? 'Unavailable' : 'Add Item'}
                        </button>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => adjustQty(prod, -1)}>
                            <Minus size={14} />
                          </button>
                          <strong>{qty}</strong>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => adjustQty(prod, 1)}>
                            <Plus size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Right column: New order cart + Active table orders */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <section className="card" style={{ padding: '1rem' }}>
              <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShoppingBag size={17} /> New Table Order ({cartItems.length})
              </h2>

              {cartItems.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--color-muted)' }}>
                  Select food items from the menu to compose an order for Table 0{tableNumber}.
                </p>
              ) : (
                <form onSubmit={handleSubmitOrder} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {cartItems.map((it) => (
                      <div key={it._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem' }}>
                        <span>
                          {it.productName} × {it.quantity}
                        </span>
                        <strong>{formatCurrency(it.lineTotal)}</strong>
                      </div>
                    ))}
                  </div>

                  <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.6rem', display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: 'var(--color-navy)' }}>
                    <span>Order Total</span>
                    <span>{formatCurrency(cartTotal)}</span>
                  </div>

                  <input
                    type="text"
                    className="input-field"
                    placeholder="Guest Name (optional)"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                  <input
                    type="text"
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
                        className={`btn btn-sm ${paymentMethod === m ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ flex: 1 }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    <Send size={15} /> {submitting ? 'Sending Order...' : 'Send Order'}
                  </button>
                </form>
              )}
            </section>

            <section className="card" style={{ padding: '1rem' }}>
              <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ChefHat size={17} /> Active Table Orders ({activeOrders.length})
              </h2>

              {activeOrders.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--color-muted)' }}>
                  No active orders on this table yet.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {activeOrders.map((ord) => (
                    <div
                      key={ord._id}
                      style={{
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '0.75rem',
                        background: 'var(--color-bg)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong style={{ color: 'var(--color-navy)' }}>{ord.orderCode}</strong>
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

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', color: 'var(--color-muted)' }}>
                        <span>
                          {ord.paymentMethod} • {ord.paymentStatus} • {formatOrderTime(ord.createdAt)}
                        </span>
                        <strong style={{ color: 'var(--color-navy)' }}>{formatCurrency(ord.totalAmount)}</strong>
                      </div>

                      {ord.orderStatus === ORDER_STATUS.READY ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ width: '100%', marginTop: 8 }}
                          disabled={servingId === ord._id}
                          onClick={() => handleMarkServed(ord)}
                        >
                          <CheckCircle2 size={14} />{' '}
                          {servingId === ord._id ? 'Updating...' : 'Mark Served'}
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {recentOrders.length > 0 ? (
              <section className="card" style={{ padding: '1rem' }}>
                <h3 style={{ margin: '0 0 0.6rem', fontSize: '0.96rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <UtensilsCrossed size={15} /> Recent Table History
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                  {recentOrders.slice(0, 5).map((ord) => (
                    <div key={ord._id} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-muted)' }}>
                      <span>
                        {ord.orderCode} ({ord.orderStatus})
                      </span>
                      <span>{formatCurrency(ord.totalAmount)}</span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
