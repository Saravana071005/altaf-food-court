import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isOrderBlockedAvailability } from '../../../../shared/constants/availability.js';
import { TABLE_COUNT } from '../../../../shared/constants/tables.js';
import {
  evaluateProductOffer,
  normalizeCouponCode,
  roundCurrency,
} from '../../../../shared/utils/pricing.js';
import { apiRequest, createRealtimeSocket } from '../api/client';

const OrderingContext = createContext(null);

const SESSION_CART_KEY = 'altaf_ordering_session_cart_v3';
const SESSION_PREFS_KEY = 'altaf_ordering_session_prefs_v1';
const SESSION_LOCKED_TABLE_KEY = 'altaf_ordering_locked_table_v3';
const SESSION_CUSTOMER_QR_TOKEN_KEY = 'altaf_ordering_customer_qr_token_v1';
const SESSION_LAST_ORDERED_TABLE_KEY = 'altaf_ordering_last_table_v3';
const SESSION_LAST_ORDER_CODE_KEY = 'altaf_ordering_last_code_v3';
const SESSION_CANCEL_TOKENS_KEY = 'altaf_ordering_cancel_tokens_v1';
const SESSION_COUPONS_KEY = 'altaf_ordering_coupons_v1';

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
  const [couponCodesByTable, setCouponCodesByTable] = useState(() =>
    readSession(SESSION_COUPONS_KEY, {})
  );
  const [couponValidationByTable, setCouponValidationByTable] = useState({});
  const [activeTable, setActiveTable] = useState(() => {
    const locked = readSession(SESSION_LOCKED_TABLE_KEY, null);
    return isValidTableNumber(locked) ? Number(locked) : null;
  });
  const [customerQrToken, setCustomerQrToken] = useState(() =>
    readSession(SESSION_CUSTOMER_QR_TOKEN_KEY, '')
  );
  const [customerQrValidation, setCustomerQrValidation] = useState({
    checking: false,
    valid: true,
    status: 'ACTIVE',
    message: '',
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

  useEffect(() => {
    writeSession(SESSION_COUPONS_KEY, couponCodesByTable);
  }, [couponCodesByTable]);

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
    socket.on('table:updated', (payload) => {
      const currentLocked = readSession(SESSION_LOCKED_TABLE_KEY, null);
      if (
        isValidTableNumber(currentLocked) &&
        (!payload?.tableNumber || Number(payload.tableNumber) === Number(currentLocked))
      ) {
        const storedCt = readSession(SESSION_CUSTOMER_QR_TOKEN_KEY, '');
        const qs = new URLSearchParams({ table: String(currentLocked) });
        if (storedCt) qs.set('ct', storedCt);
        apiRequest(`/api/orders/dining-qr/validate?${qs.toString()}`)
          .then((res) => {
            setCustomerQrValidation({
              checking: false,
              valid: true,
              status: res?.status || 'ACTIVE',
              message: '',
            });
          })
          .catch((err) => {
            setCustomerQrValidation({
              checking: false,
              valid: false,
              status: err.details?.qrStatus || 'DISABLED',
              message: err.message || 'Dining QR is currently unavailable.',
            });
          });
      }
    });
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
  const lockTableFromQr = useCallback((rawTableParam, rawCtParam = '') => {
    const cleanCt = String(rawCtParam || '').trim();
    const existingLocked = readSession(SESSION_LOCKED_TABLE_KEY, null);
    const parsedIncoming = Number(rawTableParam);

    if (isValidTableNumber(existingLocked)) {
      const lockedNum = Number(existingLocked);
      if (cleanCt && (!rawTableParam || parsedIncoming === lockedNum)) {
        writeSession(SESSION_CUSTOMER_QR_TOKEN_KEY, cleanCt);
        setCustomerQrToken(cleanCt);
      }
      setActiveTable(lockedNum);
      return {
        table: lockedNum,
        ct: cleanCt || readSession(SESSION_CUSTOMER_QR_TOKEN_KEY, ''),
        tamperedAttempt:
          rawTableParam !== null &&
          rawTableParam !== '' &&
          isValidTableNumber(parsedIncoming) &&
          parsedIncoming !== lockedNum,
      };
    }

    if (rawTableParam !== null && rawTableParam !== '' && isValidTableNumber(parsedIncoming)) {
      writeSession(SESSION_LOCKED_TABLE_KEY, parsedIncoming);
      if (cleanCt) {
        writeSession(SESSION_CUSTOMER_QR_TOKEN_KEY, cleanCt);
        setCustomerQrToken(cleanCt);
      }
      setActiveTable(parsedIncoming);
      return { table: parsedIncoming, ct: cleanCt, tamperedAttempt: false };
    }

    const lastCompleted = readSession(SESSION_LAST_ORDERED_TABLE_KEY, null);
    if (!rawTableParam && !cleanCt && isValidTableNumber(lastCompleted)) {
      const resumeNum = Number(lastCompleted);
      writeSession(SESSION_LOCKED_TABLE_KEY, resumeNum);
      setActiveTable(resumeNum);
      return { table: resumeNum, ct: readSession(SESSION_CUSTOMER_QR_TOKEN_KEY, ''), tamperedAttempt: false };
    }

    setActiveTable(null);
    return { table: null, ct: cleanCt, tamperedAttempt: false };
  }, []);

  const verifyCustomerQrStatus = useCallback(async ({ tableNumber = null, ctToken = '' } = {}) => {
    const cleanCt = String(ctToken || '').trim();
    if (!tableNumber && !cleanCt) {
      setCustomerQrValidation({ checking: false, valid: false, status: 'INVALID', message: '' });
      return { valid: false };
    }

    setCustomerQrValidation((prev) => ({ ...prev, checking: true }));
    try {
      const qs = new URLSearchParams();
      if (isValidTableNumber(tableNumber)) qs.set('table', String(tableNumber));
      if (cleanCt) qs.set('ct', cleanCt);
      const data = await apiRequest(`/api/orders/dining-qr/validate?${qs.toString()}`);
      if (data?.tableNumber && isValidTableNumber(data.tableNumber)) {
        writeSession(SESSION_LOCKED_TABLE_KEY, Number(data.tableNumber));
        if (cleanCt) {
          writeSession(SESSION_CUSTOMER_QR_TOKEN_KEY, cleanCt);
          setCustomerQrToken(cleanCt);
        }
        setActiveTable(Number(data.tableNumber));
      }
      setCustomerQrValidation({ checking: false, valid: true, status: 'ACTIVE', message: '' });
      return { valid: true, ...data };
    } catch (err) {
      const qrStatus = err.details?.qrStatus || 'DISABLED';
      if (cleanCt) {
        writeSession(SESSION_CUSTOMER_QR_TOKEN_KEY, null);
        setCustomerQrToken('');
        if (qrStatus === 'REVOKED' || qrStatus === 'INVALID') {
          writeSession(SESSION_LOCKED_TABLE_KEY, null);
        }
      }
      setCustomerQrValidation({
        checking: false,
        valid: false,
        status: qrStatus,
        message: err.message || 'This dining table QR code is unavailable.',
      });
      return { valid: false, status: qrStatus, message: err.message };
    }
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
          const isUnavailable = isOrderBlockedAvailability(live.availability);
          const offerEval = evaluateProductOffer(live);
          return {
            productMongoId: live._id,
            productId: live.productId,
            productName: live.productName,
            originalPrice: offerEval.originalPrice,
            price: offerEval.effectivePrice,
            hasActiveOffer: offerEval.hasActiveOffer,
            offerLabel: offerEval.offerLabel,
            offerSavingsPerUnit: offerEval.offerSavings,
            offerSavingsTotal: roundCurrency(offerEval.offerSavings * entry.quantity),
            imageUrl: live.imageUrl,
            categoryName: live.categoryId?.name || '',
            isVeg: live.isVeg,
            availability: live.availability,
            isUnavailable,
            quantity: entry.quantity,
            originalSubtotal: roundCurrency(offerEval.originalPrice * entry.quantity),
            subtotal: roundCurrency(offerEval.effectivePrice * entry.quantity),
          };
        })
        .filter(Boolean);
    },
    [cartsByTable, products]
  );

  const addToCart = useCallback(
    (tableNumber, product) => {
      if (!isValidTableNumber(tableNumber)) return false;
      if (isOrderBlockedAvailability(product.availability)) {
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
    setCouponCodesByTable((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setCouponValidationByTable((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const removeCouponForTable = useCallback(
    (tableNumber, { silent = false, error = '' } = {}) => {
      if (!tableNumber) return;
      const key = String(tableNumber);
      setCouponCodesByTable((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setCouponValidationByTable((prev) => ({
        ...prev,
        [key]: { coupon: null, summary: null, validating: false, error },
      }));
      if (!silent) {
        showToast('Coupon removed.', 'info');
      }
    },
    [showToast]
  );

  const applyCouponForTable = useCallback(
    async (tableNumber, rawCode, customerMobile = '') => {
      if (!isValidTableNumber(tableNumber)) {
        throw new Error('Scan your table QR code first.');
      }
      const key = String(tableNumber);
      const code = normalizeCouponCode(rawCode);
      if (!code) {
        throw new Error('Please enter a coupon code.');
      }

      const cart = getCartForTable(tableNumber);
      if (cart.length === 0) {
        throw new Error('Add items to your cart before applying a coupon.');
      }

      setCouponValidationByTable((prev) => ({
        ...prev,
        [key]: { ...(prev[key] || {}), validating: true, error: '' },
      }));

      try {
        const res = await apiRequest('/api/coupons/validate', {
          method: 'POST',
          body: JSON.stringify({
            couponCode: code,
            customerMobile,
            items: cart.map((i) => ({ productId: i.productMongoId, quantity: i.quantity })),
          }),
        });

        setCouponCodesByTable((prev) => ({ ...prev, [key]: res.coupon.code }));
        setCouponValidationByTable((prev) => ({
          ...prev,
          [key]: {
            coupon: res.coupon,
            summary: res.summary,
            validating: false,
            error: '',
          },
        }));
        showToast(`Coupon ${res.coupon.code} applied!`, 'success');
        return res;
      } catch (err) {
        setCouponCodesByTable((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setCouponValidationByTable((prev) => ({
          ...prev,
          [key]: {
            coupon: null,
            summary: null,
            validating: false,
            error: err.message || 'Invalid coupon code.',
          },
        }));
        throw err;
      }
    },
    [getCartForTable, showToast]
  );

  // Auto-revalidate active table coupon whenever cart items or product prices/offers change
  const activeCartSignature = useMemo(() => {
    if (!activeTable) return '';
    const cart = getCartForTable(activeTable);
    return cart.map((i) => `${i.productMongoId}:${i.quantity}:${i.price}`).join('|');
  }, [activeTable, getCartForTable]);

  const activeCouponCode = activeTable ? couponCodesByTable[String(activeTable)] || '' : '';

  useEffect(() => {
    if (!activeTable || !activeCouponCode) return;
    const key = String(activeTable);
    const cart = getCartForTable(activeTable);
    if (cart.length === 0) {
      removeCouponForTable(activeTable, { silent: true });
      return;
    }

    let cancelled = false;
    apiRequest('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({
        couponCode: activeCouponCode,
        items: cart.map((i) => ({ productId: i.productMongoId, quantity: i.quantity })),
      }),
    })
      .then((res) => {
        if (cancelled) return;
        setCouponValidationByTable((prev) => ({
          ...prev,
          [key]: {
            coupon: res.coupon,
            summary: res.summary,
            validating: false,
            error: '',
          },
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        removeCouponForTable(activeTable, {
          silent: true,
          error: err.message || 'Applied coupon is no longer valid for this cart.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [activeTable, activeCouponCode, activeCartSignature, getCartForTable, removeCouponForTable]);

  const getPricingSummaryForTable = useCallback(
    (tableNumber) => {
      const cart = getCartForTable(tableNumber);
      const key = String(tableNumber || '');
      const validation = couponValidationByTable[key] || {};

      const totalItems = cart.reduce((s, i) => s + i.quantity, 0);
      const originalSubtotalAmount = roundCurrency(
        cart.reduce((s, i) => s + i.originalSubtotal, 0)
      );
      const subtotalAmount = roundCurrency(cart.reduce((s, i) => s + i.subtotal, 0));
      const productOfferDiscountAmount = roundCurrency(
        Math.max(0, originalSubtotalAmount - subtotalAmount)
      );

      const appliedCoupon = validation.coupon || null;
      const couponDiscountAmount = appliedCoupon
        ? roundCurrency(Math.min(subtotalAmount, validation.summary?.couponDiscountAmount || 0))
        : 0;
      const totalSavingsAmount = roundCurrency(
        productOfferDiscountAmount + couponDiscountAmount
      );
      const taxAmount = 0;
      const totalAmount = Math.max(
        0,
        roundCurrency(subtotalAmount - couponDiscountAmount + taxAmount)
      );

      return {
        totalItems,
        originalSubtotalAmount,
        productOfferDiscountAmount,
        subtotalAmount,
        appliedCoupon,
        couponDiscountAmount,
        totalSavingsAmount,
        taxAmount,
        totalAmount,
        couponError: validation.error || '',
        couponValidating: Boolean(validation.validating),
      };
    },
    [couponValidationByTable, getCartForTable]
  );

  const placeOrder = useCallback(
    async ({
      tableNumber,
      paymentMethod,
      customerNote = '',
      customerName,
      customerMobile,
      couponCode,
      orderUpdatesConsent = true,
      marketingConsent = false,
      privacyAccepted = true,
    }) => {
      if (!isValidTableNumber(tableNumber)) {
        throw new Error('Invalid dining session. Please scan your table QR code again.');
      }
      const cart = getCartForTable(tableNumber);
      if (cart.length === 0) throw new Error('Your cart is empty.');

      const resolvedCouponCode = normalizeCouponCode(
        couponCode !== undefined
          ? couponCode
          : couponCodesByTable[String(tableNumber)] || ''
      );

      const created = await apiRequest('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber: Number(tableNumber),
          orderType: 'DINING',
          customerName,
          customerMobile,
          paymentMethod,
          customerNote,
          customerQrToken: customerQrToken || readSession(SESSION_CUSTOMER_QR_TOKEN_KEY, ''),
          orderUpdatesConsent: Boolean(orderUpdatesConsent),
          marketingConsent: Boolean(marketingConsent),
          privacyAccepted: Boolean(privacyAccepted),
          couponCode: resolvedCouponCode || undefined,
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
      customerQrValidation,
      lastOrderCode,
      toasts,
      dismissToast,
      showToast,
      loadSharedMenuData,
      lockTableFromQr,
      verifyCustomerQrStatus,
      getCartForTable,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      getItemPreference,
      setItemPreference,
      getCompiledTableNote,
      placeOrder,
      applyCouponForTable,
      removeCouponForTable,
      getPricingSummaryForTable,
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
      customerQrValidation,
      lastOrderCode,
      toasts,
      dismissToast,
      showToast,
      loadSharedMenuData,
      lockTableFromQr,
      verifyCustomerQrStatus,
      getCartForTable,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      getItemPreference,
      setItemPreference,
      getCompiledTableNote,
      placeOrder,
      applyCouponForTable,
      removeCouponForTable,
      getPricingSummaryForTable,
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
