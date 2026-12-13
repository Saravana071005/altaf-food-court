import { AVAILABILITY, isOrderBlockedAvailability } from '../../../../shared/constants/availability.js';
import { BRAND } from '../../../../shared/constants/brand.js';

export const STATUS_META = {
  [AVAILABILITY.AVAILABLE]: { label: 'Available', tone: 'available' },
  [AVAILABILITY.LIMITED]: { label: 'Limited Stock', tone: 'limited' },
  [AVAILABILITY.OUT_OF_STOCK]: { label: 'Out of Stock', tone: 'unavailable' },
  [AVAILABILITY.UNAVAILABLE]: { label: 'Not Available', tone: 'unavailable' },
};

export function getStatusMeta(availability) {
  return STATUS_META[availability] || STATUS_META[AVAILABILITY.AVAILABLE];
}

export function isOutOfStock(product) {
  return isOrderBlockedAvailability(product?.availability);
}

export function getCategory(product) {
  const c = product?.categoryId;
  if (c && typeof c === 'object') return { id: c._id, name: c.name, slug: c.slug };
  return { id: c || null, name: '', slug: '' };
}

/**
 * Returns the price to display. Honours an active, in-date offer when the backend
 * sends one (product.offer); otherwise falls back to the regular price.
 */
export function getDisplayPrice(product, now = Date.now()) {
  const price = Number(product?.price) || 0;
  const offer = product?.offer;
  const offerPrice = Number(offer?.offerPrice) || 0;
  const starts = offer?.startDate ? new Date(offer.startDate).getTime() : null;
  const ends = offer?.expiryDate ? new Date(offer.expiryDate).getTime() : null;
  const active =
    Boolean(offer?.isActive) &&
    offerPrice > 0 &&
    offerPrice < price &&
    (starts === null || Number.isNaN(starts) || starts <= now) &&
    (ends === null || Number.isNaN(ends) || ends >= now);
  return {
    price: active ? offerPrice : price,
    originalPrice: active ? price : null,
    offerLabel: active ? String(offer?.label || '').trim() : '',
  };
}

/**
 * Restaurant settings come from the backend. Fields still holding the backend's
 * seed defaults are sample values, not real store details, so they are hidden.
 */
const PLACEHOLDER_VALUES = {
  address: BRAND.defaultAddress,
  phone: BRAND.defaultPhone,
  openingHours: BRAND.defaultHours,
};

export function getVerifiedStoreField(restaurant, field) {
  const value = String(restaurant?.[field] || '').trim();
  if (!value) return '';
  if (PLACEHOLDER_VALUES[field] && value === PLACEHOLDER_VALUES[field]) return '';
  return value;
}

export function telHref(phone) {
  return `tel:${String(phone).replace(/[^\d+]/g, '')}`;
}
