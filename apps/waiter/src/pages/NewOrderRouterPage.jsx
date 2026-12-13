import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LayoutGrid, QrCode, UtensilsCrossed } from 'lucide-react';
import { TABLE_ENGAGEMENT_LABELS } from '../../../../shared/constants/tables.js';
import { formatCurrency, formatTableLabel } from '../../../../shared/utils/formatters.js';
import WaiterShell from '../components/WaiterShell';
import { useWaiter } from '../context/WaiterContext';

export default function NewOrderRouterPage() {
  const { assignedTables, tablesLoading } = useWaiter();
  const navigate = useNavigate();

  useEffect(() => {
    if (!tablesLoading && assignedTables.length === 1) {
      navigate(`/table/${assignedTables[0].tableNumber}`, { replace: true });
    }
  }, [assignedTables, tablesLoading, navigate]);

  return (
    <WaiterShell>
      <div className="card" style={{ padding: '1rem', marginBottom: '0.9rem' }}>
        <h1 className="waiter-section-title" style={{ fontSize: '1.15rem', marginBottom: '0.25rem' }}>
          <UtensilsCrossed size={18} /> Start New Table Order
        </h1>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Select one of your QR-unlocked tables or scan a physical table QR code to add items.
        </p>
      </div>

      {assignedTables.length === 0 ? (
        <div className="card" style={{ padding: '1.35rem', textAlign: 'center' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              background: 'var(--brand-navy-tint)',
              color: 'var(--brand-navy)',
              display: 'grid',
              placeItems: 'center',
              margin: '0 auto 0.8rem',
            }}
          >
            <QrCode size={26} />
          </div>
          <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.05rem', color: 'var(--brand-navy)' }}>
            No Unlocked Tables Yet
          </h2>
          <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Scan the QR code on the dining table first so the order links to your authenticated table session.
          </p>
          <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/scan" className="btn btn-primary btn-touch">
              <QrCode size={16} /> Scan Table QR
            </Link>
            <Link to="/tables" className="btn btn-secondary btn-touch">
              <LayoutGrid size={16} /> View Floor Tables
            </Link>
          </div>
        </div>
      ) : (
        <div className="table-grid">
          {assignedTables.map((tbl) => (
            <article key={tbl.tableNumber} className="waiter-table-card waiter-table-card--mine">
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: '0.45rem' }}>
                  <strong style={{ fontSize: '1.08rem', color: 'var(--brand-navy)' }}>
                    {formatTableLabel(tbl.tableNumber)}
                  </strong>
                  <span className="status-pill status-pill--assigned">
                    {TABLE_ENGAGEMENT_LABELS[tbl.engagementStatus] || tbl.engagementStatus}
                  </span>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Active Orders: <strong style={{ color: 'var(--brand-navy)' }}>{tbl.orderCount || 0}</strong>
                  {tbl.totalActiveAmount ? ` • ${formatCurrency(tbl.totalActiveAmount)}` : ''}
                </div>
              </div>
              <Link
                to={`/table/${tbl.tableNumber}`}
                className="btn btn-primary btn-touch"
                style={{ width: '100%' }}
              >
                Take Order <ArrowRight size={15} />
              </Link>
            </article>
          ))}
        </div>
      )}
    </WaiterShell>
  );
}
