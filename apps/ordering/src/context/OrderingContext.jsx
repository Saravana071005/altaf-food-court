import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AVAILABILITY } from '../../../../shared/constants/availability.js';
import { TABLE_COUNT } from '../../../../shared/constants/tables.js';
import { apiRequest, createRealtimeSocket } from '../api/client';

const OrderingContext = createContext(null);

const SESSION_CART_KEY = 'altaf_ordering_session_cart_v3';
const SESSION_PREFS_KEY = 'altaf_ordering_session_prefs_v1';
const SESSION_LOCKED_TABLE_KEY = 'altaf_ordering_locked_table_v3';
const SESSION_LAST_ORDERED_TABLE_KEY = 'altaf_ordering_last_table_v3';
const SESSION_LAST_ORDER_CODE_KEY = 'altaf_ordering_last_code_v3';
const SESSION_CANCEL_TOKENS_KEY = 'altaf_ordering_cancel_tokens_v1';

function readSession(key, fallback) {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeSession(key, value) {
  try {
    if (value === null || value === undefined || value === '') {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore storage errors
  }
}

function saveCancellationTokenForOrder(order, token) {
  if (!order || !token) return;
  const existing = readSession(SESSION_CANCEL_TOKENS_KEY, {});
  const next = {
    ...(existing && typeof existing === 'object' ? existing : {}),
  };
  if (order._id) next[order._id] = token;
  if (order.orderCode) next[order.orderCode] = token;
  writeSession(SESSION_CANCEL_TOKENS_KEY, next);
}

function lookupCancellationToken(orderOrId) {
  const stored = readSession(SESSION_CANCEL_TOKENS_KEY, {});
  if (!stored || typeof stored !== 'object') return '';
  if (typeof orderOrId === 'string') {
    return stored[orderOrId] || '';
  }
  if (!orderOrId) return '';
  return stored[orderOrId._id] || stored[orderOrId.orderCode] || '';
}

function isValidTableNumber(val) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 1 && n <= TABLE_COUNT;
}

export function OrderingProvider({ children }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  const [cartsByTable, setCartsByTable] = useState(() => readSession(SESSION_CART_KEY, {}));
  const [itemPrefsByTable, setItemPrefsByTable] = useState(() => readSession(SESSION_PREFS_KEY, {}));
  const [activeTable, setActiveTable] = useState(() => {
    const locked = readSession(SESSION_LOCKED_TABLE_KEY, null);
    return isValidTableNumber(locked) ? Number(locked) : null;
  });
  const [lastOrderCode, setLastOrderCode] = useState(() =>
    readSession(SESSION_LAST_ORDER_CODE_KEY, '')
  );
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    writeSession(SESSION_CART_KEY, cartsByTable);
  }, [cartsByTable]);

  useEffect(() => {
    writeSession(SESSION_PREFS_KEY, itemPrefsByTable);
  }, [itemPrefsByTable]);

  useEffect(() => {
    writeSession(SESSION_LAST_ORDER_CODE_KEY, lastOrderCode);
  }, [lastOrderCode]);

  const loadSharedMenuData = useCallback(async () => {
    try {
      setApiError('');
      const [prods, cats, sett] = await Promise.all([
        apiRequest('/api/products'),
        apiRequest('/api/categories'),
        apiRequest('/api/settings'),
      ]);
      setProducts(prods);
      setCategories(cats);
      setSettings(sett);
    } catch (err) {
      setApiError(err.message || 'Unable to connect to Altaf Food Court backend API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSharedMenuData();
    const socket = createRealtimeSocket();
    socket.on('menu:updated', () => apiRequest('/api/products').then(setProducts).catch(() => {}));
    socket.on('categories:updated', () => apiRequest('/api/categories').then(setCategories).catch(() => {}));
    socket.on('settings:updated', () => apiRequest('/api/settings').then(setSettings).catch(() => {}));
    const pollTimer = window.setInterval(() => {
      apiRequest('/api/products').then(setProducts).catch(() => {});
    }, 20000);
    return () => {
      socket.disconnect();
      window.clearInterval(pollTimer);
    };
  }, [loadSharedMenuData]);

  /**
   * Resolves and locks the table identifier from a scanned QR URL without exposing it in UI.
   * Once locked during an active dine-in session, editing ?table= in the URL cannot change it.
   */
  const lockTableFromQr = useCallback((rawTableParam) => {
    const existingLocked = readSession(SESSION_LOCKED_TABLE_KEY, null);
    const parsedIncoming = Number(rawTableParam);

    if (isValidTableNumber(existingLocked)) {
      const lockedNum = Number(existingLocked);
      setActiveTable(lockedNum);
      return {
        table: lockedNum,
        tamperedAttempt:
          rawTableParam !== null &&
          rawTableParam !== '' &&
          isValidTableNumber(parsedIncoming) &&
          parsedIncoming !== lockedNum,
      };
    }

    if (rawTableParam !== null && rawTableParam !== '' && isValidTableNumber(parsedIncoming)) {
      writeSession(SESSION_LOCKED_TABLE_KEY, parsedIncoming);
      setActiveTable(parsedIncoming);
      return { table: parsedIncoming, tamperedAttempt: false };
    }

    const lastCompleted = readSession(SESSION_LAST_ORDERED_TABLE_KEY, null);
    if (!rawTableParam && isValidTableNumber(lastCompleted)) {
      const resumeNum = Number(lastCompleted);
      writeSession(SESSION_LOCKED_TABLE_KEY, resumeNum);
      setActiveTable(resumeNum);
      return { table: resumeNum, tamperedAttempt: false };
    }

    setActiveTable(null);
    return { table: null, tamperedAttempt: false };
  }, []);

  const getCartForTable = useCallback(
    (tableNumber) => {
      const key = String(tableNumber || '');
      const entries = cartsByTable[key] || [];
      return entries
        .map((entry) => {
          const live = products.find(
            (p) => p._id === entry.productMongoId || p.productId === entry.productId
          );
          if (!live) return null;
          const isUnavailable = live.availability === AVAILABILITY.UNAVAILABLE;
          return {
            productMongoId: live._id,
            productId: live.productId,
            productName: live.productName,
            price: Number(live.price),
            imageUrl: live.imageUrl,
            categoryName: live.categoryId?.name || '',
            isVeg: live.isVeg,
            availability: live.availability,
            isUnavailable,
            quantity: entry.quantity,
            subtotal: Number(live.price) * entry.quantity,
          };
        })
        .filter(Boolean);
    },
    [cartsByTable, products]
  );

  const addToCart = useCallback(
    (tableNumber, product) => {
      if (!isValidTableNumber(tableNumber)) return false;
      if (product.availability === AVAILABILITY.UNAVAILABLE) {
        showToast(`${product.productName} is currently unavailable.`, 'warning');
        return false;
      }

      const key = String(tableNumber);
      setCartsByTable((prev) => {
        const current = prev[key] || [];
        const existingIdx = current.findIndex((i) => i.productMongoId === product._id);
        const updated =
          existingIdx >= 0
            ? current.map((i, idx) => (idx === existingIdx ? { ...i, quantity: i.quantity + 1 } : i))
            : [...current, { productMongoId: product._id, productId: product.productId, quantity: 1 }];
        return { ...prev, [key]: updated };
      });
      showToast(`Added ${product.productName} to cart.`, 'success');
      return true;
    },
    [showToast]
  );

  const updateCartQuantity = useCallback((tableNumber, productMongoId, delta) => {
    if (!isValidTableNumber(tableNumber)) return;
    const key = String(tableNumber);
    setCartsByTable((prev) => {
      const current = prev[key] || [];
      const updated = current
        .map((i) =>
          i.productMongoId === productMongoId ? { ...i, quantity: i.quantity + delta } : i
        )
        .filter((i) => i.quantity > 0);
      return { ...prev, [key]: updated };
    });
  }, []);

  const removeFromCart = useCallback(
    (tableNumber, productMongoId) => {
      if (!isValidTableNumber(tableNumber)) return;
      const key = String(tableNumber);
      setCartsByTable((prev) => ({
        ...prev,
        [key]: (prev[key] || []).filter((i) => i.productMongoId !== productMongoId),
      }));
      showToast('Item removed from cart.', 'info');
    },
    [showToast]
  );

  const getItemPreference = useCallback(
    (tableNumber, productMongoId) => {
      const key = String(tableNumber || '');
      return itemPrefsByTable[key]?.[productMongoId] || null;
    },
    [itemPrefsByTable]
  );

  const setItemPreference = useCallback((tableNumber, productMongoId, productName, preference) => {
    if (!isValidTableNumber(tableNumber) || !productMongoId) return;
    const key = String(tableNumber);
    const cleanSpice = String(preference?.spiceLevel || '').trim();
    const cleanNote = String(preference?.note || '').trim();
    setItemPrefsByTable((prev) => {
      const tableMap = { ...(prev[key] || {}) };
      if (!cleanSpice && !cleanNote) {
        delete tableMap[productMongoId];
      } else {
        tableMap[productMongoId] = {
          productName,
          spiceLevel: cleanSpice,
          note: cleanNote,
        };
      }
      return { ...prev, [key]: tableMap };
    });
  }, []);

  const getCompiledTableNote = useCallback(
    (tableNumber) => {
      const key = String(tableNumber || '');
      const cart = getCartForTable(tableNumber);
      const tablePrefs = itemPrefsByTable[key] || {};
      return cart
        .map((item) => {
          const pref = tablePrefs[item.productMongoId];
          if (!pref) return '';
          const parts = [pref.spiceLevel, pref.note].filter(Boolean);
          return parts.length ? `${item.productName}: ${parts.join(' • ')}` : '';
        })
        .filter(Boolean)
        .join(' | ');
    },
    [getCartForTable, itemPrefsByTable]
  );

  const clearCart = useCallback((tableNumber) => {
    if (!tableNumber) return;
    const key = String(tableNumber);
    setCartsByTable((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setItemPrefsByTable((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const placeOrder = useCallback(
    async ({ tableNumber, paymentMethod, customerNote = '', customerName, customerMobile }) => {
      if (!isValidTableNumber(tableNumber)) {
        throw new Error('Invalid dining session. Please scan your table QR code again.');
      }
      const cart = getCartForTable(tableNumber);
      if (cart.length === 0) throw new Error('Your cart is empty.');

      const created = await apiRequest('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber: Number(tableNumber),
          orderType: 'DINING',
          customerName,
          customerMobile,
          paymentMethod,
          customerNote,
          items: cart.map((i) => ({ product: i.productMongoId, quantity: i.quantity })),
        }),
      });

      const { cancellationToken, ...order } = created || {};
      if (cancellationToken) {
        saveCancellationTokenForOrder(order, cancellationToken);
      }

      clearCart(tableNumber);
      setLastOrderCode(order.orderCode);
      // Remember completed table for "Order More" while releasing the active lock so a fresh QR scan can start a new session
      writeSession(SESSION_LAST_ORDERED_TABLE_KEY, Number(tableNumber));
      writeSession(SESSION_LOCKED_TABLE_KEY, null);
      loadSharedMenuData();
      return order;
    },
    [clearCart, getCartForTable, loadSharedMenuData]
  );

  const getCancellationToken = useCallback(
    (orderOrId) => lookupCancellationToken(orderOrId),
    []
  );

  const cancelCustomerOrder = useCallback(
    async (order) => {
      const cancellationToken = lookupCancellationToken(order);
      if (!cancellationToken) {
        throw new Error('Order cancellation is only available in the ordering session that placed it.');
      }

      const idOrCode = order?._id || order?.orderCode;
      if (!idOrCode) {
        throw new Error('Order identifier is missing.');
      }

      const updated = await apiRequest(
        `/api/orders/${encodeURIComponent(idOrCode)}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({ cancellationToken }),
        }
      );

      showToast(`Order ${updated.orderCode} has been cancelled.`, 'info');
      return updated;
    },
    [showToast]
  );

  const value = useMemo(
    () => ({
      products,
      categories,
      settings,
      loading,
      apiError,
      activeTable,
      lastOrderCode,
      toasts,
      dismissToast,
      showToast,
      loadSharedMenuData,
      lockTableFromQr,
      getCartForTable,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      getItemPreference,
      setItemPreference,
      getCompiledTableNote,
      placeOrder,
      getCancellationToken,
      cancelCustomerOrder,
    }),
    [
      products,
      categories,
      settings,
      loading,
      apiError,
      activeTable,
      lastOrderCode,
      toasts,
      dismissToast,
      showToast,
      loadSharedMenuData,
      lockTableFromQr,
      getCartForTable,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      getItemPreference,
      setItemPreference,
      getCompiledTableNote,
      placeOrder,
      getCancellationToken,
      cancelCustomerOrder,
    ]
  );

  return <OrderingContext.Provider value={value}>{children}</OrderingContext.Provider>;
}

export function useOrdering() {
  const ctx = useContext(OrderingContext);
  if (!ctx) throw new Error('useOrdering must be used inside OrderingProvider');
  return ctx;
}
