import { io } from 'socket.io-client';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

export async function fetchAvailabilityPayload() {
  const response = await fetch(`${API_BASE_URL}/api/availability`);
  const payload = await response.json().catch(() => ({
    ok: false,
    message: `Server returned status ${response.status}`,
  }));

  if (!response.ok || payload.ok === false) {
    throw new Error(payload.message || `API request failed (${response.status})`);
  }

  return payload.data;
}

export async function validateCustomerTableQr({ table = null, ct = '', t = '' } = {}) {
  const params = new URLSearchParams();
  if (table !== null && table !== undefined && table !== '') {
    params.set('table', String(table));
  }
  if (ct) {
    params.set('ct', String(ct));
  }
  if (t && !ct) {
    params.set('t', String(t));
  }
  const response = await fetch(`${API_BASE_URL}/api/orders/dining-qr/validate?${params.toString()}`);
  const payload = await response.json().catch(() => ({
    ok: false,
    message: `Server returned status ${response.status}`,
  }));

  if (!response.ok || payload.ok === false) {
    const err = new Error(payload.message || `QR validation failed (${response.status})`);
    err.status = response.status;
    err.qrStatus = payload.details?.qrStatus || 'INVALID';
    throw err;
  }

  return payload.data;
}

export function createRealtimeSocket() {
  return io(API_BASE_URL, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnectionAttempts: 2,
    reconnectionDelay: 2000,
    timeout: 5000,
  });
}
