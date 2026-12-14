import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BRAND } from '../../../../shared/constants/brand.js';
import officialLogo from '../../../../shared/assets/althaf-logo.jpg';
import { NAV_LINKS, SECTION_IDS, SITE } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { telHref } from '../lib/menu';
import { scrollToSection } from '../lib/scroll';
import MapsLink from './MapsLink';

export default function SiteFooter() {
  const { restaurant } = useAvailability();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  const phone = String(restaurant?.phone || '').trim() || BRAND.defaultPhone;
  const hours = String(restaurant?.openingHours || '').trim() || BRAND.defaultHours;

  const handleFooterNav = (event, sectionId) => {
    event.preventDefault();
    if (pathname === '/') {
      scrollToSection(sectionId);
    } else {
      navigate(`/${search || ''}#${sectionId}`);
    }
  };

  return (
    <footer className="site-footer">
      <div className="site-container site-footer__inner">
        <a
          href={`#${SECTION_IDS.HOME}`}
          onClick={(e) => handleFooterNav(e, SECTION_IDS.HOME)}
          className="site-footer__brand"
        >
          <img
            src={officialLogo}
            alt={SITE.name}
            className="site-logo site-logo--footer"
            width="385"
            height="380"
          />
          <p className="site-footer__tag">
            Fresh Food. Authentic Flavours. Unforgettable Moments.
          </p>
        </a>

        <nav className="site-footer__nav" aria-label="Footer navigation">
          {NAV_LINKS.map((l) => (
            <a
              key={l.key}
              href={`#${l.id}`}
              onClick={(e) => handleFooterNav(e, l.id)}
            >
              {l.label}
            </a>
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
