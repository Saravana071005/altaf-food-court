import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  LayoutGrid,
  QrCode,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react';
import { ORDER_STATUS, ORDER_STATUS_LABELS } from '../../../../shared/constants/orderStatus.js';
import { TABLE_ENGAGEMENT_LABELS } from '../../../../shared/constants/tables.js';
import { formatCurrency, formatOrderTime, formatTableLabel } from '../../../../shared/utils/formatters.js';
import WaiterShell from '../components/WaiterShell';
import { useWaiter } from '../context/WaiterContext';

export default function HomePage() {
  const {
    user,
    tables,
    tablesLoading,
    assignedTables,
    activeOrders,
    pendingOrders,
    kitchenOrders,
    readyOrders,
    servedOrders,
    availableTablesCount,
    refreshTables,
    markOrderServed,
  } = useWaiter();
  const [servingId, setServingId] = useState('');

  const handleQuickServe = async (ord) => {
    setServingId(ord._id);
    try {
      await markOrderServed(ord);
    } catch {
      // handled silently or retryable
    } finally {
      setServingId('');
    }
  };

  return (
    <WaiterShell>
      {/* Waiter Identity & Primary QR Scan CTA */}
      <section className="waiter-hero-card">
        <div>
          <div style={{ fontSize: '0.76rem', color: 'var(--brand-silver)', fontWeight: 600 }}>
            FLOOR SERVICE DASHBOARD
          </div>
          <h1
            style={{
              margin: '0.2rem 0 0.25rem',
              fontFamily: 'var(--font-heading)',
              fontSize: '1.25rem',
              color: '#ffffff',
            }}
          >
            Hello, {user?.name || 'Waiter'}
          </h1>
          <div style={{ fontSize: '0.82rem', color: 'var(--brand-silver)' }}>
            Waiter ID: <strong style={{ color: '#ffffff' }}>{user?.adminId}</strong> •{' '}
            {availableTablesCount} of {tables.length} tables available
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <Link
            to="/scan"
            className="btn btn-secondary btn-touch"
            style={{ flex: '1 1 160px', justifyContent: 'center' }}
          >
            <QrCode size={17} /> Scan Table QR
          </Link>
          <button
            type="button"
            className="btn btn-touch"
            onClick={refreshTables}
            disabled={tablesLoading}
            style={{
              background: 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              borderColor: 'rgba(255,255,255,0.28)',
            }}
          >
            <RefreshCw size={15} /> {tablesLoading ? 'Syncing' : 'Sync'}
          </button>
        </div>
      </section>

      {/* Mobile 2x2 KPI Summary Cards */}
      <section className="waiter-kpi-grid" aria-label="Waiter Floor Metrics">
        <Link to="/tables" className="waiter-kpi-card">
          <div className="waiter-kpi-card__top">
            <span>Assigned Tables</span>
            <LayoutGrid size={15} />
          </div>
          <div className="waiter-kpi-card__val">{assignedTables.length}</div>
          <div className="waiter-kpi-card__sub">of {tables.length} floor tables</div>
        </Link>

        <Link to="/orders" className="waiter-kpi-card">
          <div className="waiter-kpi-card__top">
            <span>Pending Orders</span>
            <Clock size={15} />
          </div>
          <div className="waiter-kpi-card__val">{pendingOrders.length}</div>
          <div className="waiter-kpi-card__sub">awaiting confirmation</div>
        </Link>

        <Link to="/orders" className="waiter-kpi-card">
          <div className="waiter-kpi-card__top">
            <span>Sent to Kitchen</span>
            <ChefHat size={15} />
          </div>
          <div className="waiter-kpi-card__val">{kitchenOrders.length}</div>
          <div className="waiter-kpi-card__sub">{readyOrders.length} ready to serve</div>
        </Link>

        <Link to="/orders" className="waiter-kpi-card">
          <div className="waiter-kpi-card__top">
            <span>Served Orders</span>
            <CheckCircle2 size={15} />
          </div>
          <div className="waiter-kpi-card__val">{servedOrders.length}</div>
          <div className="waiter-kpi-card__sub">{activeOrders.length} active total</div>
        </Link>
      </section>

      {/* Ready To Serve Quick Action Strip */}
      {readyOrders.length > 0 ? (
        <section style={{ marginBottom: '1rem' }}>
          <div className="waiter-section-head">
            <h2 className="waiter-section-title" style={{ color: '#166534' }}>
              <BellRing size={17} /> Ready for Table Service ({readyOrders.length})
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {readyOrders.map((ord) => (
              <div
                key={ord._id}
                className="waiter-order-card"
                style={{ borderColor: '#86efac', background: '#f0fdf4' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ color: 'var(--brand-navy)' }}>
                    {formatTableLabel(ord.tableNumber)} • {ord.orderCode}
                  </strong>
                  <span className="status-pill status-pill--ready">
                    {ORDER_STATUS_LABELS[ORDER_STATUS.READY]}
                  </span>
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                  {(ord.items || []).map((it) => `${it.productName} × ${it.quantity}`).join(', ')}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-touch"
                  style={{ width: '100%' }}
                  disabled={servingId === ord._id}
                  onClick={() => handleQuickServe(ord)}
                >
                  <CheckCircle2 size={16} />
                  {servingId === ord._id ? 'Updating...' : 'Mark Order Served'}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* My Assigned Tables */}
      <section style={{ marginBottom: '1rem' }}>
        <div className="waiter-section-head">
          <h2 className="waiter-section-title">
            <UtensilsCrossed size={17} /> My Assigned Tables ({assignedTables.length})
          </h2>
          <Link to="/tables" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--brand-navy)' }}>
            All Tables →
          </Link>
        </div>

        {assignedTables.length === 0 ? (
          <div className="card" style={{ padding: '1.15rem', textAlign: 'center' }}>
            <p style={{ margin: '0 0 0.85rem', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              No tables are assigned to you yet. Scan a physical table QR code to start taking orders.
            </p>
            <Link to="/scan" className="btn btn-primary btn-touch">
              <QrCode size={16} /> Scan Table QR
            </Link>
          </div>
        ) : (
          <div className="table-grid">
            {assignedTables.map((tbl) => (
              <article key={tbl.tableNumber} className="waiter-table-card waiter-table-card--mine">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.05rem', color: 'var(--brand-navy)' }}>
                    {formatTableLabel(tbl.tableNumber)}
                  </strong>
                  <span className="status-pill status-pill--assigned">
                    {TABLE_ENGAGEMENT_LABELS[tbl.engagementStatus] || tbl.engagementStatus}
                  </span>
                </div>

                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  <div>
                    Active Orders: <strong style={{ color: 'var(--brand-navy)' }}>{tbl.orderCount || 0}</strong>
                  </div>
                  <div>
                    Running Total:{' '}
                    <strong style={{ color: 'var(--brand-navy)' }}>
                      {formatCurrency(tbl.totalActiveAmount || 0)}
                    </strong>
                  </div>
                  {tbl.waiterScannedAt ? <div>Scanned: {formatOrderTime(tbl.waiterScannedAt)}</div> : null}
                </div>

                <Link
                  to={`/table/${tbl.tableNumber}`}
                  className="btn btn-primary btn-touch"
                  style={{ width: '100%' }}
                >
                  Open Service <ArrowRight size={15} />
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </WaiterShell>
  );
}
