import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import officialLogo from '../../../../shared/assets/althaf-logo.jpg';
import { NAV_LINKS, SITE } from '../config/site';

export default function SiteHeader({ overlay = false }) {
  return (
    <header className={`site-header ${overlay ? 'site-header--overlay' : ''}`}>
      <div className="site-container site-header__inner">
        <Link to="/" className="site-header__brand" aria-label={`${SITE.name} — Home`}>
          <img src={officialLogo} alt={SITE.name} className="site-logo" width="385" height="380" />
        </Link>

        <nav className="site-nav" aria-label="Main">
          {NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `site-nav__link ${isActive ? 'is-active' : ''}`}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}
