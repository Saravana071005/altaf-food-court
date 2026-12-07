import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export default function QrCodeDisplay({ value, size = 160, alt = 'QR Code' }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    if (!value) return undefined;
    QRCode.toDataURL(value, {
      width: Math.max(size * 2, 280),
      margin: 2,
      color: { dark: '#172947', light: '#FFFFFF' },
    })
      .then((url) => { if (active) setDataUrl(url); })
      .catch(() => {});
    return () => { active = false; };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{
          width: size,
          height: size,
          background: '#EEF2F8',
          borderRadius: 10,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#172947',
          fontSize: '0.78rem',
          fontWeight: 600,
        }}
      >
        Generating...
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        background: '#FFFFFF',
        padding: 6,
        border: '1px solid #DCE3EC',
      }}
    />
  );
}
