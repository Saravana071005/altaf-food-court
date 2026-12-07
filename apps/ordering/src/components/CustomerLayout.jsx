import React from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Utensils } from 'lucide-react';
import { formatTableNoBadge } from '../../../../shared/utils/formatters.js';
import BrandLogo from './BrandLogo';

export default function CustomerLayout({
  hasValidSession = false,
  activeTable = null,
  cartCount = 0,
  showCartLink = true,
  children,
}) {
  const tableLabel = activeTable ? formatTableNoBadge(activeTable) : 'Dine-In QR';

  return (
    <div className="customer-shell">
      <header className="customer-header">
        <div className="container customer-header__inner">
          <Link to={hasValidSession ? '/order' : '/'} aria-label="ALTHAF FOOD COURT Home">
            <BrandLogo size="sm" subtitle={activeTable ? 'Dining Ordering' : ''} />
          </Link>

          <div className="customer-header__right">
            <div className="table-lock-pill" aria-label={`Active table ${tableLabel}`}>
              <Utensils size={13} aria-hidden="true" />
              <span>{tableLabel}</span>
              <span className="table-lock-pill__tag">Dine-In</span>
            </div>

            {showCartLink && hasValidSession ? (
              <Link to="/cart" className="header-cart-btn" aria-label="Open Cart">
                <ShoppingBag size={18} />
                {cartCount > 0 ? <span className="header-cart-btn__badge">{cartCount}</span> : null}
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <main style={{ flex: 1 }}>{children}</main>
    </div>
  );
}
