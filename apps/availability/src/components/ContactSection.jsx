import React from 'react';
import { Clock, ExternalLink, MapPin, Phone } from 'lucide-react';

function InstagramIcon({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}
import { BRAND, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { SECTION_IDS, SITE } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { getVerifiedStoreField, telHref } from '../lib/menu';
import MapsLink from './MapsLink';

export default function ContactSection() {
  const { restaurant } = useAvailability();

  const brandName = formatBrandDisplayName(restaurant?.restaurantName);
  const rawPhone = String(restaurant?.phone || '').trim() || BRAND.defaultPhone;
  const rawAddress = String(restaurant?.address || '').trim() || BRAND.defaultAddress;
  const rawHours = String(restaurant?.openingHours || '').trim() || BRAND.defaultHours;

  const isCustomPhone = Boolean(getVerifiedStoreField(restaurant, 'phone'));
  const hasInstagram = Boolean(SITE.instagramUrl);

  return (
    <section
      id={SECTION_IDS.CONTACT}
      className="contact-band"
      aria-labelledby="contact-details-heading"
    >
      <div className="site-container">
        <div className="contact-band__header">
          <span className="section-eyebrow">Visit &amp; Connect</span>
          <h2 id="contact-details-heading" className="section-heading">
            Contact Details
          </h2>
          <p className="section-subcopy">
            Reach out directly to <strong>{brandName}</strong> or get turn-by-turn directions to our dining location.
          </p>
        </div>

        <div className="contact-grid">
          {/* Phone & Store Details Card */}
          <div className="contact-card">
            <div className="contact-card__icon" aria-hidden="true">
              <Phone size={22} />
            </div>
            <h3 className="contact-card__title">Call &amp; Dining Info</h3>
            <div className="contact-card__list">
              <div className="contact-card__item">
                <span className="contact-card__label">Mobile / Order Desk</span>
                <a href={telHref(rawPhone)} className="contact-card__link">
                  {rawPhone}
                </a>
                {!isCustomPhone ? (
                  <span className="contact-card__hint">
                    Project default number — editable live via Admin Settings
                  </span>
                ) : null}
              </div>

              <div className="contact-card__item">
                <span className="contact-card__label">
                  <Clock size={14} aria-hidden="true" /> Opening Hours
                </span>
                <span className="contact-card__value">{rawHours}</span>
              </div>

              <div className="contact-card__item">
                <span className="contact-card__label">
                  <MapPin size={14} aria-hidden="true" /> Food Court Address
                </span>
                <span className="contact-card__value">{rawAddress}</span>
              </div>
            </div>
          </div>

          {/* Instagram Social Card */}
          <div className="contact-card">
            <div className="contact-card__icon contact-card__icon--social" aria-hidden="true">
              <InstagramIcon size={22} />
            </div>
            <h3 className="contact-card__title">Official Instagram</h3>
            {hasInstagram ? (
              <div className="contact-card__social-body">
                <p className="contact-card__desc">
                  Follow <strong>{brandName}</strong> on Instagram for daily kitchen specials, platter reels, and seasonal announcements.
                </p>
                <a
                  href={SITE.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-solid contact-instagram-btn"
                >
                  <InstagramIcon size={16} />
                  {SITE.instagramHandle || 'Visit Official Instagram'}
                  <ExternalLink size={14} />
                </a>
              </div>
            ) : (
              <div className="contact-card__social-body">
                <div className="contact-placeholder-badge">
                  Instagram Link Pending Owner Confirmation
                </div>
                <p className="contact-card__desc">
                  No verified Instagram URL has been added yet. Update <code>SITE.instagramUrl</code> (or <code>VITE_INSTAGRAM_URL</code>) once the owner provides the official handle — we never link unverified accounts.
                </p>
                <a
                  href={telHref(rawPhone)}
                  className="btn-outline"
                  aria-label="Call restaurant to inquire"
                >
                  <Phone size={15} /> Call Us Instead
                </a>
              </div>
            )}
          </div>

          {/* Directions Card */}
          <div className="contact-card contact-card--dark">
            <span className="eyebrow" style={{ color: 'var(--afc-accent)' }}>
              Google Maps Directions
            </span>
            <h3 className="contact-card__title contact-card__title--light">
              Dine Fresh at {brandName}
            </h3>
            <p className="contact-card__desc contact-card__desc--light">
              Scan the QR code at your dining table when you arrive to order directly from our live kitchen menu.
            </p>
            <div style={{ marginTop: 'auto', width: '100%' }}>
              <MapsLink
                title="Find Our Store"
                subtitle="Google Maps · Get directions"
                className="maps-pill--compact"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
