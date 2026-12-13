import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, QrCode, UtensilsCrossed } from 'lucide-react';
import { formatTableLabel } from '../../../../shared/utils/formatters.js';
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
        <h1 className="waiter-section-title" style={{ fontSize: '1.12rem', marginBottom: '0.25rem' }}>
          <UtensilsCrossed size={18} /> Take Table Order
        </h1>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          Select a QR-unlocked table below or scan a physical QR code for Table 01 – Table 06.
        </p>
      </div>

      {assignedTables.length === 0 ? (
        <div className="card" style={{ padding: '1.35rem', textAlign: 'center' }}>
          <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Scan the QR code at the table first to start taking an order.
          </p>
          <Link to="/scan" className="btn btn-primary btn-touch">
            <QrCode size={16} /> Scan QR
          </Link>
        </div>
      ) : (
        <div className="table-grid">
          {assignedTables.map((tbl) => (
            <article key={tbl.tableNumber} className="waiter-table-card waiter-table-card--mine">
              <strong style={{ fontSize: '1.08rem', color: 'var(--brand-navy)' }}>
                {formatTableLabel(tbl.tableNumber)}
              </strong>
              <Link
                to={`/table/${tbl.tableNumber}`}
                className="btn btn-primary btn-touch"
                style={{ width: '100%' }}
              >
                Open Table Order <ArrowRight size={15} />
              </Link>
            </article>
          ))}
        </div>
      )}
    </WaiterShell>
  );
}
