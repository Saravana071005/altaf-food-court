import React from 'react';
import { ArrowUp, Clock, MapPin, Phone, RefreshCw } from 'lucide-react';
import { BRAND, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { FINAL_CTA_COPY } from '../data/foodProduct';
import BrandLogo from './BrandLogo';

export default function FoodFooter({ restaurant, onRefresh }) {
  const scrollToExperience = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const brandName = formatBrandDisplayName(restaurant?.restaurantName);

  return (
    <footer id="food-footer" className="food-footer">
      <div className="container food-footer__inner">
        <div className="food-footer__cta-card">
          <div className="food-footer__copy">
            <div style={{ marginBottom: '0.9rem' }}>
              <BrandLogo variant="light" size="md" subtitle="Heritage Taste • Contemporary Dining" />
            </div>
            <span className="badge badge-silver">{FINAL_CTA_COPY.eyebrow}</span>
            <h2 className="food-footer__headline">{FINAL_CTA_COPY.headline}</h2>
            <p className="food-footer__paragraph">{FINAL_CTA_COPY.paragraph}</p>
          </div>

          <div className="food-footer__actions">
            <a href="#availability-section" className="btn btn-secondary">
              Explore Menu
            </a>
            <button type="button" className="btn btn-footer-ghost" onClick={onRefresh}>
              <RefreshCw size={15} /> Refresh Live Stock
            </button>
            <button type="button" className="btn btn-footer-ghost" onClick={scrollToExperience}>
              <ArrowUp size={15} /> Replay Story
            </button>
          </div>
        </div>

        <div className="food-footer__meta">
          <span>
            <MapPin size={14} /> <strong>{brandName}</strong> •{' '}
            {restaurant?.address || BRAND.defaultAddress}
          </span>
          <span>
            <Clock size={14} /> {restaurant?.openingHours || BRAND.defaultHours}
          </span>
          <span>
            <Phone size={14} /> {restaurant?.phone || BRAND.defaultPhone}
          </span>
        </div>
      </div>
    </footer>
  );
}
