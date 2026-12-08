import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CHEF_VISIBLE_STATUSES,
  normalizeOrderStatus,
  ORDER_STATUS,
} from '../../../../shared/constants/orderStatus.js';
import {
  apiRequest,
  createRealtimeSocket,
  getAuthToken,
  setAuthToken,
} from '../api/client';

const AdminContext = createContext(null);

const STATUS_PROGRESSION_RANK = {
  [ORDER_STATUS.NEW]: 1,
  [ORDER_STATUS.PENDING]: 2,
  [ORDER_STATUS.ACCEPTED]: 3,
  [ORDER_STATUS.PREPARING]: 4,
  [ORDER_STATUS.READY]: 5,
  [ORDER_STATUS.SERVED]: 6,
  [ORDER_STATUS.COMPLETED]: 6,
  [ORDER_STATUS.REJECTED]: 7,
  [ORDER_STATUS.CANCELLED]: 7,
};

function normalizeUserRole(role) {
  if (role === 'OWNER' || role === 'ADMIN') return 'ADMIN';
  if (role === 'CHEF') return 'CHEF';
  return role || '';
}

function normalizeIncomingOrder(order) {
  if (!order) return order;
  return {
    ...order,
    orderType: order.orderType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING',
    orderStatus: normalizeOrderStatus(order.orderStatus, order.paymentStatus),
  };
}

function pickFresherOrder(current, incoming) {
  const next = normalizeIncomingOrder(incoming);
  if (!current) return next;

  const curTime = Date.parse(current.updatedAt || current.createdAt || 0);
  const incTime = Date.parse(next.updatedAt || next.createdAt || 0);
  if (Number.isFinite(curTime) && Number.isFinite(incTime) && incTime !== curTime) {
    return incTime > curTime ? next : current;
  }

  const curPaid = current.paymentStatus === 'PAID' ? 1 : 0;
  const incPaid = next.paymentStatus === 'PAID' ? 1 : 0;
  if (incPaid !== curPaid) {
    return incPaid > curPaid ? next : current;
  }

  const curRank = STATUS_PROGRESSION_RANK[current.orderStatus] || 0;
  const incRank = STATUS_PROGRESSION_RANK[next.orderStatus] || 0;
  return incRank >= curRank ? next : current;
}

function mergeOrdersSnapshot(prevOrders, incomingList) {
  const prevMap = new Map(prevOrders.map((o) => [o._id, o]));
  return incomingList.map((inc) => pickFresherOrder(prevMap.get(inc._id), inc));
}

function upsertSingleOrder(prevOrders, incomingOrder) {
  const next = normalizeIncomingOrder(incomingOrder);
  const idx = prevOrders.findIndex((o) => o._id === next._id);
  if (idx < 0) {
    return [next, ...prevOrders];
  }
  const fresher = pickFresherOrder(prevOrders[idx], next);
  if (fresher === prevOrders[idx]) return prevOrders;
  return prevOrders.map((o, i) => (i === idx ? fresher : o));
}

export function AdminProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [apiError, setApiError] = useState('');

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tables, setTables] = useState([]);
  const [settings, setSettings] = useState(null);
  const [health, setHealth] = useState(null);
  const [chefAccounts, setChefAccounts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerSummary, setCustomerSummary] = useState({
    totalCustomers: 0,
    totalOrders: 0,
    totalRevenue: 0,
    repeatCustomers: 0,
  });
  const [toasts, setToasts] = useState([]);
  const ordersPollInFlightRef = useRef(false);
  const orderMutationEpochRef = useRef(0);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const data = await apiRequest('/api/health');
      setHealth(data);
    } catch (err) {
      setHealth({ status: 'unreachable', dbConnected: false, error: err.message });
    }
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!getAuthToken() || !user) return;
    const role = normalizeUserRole(user.role);
    setLoadingData(true);
    setApiError('');

    try {
      if (role === 'CHEF') {
        const [kitchenOrds, hlth] = await Promise.all([
          apiRequest('/api/orders/kitchen'),
          apiRequest('/api/health'),
        ]);
        const normalized = kitchenOrds
          .map(normalizeIncomingOrder)
          .filter((o) => CHEF_VISIBLE_STATUSES.includes(o.orderStatus));
        setOrders(normalized);
        setHealth(hlth);
        return;
      }

      const [prods, cats, ords, tbls, sett, hlth, custData] = await Promise.all([
        apiRequest('/api/products?includeHidden=true'),
        apiRequest('/api/categories'),
        apiRequest('/api/orders'),
        apiRequest('/api/tables'),
        apiRequest('/api/settings'),
        apiRequest('/api/health'),
        apiRequest('/api/customers').catch(() => null),
      ]);
      setProducts(prods);
      setCategories(cats);
      setOrders((prev) => mergeOrdersSnapshot(prev, ords));
      setTables(tbls);
      setSettings(sett);
      setHealth(hlth);
      if (custData) {
        setCustomers(custData.customers || []);
        setCustomerSummary(
          custData.summary || {
            totalCustomers: 0,
            totalOrders: 0,
            totalRevenue: 0,
            repeatCustomers: 0,
          }
        );
      }
    } catch (err) {
      setApiError(err.message || 'Unable to load restaurant data from shared backend.');
    } finally {
      setLoadingData(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    const token = getAuthToken();
    fetchHealth();

    if (!token) {
      setAuthChecking(false);
      return undefined;
    }

    apiRequest('/api/auth/me')
      .then((data) => {
        if (!active) return;
        const u = data.user ? { ...data.user, role: normalizeUserRole(data.user.role) } : null;
        setUser(u);
      })
      .catch(() => {
        if (!active) return;
        setAuthToken('');
        setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, [fetchHealth]);

  // Role-isolated Socket.IO subscriptions + 4s HTTP polling fallback
  useEffect(() => {
    if (!user) return undefined;
    const role = normalizeUserRole(user.role);
    let mounted = true;
    refreshAllData();

    const socket = createRealtimeSocket();

    if (role === 'CHEF') {
      const pollKitchen = async () => {
        if (ordersPollInFlightRef.current) return;
        ordersPollInFlightRef.current = true;
        try {
          const kitchenOrds = await apiRequest('/api/orders/kitchen');
          if (!mounted) return;
          setOrders(
            kitchenOrds
              .map(normalizeIncomingOrder)
              .filter((o) => CHEF_VISIBLE_STATUSES.includes(o.orderStatus))
          );
        } catch {
          // retain current kitchen queue cleanly on transient poll error
        } finally {
          ordersPollInFlightRef.current = false;
        }
      };

      const handleKitchenOrderUpdated = (payload) => {
        const inc = normalizeIncomingOrder(payload?.order);
        if (!inc || !mounted) return;
        if (!CHEF_VISIBLE_STATUSES.includes(inc.orderStatus)) {
          setOrders((prev) => prev.filter((o) => o._id !== inc._id));
          return;
        }
        setOrders((prev) => {
          const isNewForChef = !prev.some((o) => o._id === inc._id);
          if (isNewForChef) {
            showToast(`New accepted order ${inc.orderCode} ready to cook!`, 'info');
          }
          return upsertSingleOrder(prev, inc);
        });
      };

      const handleKitchenOrderRemoved = (payload) => {
        if (!payload?.orderId || !mounted) return;
        setOrders((prev) => prev.filter((o) => o._id !== payload.orderId));
      };

      socket.on('kitchen:order:updated', handleKitchenOrderUpdated);
      socket.on('kitchen:order:removed', handleKitchenOrderRemoved);

      const kitchenTimer = window.setInterval(pollKitchen, 4000);

      return () => {
        mounted = false;
        socket.off('kitchen:order:updated', handleKitchenOrderUpdated);
        socket.off('kitchen:order:removed', handleKitchenOrderRemoved);
        socket.disconnect();
        window.clearInterval(kitchenTimer);
      };
    }

    // ADMIN role listeners & polling
    const reloadProducts = () =>
      apiRequest('/api/products?includeHidden=true')
        .then((data) => {
          if (mounted) setProducts(data);
        })
        .catch(() => {});
    const reloadCategories = () =>
      apiRequest('/api/categories')
        .then((data) => {
          if (mounted) setCategories(data);
        })
        .catch(() => {});
    const reloadTables = () =>
      apiRequest('/api/tables')
        .then((data) => {
          if (mounted) setTables(data);
        })
        .catch(() => {});
    const reloadOrdersAndTables = async () => {
      if (ordersPollInFlightRef.current) return;
      ordersPollInFlightRef.current = true;
      const startEpoch = orderMutationEpochRef.current;
      try {
        const [ords, tbls] = await Promise.all([
          apiRequest('/api/orders'),
          apiRequest('/api/tables'),
        ]);
        if (!mounted) return;
        setOrders((prev) =>
          startEpoch === orderMutationEpochRef.current
            ? mergeOrdersSnapshot(prev, ords)
            : mergeOrdersSnapshot(prev, ords)
        );
        setTables(tbls);
      } catch {
        // retain current state cleanly
      } finally {
        ordersPollInFlightRef.current = false;
      }
    };

    const handleOrderCreated = (payload) => {
      if (payload?.order && mounted) {
        setOrders((prev) => upsertSingleOrder(prev, payload.order));
        reloadTables();
      } else {
        reloadOrdersAndTables();
      }
      showToast('New customer order received!', 'info');
    };

    const handleOrderUpdated = (payload) => {
      if (payload?.order && mounted) {
        setOrders((prev) => upsertSingleOrder(prev, payload.order));
        reloadTables();
      } else {
        reloadOrdersAndTables();
      }
    };

    const handleSettingsUpdated = () =>
      apiRequest('/api/settings')
        .then((data) => {
          if (mounted) setSettings(data);
        })
        .catch(() => {});

    const reloadCustomers = () =>
      apiRequest('/api/customers')
        .then((custData) => {
          if (!mounted || !custData) return;
          setCustomers(custData.customers || []);
          setCustomerSummary(
            custData.summary || {
              totalCustomers: 0,
              totalOrders: 0,
              totalRevenue: 0,
              repeatCustomers: 0,
            }
          );
        })
        .catch(() => {});

    socket.on('menu:updated', reloadProducts);
    socket.on('categories:updated', reloadCategories);
    socket.on('order:created', handleOrderCreated);
    socket.on('order:updated', handleOrderUpdated);
    socket.on('table:updated', reloadTables);
    socket.on('settings:updated', handleSettingsUpdated);
    socket.on('customers:updated', reloadCustomers);

    let tickCount = 0;
    const pollTimer = window.setInterval(() => {
      tickCount += 1;
      reloadOrdersAndTables();
      if (tickCount % 4 === 0) {
        reloadProducts();
      }
    }, 4000);

    return () => {
      mounted = false;
      socket.off('menu:updated', reloadProducts);
      socket.off('categories:updated', reloadCategories);
      socket.off('order:created', handleOrderCreated);
      socket.off('order:updated', handleOrderUpdated);
      socket.off('table:updated', reloadTables);
      socket.off('settings:updated', handleSettingsUpdated);
      socket.off('customers:updated', reloadCustomers);
      socket.disconnect();
      window.clearInterval(pollTimer);
    };
  }, [user, refreshAllData, showToast]);

  const login = useCallback(async (adminId, password, expectedRole) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ adminId, password, ...(expectedRole ? { expectedRole } : {}) }),
    });
    const normalized = data.user
      ? { ...data.user, role: normalizeUserRole(data.user.role) }
      : null;
    setAuthToken(data.token);
    setUser(normalized);
    return normalized;
  }, []);

  const setupInitialAccounts = useCallback(async (payload) => {
    const data = await apiRequest('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const normalized = data.user
      ? { ...data.user, role: normalizeUserRole(data.user.role) }
      : null;
    setAuthToken(data.token);
    setUser(normalized);
    return normalized;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    setAuthToken('');
    setUser(null);
    setProducts([]);
    setCategories([]);
    setOrders([]);
    setTables([]);
    setChefAccounts([]);
    setCustomers([]);
    setCustomerSummary({
      totalCustomers: 0,
      totalOrders: 0,
      totalRevenue: 0,
      repeatCustomers: 0,
    });
  }, []);

  // Product & Menu Master Control CRUD (Admin only)
  const createProduct = useCallback(
    async (formData) => {
      const created = await apiRequest('/api/products', {
        method: 'POST',
        body: formData,
      });
      setProducts((prev) => [created, ...prev]);
      showToast(`Created "${created.productName}" in shared catalog.`, 'success');
      return created;
    },
    [showToast]
  );

  const updateProduct = useCallback(
    async (id, payloadOrFormData) => {
      const isFormData = payloadOrFormData instanceof FormData;
      const updated = await apiRequest(`/api/products/${id}`, {
        method: 'PUT',
        body: isFormData ? payloadOrFormData : JSON.stringify(payloadOrFormData),
      });
      setProducts((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));
      showToast(`Updated "${updated.productName}" across all platforms.`, 'success');
      return updated;
    },
    [showToast]
  );

  const setProductAvailability = useCallback(
    async (id, availability) => {
      const updated = await apiRequest(`/api/products/${id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ availability }),
      });
      setProducts((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));
      showToast(`${updated.productName} set to ${availability}.`, 'success');
      return updated;
    },
    [showToast]
  );

  const deleteProduct = useCallback(
    async (id) => {
      await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
      setProducts((prev) => prev.filter((p) => p._id !== id));
      showToast('Product deleted from shared menu.', 'info');
    },
    [showToast]
  );

  // Category CRUD (Admin only)
  const createCategory = useCallback(
    async (name) => {
      const created = await apiRequest('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      await apiRequest('/api/categories').then(setCategories);
      showToast(`Category "${created.name}" created.`, 'success');
      return created;
    },
    [showToast]
  );

  const renameCategory = useCallback(
    async (id, name) => {
      const updated = await apiRequest(`/api/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name }),
      });
      await Promise.all([
        apiRequest('/api/categories').then(setCategories),
        apiRequest('/api/products?includeHidden=true').then(setProducts),
      ]);
      showToast(`Category renamed to "${updated.name}".`, 'success');
      return updated;
    },
    [showToast]
  );

  const deleteCategory = useCallback(
    async (id) => {
      await apiRequest(`/api/categories/${id}`, { method: 'DELETE' });
      setCategories((prev) => prev.filter((c) => c._id !== id));
      showToast('Category deleted.', 'info');
    },
    [showToast]
  );

  // Admin Order Status & Billing
  const updateOrderStatus = useCallback(
    async (id, orderStatus, reason = '') => {
      const updated = await apiRequest(`/api/orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ orderStatus, ...(reason ? { reason } : {}) }),
      });
      orderMutationEpochRef.current += 1;
      const normalized = normalizeIncomingOrder(updated);
      setOrders((prev) => upsertSingleOrder(prev, normalized));
      apiRequest('/api/tables').then(setTables).catch(() => {});
      showToast(`Order ${normalized.orderCode} updated to ${normalized.orderStatus}.`, 'success');
      return normalized;
    },
    [showToast]
  );

  // Chef & Admin Kitchen Status Transition (ACCEPTED -> PREPARING -> READY)
  const updateKitchenOrderStatus = useCallback(
    async (id, orderStatus) => {
      const updated = await apiRequest(`/api/orders/${id}/kitchen-status`, {
        method: 'PATCH',
        body: JSON.stringify({ orderStatus }),
      });
      orderMutationEpochRef.current += 1;
      const normalized = normalizeIncomingOrder(updated);
      setOrders((prev) => upsertSingleOrder(prev, normalized));
      showToast(`Kitchen updated ${normalized.orderCode} to ${normalized.orderStatus}.`, 'success');
      return normalized;
    },
    [showToast]
  );

  const markOrderPaid = useCallback(
    async (idOrCode) => {
      const updated = await apiRequest(`/api/billing/${encodeURIComponent(idOrCode)}/payment`, {
        method: 'PATCH',
      });
      orderMutationEpochRef.current += 1;
      const normalized = normalizeIncomingOrder(updated);
      setOrders((prev) => upsertSingleOrder(prev, normalized));
      apiRequest('/api/tables').then(setTables).catch(() => {});
      showToast(
        `Payment confirmed for ${normalized.orderCode} (${normalized.orderStatus}).`,
        'success'
      );
      return normalized;
    },
    [showToast]
  );

  const setTableOccupancy = useCallback(
    async (tableNumber, occupancyStatus) => {
      await apiRequest(`/api/tables/${tableNumber}/occupancy`, {
        method: 'PATCH',
        body: JSON.stringify({ occupancyStatus }),
      });
      await apiRequest('/api/tables').then(setTables);
      showToast(`Table ${String(tableNumber).padStart(2, '0')} marked ${occupancyStatus}.`, 'info');
    },
    [showToast]
  );

  const saveSettings = useCallback(
    async (formDataOrObj) => {
      const isFormData = formDataOrObj instanceof FormData;
      const updated = await apiRequest('/api/settings', {
        method: 'PUT',
        body: isFormData ? formDataOrObj : JSON.stringify(formDataOrObj),
      });
      setSettings(updated);
      showToast('Restaurant settings saved.', 'success');
      return updated;
    },
    [showToast]
  );

  // Admin-only Customer Directory & Order History
  const loadCustomers = useCallback(async (search = '') => {
    const qs = search && search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    const custData = await apiRequest(`/api/customers${qs}`);
    setCustomers(custData.customers || []);
    setCustomerSummary(
      custData.summary || {
        totalCustomers: 0,
        totalOrders: 0,
        totalRevenue: 0,
        repeatCustomers: 0,
      }
    );
    return custData;
  }, []);

  const fetchCustomerHistory = useCallback(async (customerId) => {
    return apiRequest(`/api/customers/${encodeURIComponent(customerId)}/orders`);
  }, []);

  const fetchAllCustomersHistory = useCallback(async () => {
    return apiRequest('/api/customers/export-history');
  }, []);

  // Admin-only Staff & Chef Access CRUD
  const loadChefAccounts = useCallback(async () => {
    const list = await apiRequest('/api/auth/chefs');
    setChefAccounts(list);
    return list;
  }, []);

  const createChefAccount = useCallback(
    async (payload) => {
      const created = await apiRequest('/api/auth/chefs', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setChefAccounts((prev) => [created, ...prev]);
      showToast(`Chef access "${created.adminId}" created.`, 'success');
      return created;
    },
    [showToast]
  );

  const updateChefAccount = useCallback(
    async (id, payload) => {
      const updated = await apiRequest(`/api/auth/chefs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setChefAccounts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast(`Chef access "${updated.adminId}" updated.`, 'success');
      return updated;
    },
    [showToast]
  );

  const deleteChefAccount = useCallback(
    async (id) => {
      await apiRequest(`/api/auth/chefs/${id}`, { method: 'DELETE' });
      setChefAccounts((prev) => prev.filter((c) => c.id !== id));
      showToast('Chef account removed.', 'info');
    },
    [showToast]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword, newPassword) => {
      await apiRequest('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      showToast('Password updated securely.', 'success');
    },
    [showToast]
  );

  const value = useMemo(
    () => ({
      user,
      isAdmin: normalizeUserRole(user?.role) === 'ADMIN',
      isChef: normalizeUserRole(user?.role) === 'CHEF',
      authChecking,
      loadingData,
      apiError,
      products,
      categories,
      orders,
      tables,
      settings,
      health,
      chefAccounts,
      customers,
      customerSummary,
      toasts,
      dismissToast,
      showToast,
      login,
      setupInitialAccounts,
      logout,
      refreshAllData,
      fetchHealth,
      createProduct,
      updateProduct,
      setProductAvailability,
      deleteProduct,
      createCategory,
      renameCategory,
      deleteCategory,
      updateOrderStatus,
      updateKitchenOrderStatus,
      markOrderPaid,
      setTableOccupancy,
      saveSettings,
      loadCustomers,
      fetchCustomerHistory,
      fetchAllCustomersHistory,
      loadChefAccounts,
      createChefAccount,
      updateChefAccount,
      deleteChefAccount,
      changeOwnPassword,
    }),
    [
      user,
      authChecking,
      loadingData,
      apiError,
      products,
      categories,
      orders,
      tables,
      settings,
      health,
      chefAccounts,
      customers,
      customerSummary,
      toasts,
      dismissToast,
      showToast,
      login,
      setupInitialAccounts,
      logout,
      refreshAllData,
      fetchHealth,
      createProduct,
      updateProduct,
      setProductAvailability,
      deleteProduct,
      createCategory,
      renameCategory,
      deleteCategory,
      updateOrderStatus,
      updateKitchenOrderStatus,
      markOrderPaid,
      setTableOccupancy,
      saveSettings,
      loadCustomers,
      fetchCustomerHistory,
      fetchAllCustomersHistory,
      loadChefAccounts,
      createChefAccount,
      updateChefAccount,
      deleteChefAccount,
      changeOwnPassword,
    ]
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used within AdminProvider');
  return ctx;
}
