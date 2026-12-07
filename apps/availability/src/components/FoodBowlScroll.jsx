import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown, ChevronDown } from 'lucide-react';
import { BRAND } from '../../../../shared/constants/brand.js';
import { FRAME_COUNT, SEQUENCE_CONFIG } from '../data/foodProduct';
import BrandLogo from './BrandLogo';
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
  const progressFillRef = useRef(null);
  const frameTextRef = useRef(null);

  const [essentialsReady, setEssentialsReady] = useState(false);
  const [preloadPercent, setPreloadPercent] = useState(0);
  const [canvasFailed, setCanvasFailed] = useState(() => !supports2DCanvas());
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const handlePreloadProgress = useCallback(({ essentialLoaded, essentialTotal, loaded, total }) => {
    const pct =
      essentialLoaded < essentialTotal
        ? Math.round((essentialLoaded / Math.max(1, essentialTotal)) * 100)
        : Math.round((loaded / Math.max(1, total)) * 100);
    setPreloadPercent(pct);
  }, []);

  const handleEssentialsReady = useCallback(() => {
    setEssentialsReady(true);
  }, []);

  const handleFrameChange = useCallback((frameIndex) => {
    const num = frameIndex + 1;
    const padded = String(num).padStart(3, '0');
    if (outerRef.current) {
      outerRef.current.dataset.frame = padded;
    }
    if (frameTextRef.current) {
      frameTextRef.current.textContent = `${padded} / ${FRAME_COUNT}`;
    }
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

    const updateHudDom = (p) => {
      outerEl.dataset.progress = p.toFixed(3);
      if (scrollCueRef.current) {
        scrollCueRef.current.style.opacity = Math.max(0, 1 - p * 12).toFixed(3);
      }
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${Math.max(0.02, p).toFixed(3)})`;
      }
    };

    const handleResize = () => {
      seqRef.current?.resize();
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    if (isReduced || canvasFailed) {
      updateHudDom(1);
      seqRef.current?.setScrollProgress(1);
      if (typeof onProgressChange === 'function') {
        onProgressChange(1);
      }
      return () => {
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
      };
    }

    updateHudDom(0);

    const gsapCtx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: outerEl,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.18,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const p = self.progress;
          seqRef.current?.setScrollProgress(p);
          updateHudDom(p);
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
      window.cancelAnimationFrame(rafRefresh);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      gsapCtx.revert();
    };
  }, [canvasFailed, onProgressChange]);

  const brandOverlay = (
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

  if (canvasFailed) {
    return (
      <section
        id="food-experience"
        className="hero-3d-stage hero-3d-stage--fallback"
        data-progress="1.000"
        data-frame="118"
      >
        <div className="hero-ambient-lighting" aria-hidden="true" />
        <img
          src={SEQUENCE_CONFIG.fallbackImage}
          alt="ALTHAF FOOD COURT Signature Chicken Fried Rice"
          className="hero-fallback-full-img"
        />
        {brandOverlay}
      </section>
    );
  }

  return (
    <section
      ref={outerRef}
      id="food-experience"
      className="food-scroll-outer"
      data-progress="0.000"
      data-frame="001"
      data-total-frames={String(FRAME_COUNT)}
      aria-label="ALTHAF FOOD COURT Scroll-Driven Food Transformation Hero"
    >
      <div className="food-sticky-stage">
        <div className="hero-ambient-lighting" aria-hidden="true" />

        <FoodCanvasSequence
          ref={seqRef}
          reducedMotion={reducedMotion}
          onPreloadProgress={handlePreloadProgress}
          onEssentialsReady={handleEssentialsReady}
          onFrameChange={handleFrameChange}
          onError={handleError}
        />

        {brandOverlay}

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
            <span>Scroll to Explore</span>
            <ChevronDown size={15} className="hero-scroll-cue__icon" />
          </div>

          <div className="hero-progress-hud" aria-label="Sequence progress">
            <span className="hero-progress-hud__dot" aria-hidden="true" />
            <div className="hero-progress-hud__track">
              <div ref={progressFillRef} className="hero-progress-hud__fill" />
            </div>
            <span ref={frameTextRef} className="hero-progress-hud__num">
              001 / {FRAME_COUNT}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
