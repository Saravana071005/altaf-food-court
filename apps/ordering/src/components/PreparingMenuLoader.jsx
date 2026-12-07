import React from 'react';
import BrandLogo from './BrandLogo';

export default function PreparingMenuLoader({
  heading = 'Welcome to ALTHAF FOOD COURT',
  message = 'Preparing Your Table Menu...',
}) {
  return (
    <section className="welcome-screen" aria-live="polite" aria-busy="true">
      <div className="welcome-card welcome-card--loader">
        <BrandLogo size="lg" />

        <h1 className="welcome-loader__heading">{heading}</h1>

        <div className="culinary-loader" aria-hidden="true">
          <div className="culinary-loader__steam">
            <span className="steam-wisp steam-wisp--1" />
            <span className="steam-wisp steam-wisp--2" />
            <span className="steam-wisp steam-wisp--3" />
          </div>

          <svg
            viewBox="0 0 180 120"
            className="culinary-loader__svg"
            role="img"
            aria-label="Preparing fresh food"
          >
            <defs>
              <linearGradient id="navyPotBody" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1B2E4C" />
                <stop offset="100%" stopColor="#0F1D35" />
              </linearGradient>
              <linearGradient id="silverTrim" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#C7D2E2" />
                <stop offset="50%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#C7D2E2" />
              </linearGradient>
            </defs>

            <ellipse cx="90" cy="103" rx="46" ry="8" fill="rgba(199, 210, 226, 0.42)" className="flame-glow" />
            <path d="M68 102 Q74 90 80 102 Q86 88 92 102 Q98 90 104 102 Q110 92 114 102" fill="none" stroke="#172947" strokeWidth="3" strokeLinecap="round" className="flame-flicker" />

            <g className="pot-bob">
              <path d="M36 58 C24 58, 24 72, 38 72" fill="none" stroke="url(#silverTrim)" strokeWidth="4.5" strokeLinecap="round" />
              <path d="M144 58 C156 58, 156 72, 142 72" fill="none" stroke="url(#silverTrim)" strokeWidth="4.5" strokeLinecap="round" />

              <path
                d="M38 52 L142 52 L134 86 C132 94, 123 98, 114 98 L66 98 C57 98, 48 94, 46 86 Z"
                fill="url(#navyPotBody)"
                stroke="url(#silverTrim)"
                strokeWidth="2.5"
              />

              <rect x="34" y="45" width="112" height="9" rx="4.5" fill="url(#silverTrim)" />

              <g className="pot-lid">
                <path
                  d="M42 44 C50 26, 130 26, 138 44 Z"
                  fill="#172947"
                  stroke="url(#silverTrim)"
                  strokeWidth="2.2"
                />
                <circle cx="90" cy="24" r="6" fill="url(#silverTrim)" />
              </g>
            </g>
          </svg>
        </div>

        <p className="welcome-loader__status">{message}</p>

        <div className="welcome-loader__bar" role="progressbar" aria-valuetext={message}>
          <div className="welcome-loader__bar-fill" />
        </div>
      </div>
    </section>
  );
}
