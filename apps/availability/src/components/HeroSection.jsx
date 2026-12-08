import React, { Component, Suspense } from 'react';
import { SEQUENCE_CONFIG } from '../data/foodProduct';
import BrandLogo from './BrandLogo';
import HeroBrandCard from './HeroBrandCard';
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

function HeroLoadingState({ restaurant }) {
  return (
    <section
      id="food-experience"
      className="hero-3d-stage hero-3d-stage--loading"
      aria-label="Loading Althaf Food Court Experience"
    >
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
  const isPortrait =
    typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.05;
  const fallbackSrc = isPortrait
    ? SEQUENCE_CONFIG.portraitFallbackImage
    : SEQUENCE_CONFIG.fallbackImage;

  return (
    <section
      id="food-experience"
      className="hero-3d-stage hero-3d-stage--fallback"
      aria-label="Althaf Food Court Signature Dish"
    >
      <img
        src={fallbackSrc}
        onError={(e) => {
          if (e.currentTarget.src !== SEQUENCE_CONFIG.secondaryFallbackImage) {
            e.currentTarget.src = SEQUENCE_CONFIG.secondaryFallbackImage;
          }
        }}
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
