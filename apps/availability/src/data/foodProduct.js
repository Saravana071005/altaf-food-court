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

export const SEQUENCE_CONFIG = {
  basePath: '/frames/transformation',
  manifestUrl: '/frames/transformation/manifest.json',
  frameCount: FRAME_COUNT,
  maxFrameIndex: MAX_FRAME_INDEX,
  width: 1920,
  height: 1080,
  fallbackImage: fallbackBowlImage,
  // First-load essential stride ensures frame 0, key checkpoints, and frame 118 decode cleanly before dismissing loader
  essentialStride: 8,
  desktopBatchSize: 5,
  mobileBatchSize: 3,
};

export function buildFrameUrl(index) {
  const num = String(index + 1).padStart(3, '0');
  return `${SEQUENCE_CONFIG.basePath}/ezgif-frame-${num}.jpg`;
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
