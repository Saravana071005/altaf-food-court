import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { WaiterProvider, useWaiter } from './context/WaiterContext';
import LoginPage from './pages/LoginPage';
import QrNoticePage from './pages/QrNoticePage';
import ScannerPage from './pages/ScannerPage';
import TableDetailsPage from './pages/TableDetailsPage';

function RequireWaiterAuth({ children }) {
  const { user, authChecking } = useWaiter();
  const location = useLocation();

  if (authChecking) {
    return (
      <div className="waiter-login-screen">
        <div className="card" style={{ padding: '1.5rem 2rem' }}>
          Verifying Waiter Session...
        </div>
      </div>
    );
  }

  if (!user) {
    const search = location.search || '';
    // If an unauthenticated visitor hits /scan?t=... (e.g., customer camera), show harmless staff-only notice rather than internal portal!
    if (location.pathname === '/scan' && search) {
      return <QrNoticePage />;
    }
    return <Navigate to="/login" state={{ from: `${location.pathname}${search}` }} replace />;
  }

  return children;
}

function ToastViewport() {
  const { toasts, dismissToast } = useWaiter();
  if (!toasts.length) return null;
  return (
    <div className="toast-viewport" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        return (
          <div key={t.id} className={`toast-item toast-item--${t.type || 'info'}`}>
            <Icon size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div className="toast-item__content">{t.message}</div>
            <button type="button" className="toast-item__close" onClick={() => dismissToast(t.id)}>
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default function App() {
  return (
    <WaiterProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/qr-notice" element={<QrNoticePage />} />
          <Route
            path="/scan"
            element={
              <RequireWaiterAuth>
                <ScannerPage />
              </RequireWaiterAuth>
            }
          />
          <Route
            path="/table/:tableNumber"
            element={
              <RequireWaiterAuth>
                <TableDetailsPage />
              </RequireWaiterAuth>
            }
          />
          <Route
            path="/"
            element={
              <RequireWaiterAuth>
                <ScannerPage />
              </RequireWaiterAuth>
            }
          />
          <Route path="*" element={<Navigate to="/scan" replace />} />
        </Routes>
        <ToastViewport />
      </BrowserRouter>
    </WaiterProvider>
  );
}
