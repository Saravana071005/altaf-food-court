import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { AlertCircle, Camera, CameraOff, QrCode, RefreshCw } from 'lucide-react';
import { useWaiter } from '../context/WaiterContext';

const SCANNER_ELEMENT_ID = 'altaf-waiter-qr-reader';

export default function QrScannerPanel({ autoStart = false, onSuccessNavigate }) {
  const { user, scanQrToken, showToast } = useWaiter();
  const navigate = useNavigate();

  const [manualInput, setManualInput] = useState('');
  const [validating, setValidating] = useState(false);
  const [scanError, setScanError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const qrInstanceRef = useRef(null);
  const scanLockRef = useRef(false);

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

  const validateValue = useCallback(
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
        if (onSuccessNavigate) {
          onSuccessNavigate(res.tableNumber);
        } else {
          navigate(`/table/${res.tableNumber}`, { replace: true });
        }
      } catch (err) {
        setScanError(err.message || 'QR code validation failed.');
      } finally {
        setValidating(false);
        scanLockRef.current = false;
      }
    },
    [scanQrToken, stopCamera, showToast, navigate, onSuccessNavigate]
  );

  const startCamera = useCallback(async () => {
    setCameraError('');
    setScanError('');
    if (cameraActive || cameraStarting) return;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser. Open via HTTPS on Safari/Chrome or paste the QR link below.'
      );
      return;
    }

    setCameraStarting(true);
    try {
      const html5Qr = new Html5Qrcode(SCANNER_ELEMENT_ID);
      qrInstanceRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 }, aspectRatio: 1 },
        (decodedText) => {
          validateValue(decodedText);
        },
        () => {}
      );
      setCameraActive(true);
    } catch (err) {
      qrInstanceRef.current = null;
      setCameraActive(false);
      const rawMsg = String(err?.message || '');
      if (/permission|denied|notallowed/i.test(rawMsg)) {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser site settings and tap Retry, or paste the QR token below.'
        );
      } else {
        setCameraError(
          rawMsg || 'Camera unavailable on this device. Paste the scanned QR URL or token below.'
        );
      }
    } finally {
      setCameraStarting(false);
    }
  }, [cameraActive, cameraStarting, validateValue]);

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [autoStart, startCamera, stopCamera]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim()) {
      setScanError('Paste or scan a valid table QR URL or token.');
      return;
    }
    validateValue(manualInput.trim());
  };

  return (
    <div
      className="card"
      style={{
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
      }}
    >
      <div className="scanner-frame-box">
        <div
          id={SCANNER_ELEMENT_ID}
          style={{ width: '100%', display: cameraActive ? 'block' : 'none' }}
        />
        {!cameraActive ? (
          <div style={{ color: '#C7D2E2', padding: '1.25rem', textAlign: 'center' }}>
            <QrCode size={42} style={{ margin: '0 auto 0.5rem', opacity: 0.92 }} />
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#ffffff' }}>
              Table QR Camera Scanner
            </div>
            <div style={{ fontSize: '0.78rem', opacity: 0.85, marginTop: 4 }}>
              Point your rear camera at Table 01–06 QR (`{user?.adminId}`)
            </div>
          </div>
        ) : null}
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        {!cameraActive ? (
          <button
            type="button"
            className="btn btn-primary btn-touch"
            style={{ width: '100%', maxWidth: 340 }}
            onClick={startCamera}
            disabled={cameraStarting}
          >
            <Camera size={17} /> {cameraStarting ? 'Opening Camera...' : 'Start Camera Scanner'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary btn-touch"
            style={{ width: '100%', maxWidth: 340 }}
            onClick={stopCamera}
          >
            <CameraOff size={17} /> Stop Camera
          </button>
        )}
      </div>

      {cameraError ? (
        <div
          role="alert"
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: 'var(--radius-sm)',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '0.82rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span>{cameraError}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={startCamera}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      ) : null}

      {scanError ? (
        <div
          role="alert"
          style={{
            padding: '0.72rem 0.85rem',
            borderRadius: 'var(--radius-sm)',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '0.84rem',
            display: 'flex',
            gap: '0.45rem',
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{scanError}</span>
        </div>
      ) : null}

      <form onSubmit={handleManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <label
          htmlFor="manual-qr-input"
          style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}
        >
          Manual QR Link / Opaque Token Fallback
        </label>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <input
            id="manual-qr-input"
            type="text"
            className="input-field"
            style={{ flex: '1 1 180px' }}
            placeholder="Paste QR URL or token..."
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-touch" disabled={validating}>
            {validating ? 'Checking...' : 'Unlock Table'}
          </button>
        </div>
      </form>
    </div>
  );
}
