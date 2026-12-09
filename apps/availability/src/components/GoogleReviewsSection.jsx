import React from 'react';
import { ArrowUpRight, ExternalLink, MessageSquareQuote, ShieldCheck, Star } from 'lucide-react';
import { SECTION_IDS, SITE } from '../config/site';
import { scrollToSection } from '../lib/scroll';

export default function GoogleReviewsSection() {
  const verified = SITE.googleReviews;
  const reviewsList = Array.isArray(verified?.reviews) ? verified.reviews : [];

  return (
    <section
      id={SECTION_IDS.REVIEWS}
      className="reviews-band"
      aria-labelledby="google-reviews-heading"
    >
      <div className="site-container">
        <div className="reviews-band__header">
          <div>
            <span className="section-eyebrow">Verified Diner Feedback</span>
            <h2 id="google-reviews-heading" className="section-heading">
              Google Reviews
            </h2>
            <p className="section-subcopy">
              Authentic customer experiences shared publicly on Google Maps for{' '}
              <strong>{SITE.name}</strong>.
            </p>
          </div>

          <a
            href={SITE.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-solid reviews-band__cta"
          >
            View Reviews on Google Maps <ExternalLink size={16} />
          </a>
        </div>

        {verified?.rating ? (
          <div className="reviews-verified-grid">
            <div className="reviews-summary-card">
              <div className="reviews-summary-card__score">
                <Star size={28} fill="#F2B33D" strokeWidth={0} aria-hidden="true" />
                <strong>{verified.rating}</strong>
                <span>/ 5.0</span>
              </div>
              {verified.count ? (
                <p className="reviews-summary-card__count">
                  Based on {verified.count} verified Google reviews
                </p>
              ) : null}
              <a
                href={SITE.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="reviews-summary-card__link"
              >
                Read all reviews on Google Maps <ArrowUpRight size={15} />
              </a>
            </div>

            {reviewsList.length > 0 ? (
              <div className="reviews-cards-grid">
                {reviewsList.map((rev, idx) => (
                  <article key={`${rev.author || 'guest'}-${idx}`} className="review-card">
                    <div className="review-card__top">
                      <strong>{rev.author}</strong>
                      <span className="review-card__stars" aria-label={`${rev.rating} out of 5 stars`}>
                        {Array.from({ length: Number(rev.rating || 5) }).map((_, sIdx) => (
                          <Star key={sIdx} size={14} fill="#F2B33D" strokeWidth={0} />
                        ))}
                      </span>
                    </div>
                    <p className="review-card__text">{rev.text}</p>
                    {rev.relativeTime ? (
                      <span className="review-card__time">{rev.relativeTime}</span>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="reviews-honest-panel">
            <div className="reviews-honest-panel__main">
              <div className="reviews-honest-panel__badge">
                <Star size={18} fill="#F2B33D" strokeWidth={0} aria-hidden="true" />
                <span>Official Google Maps Profile</span>
              </div>
              <h3 className="reviews-honest-panel__title">
                Read genuine guest ratings &amp; reviews directly on Google
              </h3>
              <p className="reviews-honest-panel__desc">
                We only display verified ratings and real guest feedback synced from Google Maps — no simulated review counts or fabricated quotes are ever shown here.
              </p>
              <div className="reviews-honest-panel__actions">
                <a
                  href={SITE.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-solid"
                >
                  Open Google Reviews <ArrowUpRight size={16} />
                </a>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => scrollToSection(SECTION_IDS.AVAILABILITY)}
                >
                  Check Today&apos;s Menu
                </button>
              </div>
            </div>

            <div className="reviews-honest-panel__pillars">
              <div className="reviews-pillar">
                <ShieldCheck size={20} className="reviews-pillar__icon" aria-hidden="true" />
                <div>
                  <strong>100% Authentic Source</strong>
                  <span>Linked directly to the official Althaf Food Court listing on Google Maps.</span>
                </div>
              </div>
              <div className="reviews-pillar">
                <MessageSquareQuote size={20} className="reviews-pillar__icon" aria-hidden="true" />
                <div>
                  <strong>Dine-In Feedback</strong>
                  <span>See guest photos, honest dish comments, and directions before visiting.</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
