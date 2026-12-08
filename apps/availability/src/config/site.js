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
   * Google review rating shown on the homepage, e.g. { rating: 4.8, count: '1.2k' }.
   * Leave as null until the owner supplies the real figures — the homepage then
   * shows a "Read our Google reviews" link instead of numbers.
   */
  googleReviews: null,

  /** Live data refresh fallback when the realtime socket is not connected. */
  pollIntervalMs: 30000,
};

export const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About Us' },
  { to: '/menu', label: 'Menu' },
  { to: '/visit', label: 'Contact' },
];
