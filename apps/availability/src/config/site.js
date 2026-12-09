/**
 * ALTHAF FOOD COURT — customer website configuration.
 *
 * Keep public, non-secret site settings here so they can be updated in one place.
 * Nothing in this file is a credential.
 */

export const SITE = {
  name: 'ALTHAF FOOD COURT',

  /**
   * Official Google Maps link supplied by the owner (Dec 2026).
   * Resolves to the Google Maps place "Althaf Food Court".
   * Update ONLY with a link provided by the owner.
   */
  googleMapsUrl: 'https://maps.app.goo.gl/2Q2ZkMKRxxRxy9uc8',

  /**
   * Official Instagram profile URL.
   * Keep null (renders an owner-setup placeholder) until the owner supplies
   * the verified Instagram handle or URL (or sets VITE_INSTAGRAM_URL).
   */
  instagramUrl: (import.meta.env.VITE_INSTAGRAM_URL || '').trim() || null,
  instagramHandle: (import.meta.env.VITE_INSTAGRAM_HANDLE || '').trim() || null,

  /**
   * Verified Google review data shown on the homepage, e.g.
   * { rating: 4.8, count: '1.2k', reviews: [{ author, rating, text, relativeTime }] }.
   * Leave as null until a verified review source / owner data is supplied —
   * never fabricate ratings, review counts, or testimonials.
   */
  googleReviews: null,

  /** Live data refresh fallback when the realtime socket is not connected. */
  pollIntervalMs: 30000,
};

export const SECTION_IDS = {
  HOME: 'home',
  REVIEWS: 'google-reviews',
  AVAILABILITY: 'availability',
  CONTACT: 'contact',
};

export const NAV_LINKS = [
  { id: SECTION_IDS.HOME, label: 'Home', key: 'home' },
  { id: SECTION_IDS.REVIEWS, label: 'About Us', key: 'about' },
  { id: SECTION_IDS.AVAILABILITY, label: 'Menu', key: 'menu' },
  { id: SECTION_IDS.CONTACT, label: 'Contact', key: 'contact' },
];
