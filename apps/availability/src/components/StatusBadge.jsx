import React from 'react';
import { getStatusMeta } from '../lib/menu';

export default function StatusBadge({ availability, className = '' }) {
  const meta = getStatusMeta(availability);
  return (
    <span className={`status-badge status-badge--${meta.tone} ${className}`.trim()}>
      <span className="status-badge__dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function DietMark({ isVeg }) {
  return (
    <span
      className={`diet-mark ${isVeg ? 'diet-mark--veg' : 'diet-mark--nonveg'}`}
      role="img"
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      title={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
    />
  );
}
