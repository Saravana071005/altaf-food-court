import React from 'react';
import { ArrowDown } from 'lucide-react';
import { BRAND } from '../../../../shared/constants/brand.js';
import BrandLogo from './BrandLogo';

export default function HeroBrandCard({ restaurant }) {
  return (
    <aside className="hero-glass-panel" aria-label="Brand identity">
      <div className="hero-glass-panel__accent" aria-hidden="true" />
      <div className="hero-glass-panel__brand-row">
        <BrandLogo variant="light" size="sm" showWordmark={false} />
        <h1 className="hero-glass-panel__title">
          <span className="hero-glass-panel__navy">{BRAND.shortTop}</span>
          <span className="hero-glass-panel__sub">{BRAND.shortBottom}</span>
        </h1>
      </div>
      <p className="hero-glass-panel__desc">
        {restaurant?.tagline || BRAND.tagline}
      </p>
      <div className="hero-glass-panel__cta">
        <a href="#availability-section" className="btn btn-sm hero-glass-cta-btn">
          Explore Live Menu <ArrowDown size={14} />
        </a>
      </div>
    </aside>
  );
}
