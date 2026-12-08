import React from 'react';
import { Link } from 'react-router-dom';
import officialLogo from '../../../../shared/assets/althaf-logo.jpg';
import { NAV_LINKS, SITE } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { getVerifiedStoreField, telHref } from '../lib/menu';
import MapsLink from './MapsLink';

export default function SiteFooter() {
  const { restaurant } = useAvailability();
  const phone = getVerifiedStoreField(restaurant, 'phone');
  const hours = getVerifiedStoreField(restaurant, 'openingHours');

  return (
    <footer className="site-footer">
      <div className="site-container site-footer__inner">
        <div className="site-footer__brand">
          <img src={officialLogo} alt={SITE.name} className="site-logo site-logo--footer" width="385" height="380" />
          <p className="site-footer__tag">Fresh Food. Authentic Flavours. Unforgettable Moments.</p>
        </div>

        <nav className="site-footer__nav" aria-label="Footer">
          {NAV_LINKS.map((l) => (
            <Link key={l.to} to={l.to}>{l.label}</Link>
          ))}
        </nav>

        <div className="site-footer__visit">
          {hours ? <p className="site-footer__meta">{hours}</p> : null}
          {phone ? (
            <p className="site-footer__meta">
              <a href={telHref(phone)}>{phone}</a>
            </p>
          ) : null}
          <MapsLink className="maps-pill--compact" />
        </div>
      </div>
      <div className="site-container site-footer__legal">
        © {new Date().getFullYear()} {SITE.name}. All rights reserved.
      </div>
    </footer>
  );
}
