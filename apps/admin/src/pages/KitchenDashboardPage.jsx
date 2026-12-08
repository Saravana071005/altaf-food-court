import React, { useMemo, useState } from 'react';
import { CheckCheck, ChefHat, Clock, Flame, CheckCircle2 } from 'lucide-react';
import {
  CHEF_VISIBLE_STATUSES,
  normalizeOrderStatus,
  ORDER_STATUS,
} from '../../../../shared/constants/orderStatus.js';
import {
  formatOrderTime,
  formatRelativeTime,
  formatTableNoBadge,
} from '../../../../shared/utils/formatters.js';
import EmptyState from '../components/EmptyState';
import { OrderStatusBadge } from '../components/StatusBadges';
import { useAdmin } from '../context/AdminContext';

export default function KitchenDashboardPage() {
  const {
    orders,
    isAdmin,
    updateKitchenOrderStatus,
    updateOrderStatus,
    showToast,
  } = useAdmin();
  const [queueView, setQueueView] = useState('all');
  const [busyOrderId, setBusyOrderId] = useState('');

  // Chef sees ONLY Admin-accepted orders in ACCEPTED, PREPARING, or READY
  const kitchenOrders = useMemo(
    () =>
      orders
        .map((order) => ({
          ...order,
          orderType: order.orderType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING',
          orderStatus: normalizeOrderStatus(order.orderStatus, order.paymentStatus),
        }))
        .filter((o) => CHEF_VISIBLE_STATUSES.includes(o.orderStatus)),
    [orders]
  );

  const acceptedCount = kitchenOrders.filter(
    (o) => o.orderStatus === ORDER_STATUS.ACCEPTED
  ).length;
  const preparingCount = kitchenOrders.filter(
    (o) => o.orderStatus === ORDER_STATUS.PREPARING
  ).length;
  const readyCount = kitchenOrders.filter(
    (o) => o.orderStatus === ORDER_STATUS.READY
  ).length;

  const visibleOrders = useMemo(() => {
    const filtered = kitchenOrders.filter((order) => {
      if (queueView === 'accepted') return order.orderStatus === ORDER_STATUS.ACCEPTED;
      if (queueView === 'preparing') return order.orderStatus === ORDER_STATUS.PREPARING;
      if (queueView === 'ready') return order.orderStatus === ORDER_STATUS.READY;
      return true;
    });

    const priority = {
      [ORDER_STATUS.ACCEPTED]: 0,
      [ORDER_STATUS.PREPARING]: 1,
      [ORDER_STATUS.READY]: 2,
    };

    return filtered.sort((a, b) => {
      const pDiff = (priority[a.orderStatus] ?? 9) - (priority[b.orderStatus] ?? 9);
      if (pDiff !== 0) return pDiff;
      return new Date(a.acceptedAt || a.createdAt) - new Date(b.acceptedAt || b.createdAt);
    });
  }, [kitchenOrders, queueView]);

  const handleKitchenTransition = async (orderId, nextStatus) => {
    if (busyOrderId === orderId) return;
    setBusyOrderId(orderId);
    try {
      await updateKitchenOrderStatus(orderId, nextStatus);
    } catch (err) {
      showToast(err.message || 'Unable to update kitchen order status.', 'error');
    } finally {
      setBusyOrderId('');
    }
  };

  const handleAdminComplete = async (orderId) => {
    if (!isAdmin || busyOrderId === orderId) return;
    setBusyOrderId(orderId);
    try {
      await updateOrderStatus(orderId, ORDER_STATUS.SERVED);
    } catch (err) {
      showToast(err.message || 'Unable to mark order completed.', 'error');
    } finally {
      setBusyOrderId('');
    }
  };

  return (
    <div>
      <div
        className="card"
        style={{
          padding: '1rem 1.2rem',
          marginBottom: '1.2rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
        }}
      >
        <div className="availability-pills">
          <button
            type="button"
            className={`filter-pill ${queueView === 'all' ? 'filter-pill--active' : ''}`}
            onClick={() => setQueueView('all')}
          >
            All Accepted Queue ({kitchenOrders.length})
          </button>
          <button
            type="button"
            className={`filter-pill ${queueView === 'accepted' ? 'filter-pill--active' : ''}`}
            onClick={() => setQueueView('accepted')}
          >
            Accepted ({acceptedCount})
          </button>
          <button
            type="button"
            className={`filter-pill ${queueView === 'preparing' ? 'filter-pill--active' : ''}`}
            onClick={() => setQueueView('preparing')}
          >
            Preparing ({preparingCount})
          </button>
          <button
            type="button"
            className={`filter-pill ${queueView === 'ready' ? 'filter-pill--active' : ''}`}
            onClick={() => setQueueView('ready')}
          >
            Ready ({readyCount})
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="badge badge-silver">{acceptedCount} ACCEPTED</span>
          <span className="badge badge-limited">{preparingCount} PREPARING</span>
          <span className="badge badge-available">{readyCount} READY</span>
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <EmptyState
          icon={ChefHat}
          title="No Active Kitchen Orders"
          description="Only orders accepted by Admin (ACCEPTED, PREPARING, READY) appear here automatically."
        />
      ) : (
        <div className="kitchen-grid">
          {visibleOrders.map((order) => {
            const isAccepted = order.orderStatus === ORDER_STATUS.ACCEPTED;
            const isPreparing = order.orderStatus === ORDER_STATUS.PREPARING;
            const isReady = order.orderStatus === ORDER_STATUS.READY;
            const isBusy = busyOrderId === order._id;

            return (
              <article
                key={order._id}
                className={`card kitchen-table-card ${
                  isAccepted
                    ? 'kitchen-table-card--alert'
                    : isPreparing
                      ? 'kitchen-table-card--preparing'
                      : isReady
                        ? 'kitchen-table-card--ready'
                        : ''
                }`}
                style={{ display: 'flex', flexDirection: 'column' }}
              >
                <header className="kitchen-table-card__head">
                  <div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.09em',
                        color: 'var(--brand-silver)',
                        fontWeight: 700,
                      }}
                    >
                      ORDER {order.orderCode}
                    </div>
                    <h2 style={{ margin: 0, fontFamily: 'var(--font-heading)', fontSize: '1.38rem', color: '#FFFFFF' }}>
                      {formatTableNoBadge(order.tableNumber, order.orderType)}
                    </h2>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                    <OrderStatusBadge status={order.orderStatus} paymentStatus={order.paymentStatus} />
                    <span style={{ fontSize: '0.74rem', color: 'var(--brand-silver)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={12} /> {formatOrderTime(order.createdAt)} ({formatRelativeTime(order.createdAt)})
                    </span>
                  </div>
                </header>

                <div className="kitchen-order-block" style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <ul className="kitchen-items-list" style={{ marginTop: 0 }}>
                    {order.items.map((item, idx) => (
                      <li key={`${item.productId}-${idx}`}>
                        <span>{item.productName}</span>
                        <span style={{ color: 'var(--brand-navy)', fontWeight: 800 }}>
                          Qty {item.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {order.customerNote ? (
                    <div
                      style={{
                        padding: '0.5rem 0.7rem',
                        borderRadius: 6,
                        background: 'var(--status-limited-bg)',
                        border: '1px solid var(--status-limited-border)',
                        color: 'var(--status-limited-text)',
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        marginBottom: '0.75rem',
                      }}
                    >
                      Special Instructions: {order.customerNote}
                    </div>
                  ) : null}

                  <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {isAccepted ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ width: '100%' }}
                        disabled={isBusy}
                        onClick={() => handleKitchenTransition(order._id, ORDER_STATUS.PREPARING)}
                      >
                        <Flame size={16} /> {isBusy ? 'Updating...' : 'Start Preparing'}
                      </button>
                    ) : null}

                    {isPreparing ? (
                      <button
                        type="button"
                        className="btn btn-success"
                        style={{ width: '100%' }}
                        disabled={isBusy}
                        onClick={() => handleKitchenTransition(order._id, ORDER_STATUS.READY)}
                      >
                        <CheckCircle2 size={16} /> {isBusy ? 'Updating...' : 'Mark Ready'}
                      </button>
                    ) : null}

                    {isReady ? (
                      <>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            padding: '0.5rem 0.75rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--status-available-bg)',
                            color: 'var(--status-available-text)',
                            fontWeight: 700,
                            fontSize: '0.84rem',
                          }}
                        >
                          <CheckCheck size={16} /> READY TO SERVE
                        </div>
                        {isAdmin ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ width: '100%' }}
                            disabled={isBusy}
                            onClick={() => handleAdminComplete(order._id)}
                          >
                            Mark Completed / Served
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
