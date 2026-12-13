import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ORDER_STATUS } from '../../../../shared/constants/orderStatus.js';
import {
  apiRequest,
  createWaiterSocket,
  getWaiterToken,
  setWaiterToken,
} from '../api/client';

const WaiterContext = createContext(null);

export function WaiterProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [tables, setTables] = useState([]);
  const [completedOrdersCount, setCompletedOrdersCount] = useState(0);
  const [tablesLoading, setTablesLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshTables = useCallback(async () => {
    if (!getWaiterToken()) return [];
    setTablesLoading(true);
    try {
      const data = await apiRequest('/api/waiter/tables');
      const nextTables = data.tables || [];
      setTables(nextTables);
      setCompletedOrdersCount(Number(data.completedOrdersCount || 0));
      setLastSyncedAt(data.generatedAt || new Date().toISOString());
      return nextTables;
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setWaiterToken('');
        setUser(null);
      }
      return [];
    } finally {
      setTablesLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = getWaiterToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }

    apiRequest('/api/auth/me')
      .then((res) => {
        const u = res?.user;
        if (u && (u.role === 'WAITER' || u.role === 'ADMIN')) {
          setUser(u);
        } else {
          setWaiterToken('');
          setUser(null);
        }
      })
      .catch(() => {
        setWaiterToken('');
        setUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  useEffect(() => {
    if (!user) {
      setTables([]);
      setSocketConnected(false);
      return undefined;
    }

    let mounted = true;
    refreshTables();

    const socket = createWaiterSocket();
    const syncNow = () => {
      if (mounted) refreshTables();
    };

    const handleConnect = () => {
      if (mounted) {
        setSocketConnected(true);
        refreshTables();
      }
    };
    const handleDisconnect = () => {
      if (mounted) setSocketConnected(false);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('table:updated', syncNow);
    socket.on('table:monitoring:updated', syncNow);
    socket.on('new_order', syncNow);
    socket.on('order_updated', syncNow);
    socket.on('order:updated', syncNow);
    socket.on('kitchen:order:updated', syncNow);
    socket.on('waiter:assignment:changed', (payload) => {
      if (!mounted) return;
      refreshTables();
      if (payload?.action === 'ASSIGNED') {
        showToast(`Admin assigned you to Table 0${payload.tableNumber}.`, 'success');
      } else if (payload?.action === 'REMOVED') {
        showToast(`Assignment on Table 0${payload.tableNumber} updated by Admin.`, 'info');
      }
    });

    const poll = window.setInterval(syncNow, 6000);

    return () => {
      mounted = false;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('table:updated', syncNow);
      socket.off('table:monitoring:updated', syncNow);
      socket.off('new_order', syncNow);
      socket.off('order_updated', syncNow);
      socket.off('order:updated', syncNow);
      socket.off('kitchen:order:updated', syncNow);
      socket.off('waiter:assignment:changed');
      socket.disconnect();
      window.clearInterval(poll);
    };
  }, [user, refreshTables, showToast]);

  const login = useCallback(async (waiterId, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        adminId: waiterId,
        password,
        expectedRole: 'WAITER',
      }),
    });
    setWaiterToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error
    }
    setWaiterToken('');
    setUser(null);
    setTables([]);
    setCompletedOrdersCount(0);
  }, []);

  const scanQrToken = useCallback(
    async (rawQrInput, overrideAssignment = false) => {
      const result = await apiRequest('/api/waiter/qr/scan', {
        method: 'POST',
        body: JSON.stringify({
          qrValue: rawQrInput,
          overrideAssignment,
        }),
      });
      await refreshTables();
      return result;
    },
    [refreshTables]
  );

  const markOrderServed = useCallback(
    async (order) => {
      const updated = await apiRequest(`/api/waiter/orders/${order._id}/serve`, {
        method: 'PATCH',
      });
      showToast(`Order ${order.orderCode} marked SERVED.`, 'success');
      await refreshTables();
      return updated;
    },
    [refreshTables, showToast]
  );

  const derivedStats = useMemo(() => {
    const ACTIVE_WAITER_STATUSES = [
      ORDER_STATUS.NEW,
      ORDER_STATUS.PENDING,
      ORDER_STATUS.ACCEPTED,
      ORDER_STATUS.PREPARING,
      ORDER_STATUS.READY,
    ];

    const assignedTables = tables
      .filter((t) => user?.role === 'ADMIN' || t.isAssignedToMe)
      .map((t) => ({
        ...t,
        activeOrders: (t.activeOrders || [])
          .filter((ord) => ACTIVE_WAITER_STATUSES.includes(ord.orderStatus))
          .map((ord) => ({
            ...ord,
            tableNumber: ord.tableNumber || t.tableNumber,
          }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      }));

    // Waiter Home Dashboard shows ONLY scanned tables that currently have active orders
    const activeTablesWithOrders = assignedTables
      .filter((t) => t.activeOrders.length > 0)
      .sort((a, b) => Number(a.tableNumber) - Number(b.tableNumber));

    const activeOrders = activeTablesWithOrders
      .flatMap((t) => t.activeOrders)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const readyOrders = activeOrders.filter((o) => o.orderStatus === ORDER_STATUS.READY);

    return {
      assignedTables,
      activeTablesWithOrders,
      activeOrders,
      readyOrders,
    };
  }, [tables, user]);

  const value = {
    user,
    authChecking,
    tables,
    completedOrdersCount,
    tablesLoading,
    lastSyncedAt,
    socketConnected,
    toasts,
    showToast,
    dismissToast,
    login,
    logout,
    refreshTables,
    scanQrToken,
    markOrderServed,
    ...derivedStats,
  };

  return <WaiterContext.Provider value={value}>{children}</WaiterContext.Provider>;
}

export function useWaiter() {
  const ctx = useContext(WaiterContext);
  if (!ctx) throw new Error('useWaiter must be used inside WaiterProvider');
  return ctx;
}
