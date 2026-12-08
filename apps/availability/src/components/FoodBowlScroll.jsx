import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ChevronDown } from 'lucide-react';
import { BRAND } from '../../../../shared/constants/brand.js';
import { SEQUENCE_CONFIG } from '../data/foodProduct';
import BrandLogo from './BrandLogo';
import HeroBrandCard from './HeroBrandCard';
import FoodCanvasSequence from './FoodCanvasSequence';

gsap.registerPlugin(ScrollTrigger);

function supports2DCanvas() {
  if (typeof document === 'undefined') return false;
  try {
    return Boolean(document.createElement('canvas').getContext('2d'));
  } catch {
    return false;
  }
}

export default function FoodBowlScroll({ restaurant, onProgressChange }) {
  const outerRef = useRef(null);
  const seqRef = useRef(null);
  const scrollCueRef = useRef(null);
  const stableProgressRef = useRef(0);
  const stableViewportWidthRef = useRef(
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const essentialsReadyRef = useRef(false);

  const [essentialsReady, setEssentialsReady] = useState(false);
  const [preloadPercent, setPreloadPercent] = useState(0);
  const [canvasFailed, setCanvasFailed] = useState(() => !supports2DCanvas());
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const handlePreloadProgress = useCallback(({ essentialLoaded, essentialTotal, loaded, total }) => {
    // Avoid React re-renders during background scroll caching once loader has dismissed
    if (essentialsReadyRef.current) return;
    const pct =
      essentialLoaded < essentialTotal
        ? Math.round((essentialLoaded / Math.max(1, essentialTotal)) * 100)
        : Math.round((loaded / Math.max(1, total)) * 100);
    setPreloadPercent(pct);
  }, []);

  const handleEssentialsReady = useCallback(() => {
    essentialsReadyRef.current = true;
    setEssentialsReady(true);
  }, []);

  const handleError = useCallback(() => {
    setCanvasFailed(true);
    setEssentialsReady(true);
  }, []);

  useEffect(() => {
    const outerEl = outerRef.current;
    if (!outerEl) return undefined;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isReduced = motionQuery.matches;
    setReducedMotion(isReduced);

    const updateCueDom = (p) => {
      // Only update anchor progress when viewport width hasn't just undergone an orientation/layout resize
      if (Math.abs(window.innerWidth - stableViewportWidthRef.current) <= 40) {
        stableProgressRef.current = p;
      }
      outerEl.dataset.progress = p.toFixed(3);
      if (scrollCueRef.current) {
        const cueOpacity = Math.max(0, 1 - p * 16);
        scrollCueRef.current.style.opacity = cueOpacity.toFixed(3);
        scrollCueRef.current.style.visibility = cueOpacity <= 0.01 ? 'hidden' : 'visible';
      }
    };

    let lastResizeTimer = 0;
    const handleResize = () => {
      const nextWidth = window.innerWidth;
      const widthChanged = Math.abs(nextWidth - stableViewportWidthRef.current) > 40;
      const anchoredP = stableProgressRef.current;

      window.clearTimeout(lastResizeTimer);
      lastResizeTimer = window.setTimeout(() => {
        if (widthChanged && anchoredP > 0.01 && anchoredP < 0.99) {
          const newScrollSpan = Math.max(1, outerEl.offsetHeight - window.innerHeight);
          const targetTop = outerEl.offsetTop + anchoredP * newScrollSpan;
          window.scrollTo({ top: targetTop, behavior: 'instant' });
          document.documentElement.scrollTop = targetTop;
          seqRef.current?.setScrollProgress(anchoredP);
          updateCueDom(anchoredP);
        }
        stableViewportWidthRef.current = window.innerWidth;
        ScrollTrigger.refresh();
      }, 90);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    if (isReduced || canvasFailed) {
      updateCueDom(1);
      seqRef.current?.setScrollProgress(1);
      if (typeof onProgressChange === 'function') {
        onProgressChange(1);
      }
      return () => {
        window.clearTimeout(lastResizeTimer);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
      };
    }

    updateCueDom(0);

    const gsapCtx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: outerEl,
        start: 'top top',
        end: 'bottom bottom',
        // Immediate driver: buttery exponential interpolation is managed cleanly by FoodCanvasSequence
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const p = self.progress;
          seqRef.current?.setScrollProgress(p);
          updateCueDom(p);
          if (typeof onProgressChange === 'function') {
            onProgressChange(p);
          }
        },
      });
    }, outerEl);

    const rafRefresh = window.requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });

    return () => {
      window.clearTimeout(lastResizeTimer);
      window.cancelAnimationFrame(rafRefresh);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      gsapCtx.revert();
    };
  }, [canvasFailed, onProgressChange]);

  if (canvasFailed) {
    const isPortrait =
      typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.05;
    return (
      <section
        id="food-experience"
        className="hero-3d-stage hero-3d-stage--fallback"
        data-progress="1.000"
      >
        <img
          src={isPortrait ? SEQUENCE_CONFIG.portraitFallbackImage : SEQUENCE_CONFIG.fallbackImage}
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

  return (
    <section
      ref={outerRef}
      id="food-experience"
      className="food-scroll-outer"
      data-progress="0.000"
      aria-label="ALTHAF FOOD COURT Scroll-Driven Food Transformation Hero"
    >
      <div className="food-sticky-stage">
        <FoodCanvasSequence
          ref={seqRef}
          reducedMotion={reducedMotion}
          onPreloadProgress={handlePreloadProgress}
          onEssentialsReady={handleEssentialsReady}
          onError={handleError}
        />

        <HeroBrandCard restaurant={restaurant} />

        {!essentialsReady ? (
          <div className="hero-preload-overlay" role="status" aria-live="polite">
            <BrandLogo size="lg" variant="light" showWordmark={false} />
            <div className="hero-loader-ring" aria-hidden="true" />
            <p className="hero-loader-text">
              Loading {BRAND.name} ({preloadPercent}%)
            </p>
          </div>
        ) : null}

        <div className="hero-bottom-hud">
          <div ref={scrollCueRef} className="hero-scroll-cue" aria-hidden="true">
            <span>Scroll to explore</span>
            <ChevronDown size={14} className="hero-scroll-cue__icon" />
          </div>
        </div>
      </div>
    </section>
  );
}
