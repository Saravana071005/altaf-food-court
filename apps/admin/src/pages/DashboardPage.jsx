import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  UtensilsCrossed,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ClipboardList,
  Clock,
  CheckCheck,
  IndianRupee,
  ChefHat,
  SlidersHorizontal,
} from 'lucide-react';
import { AVAILABILITY } from '../../../../shared/constants/availability.js';
import { normalizeOrderStatus, ORDER_STATUS } from '../../../../shared/constants/orderStatus.js';
import { formatCurrency, formatRelativeTime, formatTableLabel } from '../../../../shared/utils/formatters.js';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/StatusBadges';
import { useAdmin } from '../context/AdminContext';

export default function DashboardPage() {
  const { products, categories, orders } = useAdmin();

  const stats = useMemo(() => {
    const totalProducts = products.length;
    const availableProducts = products.filter((p) => p.availability === AVAILABILITY.AVAILABLE).length;
    const limitedProducts = products.filter((p) => p.availability === AVAILABILITY.LIMITED).length;
    const unavailableProducts = products.filter((p) => p.availability === AVAILABILITY.UNAVAILABLE).length;

    const normalizedOrders = orders.map((o) => ({
      ...o,
      orderStatus: normalizeOrderStatus(o.orderStatus, o.paymentStatus),
    }));

    const totalOrders = normalizedOrders.length;
    const pendingOrders = normalizedOrders.filter(
      (o) =>
        ![ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED, ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED].includes(
          o.orderStatus
        )
    ).length;
    const completedOrders = normalizedOrders.filter(
      (o) => o.orderStatus === ORDER_STATUS.SERVED || o.orderStatus === ORDER_STATUS.COMPLETED
    ).length;

    const nonCancelled = normalizedOrders.filter(
      (o) => o.orderStatus !== ORDER_STATUS.CANCELLED && o.orderStatus !== ORDER_STATUS.REJECTED
    );
    const paidRevenue = nonCancelled
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const pendingRevenue = nonCancelled
      .filter((o) => o.paymentStatus === 'PENDING')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

    return {
      totalProducts,
      availableProducts,
      limitedProducts,
      unavailableProducts,
      totalOrders,
      pendingOrders,
      completedOrders,
      totalRevenue: paidRevenue + pendingRevenue,
      paidRevenue,
      pendingRevenue,
    };
  }, [products, orders]);

  const categoryBreakdown = useMemo(() => {
    const rows = categories.map((cat) => {
      const items = products.filter(
        (p) => (p.categoryId?._id || p.categoryId) === cat._id
      );
      const avail = items.filter((p) => p.availability !== AVAILABILITY.UNAVAILABLE).length;
      return { name: cat.name, total: items.length, available: avail, unavailable: items.length - avail };
    });
    const max = Math.max(1, ...rows.map((r) => r.total));
    return { rows, max };
  }, [categories, products]);

  return (
    <div>
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Total Products</span>
            <span className="kpi-card__icon"><UtensilsCrossed size={17} /></span>
          </div>
          <div className="kpi-card__value">{stats.totalProducts}</div>
          <div className="kpi-card__sub">Across {categories.length} categories</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Available Products</span>
            <span className="kpi-card__icon" style={{ background: '#dcfce7', color: '#15803d' }}>
              <CheckCircle2 size={17} />
            </span>
          </div>
          <div className="kpi-card__value">{stats.availableProducts}</div>
          <div className="kpi-card__sub">Ready for dine-in ordering</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Limited Stock</span>
            <span className="kpi-card__icon" style={{ background: '#ffedd5', color: '#c2410c' }}>
              <AlertTriangle size={17} />
            </span>
          </div>
          <div className="kpi-card__value">{stats.limitedProducts}</div>
          <div className="kpi-card__sub">Highlighted orange publicly</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Unavailable Products</span>
            <span className="kpi-card__icon" style={{ background: '#fee2e2', color: '#b91c1c' }}>
              <XCircle size={17} />
            </span>
          </div>
          <div className="kpi-card__value">{stats.unavailableProducts}</div>
          <div className="kpi-card__sub">Blocked on ordering backend</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Total Orders</span>
            <span className="kpi-card__icon"><ClipboardList size={17} /></span>
          </div>
          <div className="kpi-card__value">{stats.totalOrders}</div>
          <div className="kpi-card__sub">All stored dine-in tickets</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Pending Orders</span>
            <span className="kpi-card__icon" style={{ background: '#ffedd5', color: '#c2410c' }}>
              <Clock size={17} />
            </span>
          </div>
          <div className="kpi-card__value">{stats.pendingOrders}</div>
          <div className="kpi-card__sub">Active in kitchen queue</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Completed Orders</span>
            <span className="kpi-card__icon" style={{ background: '#dcfce7', color: '#15803d' }}>
              <CheckCheck size={17} />
            </span>
          </div>
          <div className="kpi-card__value">{stats.completedOrders}</div>
          <div className="kpi-card__sub">Served at dining tables</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">Revenue Summary</span>
            <span className="kpi-card__icon" style={{ background: 'var(--brand-navy-tint)', color: 'var(--brand-navy)' }}>
              <IndianRupee size={17} />
            </span>
          </div>
          <div className="kpi-card__value">{formatCurrency(stats.totalRevenue)}</div>
          <div className="kpi-card__sub">
            Paid: {formatCurrency(stats.paidRevenue)} • Due: {formatCurrency(stats.pendingRevenue)}
          </div>
        </div>
      </div>

      <div className="dashboard-charts-grid">
        <section className="card chart-panel">
          <h2>Master Menu Stock by Category</h2>
          <p className="chart-panel__sub">Synced in real time from MongoDB Atlas</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {categoryBreakdown.rows.map((row) => {
              const availPct = Math.round((row.available / categoryBreakdown.max) * 100);
              const unavailPct = Math.round((row.unavailable / categoryBreakdown.max) * 100);
              return (
                <div key={row.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600, marginBottom: 4 }}>
                    <span>{row.name}</span>
                    <span style={{ color: 'var(--color-muted)' }}>{row.available} avail / {row.total} total</span>
                  </div>
                  <div style={{ height: 10, borderRadius: 99, background: 'var(--color-ivory)', overflow: 'hidden', display: 'flex', border: '1px solid var(--color-border)' }}>
                    <div style={{ width: `${availPct}%`, background: 'var(--brand-navy)' }} />
                    <div style={{ width: `${unavailPct}%`, background: '#fca5a5' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card chart-panel">
          <h2>Quick Master Control Actions</h2>
          <p className="chart-panel__sub">Single source of truth for both customer sites</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <Link to="/menu" className="btn btn-primary">
              <SlidersHorizontal size={16} />
              Open Menu Management (Master Control)
            </Link>
            <Link to="/kitchen" className="btn btn-secondary">
              <ChefHat size={16} />
              Open Chef Kitchen Dashboard
            </Link>
            <Link to="/food-availability" className="btn btn-outline">
              Quick Food Availability Switcher
            </Link>
            <Link to="/images" className="btn btn-outline">
              Manage Cloudinary Food Images
            </Link>
          </div>
        </section>
      </div>

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem', color: 'var(--color-burgundy-dark)' }}>
            Recent Orders
          </h2>
          <Link to="/orders" className="btn btn-outline btn-sm">All Live Orders</Link>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Order Code</th>
                <th>Table</th>
                <th>Items</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {orders.slice(0, 6).map((ord) => (
                <tr key={ord._id}>
                  <td><strong>{ord.orderCode}</strong></td>
                  <td>{formatTableLabel(ord.tableNumber, ord.orderType)}</td>
                  <td>{ord.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}</td>
                  <td><strong>{formatCurrency(ord.totalAmount)}</strong></td>
                  <td>
                    <span style={{ marginRight: 6, fontSize: '0.78rem', fontWeight: 700 }}>{ord.paymentMethod}</span>
                    <PaymentStatusBadge status={ord.paymentStatus} />
                  </td>
                  <td><OrderStatusBadge status={ord.orderStatus} paymentStatus={ord.paymentStatus} /></td>
                  <td style={{ color: 'var(--color-muted)', fontSize: '0.8rem' }}>{formatRelativeTime(ord.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
