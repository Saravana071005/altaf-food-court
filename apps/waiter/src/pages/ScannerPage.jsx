import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  LayoutGrid,
  Lock,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { TABLE_ENGAGEMENT_LABELS } from '../../../../shared/constants/tables.js';
import { formatCurrency, formatOrderTime, formatTableLabel } from '../../../../shared/utils/formatters.js';
import QrScannerPanel from '../components/QrScannerPanel';
import WaiterShell from '../components/WaiterShell';
import { useWaiter } from '../context/WaiterContext';

export default function ScannerPage() {
  const { user, tables, tablesLoading, refreshTables, scanQrToken, showToast } = useWaiter();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const isScanRoute = location.pathname === '/scan';
  const [showScanner, setShowScanner] = useState(isScanRoute);
  const [tableFilter, setTableFilter] = useState('ALL');
  const [urlScanError, setUrlScanError] = useState('');

  const urlTokenProcessedRef = useRef('');

  useEffect(() => {
    if (isScanRoute) {
      setShowScanner(true);
    }
  }, [isScanRoute]);

  const processUrlToken = useCallback(
    async (rawToken) => {
      try {
        setUrlScanError('');
        const res = await scanQrToken(rawToken);
        showToast(`Table 0${res.tableNumber} unlocked.`, 'success');
        navigate(`/table/${res.tableNumber}`, { replace: true });
      } catch (err) {
        setUrlScanError(err.message || 'QR code validation failed.');
        setShowScanner(true);
      }
    },
    [scanQrToken, showToast, navigate]
  );

  // If authenticated waiter opens a scanned QR URL directly (?t=...)
  useEffect(() => {
    const urlToken = searchParams.get('t') || searchParams.get('token');
    if (urlToken && urlTokenProcessedRef.current !== urlToken) {
      urlTokenProcessedRef.current = urlToken;
      setSearchParams({}, { replace: true });
      processUrlToken(urlToken);
    }
  }, [searchParams, setSearchParams, processUrlToken]);

  const filteredTables = useMemo(() => {
    return tables.filter((tbl) => {
      const st = tbl.engagementStatus || tbl.occupancyStatus;
      if (tableFilter === 'MINE') return user?.role === 'ADMIN' || tbl.isAssignedToMe;
      if (tableFilter === 'AVAILABLE') return st === 'AVAILABLE';
      if (tableFilter === 'OCCUPIED') return st !== 'AVAILABLE';
      return true;
    });
  }, [tables, tableFilter, user]);

  const badgeStyle = (tbl) => {
    const st = tbl.engagementStatus || tbl.occupancyStatus;
    if (st === 'AVAILABLE') return 'status-pill status-pill--available';
    if (st === 'WAITER_ASSIGNED') return 'status-pill status-pill--assigned';
    if (st === 'PREPARING') return 'status-pill status-pill--preparing';
    if (st === 'SERVED') return 'status-pill status-pill--served';
    return 'status-pill status-pill--active';
  };

  const myCount = tables.filter((t) => user?.role === 'ADMIN' || t.isAssignedToMe).length;

  return (
    <WaiterShell>
      {/* Prominent Scan QR Header Bar */}
      <section
        className="card"
        style={{
          padding: '0.95rem 1rem',
          marginBottom: '0.9rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--font-heading)',
              fontSize: '1.15rem',
              color: 'var(--brand-navy)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <LayoutGrid size={18} /> Tables &amp; QR Access
          </h1>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Scan a physical table QR to unlock ordering &amp; sync with Admin Live Monitoring.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', width: '100%' }}>
          <button
            type="button"
            className={`btn btn-touch ${showScanner ? 'btn-secondary' : 'btn-primary'}`}
            style={{ flex: '1 1 170px' }}
            onClick={() => setShowScanner((s) => !s)}
          >
            <QrCode size={17} /> {showScanner ? 'Hide QR Scanner' : 'Scan Table QR'}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-touch"
            onClick={refreshTables}
            disabled={tablesLoading}
          >
            <RefreshCw size={15} /> {tablesLoading ? 'Syncing' : 'Refresh'}
          </button>
        </div>
      </section>

      {urlScanError ? (
        <div
          role="alert"
          style={{
            marginBottom: '0.9rem',
            padding: '0.75rem 0.9rem',
            borderRadius: 'var(--radius-sm)',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '0.85rem',
            display: 'flex',
            gap: '0.5rem',
          }}
        >
          <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{urlScanError}</span>
        </div>
      ) : null}

      {showScanner ? (
        <section style={{ marginBottom: '1rem' }}>
          <QrScannerPanel autoStart={false} onClose={() => setShowScanner(false)} />
        </section>
      ) : null}

      {/* Mobile Scrollable Status Filter Chips */}
      <div className="waiter-scroll-chips" style={{ marginBottom: '0.8rem' }}>
        {[
          { key: 'ALL', label: `All (${tables.length})` },
          { key: 'MINE', label: `My Tables (${myCount})` },
          {
            key: 'AVAILABLE',
            label: `Available (${
              tables.filter((t) => (t.engagementStatus || t.occupancyStatus) === 'AVAILABLE').length
            })`,
          },
          {
            key: 'OCCUPIED',
            label: `Occupied / Active (${
              tables.filter((t) => (t.engagementStatus || t.occupancyStatus) !== 'AVAILABLE').length
            })`,
          },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setTableFilter(chip.key)}
            className={`btn btn-sm ${tableFilter === chip.key ? 'btn-primary' : 'btn-secondary'}`}
            style={{ whiteSpace: 'nowrap', minHeight: 38 }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Table Cards Grid */}
      <section className="table-grid" aria-label="Restaurant Tables">
        {filteredTables.map((tbl) => {
          const canOpen = user?.role === 'ADMIN' || tbl.isAssignedToMe;
          return (
            <article
              key={tbl.tableNumber}
              className={`waiter-table-card ${canOpen ? 'waiter-table-card--mine' : ''}`}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                  <strong style={{ fontSize: '1.08rem', color: 'var(--brand-navy)' }}>
                    {formatTableLabel(tbl.tableNumber)}
                  </strong>
                  <span className={badgeStyle(tbl)}>
                    {TABLE_ENGAGEMENT_LABELS[tbl.engagementStatus] || tbl.engagementStatus}
                  </span>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div>
                    Waiter:{' '}
                    {tbl.assignedWaiter ? (
                      <strong style={{ color: 'var(--brand-navy)' }}>
                        {tbl.assignedWaiter.name} ({tbl.assignedWaiter.waiterId})
                      </strong>
                    ) : (
                      'Unassigned'
                    )}
                  </div>
                  <div>
                    Orders: <strong style={{ color: 'var(--brand-navy)' }}>{tbl.orderCount || 0}</strong>
                    {tbl.totalActiveAmount ? ` • ${formatCurrency(tbl.totalActiveAmount)}` : ''}
                  </div>
                  {tbl.waiterScannedAt ? (
                    <div>Scanned: {formatOrderTime(tbl.waiterScannedAt)}</div>
                  ) : null}
                </div>
              </div>

              {canOpen ? (
                <Link
                  to={`/table/${tbl.tableNumber}`}
                  className="btn btn-primary btn-touch"
                  style={{ width: '100%' }}
                >
                  <CheckCircle2 size={15} /> Open Service <ArrowRight size={15} />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="btn btn-secondary btn-touch"
                  style={{ width: '100%', fontSize: '0.8rem' }}
                >
                  <Lock size={14} />
                  {tbl.assignedWaiter
                    ? `Locked (${tbl.assignedWaiter.waiterId})`
                    : 'Scan QR to Unlock'}
                </button>
              )}
            </article>
          );
        })}
      </section>
    </WaiterShell>
  );
}
