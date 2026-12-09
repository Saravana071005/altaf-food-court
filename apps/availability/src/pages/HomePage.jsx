import React from 'react';
import { ArrowUpRight, Star } from 'lucide-react';
import { resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL } from '../api/client';
import heroDish from '../assets/hero-dish.webp';
import ContactSection from '../components/ContactSection';
import FoodAvailabilitySection from '../components/FoodAvailabilitySection';
import GoogleReviewsSection from '../components/GoogleReviewsSection';
import MapsLink from '../components/MapsLink';
import { SECTION_IDS, SITE } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { isOutOfStock } from '../lib/menu';
import { scrollToSection } from '../lib/scroll';

function HeroReviewsBadge({ thumbs }) {
  const reviews = SITE.googleReviews;

  const handleScrollToReviews = (e) => {
    e.preventDefault();
    scrollToSection(SECTION_IDS.REVIEWS);
  };

  return (
    <div className="hero-reviews">
      {thumbs.length > 0 ? (
        <div className="hero-reviews__thumbs" aria-hidden="true">
          {thumbs.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" />
          ))}
        </div>
      ) : null}

      <div>
        <div className="hero-reviews__title">Google Reviews</div>
        {reviews?.rating ? (
          <a
            href={`#${SECTION_IDS.REVIEWS}`}
            onClick={handleScrollToReviews}
            className="hero-reviews__score"
          >
            <Star
              size={15}
              fill="currentColor"
              strokeWidth={0}
              className="hero-reviews__star"
            />
            <strong>{reviews.rating}</strong>
            {reviews.count ? <span>({reviews.count} Review)</span> : null}
          </a>
        ) : (
          <a
            href={`#${SECTION_IDS.REVIEWS}`}
            onClick={handleScrollToReviews}
            className="hero-reviews__link"
          >
            <Star
              size={14}
              fill="currentColor"
              strokeWidth={0}
              className="hero-reviews__star"
            />
            Read verified reviews <ArrowUpRight size={14} />
          </a>
        )}
      </div>
    </div>
  );
}

export default function HomePage() {
  const { products } = useAvailability();

  const thumbs = products
    .filter((p) => p.imageUrl && !isOutOfStock(p))
    .slice(0, 3)
    .map((p) => resolveImageUrl(p.imageUrl, API_BASE_URL));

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

            <HeroReviewsBadge thumbs={thumbs} />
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

      {/* SECTION 2 — GOOGLE REVIEWS */}
      <GoogleReviewsSection />

      {/* SECTION 3 — FOOD PRODUCT AVAILABILITY */}
      <FoodAvailabilitySection />

      {/* SECTION 4 — CONTACT DETAILS */}
      <ContactSection />
    </>
  );
}
