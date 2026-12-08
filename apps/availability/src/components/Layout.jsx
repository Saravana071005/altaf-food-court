import React, { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import SiteFooter from './SiteFooter';
import SiteHeader from './SiteHeader';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function Layout() {
  const { pathname } = useLocation();
  const isHome = pathname === '/';
  return (
    <div className="site-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <ScrollToTop />
      <SiteHeader overlay={isHome} />
      <div id="main" className="site-main">
        <Outlet />
      </div>
      <SiteFooter />
    </div>
  );
}
