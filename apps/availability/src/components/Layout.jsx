import React, { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { scrollToSection } from '../lib/scroll';
import SiteFooter from './SiteFooter';
import SiteHeader from './SiteHeader';

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.replace(/^#/, '');
      const timer = window.setTimeout(() => {
        scrollToSection(targetId);
      }, 60);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo(0, 0);
    return undefined;
  }, [pathname, hash]);

  return null;
}

export default function Layout() {
  const { pathname } = useLocation();
  const isHome = pathname === '/';

  return (
    <div className="site-shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <ScrollManager />
      <SiteHeader overlay={isHome} />
      <main id="main" className="site-main">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}
