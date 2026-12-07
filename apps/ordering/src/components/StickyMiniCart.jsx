import React from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, ArrowRight } from 'lucide-react';
import { formatCurrency } from '../../../../shared/utils/formatters.js';

export default function StickyMiniCart({ itemCount, totalAmount, to = '/cart' }) {
  if (!itemCount || itemCount <= 0) return null;
  return (
    <div className="sticky-mini-cart" role="region" aria-label="Cart summary">
      <div className="sticky-mini-cart__bar">
        <div>
          <div style={{ fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--brand-silver)', fontWeight: 700 }}>
            {itemCount} {itemCount === 1 ? 'Item' : 'Items'} Added
          </div>
          <div style={{ fontSize: '1.14rem', fontWeight: 800, color: '#FFFFFF' }}>
            {formatCurrency(totalAmount)}
          </div>
        </div>
        <Link to={to} className="btn btn-secondary btn-sm">
          <ShoppingBag size={16} /> View Cart <ArrowRight size={15} />
        </Link>
      </div>
    </div>
  );
}
