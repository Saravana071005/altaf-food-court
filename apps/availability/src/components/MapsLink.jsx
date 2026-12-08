import React from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { SITE } from '../config/site';

/**
 * "Find our store" control styled after the Figma "Google Maps — Get directions" pill.
 * Opens the owner-supplied Google Maps link in a new tab (the Maps app on phones).
 */
export default function MapsLink({ title = 'Find Our Store', subtitle = 'Google Maps · Get directions', className = '' }) {
  return (
    <a
      href={SITE.googleMapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`maps-pill ${className}`.trim()}
      aria-label={`${title} — opens Google Maps in a new tab`}
    >
      <span className="maps-pill__pin" aria-hidden="true">
        <MapPin size={20} strokeWidth={2.4} />
      </span>
      <span className="maps-pill__text">
        <span className="maps-pill__title">{title}</span>
        <span className="maps-pill__sub">{subtitle}</span>
      </span>
      <span className="maps-pill__arrow" aria-hidden="true">
        <ArrowRight size={18} strokeWidth={2.6} />
      </span>
    </a>
  );
}
