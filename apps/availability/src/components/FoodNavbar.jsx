import React, { useState } from 'react';
import { Menu, RefreshCw, Store, X } from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function FoodNavbar({ onRefresh, loading = false }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="avail-header">
      <div className="container avail-header__inner">
        <a href="#food-experience" aria-label="ALTHAF FOOD COURT Home">
          <BrandLogo size="sm" subtitle="Live Kitchen Showcase" />
        </a>

        <nav className="avail-nav-links hide-on-mobile" aria-label="Primary sections">
          <a href="#food-experience" className="avail-nav-link">Experience</a>
          <a href="#availability-section" className="avail-nav-link">Menu Availability</a>
          <a href="#service-radius" className="avail-nav-link">Service Area</a>
          <a href="#food-footer" className="avail-nav-link">Contact</a>
        </nav>

        <div className="avail-header__actions">
          <span className="badge badge-silver hide-on-mobile">
            <Store size={12} /> Live Availability
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh
          </button>
          <button
            type="button"
            className="avail-mobile-menu-btn"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {mobileMenuOpen ? (
        <nav className="avail-mobile-drawer" aria-label="Mobile sections">
          <a href="#food-experience" className="avail-mobile-drawer__link" onClick={handleLinkClick}>
            Signature Bowl Experience
          </a>
          <a href="#availability-section" className="avail-mobile-drawer__link" onClick={handleLinkClick}>
            Today&apos;s Menu Availability
          </a>
          <a href="#service-radius" className="avail-mobile-drawer__link" onClick={handleLinkClick}>
            Service Area &amp; Distance
          </a>
          <a href="#food-footer" className="avail-mobile-drawer__link" onClick={handleLinkClick}>
            Location &amp; Contact
          </a>
        </nav>
      ) : null}
    </header>
  );
}
