import React from 'react';
import { Link } from 'react-router-dom';
import officialLogo from '../../../../shared/assets/althaf-logo.jpg';
import MapsLink from '../components/MapsLink';

const POINTS = [
  { title: 'Fresh food', text: 'Dishes prepared fresh in our kitchen.' },
  { title: 'Authentic flavours', text: 'Recipes that taste of tradition, served with care.' },
  { title: 'Live availability', text: 'Our menu page shows what the kitchen has ready right now.' },
];

export default function AboutPage() {
  return (
    <>
      <section className="page-band">
        <div className="site-container page-band__inner">
          <div>
            <span className="eyebrow">About us</span>
            <h1 className="page-band__title">
              Taste the Tradition, <span className="text-accent">Love Every Bite!</span>
            </h1>
          </div>
        </div>
      </section>

      <section className="site-container about">
        <img src={officialLogo} alt="ALTHAF FOOD COURT" className="about__logo" width="385" height="380" />
        <div className="about__body">
          <p className="about__lead">
            ALTHAF FOOD COURT is about fresh food, authentic flavours and unforgettable moments shared at the table.
          </p>
          <ul className="about__points">
            {POINTS.map((p) => (
              <li key={p.title}>
                <strong>{p.title}</strong>
                <span>{p.text}</span>
              </li>
            ))}
          </ul>
          <div className="about__actions">
            <Link to="/menu" className="btn-explore">Explore Now !</Link>
            <MapsLink className="maps-pill--light" />
          </div>
        </div>
      </section>
    </>
  );
}
