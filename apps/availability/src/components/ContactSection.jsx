import React from 'react';
import { Clock, ExternalLink, MapPin, Phone } from 'lucide-react';
import { BRAND, formatBrandDisplayName } from '../../../../shared/constants/brand.js';
import { SECTION_IDS, SITE } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { getCategory, telHref } from '../lib/menu';
import { scrollToSection } from '../lib/scroll';
import MapsLink from './MapsLink';

function InstagramIcon({ size = 16 }) {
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

export default function ContactSection({ onSelectCategory }) {
  const { restaurant, products, categories } = useAvailability();

  const brandName = formatBrandDisplayName(restaurant?.restaurantName);
  const rawPhone = String(restaurant?.phone || '').trim() || BRAND.defaultPhone;
  const rawAddress = String(restaurant?.address || '').trim() || BRAND.defaultAddress;
  const rawHours = String(restaurant?.openingHours || '').trim() || BRAND.defaultHours;
  const hasInstagram = Boolean(SITE.instagramUrl);

  const usedCategoryIds = new Set(products.map((p) => getCategory(p).id));
  const visibleCategories = categories.filter((c) => usedCategoryIds.has(c._id));

  const handleCategoryJump = (slug) => {
    if (typeof onSelectCategory === 'function') {
      onSelectCategory(slug);
    }
    scrollToSection(SECTION_IDS.AVAILABILITY);
  };

  return (
    <section
      id={SECTION_IDS.CONTACT}
      className="categories-contact-band"
      aria-labelledby="categories-contact-heading"
    >
      <div className="site-container">
        <div className="categories-contact-card">
          {/* Fresh Food Categories Quick Row */}
          <div className="categories-contact-card__top">
            <div className="categories-contact-card__heading-row">
              <div>
                <span className="section-eyebrow">Fresh Food Categories &amp; Contact</span>
                <h2 id="categories-contact-heading" className="categories-contact-card__title">
                  {brandName} — Quick Categories &amp; Store Contact
                </h2>
              </div>
              <MapsLink
                title="Find Our Store"
                subtitle="Google Maps · Get directions"
                className="maps-pill--light maps-pill--compact"
              />
            </div>

            {visibleCategories.length > 0 ? (
              <div className="chip-row categories-contact-card__chips" role="group" aria-label="Fresh Food Categories">
                <button
                  type="button"
                  className="chip"
                  onClick={() => handleCategoryJump('')}
                >
                  All Dishes
                </button>
                {visibleCategories.map((cat) => (
                  <button
                    key={cat._id}
                    type="button"
                    className="chip"
                    onClick={() => handleCategoryJump(cat.slug)}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Compact Contact Details Strip (same light-blue & navy palette) */}
          <div className="contact-compact-grid">
            <a href={telHref(rawPhone)} className="contact-compact-item">
              <span className="contact-compact-item__icon" aria-hidden="true">
                <Phone size={16} />
              </span>
              <span className="contact-compact-item__body">
                <span className="contact-compact-item__label">Phone</span>
                <strong className="contact-compact-item__value">{rawPhone}</strong>
              </span>
            </a>

            <div className="contact-compact-item">
              <span className="contact-compact-item__icon" aria-hidden="true">
                <Clock size={16} />
              </span>
              <span className="contact-compact-item__body">
                <span className="contact-compact-item__label">Hours</span>
                <strong className="contact-compact-item__value">{rawHours}</strong>
              </span>
            </div>

            <div className="contact-compact-item">
              <span className="contact-compact-item__icon" aria-hidden="true">
                <MapPin size={16} />
              </span>
              <span className="contact-compact-item__body">
                <span className="contact-compact-item__label">Address</span>
                <strong className="contact-compact-item__value">{rawAddress}</strong>
              </span>
            </div>

            {hasInstagram ? (
              <a
                href={SITE.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="contact-compact-item contact-compact-item--link"
              >
                <span className="contact-compact-item__icon" aria-hidden="true">
                  <InstagramIcon size={16} />
                </span>
                <span className="contact-compact-item__body">
                  <span className="contact-compact-item__label">Instagram</span>
                  <strong className="contact-compact-item__value">
                    {SITE.instagramHandle || 'Official Instagram'} <ExternalLink size={12} />
                  </strong>
                </span>
              </a>
            ) : (
              <div className="contact-compact-item">
                <span className="contact-compact-item__icon" aria-hidden="true">
                  <InstagramIcon size={16} />
                </span>
                <span className="contact-compact-item__body">
                  <span className="contact-compact-item__label">Instagram</span>
                  <strong className="contact-compact-item__value contact-compact-item__pending">
                    Pending Owner Link
                  </strong>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
