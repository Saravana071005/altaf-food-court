import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import officialLogo from '../../../../shared/assets/althaf-logo.jpg';
import { NAV_LINKS, SECTION_IDS, SITE } from '../config/site';
import { scrollToSection } from '../lib/scroll';

export default function SiteHeader({ overlay = false }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState(SECTION_IDS.HOME);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (pathname !== '/') return undefined;
    const ids = NAV_LINKS.map((l) => l.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: '-32% 0px -48% 0px', threshold: [0.05, 0.25, 0.5] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  const handleNavClick = (event, sectionId) => {
    event.preventDefault();
    if (pathname === '/') {
      setActiveId(sectionId);
      scrollToSection(sectionId);
    } else {
      navigate(`/${search || ''}#${sectionId}`);
    }
  };

  return (
    <header
      className={`site-header ${overlay ? 'site-header--overlay' : ''} ${scrolled ? 'site-header--scrolled' : ''}`}
    >
      <div className="site-container site-header__inner">
        <a
          href={`#${SECTION_IDS.HOME}`}
          onClick={(e) => handleNavClick(e, SECTION_IDS.HOME)}
          className="site-header__brand"
          aria-label={`${SITE.name} — Home`}
        >
          <img
            src={officialLogo}
            alt={SITE.name}
            className="site-logo"
            width="385"
            height="380"
          />
        </a>

        <nav className="site-nav" aria-label="Main navigation">
          {NAV_LINKS.map((link) => {
            const isActive = pathname === '/' && activeId === link.id;
            return (
              <a
                key={link.key}
                href={`#${link.id}`}
                onClick={(e) => handleNavClick(e, link.id)}
                className={`site-nav__link site-nav__link--${link.key} ${isActive ? 'is-active' : ''}`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
