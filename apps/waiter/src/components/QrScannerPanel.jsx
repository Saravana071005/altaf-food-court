import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  QrCode,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import { useWaiter } from '../context/WaiterContext';

const SCANNER_ELEMENT_ID = 'altaf-waiter-qr-reader';

function nextAnimationFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function classifyCameraError(err) {
  const name = String(err?.name || '');
  const msg = String(err?.message || err || '');
  const lower = `${name} ${msg}`.toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    lower.includes('permission') ||
    lower.includes('denied') ||
    lower.includes('notallowed')
  ) {
    return (
      'Camera permission was denied or dismissed. Open your browser site settings (tap the lock/site icon near the address bar), set Camera to Allow, and tap Retry Camera.'
    );
  }
  if (name === 'NotReadableError' || lower.includes('notreadable') || lower.includes('could not start video')) {
    return (
      'Camera is currently busy or used by another application. Close other camera apps and tap Retry Camera.'
    );
  }
  if (name === 'NotFoundError' || lower.includes('requested device not found') || lower.includes('no camera')) {
    return (
      'No usable camera was found on this device. You can paste the scanned table QR URL or token manually below.'
    );
  }
  if (name === 'OverconstrainedError' || lower.includes('overconstrained')) {
    return 'Selected camera mode is unsupported on this device. Tap Switch Camera or Retry Camera.';
  }
  if (lower.includes('secure context') || lower.includes('https')) {
    return 'Camera access requires a secure HTTPS connection (or localhost).';
  }
  return msg || 'Unable to start live camera preview. Tap Retry Camera or use the manual QR input below.';
}

function releaseDomVideoStreams(elementId) {
  const host = document.getElementById(elementId);
  if (!host) return;
  const videos = host.querySelectorAll('video');
  videos.forEach((vid) => {
    try {
      const stream = vid.srcObject;
      if (stream && typeof stream.getTracks === 'function') {
        stream.getTracks().forEach((track) => track.stop());
      }
      vid.pause();
      vid.srcObject = null;
      vid.removeAttribute('src');
    } catch {
      // ignore DOM cleanup failures
    }
  });
}

async function verifyVideoPlaying(elementId, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let lastPlayError = null;
  while (Date.now() < deadline) {
    const host = document.getElementById(elementId);
    const video = host?.querySelector('video');
    if (video) {
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('autoplay', '');
      video.setAttribute('muted', 'true');
      video.setAttribute('playsinline', 'true');
      video.setAttribute('webkit-playsinline', 'true');
      video.style.width = '100%';
      video.style.display = 'block';

      if (video.readyState >= 2 && video.paused) {
        try {
          await video.play();
        } catch (playErr) {
          if (playErr?.name === 'NotAllowedError') {
            throw playErr;
          }
          lastPlayError = playErr;
        }
      }

      if (
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        !video.paused
      ) {
        return video;
      }
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw (
    lastPlayError ||
    new Error('Camera stream opened but video preview did not start playing in time.')
  );
}

export default function QrScannerPanel({ autoStart = false, onClose, onSuccessNavigate }) {
  const { user, scanQrToken, showToast } = useWaiter();
  const navigate = useNavigate();

  const [manualInput, setManualInput] = useState('');
  const [validating, setValidating] = useState(false);
  const [scanError, setScanError] = useState('');

  // cameraStatus: 'idle' | 'starting' | 'active' | 'error'
  const [cameraStatus, setCameraStatus] = useState('idle');
  const [cameraError, setCameraError] = useState('');
  const [cameras, setCameras] = useState([]);
  const [activeCameraIndex, setActiveCameraIndex] = useState(0);
  const [preferredFacingMode, setPreferredFacingMode] = useState('environment');

  const qrInstanceRef = useRef(null);
  const startTokenRef = useRef(0);
  const scanLockRef = useRef(false);
  const mountedRef = useRef(true);

  const cleanupCamera = useCallback(async () => {
    startTokenRef.current += 1;
    const inst = qrInstanceRef.current;
    qrInstanceRef.current = null;

    if (inst) {
      try {
        const state = typeof inst.getState === 'function' ? inst.getState() : null;
        if (state === 2 || state === 3 || inst.isScanning) {
          await inst.stop();
        }
      } catch {
        // ignore stop errors when already stopped
      }
      try {
        inst.clear();
      } catch {
        // ignore clear errors
      }
    }

    releaseDomVideoStreams(SCANNER_ELEMENT_ID);

    if (mountedRef.current) {
      setCameraStatus('idle');
    }
  }, []);

  const handleCloseScanner = useCallback(async () => {
    await cleanupCamera();
    if (onClose) {
      onClose();
    }
  }, [cleanupCamera, onClose]);

  const validateValue = useCallback(
    async (rawValue) => {
      const cleaned = String(rawValue || '').trim();
      if (!cleaned || scanLockRef.current) return;
      scanLockRef.current = true;
      setValidating(true);
      setScanError('');

      try {
        const res = await scanQrToken(cleaned);
        await cleanupCamera();
        showToast(`Table 0${res.tableNumber} unlocked.`, 'success');
        if (onSuccessNavigate) {
          onSuccessNavigate(res.tableNumber);
        } else {
          navigate(`/table/${res.tableNumber}`, { replace: true });
        }
      } catch (err) {
        if (mountedRef.current) {
          setScanError(err.message || 'QR code validation failed.');
        }
      } finally {
        if (mountedRef.current) {
          setValidating(false);
        }
        scanLockRef.current = false;
      }
    },
    [scanQrToken, cleanupCamera, showToast, navigate, onSuccessNavigate]
  );

  const startCamera = useCallback(
    async ({ deviceId = null, facingMode = preferredFacingMode } = {}) => {
      await cleanupCamera();

      const myToken = startTokenRef.current;
      if (!mountedRef.current) return;

      setCameraError('');
      setScanError('');

      const isLocalhost =
        typeof window !== 'undefined' &&
        /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '');
      if (typeof window !== 'undefined' && !window.isSecureContext && !isLocalhost) {
        setCameraStatus('error');
        setCameraError('Camera preview requires HTTPS. Open the Waiter Portal over HTTPS.');
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('error');
        setCameraError(
          'Live camera scanning is not supported by this browser. Use manual QR input below.'
        );
        return;
      }

      // Render non-zero visible scanner box BEFORE initializing Html5Qrcode so video gets real layout width
      setCameraStatus('starting');
      await nextAnimationFrame();

      if (!mountedRef.current || startTokenRef.current !== myToken) return;

      const scanConfig = {
        fps: 10,
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const minSide = Math.max(180, Math.min(viewfinderWidth || 280, viewfinderHeight || 280));
          const box = Math.min(240, Math.floor(minSide * 0.72));
          return { width: box, height: box };
        },
      };

      const attemptStart = async (cameraConfig) => {
        const html5Qr = new Html5Qrcode(SCANNER_ELEMENT_ID, false);
        qrInstanceRef.current = html5Qr;
        await html5Qr.start(
          cameraConfig,
          scanConfig,
          (decodedText) => {
            validateValue(decodedText);
          },
          () => {}
        );
        if (!mountedRef.current || startTokenRef.current !== myToken) {
          await cleanupCamera();
          return false;
        }
        await verifyVideoPlaying(SCANNER_ELEMENT_ID, 8000);
        return true;
      };

      try {
        let started = false;
        const primaryConfig = deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode };

        try {
          started = await attemptStart(primaryConfig);
        } catch (primaryErr) {
          if (!mountedRef.current || startTokenRef.current !== myToken) return;
          const errText = `${primaryErr?.name || ''} ${primaryErr?.message || primaryErr || ''}`;
          const isPermissionDenied = /notallowed|permission|denied|notreadable|could not start/i.test(
            errText
          );
          if (isPermissionDenied) {
            throw primaryErr;
          }

          // Fallback cleanly if facingMode: 'environment' isn't available (e.g., front-only tablet or desktop webcam)
          await cleanupCamera();
          if (startTokenRef.current !== myToken) return;
          setCameraStatus('starting');
          await nextAnimationFrame();

          const fallbackConfig =
            !deviceId && facingMode === 'environment' ? { facingMode: 'user' } : null;

          if (fallbackConfig) {
            try {
              started = await attemptStart(fallbackConfig);
              if (started && mountedRef.current) {
                setPreferredFacingMode('user');
              }
            } catch {
              // Fall through to enumerated camera device fallback
            }
          }

          if (!started) {
            const listed = await Html5Qrcode.getCameras().catch(() => []);
            if (!listed || listed.length === 0) {
              throw primaryErr;
            }
            const rearIdx = listed.findIndex((c) => /back|rear|environment/i.test(c.label || ''));
            const chosenIdx = rearIdx >= 0 ? rearIdx : 0;
            started = await attemptStart({ deviceId: { exact: listed[chosenIdx].id } });
            if (started && mountedRef.current) {
              setCameras(listed);
              setActiveCameraIndex(chosenIdx);
            }
          }
        }

        if (!started || !mountedRef.current || startTokenRef.current !== myToken) {
          return;
        }

        setCameraStatus('active');

        // Refresh enumerated cameras now that permission is granted so Switch Camera works reliably
        Html5Qrcode.getCameras()
          .then((list) => {
            if (!mountedRef.current || !Array.isArray(list)) return;
            setCameras(list);
            if (!deviceId) {
              const rearIdx = list.findIndex((c) => /back|rear|environment/i.test(c.label || ''));
              if (facingMode === 'environment' && rearIdx >= 0) {
                setActiveCameraIndex(rearIdx);
              }
            }
          })
          .catch(() => {});
      } catch (err) {
        await cleanupCamera();
        if (mountedRef.current && startTokenRef.current === myToken) {
          setCameraStatus('error');
          setCameraError(classifyCameraError(err));
        }
      }
    },
    [cleanupCamera, preferredFacingMode, validateValue]
  );

  const handleSwitchCamera = useCallback(() => {
    if (cameras.length > 1) {
      const nextIdx = (activeCameraIndex + 1) % cameras.length;
      setActiveCameraIndex(nextIdx);
      startCamera({ deviceId: cameras[nextIdx].id });
      return;
    }
    const nextFacing = preferredFacingMode === 'environment' ? 'user' : 'environment';
    setPreferredFacingMode(nextFacing);
    startCamera({ facingMode: nextFacing });
  }, [cameras, activeCameraIndex, preferredFacingMode, startCamera]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupCamera();
    };
  }, [cleanupCamera]);

  useEffect(() => {
    if (autoStart) {
      startCamera();
    }
    // Intentionally run autoStart check only on mount / autoStart flag change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim()) {
      setScanError('Paste or scan a valid table QR URL or token.');
      return;
    }
    validateValue(manualInput.trim());
  };

  const showLiveHost = cameraStatus === 'starting' || cameraStatus === 'active';

  return (
    <div
      className="card"
      style={{
        padding: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: '0.94rem', color: 'var(--brand-navy)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <QrCode size={17} /> Waiter QR Scanner
        </strong>
        {onClose ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCloseScanner}
            aria-label="Close Scanner"
          >
            <X size={15} /> Close Scanner
          </button>
        ) : null}
      </div>

      <div className="scanner-frame-box">
        <div
          id={SCANNER_ELEMENT_ID}
          className={`scanner-reader-host ${showLiveHost ? '' : 'scanner-reader-host--hidden'}`}
        />

        {cameraStatus === 'active' ? (
          <>
            <div className="scanner-live-badge" role="status">
              <span className="scanner-live-dot" />
              Camera Active • Scanning
            </div>
            <div className="scanner-reticle-overlay">
              <div className="scanner-reticle-box" />
            </div>
          </>
        ) : null}

        {cameraStatus === 'starting' ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              background: 'rgba(15, 23, 42, 0.72)',
              color: '#ffffff',
              padding: '1rem',
              textAlign: 'center',
              zIndex: 5,
            }}
          >
            <div>
              <Camera size={34} style={{ margin: '0 auto 0.45rem', opacity: 0.9 }} />
              <div style={{ fontSize: '0.9rem', fontWeight: 700 }}>Starting Camera...</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--brand-silver)', marginTop: 4 }}>
                Allow camera access when prompted by your browser
              </div>
            </div>
          </div>
        ) : null}

        {cameraStatus === 'idle' || cameraStatus === 'error' ? (
          <div style={{ color: '#C7D2E2', padding: '1.25rem', textAlign: 'center' }}>
            <QrCode size={42} style={{ margin: '0 auto 0.5rem', opacity: 0.92 }} />
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#ffffff' }}>
              {cameraStatus === 'error' ? 'Camera Preview Unavailable' : 'Table QR Camera Scanner'}
            </div>
            <div style={{ fontSize: '0.78rem', opacity: 0.85, marginTop: 4 }}>
              Point your rear camera at Table 01–06 QR (`{user?.adminId}`)
            </div>
          </div>
        ) : null}
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        {cameraStatus === 'idle' ? (
          <button
            type="button"
            className="btn btn-primary btn-touch"
            style={{ flex: '1 1 200px' }}
            onClick={() => startCamera()}
          >
            <Camera size={17} /> Start Camera Scanner
          </button>
        ) : null}

        {cameraStatus === 'starting' || cameraStatus === 'active' ? (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-touch"
              style={{ flex: '1 1 140px' }}
              onClick={handleCloseScanner}
            >
              <X size={16} /> Close Scanner
            </button>
            {cameraStatus === 'active' ? (
              <button
                type="button"
                className="btn btn-primary btn-touch"
                style={{ flex: '1 1 140px' }}
                onClick={handleSwitchCamera}
              >
                <SwitchCamera size={16} /> Switch Camera
              </button>
            ) : null}
          </>
        ) : null}

        {cameraStatus === 'error' ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-touch"
              style={{ flex: '1 1 150px' }}
              onClick={() => startCamera()}
            >
              <RefreshCw size={16} /> Retry Camera
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-touch"
              style={{ flex: '1 1 140px' }}
              onClick={handleSwitchCamera}
            >
              <SwitchCamera size={16} /> Switch Camera
            </button>
          </>
        ) : null}
      </div>

      {cameraError ? (
        <div
          role="alert"
          style={{
            padding: '0.75rem 0.85rem',
            borderRadius: 'var(--radius-sm)',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '0.82rem',
            display: 'flex',
            gap: '0.5rem',
            alignItems: 'flex-start',
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{cameraError}</span>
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
