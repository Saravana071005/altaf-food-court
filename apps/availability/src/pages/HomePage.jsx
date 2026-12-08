import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Star } from 'lucide-react';
import { resolveImageUrl } from '../../../../shared/utils/formatters.js';
import { API_BASE_URL } from '../api/client';
import heroDish from '../assets/hero-dish.webp';
import MapsLink from '../components/MapsLink';
import { SITE } from '../config/site';
import { useAvailability } from '../context/AvailabilityContext';
import { isOutOfStock } from '../lib/menu';

function ReviewsBlock({ thumbs }) {
  const reviews = SITE.googleReviews;
  return (
    <div className="hero-reviews">
      {thumbs.length ? (
        <div className="hero-reviews__thumbs" aria-hidden="true">
          {thumbs.map((src) => (
            <img key={src} src={src} alt="" loading="lazy" />
          ))}
        </div>
      ) : null}
      <div>
        <div className="hero-reviews__title">Google Reviews</div>
        {reviews?.rating ? (
          <div className="hero-reviews__score">
            <Star size={15} fill="currentColor" strokeWidth={0} className="hero-reviews__star" />
            <strong>{reviews.rating}</strong>
            {reviews.count ? <span>({reviews.count} Reviews)</span> : null}
          </div>
        ) : (
          <a className="hero-reviews__link" href={SITE.googleMapsUrl} target="_blank" rel="noopener noreferrer">
            <Star size={14} fill="currentColor" strokeWidth={0} className="hero-reviews__star" />
            Read what diners say <ArrowUpRight size={14} />
          </a>
        )}
      </div>
    </div>
  );
}

export default function HomePage() {
  const { products } = useAvailability();

  // Small round dish thumbnails beside "Google Reviews" (mobile frame) — real menu photos only.
  const thumbs = products
    .filter((p) => p.imageUrl && !isOutOfStock(p))
    .slice(0, 3)
    .map((p) => resolveImageUrl(p.imageUrl, API_BASE_URL));

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="site-container hero__grid">
        <div className="hero__copy">
          <h1 id="hero-title" className="hero__title">
            <span className="hero__title-line">Taste the Tradition,</span>
            <span className="hero__title-accent">Love Every Bite!</span>
          </h1>
          <p className="hero__lead">Fresh Food. Authentic Flavours. Unforgettable Moments.</p>

          <div className="hero__actions">
            <Link to="/menu" className="btn-explore">
              Explore Now !
            </Link>
            <MapsLink className="hero__maps" />
          </div>

          <ReviewsBlock thumbs={thumbs} />
        </div>

        <div className="hero__visual" aria-hidden="true">
          <div className="hero__halo">
            <img src={heroDish} alt="" className="hero__dish" width="682" height="682" fetchpriority="high" />
          </div>
          <span className="hero__emoji hero__emoji--yum">😋</span>
          <span className="hero__emoji hero__emoji--fire">🔥</span>
          <span className="hero__spark hero__spark--a" />
          <span className="hero__spark hero__spark--b" />
          <span className="hero__spark hero__spark--c" />
        </div>
      </div>
    </section>
  );
}
