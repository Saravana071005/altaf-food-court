import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, QrCode } from 'lucide-react';
import QrScannerPanel from '../components/QrScannerPanel';
import WaiterShell from '../components/WaiterShell';
import { useWaiter } from '../context/WaiterContext';

export default function ScannerPage() {
  const { scanQrToken, showToast } = useWaiter();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [urlScanError, setUrlScanError] = useState('');
  const urlTokenProcessedRef = useRef('');

  const processUrlToken = useCallback(
    async (rawToken) => {
      try {
        setUrlScanError('');
        const res = await scanQrToken(rawToken);
        showToast(`Table 0${res.tableNumber} unlocked.`, 'success');
        navigate(`/table/${res.tableNumber}`, { replace: true });
      } catch (err) {
        setUrlScanError(err.message || 'QR code validation failed.');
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

  return (
    <WaiterShell>
      <section className="card" style={{ padding: '0.9rem 1rem', marginBottom: '0.85rem' }}>
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-heading)',
            fontSize: '1.12rem',
            color: 'var(--brand-navy)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <QrCode size={18} /> Scan Table QR
        </h1>
        <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          Scan physical QR codes for Table 01 – Table 06 to unlock ordering.
        </p>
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

      <QrScannerPanel
        autoStart={false}
        onClose={() => navigate('/home')}
      />
    </WaiterShell>
  );
}
