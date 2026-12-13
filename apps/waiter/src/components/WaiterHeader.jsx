import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  ChefHat,
  Home,
  LayoutGrid,
  LogOut,
  QrCode,
  User,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import BrandLogo from '../../../../shared/components/BrandLogo.jsx';
import { useWaiter } from '../context/WaiterContext';

const DESKTOP_NAV = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/tables', label: 'Tables & QR', icon: LayoutGrid },
  { to: '/order', label: 'New Order', icon: UtensilsCrossed },
  { to: '/orders', label: 'Active Orders', icon: ChefHat },
  { to: '/profile', label: 'Profile', icon: User },
];

export default function WaiterHeader() {
  const { user, logout, activeOrders } = useWaiter();

  return (
    <header className="waiter-topbar">
      <div className="waiter-topbar__inner">
        <Link to="/home" className="waiter-brand-link">
          <BrandLogo variant="light" size="sm" showWordmark={false} />
          <div>
            <div className="waiter-brand-title">ALTHAF FOOD COURT</div>
            <div className="waiter-brand-sub">Waiter Floor Portal</div>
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
                    {item.to === '/orders' && activeOrders.length > 0 ? (
                      <span
                        style={{
                          padding: '0.08rem 0.42rem',
                          borderRadius: '999px',
                          background: 'rgba(255,255,255,0.2)',
                          fontSize: '0.7rem',
                        }}
                      >
                        {activeOrders.length}
                      </span>
                    ) : null}
                  </NavLink>
                );
              })}
            </nav>

            <div className="waiter-topbar__actions">
              <Link
                to="/scan"
                className="waiter-topbar__icon-btn"
                title="Open QR Scanner"
                aria-label="Scan Table QR"
              >
                <QrCode size={15} />
                <span className="hide-on-xs">Scan</span>
              </Link>

              <Link
                to="/profile"
                className="waiter-user-chip"
                title={`${user.name} (${user.adminId})`}
              >
                <UserCheck size={14} style={{ flexShrink: 0 }} />
                <span className="waiter-user-chip__text">{user.adminId}</span>
              </Link>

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
