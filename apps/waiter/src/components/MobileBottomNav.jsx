import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChefHat, Home, LayoutGrid, User, UtensilsCrossed } from 'lucide-react';
import { useWaiter } from '../context/WaiterContext';

export default function MobileBottomNav() {
  const { activeOrders, readyOrders } = useWaiter();
  const location = useLocation();

  const isTablesActive =
    location.pathname.startsWith('/tables') || location.pathname.startsWith('/scan');
  const isOrderActive =
    location.pathname.startsWith('/order') && !location.pathname.startsWith('/orders')
      ? true
      : location.pathname.startsWith('/table/');

  return (
    <nav className="waiter-bottom-nav" aria-label="Mobile Waiter Navigation">
      <NavLink
        to="/home"
        className={({ isActive }) => `waiter-bottom-nav__item ${isActive ? 'is-active' : ''}`}
      >
        <Home size={20} />
        <span className="waiter-bottom-nav__label">Home</span>
      </NavLink>

      <NavLink
        to="/tables"
        className={() => `waiter-bottom-nav__item ${isTablesActive ? 'is-active' : ''}`}
      >
        <LayoutGrid size={20} />
        <span className="waiter-bottom-nav__label">Tables</span>
      </NavLink>

      <NavLink
        to="/order"
        aria-label="New Order"
        className={() => `waiter-bottom-nav__item ${isOrderActive ? 'is-active' : ''}`}
      >
        <UtensilsCrossed size={20} />
        <span className="waiter-bottom-nav__label">Order</span>
      </NavLink>

      <NavLink
        to="/orders"
        className={({ isActive }) => `waiter-bottom-nav__item ${isActive ? 'is-active' : ''}`}
      >
        <ChefHat size={20} />
        <span className="waiter-bottom-nav__label">Orders</span>
        {activeOrders.length > 0 ? (
          <span
            className="waiter-bottom-nav__badge"
            style={readyOrders.length > 0 ? { background: '#15803D' } : undefined}
          >
            {activeOrders.length}
          </span>
        ) : null}
      </NavLink>

      <NavLink
        to="/profile"
        className={({ isActive }) => `waiter-bottom-nav__item ${isActive ? 'is-active' : ''}`}
      >
        <User size={20} />
        <span className="waiter-bottom-nav__label">Profile</span>
      </NavLink>
    </nav>
  );
}
