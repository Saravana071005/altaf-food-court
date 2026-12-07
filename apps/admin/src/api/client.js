import { io } from 'socket.io-client';

const IS_DEV = import.meta.env.DEV;
const IS_PRODUCTION = import.meta.env.PROD;

function normalizeBaseUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

export function isLocalhostUrl(rawUrl) {
  const url = normalizeBaseUrl(rawUrl);
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1';
  } catch {
    return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(url);
  }
}

export function isValidHttpUrl(rawUrl) {
  const url = normalizeBaseUrl(rawUrl);
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const ENV_ORDERING_APP_URL = normalizeBaseUrl(import.meta.env.VITE_ORDERING_APP_URL);

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

export const ORDERING_APP_URL =
  ENV_ORDERING_APP_URL || (IS_DEV ? 'http://localhost:5173' : '');

export const AVAILABILITY_APP_URL = (
  import.meta.env.VITE_AVAILABILITY_APP_URL || 'http://localhost:5175'
).replace(/\/+$/, '');

/**
 * Resolves the authoritative Ordering Website base URL for Table QR generation.
 * In production, VITE_ORDERING_APP_URL takes precedence over any database setting,
 * and localhost URLs are blocked so invalid QRs are never generated silently.
 */
export function resolveOrderingBaseUrl(settings) {
  const envUrl = normalizeBaseUrl(import.meta.env.VITE_ORDERING_APP_URL);
  const dbUrl = normalizeBaseUrl(settings?.orderingAppUrl);
  const baseOrderUrl = (envUrl || dbUrl || (IS_DEV ? 'http://localhost:5173' : '')).replace(
    /\/+$/,
    ''
  );

  if (IS_PRODUCTION) {
    if (!baseOrderUrl) {
      return {
        baseOrderUrl: '',
        isValid: false,
        source: 'missing',
        errorMessage:
          'Production Ordering Website URL is missing. Set VITE_ORDERING_APP_URL (for example https://your-ordering-domain.vercel.app) in your Admin deployment environment variables and redeploy.',
      };
    }

    if (!isValidHttpUrl(baseOrderUrl)) {
      return {
        baseOrderUrl: '',
        isValid: false,
        source: envUrl ? 'env' : 'settings',
        errorMessage: `Ordering Website URL "${baseOrderUrl}" is invalid. Configure VITE_ORDERING_APP_URL with a valid https:// URL and redeploy.`,
      };
    }

    if (isLocalhostUrl(baseOrderUrl)) {
      return {
        baseOrderUrl: '',
        isValid: false,
        source: envUrl ? 'env' : 'settings',
        errorMessage: envUrl
          ? `VITE_ORDERING_APP_URL cannot point to localhost ("${baseOrderUrl}") in production. Set it to your deployed https:// Ordering Website URL and redeploy.`
          : `VITE_ORDERING_APP_URL is not configured in production, and the stored setting points to "${baseOrderUrl}". Set VITE_ORDERING_APP_URL to your deployed https:// Ordering Website URL and redeploy.`,
      };
    }

    return {
      baseOrderUrl,
      isValid: true,
      source: envUrl ? 'env' : 'settings',
      errorMessage: '',
    };
  }

  const resolvedDevUrl = isValidHttpUrl(baseOrderUrl) ? baseOrderUrl : 'http://localhost:5173';
  return {
    baseOrderUrl: resolvedDevUrl,
    isValid: true,
    source: envUrl ? 'env' : dbUrl ? 'settings' : 'dev-fallback',
    errorMessage: '',
  };
}

export function buildTableOrderUrl(baseOrderUrl, tableNumber) {
  const cleanBase = normalizeBaseUrl(baseOrderUrl);
  const parsedTable = Number(tableNumber);
  if (!cleanBase || !Number.isInteger(parsedTable) || parsedTable < 1) {
    return '';
  }
  return `${cleanBase}/order?table=${parsedTable}`;
}

const TOKEN_STORAGE_KEY = 'altaf_admin_jwt_token';

export function getAuthToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function apiRequest(path, options = {}) {
  const token = getAuthToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({
    ok: false,
    message: `Unexpected server response (${response.status}).`,
  }));

  if (!response.ok || payload.ok === false) {
    const err = new Error(payload.message || `Request failed with status ${response.status}`);
    err.status = response.status;
    err.details = payload.details;
    throw err;
  }

  return payload.data;
}

export function createRealtimeSocket() {
  return io(API_BASE_URL, {
    auth: (cb) => cb({ token: getAuthToken() }),
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnectionAttempts: 2,
    reconnectionDelay: 2000,
    timeout: 5000,
  });
}
