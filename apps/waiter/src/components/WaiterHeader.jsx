import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, QrCode, UserCheck } from 'lucide-react';
import BrandLogo from '../../../../shared/components/BrandLogo.jsx';
import { useWaiter } from '../context/WaiterContext';

export default function WaiterHeader() {
  const { user, logout } = useWaiter();
  const location = useLocation();

  return (
    <header className="waiter-topbar">
      <div className="waiter-topbar__inner">
        <Link
          to="/scan"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            color: '#ffffff',
            textDecoration: 'none',
          }}
        >
          <BrandLogo variant="light" size="sm" showWordmark={false} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.96rem', letterSpacing: '0.02em' }}>
              ALTHAF FOOD COURT
            </div>
            <div style={{ fontSize: '0.72rem', color: '#C7D2E2' }}>
              Waiter Floor Service Portal
            </div>
          </div>
        </Link>

        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {location.pathname !== '/scan' ? (
              <Link
                to="/scan"
                className="btn btn-secondary btn-sm"
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  color: '#ffffff',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
              >
                <QrCode size={15} /> QR Scanner
              </Link>
            ) : null}

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: 'rgba(255,255,255,0.12)',
                border: '1px solid rgba(255,255,255,0.2)',
                borderRadius: '999px',
                padding: '0.32rem 0.72rem',
                fontSize: '0.8rem',
              }}
            >
              <UserCheck size={14} />
              <span>{user.name}</span>
              <span style={{ color: '#C7D2E2', fontSize: '0.74rem' }}>({user.adminId})</span>
            </div>

            <button
              type="button"
              onClick={logout}
              className="btn btn-sm"
              style={{
                background: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.24)',
              }}
            >
              <LogOut size={14} /> Logout
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
