import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Home, LogOut, QrCode, UserCheck, UtensilsCrossed } from 'lucide-react';
import BrandLogo from '../../../../shared/components/BrandLogo.jsx';
import { useWaiter } from '../context/WaiterContext';

const DESKTOP_NAV = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/scan', label: 'Scan QR', icon: QrCode },
  { to: '/order', label: 'New Order', icon: UtensilsCrossed },
];

export default function WaiterHeader() {
  const { user, logout } = useWaiter();

  return (
    <header className="waiter-topbar">
      <div className="waiter-topbar__inner">
        <Link to="/home" className="waiter-brand-link">
          <BrandLogo variant="light" size="sm" showWordmark={false} />
          <div>
            <div className="waiter-brand-title">ALTHAF FOOD COURT</div>
            <div className="waiter-brand-sub">Waiter Portal</div>
          </div>
        </Link>

        {user ? (
          <>
            <nav className="waiter-desktop-nav" aria-label="Waiter Navigation">
              {DESKTOP_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `waiter-desktop-nav__link ${isActive ? 'is-active' : ''}`
                    }
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="waiter-topbar__actions">
              <span className="waiter-user-chip" title={`${user.name} (${user.adminId})`}>
                <UserCheck size={14} style={{ flexShrink: 0 }} />
                <span className="waiter-user-chip__text">{user.adminId}</span>
              </span>

              <button
                type="button"
                onClick={logout}
                className="waiter-topbar__icon-btn"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut size={15} />
              </button>
            </div>
          </>
        ) : null}
      </div>
    </header>
  );
}
