import React from 'react';
import { Link } from 'react-router-dom';
import { UtensilsCrossed, ArrowRight, Sparkles, QrCode } from 'lucide-react';
import { BRAND, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { formatTableNoBadge } from '../../../../shared/utils/formatters.js';
import BrandLogo from '../components/BrandLogo';
import { useOrdering } from '../context/OrderingContext';

export default function LandingPage() {
  const { settings, activeTable } = useOrdering();
  const brandName = formatBrandDisplayName(settings?.restaurantName);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      <header className="customer-header">
        <div className="container customer-header__inner">
          <BrandLogo size="sm" subtitle="Dining &amp; QR Ordering" />
          <div className="table-lock-pill">
            <UtensilsCrossed size={13} />
            <span>{activeTable ? formatTableNoBadge(activeTable) : 'Table QR'}</span>
            <span className="table-lock-pill__tag">Dine-In</span>
          </div>
        </div>
      </header>

      <section className="landing-hero">
        <div className="container" style={{ textAlign: 'center', maxWidth: 680 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.1rem' }}>
            <BrandLogo variant="light" size="xl" showWordmark={false} />
          </div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.9rem',
              borderRadius: 999,
              background: 'rgba(199, 210, 226, 0.16)',
              border: '1px solid rgba(199, 210, 226, 0.42)',
              color: '#FFFFFF',
              fontSize: '0.76rem',
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              marginBottom: '0.95rem',
            }}
          >
            <Sparkles size={13} /> Table-Side Dine-In Service
          </div>
          <h1
            style={{
              margin: '0 0 0.7rem',
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(1.85rem, 4.2vw, 2.75rem)',
              fontWeight: 800,
              color: '#FFFFFF',
            }}
          >
            Welcome to {brandName}
          </h1>
          <p style={{ margin: '0 auto', maxWidth: '52ch', color: 'var(--brand-silver)', fontSize: '0.98rem' }}>
            {settings?.tagline || BRAND.tagline}
          </p>
        </div>
      </section>

      <main className="container" style={{ padding: '2.6rem 1rem 3.5rem', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="card" style={{ maxWidth: 500, width: '100%', padding: '2rem 1.7rem', textAlign: 'center', borderTop: '4px solid var(--brand-navy)' }}>
          <div
            style={{
              width: 58,
              height: 58,
              borderRadius: '50%',
              margin: '0 auto 1rem',
              background: 'var(--brand-navy-tint)',
              color: 'var(--brand-navy)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <QrCode size={26} />
          </div>

          <h2 style={{ margin: '0 0 0.55rem', fontFamily: 'var(--font-heading)', fontSize: '1.45rem', color: 'var(--brand-navy)' }}>
            Dine-In QR Table Ordering
          </h2>
          <p style={{ margin: '0 0 1.25rem', color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            Scan the QR code placed on your dining table using your phone camera to unlock our live kitchen menu, customize your dishes, and track preparation live.
          </p>

          {activeTable ? (
            <Link to="/order" state={{ skipWelcome: true }} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
              Continue {formatTableNoBadge(activeTable)} Menu <ArrowRight size={17} />
            </Link>
          ) : (
            <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', background: 'var(--bg-primary)', padding: '0.78rem 1rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-default)', fontWeight: 600 }}>
              {settings?.openingHours || BRAND.defaultHours}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
