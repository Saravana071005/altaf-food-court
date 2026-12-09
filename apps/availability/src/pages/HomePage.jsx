import React, { useState } from 'react';
import heroDish from '../assets/hero-dish.webp';
import ContactSection from '../components/ContactSection';
import FoodAvailabilitySection from '../components/FoodAvailabilitySection';
import GoogleReviewsSection from '../components/GoogleReviewsSection';
import GoogleReviewsSummary from '../components/GoogleReviewsSummary';
import MapsLink from '../components/MapsLink';
import { SECTION_IDS } from '../config/site';
import { scrollToSection } from '../lib/scroll';

export default function HomePage() {
  const [selectedCategorySlug, setSelectedCategorySlug] = useState('');

  return (
    <>
      {/* SECTION 1 — HOME LANDING PAGE (Figma Home Desktop + Home Mobile) */}
      <section
        id={SECTION_IDS.HOME}
        className="hero"
        aria-labelledby="hero-title"
      >
        <div className="site-container hero__grid">
          <div className="hero__copy">
            <h1 id="hero-title" className="hero__title">
              <span className="hero__title-line">Taste the Tradition,</span>
              <span className="hero__title-accent">Love Every Bite!</span>
            </h1>
            <p className="hero__lead">
              Fresh Food. Authentic Flavours. Unforgettable Moments.
            </p>

            <div className="hero__actions">
              <button
                type="button"
                className="btn-explore"
                onClick={() => scrollToSection(SECTION_IDS.AVAILABILITY)}
              >
                Explore Now !
              </button>
              <MapsLink className="hero__maps" />
            </div>

            <div className="hero-reviews">
              <GoogleReviewsSummary />
            </div>
          </div>

          <div className="hero__visual" aria-hidden="true">
            <div className="hero__halo" />
            <img
              src={heroDish}
              alt=""
              className="hero__dish"
              width="960"
              height="1072"
              fetchPriority="high"
            />
            <span className="hero__emoji hero__emoji--yum">😄</span>
            <span className="hero__emoji hero__emoji--fire">🔥</span>
            <span className="hero__spark hero__spark--a" />
            <span className="hero__spark hero__spark--b" />
          </div>
        </div>
      </section>

      {/* SECTION 2 — FOOD PRODUCT AVAILABILITY */}
      <FoodAvailabilitySection
        selectedCategorySlug={selectedCategorySlug}
        onSelectCategorySlug={setSelectedCategorySlug}
      />

      {/* SECTION 3 — COMPACT FRESH FOOD CATEGORIES & CONTACT DETAILS */}
      <ContactSection onSelectCategory={setSelectedCategorySlug} />

      {/* SECTION 4 — COMPACT GOOGLE REVIEWS AT BOTTOM */}
      <GoogleReviewsSection />
    </>
  );
}
