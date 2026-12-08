import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, MapPin, Phone } from 'lucide-react';
import MapsLink from '../components/MapsLink';
import { useAvailability } from '../context/AvailabilityContext';
import { getVerifiedStoreField, telHref } from '../lib/menu';

export default function VisitPage() {
  const { restaurant } = useAvailability();
  const address = getVerifiedStoreField(restaurant, 'address');
  const phone = getVerifiedStoreField(restaurant, 'phone');
  const hours = getVerifiedStoreField(restaurant, 'openingHours');

  return (
    <>
      <section className="page-band">
        <div className="site-container page-band__inner">
          <div>
            <span className="eyebrow">Contact &amp; location</span>
            <h1 className="page-band__title">
              Find Our <span className="text-accent">Store</span>
            </h1>
            <p className="page-band__lead">Get directions to ALTHAF FOOD COURT on Google Maps.</p>
          </div>
        </div>
      </section>

      <section className="site-container visit">
        <div className="visit__card">
          <span className="visit__icon" aria-hidden="true">
            <MapPin size={28} />
          </span>
          <h2 className="visit__title">ALTHAF FOOD COURT</h2>
          {address ? <p className="visit__address">{address}</p> : null}
          <MapsLink title="Open in Google Maps" subtitle="Directions on mobile & desktop" className="maps-pill--light" />

          {hours || phone ? (
            <ul className="visit__facts">
              {hours ? (
                <li>
                  <Clock size={18} aria-hidden="true" />
                  <span>{hours}</span>
                </li>
              ) : null}
              {phone ? (
                <li>
                  <Phone size={18} aria-hidden="true" />
                  <a href={telHref(phone)}>{phone}</a>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>

        <div className="visit__side">
          <h2 className="visit__side-title">Check before you visit</h2>
          <p>See which dishes are available right now — our menu updates live from the kitchen.</p>
          <Link to="/menu" className="btn-explore">Explore Now !</Link>
        </div>
      </section>
    </>
  );
}
