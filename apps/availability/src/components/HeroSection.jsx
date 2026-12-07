import React, { Component, Suspense } from 'react';
import { ArrowDown } from 'lucide-react';
import { BRAND } from '../../../../shared/constants/brand.js';
import { SEQUENCE_CONFIG } from '../data/foodProduct';
import BrandLogo from './BrandLogo';
import '../styles/hero.css';

const FoodBowlScroll = React.lazy(() => import('./FoodBowlScroll'));

class HeroErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function HeroBrandCard({ restaurant }) {
  return (
    <aside className="hero-glass-panel" aria-label="Brand identity">
      <div className="hero-glass-panel__accent" aria-hidden="true" />
      <div className="hero-glass-panel__brand-row">
        <BrandLogo size="sm" showWordmark={false} />
        <h1 className="hero-glass-panel__title">
          <span className="hero-glass-panel__navy">{BRAND.shortTop}</span>
          <span className="hero-glass-panel__sub">{BRAND.shortBottom}</span>
        </h1>
      </div>
      <p className="hero-glass-panel__desc">
        {restaurant?.tagline || BRAND.tagline}
      </p>
      <div className="hero-glass-panel__cta">
        <a href="#availability-section" className="btn btn-primary btn-sm">
          Explore Live Menu <ArrowDown size={14} />
        </a>
      </div>
    </aside>
  );
}

function HeroLoadingState({ restaurant }) {
  return (
    <section
      id="food-experience"
      className="hero-3d-stage hero-3d-stage--loading"
      aria-label="Loading Althaf Food Court Experience"
    >
      <div className="hero-ambient-lighting" aria-hidden="true" />
      <div className="hero-loader-center">
        <BrandLogo size="lg" variant="light" showWordmark={false} />
        <div className="hero-loader-ring" aria-hidden="true" />
        <p className="hero-loader-text">Preparing ALTHAF FOOD COURT...</p>
      </div>
      <HeroBrandCard restaurant={restaurant} />
    </section>
  );
}

function HeroFallbackView({ restaurant }) {
  return (
    <section
      id="food-experience"
      className="hero-3d-stage hero-3d-stage--fallback"
      aria-label="Althaf Food Court Signature Dish"
    >
      <div className="hero-ambient-lighting" aria-hidden="true" />
      <img
        src={SEQUENCE_CONFIG.fallbackImage}
        alt="ALTHAF FOOD COURT Signature Chicken Fried Rice"
        className="hero-fallback-full-img"
      />
      <HeroBrandCard restaurant={restaurant} />
    </section>
  );
}

export default function HeroSection({ restaurant, onProgressChange }) {
  const fallback = <HeroFallbackView restaurant={restaurant} />;

  return (
    <HeroErrorBoundary fallback={fallback}>
      <Suspense fallback={<HeroLoadingState restaurant={restaurant} />}>
        <FoodBowlScroll
          restaurant={restaurant}
          onProgressChange={onProgressChange}
        />
      </Suspense>
    </HeroErrorBoundary>
  );
}
