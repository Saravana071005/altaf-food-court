import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createRealtimeSocket, fetchAvailabilityPayload } from '../api/client';
import { SITE } from '../config/site';

const AvailabilityContext = createContext(null);

const EMPTY_SUMMARY = { available: 0, limited: 0, unavailable: 0, total: 0 };

/**
 * Single source of live menu data for the whole site.
 * Reuses the existing public endpoint GET /api/availability and the existing
 * Socket.IO events emitted by the admin panel (menu/categories/settings updated).
 */
export function AvailabilityProvider({ children }) {
  const [state, setState] = useState({
    products: [],
    categories: [],
    summary: EMPTY_SUMMARY,
    restaurant: null,
    status: 'loading', // 'loading' | 'ready' | 'error'
    error: '',
    lastSyncedAt: null,
  });
  const [live, setLive] = useState(false);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const data = await fetchAvailabilityPayload();
      setState({
        products: Array.isArray(data?.products) ? data.products : [],
        categories: Array.isArray(data?.categories) ? data.categories : [],
        summary: data?.summary || EMPTY_SUMMARY,
        restaurant: data?.restaurant || null,
        status: 'ready',
        error: '',
        lastSyncedAt: new Date(),
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        // keep previously loaded data on screen if we have it
        status: prev.lastSyncedAt ? 'ready' : 'error',
        error: err?.message || 'Unable to reach the menu service.',
      }));
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    refresh();

    const socket = createRealtimeSocket();
    socket.on('connect', () => setLive(true));
    socket.on('disconnect', () => setLive(false));
    socket.on('connect_error', () => setLive(false));
    socket.on('menu:updated', refresh);
    socket.on('categories:updated', refresh);
    socket.on('settings:updated', refresh);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, SITE.pollIntervalMs);

    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      socket.disconnect();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const value = useMemo(() => ({ ...state, live, refresh }), [state, live, refresh]);

  return <AvailabilityContext.Provider value={value}>{children}</AvailabilityContext.Provider>;
}

export function useAvailability() {
  const ctx = useContext(AvailabilityContext);
  if (!ctx) throw new Error('useAvailability must be used inside <AvailabilityProvider>');
  return ctx;
}
