import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Tag, X } from 'lucide-react';
import { formatCurrency } from '../../../../shared/utils/formatters.js';

export default function CouponSection({
  appliedCoupon = null,
  couponDiscountAmount = 0,
  couponError = '',
  validating = false,
  onApply,
  onRemove,
}) {
  const [codeInput, setCodeInput] = useState('');
  const [localError, setLocalError] = useState('');

  const displayError = localError || couponError;

  const handleApplyClick = async () => {
    const trimmed = codeInput.trim().toUpperCase();
    if (!trimmed) {
      setLocalError('Please enter a coupon code.');
      return;
    }
    setLocalError('');
    try {
      await onApply(trimmed);
      setCodeInput('');
    } catch (err) {
      setLocalError(err?.message || 'Unable to apply coupon.');
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleApplyClick();
    }
  };

  return (
    <div
      style={{
        marginTop: '0.85rem',
        marginBottom: '0.85rem',
        padding: '0.85rem',
        borderRadius: 'var(--radius-sm)',
        background: 'var(--bg-primary)',
        border: '1px solid var(--border-default)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
          fontSize: '0.78rem',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--brand-navy)',
          marginBottom: '0.5rem',
        }}
      >
        <Tag size={13} aria-hidden="true" /> Coupon Code
      </div>

      {appliedCoupon ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            padding: '0.55rem 0.7rem',
            borderRadius: 'var(--radius-xs)',
            background: 'var(--status-available-bg)',
            border: '1px solid var(--status-available-border)',
            color: 'var(--status-available-text)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: '0.86rem' }}>
              <CheckCircle2 size={15} />
              <span>{appliedCoupon.code}</span>
            </div>
            <div style={{ fontSize: '0.76rem', opacity: 0.92 }}>
              {appliedCoupon.name} • Saved {formatCurrency(couponDiscountAmount)}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{
              padding: '0.28rem 0.58rem',
              fontSize: '0.74rem',
              borderColor: 'var(--status-available-border)',
              color: 'var(--status-available-text)',
              background: '#FFFFFF',
            }}
            onClick={() => {
              setLocalError('');
              onRemove();
            }}
          >
            <X size={13} /> REMOVE
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '0.45rem' }}>
          <input
            type="text"
            className="input-field"
            style={{
              flex: 1,
              textTransform: 'uppercase',
              fontSize: '0.86rem',
              padding: '0.48rem 0.65rem',
            }}
            placeholder="Enter Coupon Code"
            aria-label="Enter Coupon Code"
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value.toUpperCase());
              if (localError) setLocalError('');
            }}
            onKeyDown={handleKeyDown}
            disabled={validating}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={validating}
            onClick={handleApplyClick}
          >
            {validating ? 'Checking...' : 'APPLY'}
          </button>
        </div>
      )}

      {displayError ? (
        <div
          role="alert"
          style={{
            marginTop: '0.5rem',
            padding: '0.45rem 0.6rem',
            borderRadius: 'var(--radius-xs)',
            background: 'var(--status-unavailable-bg)',
            border: '1px solid var(--status-unavailable-border)',
            color: 'var(--status-unavailable-text)',
            fontSize: '0.78rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <AlertCircle size={14} style={{ flexShrink: 0 }} />
          <span>{displayError}</span>
        </div>
      ) : null}
    </div>
  );
}
