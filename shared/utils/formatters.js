export function formatCurrency(amount) {
  const numeric = Math.round((Number(amount || 0) + Number.EPSILON) * 100) / 100;
  const hasFraction = Math.abs(numeric - Math.round(numeric)) > 1e-6;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatOrderType(orderType = 'DINING') {
  if (orderType === 'TAKEAWAY') return 'TAKEAWAY';
  return 'DINING';
}

export function formatTableLabel(tableNumber, orderType = 'DINING') {
  if (orderType === 'TAKEAWAY') {
    return 'Takeaway';
  }
  const n = Number(tableNumber);
  if (!Number.isInteger(n) || n < 1) {
    return 'Takeaway';
  }
  return `Table ${String(n).padStart(2, '0')}`;
}

export function formatTableNoBadge(tableNumber, orderType = 'DINING') {
  if (orderType === 'TAKEAWAY') {
    return 'TAKEAWAY';
  }
  const n = Number(tableNumber);
  if (!Number.isInteger(n) || n < 1) {
    return 'TAKEAWAY';
  }
  return `TABLE NO: ${String(n).padStart(2, '0')}`;
}

export function formatOrderTime(isoString) {
  if (!isoString) return 'Just now';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatOrderDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatOrderDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatRelativeTime(isoString) {
  if (!isoString) return 'Just now';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function resolveImageUrl(imageUrl, apiBaseUrl = '') {
  if (!imageUrl) return '';
  if (/^(https?:|data:|blob:)/i.test(imageUrl)) {
    return imageUrl;
  }
  const cleanBase = String(apiBaseUrl || '').replace(/\/+$/, '');
  const cleanPath = imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`;
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}
