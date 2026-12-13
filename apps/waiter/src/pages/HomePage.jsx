import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Plus, QrCode, UtensilsCrossed } from 'lucide-react';
import { ORDER_STATUS, ORDER_STATUS_LABELS } from '../../../../shared/constants/orderStatus.js';
import { formatOrderTime, formatTableLabel } from '../../../../shared/utils/formatters.js';
import WaiterShell from '../components/WaiterShell';
import { useWaiter } from '../context/WaiterContext';

function formatLiveHMS(startIso, nowMs) {
  const startMs = Date.parse(startIso || 0);
  if (!Number.isFinite(startMs) || startMs <= 0) return '00:00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function HomePage() {
  const {
    activeTablesWithOrders,
    completedOrdersCount,
    markOrderServed,
  } = useWaiter();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [servingId, setServingId] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleQuickServe = async (ord) => {
    if (servingId === ord._id) return;
    setServingId(ord._id);
    try {
      await markOrderServed(ord);
    } catch {
      // handled cleanly by context toast if needed
    } finally {
      setServingId('');
    }
  };

  return (
    <WaiterShell>
      {/* 1. SCAN QR — First & Primary Option */}
      <section className="card" style={{ padding: '1rem', marginBottom: '0.85rem' }}>
        <Link
          to="/scan"
          className="btn btn-primary btn-touch"
          style={{ width: '100%', minHeight: 54, fontSize: '1.02rem' }}
        >
          <QrCode size={20} /> Scan QR
        </Link>
        <div
          style={{
            marginTop: '0.5rem',
            fontSize: '0.78rem',
            color: 'var(--text-secondary)',
            textAlign: 'center',
          }}
        >
          Scan Table 01 – Table 06 QR code to unlock a table and take orders
        </div>
      </section>

      {/* 2. COMPLETED ORDERS COUNT (Live MongoDB Atlas Record Count) */}
      <section
        className="card"
        style={{
          padding: '0.9rem 1rem',
          marginBottom: '0.95rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
        aria-label="Completed Orders"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--radius-sm)',
              background: '#dcfce7',
              color: '#15803d',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              Completed Orders
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              Verified records from MongoDB Atlas
            </div>
          </div>
        </div>
        <strong
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '1.65rem',
            color: 'var(--brand-navy)',
            lineHeight: 1,
          }}
        >
          {completedOrdersCount}
        </strong>
      </section>

      {/* 3. ACTIVE TABLES & LIVE ORDER DETAILS (Strictly scanned tables with active orders only) */}
      <section aria-label="Active Tables">
        <div className="waiter-section-head" style={{ marginBottom: '0.65rem' }}>
          <h1 className="waiter-section-title" style={{ fontSize: '1.08rem' }}>
            <UtensilsCrossed size={17} /> Active Tables ({activeTablesWithOrders.length})
          </h1>
        </div>

        {activeTablesWithOrders.length === 0 ? (
          <div className="card" style={{ padding: '1.25rem', textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              No active tables with orders right now. Tap <strong>Scan QR</strong> above to take an order.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {activeTablesWithOrders.map((tbl) => (
              <article
                key={tbl.tableNumber}
                className="card"
                style={{ padding: '0.95rem 1rem', borderLeft: '4px solid var(--brand-navy)' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginBottom: '0.7rem',
                    paddingBottom: '0.55rem',
                    borderBottom: '1px solid var(--border-default)',
                  }}
                >
                  <strong
                    style={{
                      fontFamily: 'var(--font-heading)',
                      fontSize: '1.08rem',
                      color: 'var(--brand-navy)',
                    }}
                  >
                    {formatTableLabel(tbl.tableNumber)}
                  </strong>
                  <Link
                    to={`/table/${tbl.tableNumber}`}
                    className="btn btn-secondary btn-sm"
                    style={{ minHeight: 36 }}
                  >
                    <Plus size={14} /> Add Order
                  </Link>
                </div>

                {/* Each table's orders displayed separately */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {tbl.activeOrders.map((ord) => {
                    const startIso = ord.kitchenSentAt || ord.acceptedAt || ord.createdAt;
                    const timerStr = formatLiveHMS(startIso, nowMs);

                    return (
                      <div
                        key={ord._id}
                        style={{
                          padding: '0.7rem 0.78rem',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-primary)',
                          border: '1px solid var(--border-default)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.45rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <strong style={{ color: 'var(--brand-navy)', fontSize: '0.9rem' }}>
                            {ord.orderCode}
                          </strong>
                          <span className="status-pill status-pill--assigned">
                            {ORDER_STATUS_LABELS[ord.orderStatus] || ord.orderStatus}
                          </span>
                        </div>

                        {/* Product Name & Quantity */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {(ord.items || []).map((item, idx) => (
                            <div
                              key={`${ord._id}-it-${idx}`}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '0.88rem',
                                fontWeight: 600,
                                color: 'var(--brand-navy)',
                              }}
                            >
                              <span>{item.productName}</span>
                              <span>× {item.quantity}</span>
                            </div>
                          ))}
                        </div>

                        {/* Order Time & Server-Timestamp Live Timer */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            paddingTop: '0.35rem',
                            borderTop: '1px dashed var(--border-default)',
                            fontSize: '0.78rem',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <span>Order Time: {formatOrderTime(ord.createdAt)}</span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                              fontWeight: 800,
                              fontSize: '0.86rem',
                              padding: '0.16rem 0.45rem',
                              borderRadius: 6,
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                            }}
                            aria-label={`Live timer for ${ord.orderCode}`}
                          >
                            <Clock size={12} /> {timerStr}
                          </span>
                        </div>

                        {ord.orderStatus === ORDER_STATUS.READY ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-touch"
                            style={{ width: '100%', marginTop: 4 }}
                            disabled={servingId === ord._id}
                            onClick={() => handleQuickServe(ord)}
                          >
                            <CheckCircle2 size={15} />
                            {servingId === ord._id ? 'Updating...' : 'Mark Served'}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </WaiterShell>
  );
}
