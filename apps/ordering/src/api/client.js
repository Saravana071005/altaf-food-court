import { io } from 'socket.io-client';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({
    ok: false,
    message: `Server returned status ${response.status}`,
  }));

  if (!response.ok || payload.ok === false) {
    const err = new Error(payload.message || `API request failed (${response.status})`);
    err.status = response.status;
    err.details = payload.details || null;
    throw err;
  }

  return payload.data;
}

export function createRealtimeSocket() {
  return io(API_BASE_URL, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 8000,
    timeout: 10000,
  });
}
