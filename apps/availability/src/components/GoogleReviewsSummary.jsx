import React from 'react';
import { Star } from 'lucide-react';
import { SITE } from '../config/site';

/**
 * Compact Google Reviews label + star visual.
 * If a verified rating is configured in SITE.googleReviews, displays that exact rating
 * (never over-filling stars); otherwise displays the clean 5-star visual linking to Maps.
 */
export default function GoogleReviewsSummary({ className = '', onClick }) {
  const verified = SITE.googleReviews;
  const hasVerifiedRating =
    verified && Number.isFinite(Number(verified.rating)) && Number(verified.rating) > 0;
  const ratingValue = hasVerifiedRating ? Math.min(5, Math.max(0, Number(verified.rating))) : 5;

  return (
    <a
      href={SITE.googleMapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={`google-reviews-compact ${className}`.trim()}
      aria-label={
        hasVerifiedRating
          ? `Google Reviews: ${ratingValue} out of 5 stars`
          : 'Google Reviews — view on Google Maps'
      }
    >
      <span className="google-reviews-compact__label">Google Reviews</span>
      <span className="google-reviews-compact__stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((index) => {
          const filled = index <= Math.floor(ratingValue) || (!hasVerifiedRating && index <= 5);
          const partial = hasVerifiedRating && !filled && index - ratingValue < 1 && ratingValue % 1 >= 0.5;
          return (
            <Star
              key={index}
              size={15}
              fill={filled || partial ? '#F2B33D' : 'transparent'}
              stroke="#F2B33D"
              strokeWidth={1.8}
            />
          );
        })}
        {hasVerifiedRating ? (
          <strong className="google-reviews-compact__num">{ratingValue.toFixed(1)}</strong>
        ) : null}
      </span>
    </a>
  );
}
