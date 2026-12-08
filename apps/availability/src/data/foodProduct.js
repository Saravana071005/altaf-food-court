import fallbackBowlImage from '../assets/chicken-fried-rice-bowl.jpg';

export const FOOD_THEME = {
  navyPrimary: '#172947',
  navySecondary: '#1B2E4C',
  backgroundPrimary: '#F5F7FA',
  surfaceWhite: '#FFFFFF',
  lightSilver: '#C7D2E2',
  textPrimary: '#172947',
  textSecondary: '#64748B',
  borderDefault: '#DCE3EC',
};

export const FRAME_COUNT = 118;
export const MAX_FRAME_INDEX = FRAME_COUNT - 1; // 117

export const SEQUENCE_PROFILES = {
  desktop: {
    key: 'desktop',
    basePath: '/frames/desktop-frames',
    manifestUrl: '/frames/desktop-frames/manifest.json',
    pngFallbackPath: '/frames/enhanced_4k_frames',
    width: 3840,
    height: 2160,
    essentialStride: 10,
    desktopBatchSize: 4,
    mobileBatchSize: 3,
  },
  mobile: {
    key: 'mobile',
    basePath: '/frames/mobile-frames',
    manifestUrl: '/frames/mobile-frames/manifest.json',
    pngFallbackPath: '/frames/enhanced_4k_frames',
    width: 2160,
    height: 3840,
    essentialStride: 10,
    desktopBatchSize: 3,
    mobileBatchSize: 3,
  },
};

export const SEQUENCE_CONFIG = {
  ...SEQUENCE_PROFILES.desktop,
  frameCount: FRAME_COUNT,
  maxFrameIndex: MAX_FRAME_INDEX,
  fallbackImage: '/frames/desktop-frames/frame-118.webp',
  portraitFallbackImage: '/frames/mobile-frames/frame-118.webp',
  secondaryFallbackImage: fallbackBowlImage,
};

let cachedWebpSupport = null;

export function supportsWebP() {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    if (typeof c.toDataURL === 'function') {
      cachedWebpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
      return cachedWebpSupport;
    }
  } catch {
    // ignore
  }
  cachedWebpSupport = true;
  return cachedWebpSupport;
}

/**
 * Select landscape 16:9 (desktop) vs 9:16 portrait (mobile) frame profile strictly
 * from viewport aspect ratio so tablets/phones dynamically pick the optimal orientation.
 */
export function selectSequenceProfile(viewportWidth, viewportHeight) {
  const vw = Math.max(1, Number(viewportWidth) || 1280);
  const vh = Math.max(1, Number(viewportHeight) || 720);
  return vh > vw * 1.05 ? SEQUENCE_PROFILES.mobile : SEQUENCE_PROFILES.desktop;
}

export function buildFrameUrl(index, profile = SEQUENCE_PROFILES.desktop, useWebp = supportsWebP()) {
  const num = String(index + 1).padStart(3, '0');
  if (!useWebp) {
    return `${profile.pngFallbackPath}/frame-${num}.png`;
  }
  return `${profile.basePath}/frame-${num}.webp`;
}

export function getFrameIndexFromProgress(scrollProgress) {
  const safeProgress =
    scrollProgress >= 0.995 ? 1 : Math.max(0, Math.min(1, Number(scrollProgress) || 0));
  return Math.max(0, Math.min(MAX_FRAME_INDEX, Math.floor(safeProgress * MAX_FRAME_INDEX)));
}

export const AVAILABILITY_SECTION_COPY = {
  eyebrow: 'Live Kitchen Menu',
  headline: 'Your favourites are prepared fresh.',
  paragraph:
    "Explore today's live dish availability, browse categories, and inspect portion status before dining at ALTHAF FOOD COURT.",
};

export const FINAL_CTA_COPY = {
  eyebrow: 'ALTHAF FOOD COURT Dining',
  headline: 'Authentic flavour, freshly served.',
  paragraph: 'Browse live kitchen availability, scan your table QR when seated, and enjoy every signature dish.',
};
