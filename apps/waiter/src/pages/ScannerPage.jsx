import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  QrCode,
  AlertCircle,
  ArrowRight,
  Lock,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { TABLE_ENGAGEMENT_LABELS } from '../../../../shared/constants/tables.js';
import { formatOrderTime, formatTableLabel } from '../../../../shared/utils/formatters.js';
import WaiterHeader from '../components/WaiterHeader';
import { useWaiter } from '../context/WaiterContext';

const SCANNER_ELEMENT_ID = 'altaf-waiter-qr-reader';

export default function ScannerPage() {
  const { user, tables, tablesLoading, refreshTables, scanQrToken, showToast } = useWaiter();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [manualInput, setManualInput] = useState('');
  const [validating, setValidating] = useState(false);
  const [scanError, setScanError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const qrInstanceRef = useRef(null);
  const scanLockRef = useRef(false);
  const urlTokenProcessedRef = useRef('');

  const stopCamera = useCallback(async () => {
    const inst = qrInstanceRef.current;
    qrInstanceRef.current = null;
    if (inst) {
      try {
        await inst.stop();
      } catch {
        // ignore stop error
      }
      try {
        inst.clear();
      } catch {
        // ignore clear error
      }
    }
    setCameraActive(false);
  }, []);

  const handleValidateScannedValue = useCallback(
    async (rawValue) => {
      const cleaned = String(rawValue || '').trim();
      if (!cleaned || scanLockRef.current) return;
      scanLockRef.current = true;
      setValidating(true);
      setScanError('');

      try {
        const res = await scanQrToken(cleaned);
        await stopCamera();
        showToast(`Table 0${res.tableNumber} unlocked.`, 'success');
        navigate(`/table/${res.tableNumber}`, { replace: true });
      } catch (err) {
        setScanError(err.message || 'QR code validation failed.');
      } finally {
        setValidating(false);
        scanLockRef.current = false;
      }
    },
    [scanQrToken, stopCamera, showToast, navigate]
  );

  // If authenticated waiter opens a scanned QR URL directly (?t=...)
  useEffect(() => {
    const urlToken = searchParams.get('t') || searchParams.get('token');
    if (urlToken && urlTokenProcessedRef.current !== urlToken) {
      urlTokenProcessedRef.current = urlToken;
      setSearchParams({}, { replace: true });
      handleValidateScannedValue(urlToken);
    }
  }, [searchParams, setSearchParams, handleValidateScannedValue]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError('');
    setScanError('');
    if (cameraActive) return;

    try {
      const html5Qr = new Html5Qrcode(SCANNER_ELEMENT_ID);
      qrInstanceRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          handleValidateScannedValue(decodedText);
        },
        () => {}
      );
      setCameraActive(true);
    } catch (err) {
      qrInstanceRef.current = null;
      setCameraActive(false);
      setCameraError(
        err?.message ||
          'Camera unavailable or permission denied. Use the QR token/URL input below instead.'
      );
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim()) {
      setScanError('Paste or scan a valid table QR URL or token.');
      return;
    }
    handleValidateScannedValue(manualInput.trim());
  };

  const myTables = tables.filter((t) => t.isAssignedToMe);
  const badgeStyle = (tbl) => {
    const st = tbl.engagementStatus || tbl.occupancyStatus;
    if (st === 'AVAILABLE') return 'status-pill status-pill--available';
    if (st === 'WAITER_ASSIGNED') return 'status-pill status-pill--assigned';
    if (st === 'PREPARING') return 'status-pill status-pill--preparing';
    if (st === 'SERVED') return 'status-pill status-pill--served';
    return 'status-pill status-pill--active';
  };

  return (
    <div className="waiter-shell">
      <WaiterHeader />

      <main className="waiter-main">
        <div
          className="card"
          style={{
            padding: '1.25rem',
            marginBottom: '1.25rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '1.25rem',
            alignItems: 'center',
          }}
        >
          <div>
            <div className="scanner-frame-box">
              <div
                id={SCANNER_ELEMENT_ID}
                style={{ width: '100%', display: cameraActive ? 'block' : 'none' }}
              />
              {!cameraActive ? (
                <div style={{ color: '#C7D2E2', padding: '1.5rem', textAlign: 'center' }}>
                  <QrCode size={44} style={{ marginBottom: '0.5rem', opacity: 0.9 }} />
                  <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                    Physical Table QR Camera Scanner
                  </div>
                  <div style={{ fontSize: '0.78rem', opacity: 0.8, marginTop: 4 }}>
                    Tap Start Camera to scan Table 01–06 QR code
                  </div>
                </div>
              ) : null}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem', marginTop: '0.75rem' }}>
              {!cameraActive ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={startCamera}>
                  <Camera size={15} /> Start Camera Scanner
                </button>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={stopCamera}>
                  <CameraOff size={15} /> Stop Camera
                </button>
              )}
            </div>

            {cameraError ? (
              <p style={{ color: '#991b1b', fontSize: '0.82rem', textAlign: 'center', marginTop: 8 }}>
                {cameraError}
              </p>
            ) : null}
          </div>

          <div>
            <h1
              style={{
                margin: '0 0 0.35rem',
                fontFamily: 'var(--font-display)',
                fontSize: '1.35rem',
                color: 'var(--color-navy)',
              }}
            >
              Scan Table QR to Open Service
            </h1>
            <p style={{ margin: '0 0 1rem', color: 'var(--color-muted)', fontSize: '0.9rem' }}>
              Scanning a table assigns you (`{user?.adminId}`) in MongoDB Atlas, locks the table to
              your session, and updates Admin Live Table Monitoring instantly.
            </p>

            {scanError ? (
              <div
                role="alert"
                style={{
                  marginBottom: '0.9rem',
                  padding: '0.75rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '0.86rem',
                  display: 'flex',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{scanError}</span>
              </div>
            ) : null}

            <form onSubmit={handleManualSubmit} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="input-field"
                style={{ flex: 1, minWidth: 210 }}
                placeholder="Paste scanned QR URL or opaque token..."
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={validating}>
                {validating ? 'Validating...' : 'Validate QR'}
              </button>
            </form>
          </div>
        </div>

        <section style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-navy)' }}>
              My Active Tables ({myTables.length})
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={refreshTables}
              disabled={tablesLoading}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          <div className="table-grid">
            {tables.map((tbl) => {
              const canOpen = user?.role === 'ADMIN' || tbl.isAssignedToMe;
              return (
                <article key={tbl.tableNumber} className="card" style={{ padding: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <strong style={{ fontSize: '1.12rem', color: 'var(--color-navy)' }}>
                      {formatTableLabel(tbl.tableNumber)}
                    </strong>
                    <span className={badgeStyle(tbl)}>
                      {TABLE_ENGAGEMENT_LABELS[tbl.engagementStatus] || tbl.engagementStatus}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.84rem', color: 'var(--color-muted)', marginBottom: '0.75rem' }}>
                    <div>
                      Waiter:{' '}
                      {tbl.assignedWaiter ? (
                        <strong style={{ color: 'var(--color-navy)' }}>
                          {tbl.assignedWaiter.name} ({tbl.assignedWaiter.waiterId})
                        </strong>
                      ) : (
                        'Unassigned'
                      )}
                    </div>
                    {tbl.waiterScannedAt ? (
                      <div>Scanned: {formatOrderTime(tbl.waiterScannedAt)}</div>
                    ) : null}
                    <div>Active Orders: {tbl.orderCount || 0}</div>
                  </div>

                  {canOpen ? (
                    <Link to={`/table/${tbl.tableNumber}`} className="btn btn-primary btn-sm" style={{ width: '100%' }}>
                      <CheckCircle2 size={14} /> Open Table Service <ArrowRight size={14} />
                    </Link>
                  ) : (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        width: '100%',
                        padding: '0.48rem',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--color-bg)',
                        color: 'var(--color-muted)',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                      }}
                    >
                      <Lock size={13} />
                      {tbl.assignedWaiter
                        ? `Locked to ${tbl.assignedWaiter.waiterId}`
                        : 'Scan Table QR to Unlock'}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
