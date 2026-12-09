import React from 'react';
import { SECTION_IDS } from '../config/site';
import GoogleReviewsSummary from './GoogleReviewsSummary';

export default function GoogleReviewsSection() {
  return (
    <section
      id={SECTION_IDS.REVIEWS}
      className="reviews-bottom-strip"
      aria-label="Google Reviews"
    >
      <div className="site-container reviews-bottom-strip__inner">
        <GoogleReviewsSummary className="google-reviews-compact--light" />
      </div>
    </section>
  );
}
