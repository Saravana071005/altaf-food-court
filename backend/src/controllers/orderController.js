import mongoose from 'mongoose';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Table } from '../models/Table.js';
import { AVAILABILITY } from '../constants/availability.js';
import {
  CHEF_VISIBLE_STATUSES,
  isKitchenVisibleStatus,
  normalizeOrderStatus,
  ORDER_STATUS,
  ORDER_STATUS_LIST,
} from '../constants/orderStatus.js';
import { PAYMENT_METHODS, PAYMENT_STATUS } from '../constants/payment.js';
import { TABLE_COUNT, TABLE_OCCUPANCY } from '../constants/tables.js';
import { recalculateCustomerTotals, upsertCustomerOnOrderCreate } from '../services/customerService.js';
import { emitRealtimeEvent, emitRoleEvent } from '../services/socketService.js';
import { asyncHandler, sendError, sendSuccess } from '../utils/apiResponse.js';
import {
  generateCancellationToken,
  hashCancellationToken,
  verifyCancellationToken,
} from '../utils/cancellationToken.js';
import { generateUniqueOrderCode } from '../utils/orderCode.js';
import {
  maskMobileNumber,
  normalizeIndianMobile,
  validateCustomerName,
} from '../utils/phoneValidation.js';

const ADMIN_UPDATABLE_STATUSES = [
  ORDER_STATUS.ACCEPTED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
  ORDER_STATUS.SERVED,
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.REJECTED,
  ORDER_STATUS.CANCELLED,
];

const CHEF_UPDATABLE_STATUSES = [ORDER_STATUS.PREPARING, ORDER_STATUS.READY];

export function buildOrderLookupQuery(idParam) {
  const decoded = decodeURIComponent(String(idParam || '')).trim();
  if (!decoded) return null;
  if (mongoose.isValidObjectId(decoded)) {
    return { _id: decoded };
  }
  const normalizedCode = decoded.startsWith('#') ? decoded : `#${decoded}`;
  return { orderCode: normalizedCode };
}

export function normalizeStoredOrderType(rawType) {
  return rawType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING';
}

export function sanitizeOrderForResponse(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.cancellationTokenHash;
  delete obj.cancellationToken;
  obj.orderType = normalizeStoredOrderType(obj.orderType);
  obj.orderStatus = normalizeOrderStatus(obj.orderStatus, obj.paymentStatus);
  obj.customerName = obj.customerName || '';
  obj.customerMobile = obj.customerMobile || '';
  obj.subtotalAmount = Number(obj.subtotalAmount ?? obj.totalAmount ?? 0);
  obj.taxAmount = Number(obj.taxAmount ?? 0);
  return obj;
}

export function sanitizeOrderForKitchen(doc) {
  const base = sanitizeOrderForResponse(doc);
  if (!base) return null;
  delete base.customer;
  delete base.customerMobile;
  return base;
}

export function sanitizeOrderForPublic(doc) {
  const base = sanitizeOrderForResponse(doc);
  if (!base) return null;
  delete base.customer;
  base.customerMobile = maskMobileNumber(base.customerMobile);
  return base;
}

export async function refreshTableOccupancy(tableNumber) {
  if (!Number.isInteger(Number(tableNumber)) || Number(tableNumber) < 1) return;

  const activeOrdersExist = await Order.exists({
    tableNumber: Number(tableNumber),
    orderStatus: {
      $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED],
    },
    $or: [
      { orderStatus: { $nin: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] } },
      { paymentStatus: PAYMENT_STATUS.PENDING },
    ],
  });

  if (activeOrdersExist) {
    await Table.updateOne(
      { tableNumber: Number(tableNumber) },
      { $set: { occupancyStatus: TABLE_OCCUPANCY.HAS_ACTIVE_ORDER } }
    );
  } else {
    await Table.updateOne(
      { tableNumber: Number(tableNumber), occupancyStatus: TABLE_OCCUPANCY.HAS_ACTIVE_ORDER },
      { $set: { occupancyStatus: TABLE_OCCUPANCY.AVAILABLE } }
    );
  }
}

export function syncOrderRealtimeEvents(rawOrder) {
  const adminOrder = sanitizeOrderForResponse(rawOrder);
  const publicOrder = sanitizeOrderForPublic(rawOrder);
  const kitchenOrder = sanitizeOrderForKitchen(rawOrder);

  emitRoleEvent(['ADMIN'], 'order:updated', { order: adminOrder });
  emitRealtimeEvent('order:updated', { order: publicOrder });

  if (isKitchenVisibleStatus(kitchenOrder.orderStatus)) {
    emitRoleEvent(['CHEF'], 'kitchen:order:updated', { order: kitchenOrder });
  } else {
    emitRoleEvent(['CHEF'], 'kitchen:order:removed', {
      orderId: String(kitchenOrder._id),
      orderCode: kitchenOrder.orderCode,
    });
  }
}

export const createOrder = asyncHandler(async (req, res) => {
  const {
    tableNumber,
    orderType = 'DINING',
    items,
    paymentMethod,
    customerNote,
    customerName,
    customerMobile,
    mobileNumber,
  } = req.body || {};

  const nameValidation = validateCustomerName(customerName);
  if (!nameValidation.valid) {
    return sendError(res, nameValidation.error, 400);
  }

  const mobileValidation = normalizeIndianMobile(customerMobile ?? mobileNumber);
  if (!mobileValidation.valid) {
    return sendError(res, mobileValidation.error, 400);
  }

  const normalizedType = orderType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING';
  let parsedTable = null;

  if (normalizedType === 'DINING') {
    parsedTable = Number(tableNumber);
    if (!Number.isInteger(parsedTable) || parsedTable < 1 || parsedTable > TABLE_COUNT) {
      return sendError(res, `Valid dining tableNumber (1 to ${TABLE_COUNT}) is required.`, 400);
    }

    const tableExists = await Table.exists({ tableNumber: parsedTable });
    if (!tableExists) {
      return sendError(res, 'Scanned dining table record was not found.', 400);
    }
  }

  if (![PAYMENT_METHODS.CASH, PAYMENT_METHODS.UPI].includes(paymentMethod)) {
    return sendError(res, 'Only CASH or UPI payment methods are supported.', 400);
  }

  if (!Array.isArray(items) || items.length === 0) {
    return sendError(res, 'Order must contain at least one menu item.', 400);
  }

  const snapshotItems = [];
  for (const entry of items) {
    const qty = Number(entry.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return sendError(res, 'Each item quantity must be a positive integer.', 400);
    }

    const ref = entry.product || entry._id || entry.productId;
    const query = mongoose.isValidObjectId(ref) ? { _id: ref } : { productId: String(ref || '') };
    const product = await Product.findOne(query).populate('categoryId', 'name').lean();

    if (!product || !product.isVisible) {
      return sendError(res, 'One of the selected menu items is no longer available.', 400);
    }

    if (product.availability === AVAILABILITY.UNAVAILABLE) {
      return sendError(
        res,
        `"${product.productName}" is currently UNAVAILABLE and cannot be ordered.`,
        409
      );
    }

    const unitPrice = Number(product.price);
    snapshotItems.push({
      product: product._id,
      productId: product.productId,
      productName: product.productName,
      categoryName: product.categoryId?.name || '',
      unitPrice,
      quantity: qty,
      lineTotal: unitPrice * qty,
    });
  }

  const subtotalAmount = snapshotItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const taxAmount = 0;
  const totalAmount = subtotalAmount + taxAmount;
  const orderCode = await generateUniqueOrderCode(Order);
  const cancellationToken = generateCancellationToken();
  const cancellationTokenHash = hashCancellationToken(cancellationToken);
  const orderTimestamp = new Date();

  const customerDoc = await upsertCustomerOnOrderCreate({
    name: nameValidation.name,
    mobileNumber: mobileValidation.normalized,
    orderTotal: totalAmount,
    orderDate: orderTimestamp,
  });

  let created;
  try {
    created = await Order.create({
      orderCode,
      orderType: normalizedType,
      tableNumber: parsedTable,
      customer: customerDoc._id,
      customerName: nameValidation.name,
      customerMobile: mobileValidation.normalized,
      items: snapshotItems,
      subtotalAmount,
      taxAmount,
      totalAmount,
      paymentMethod,
      paymentStatus: PAYMENT_STATUS.PENDING,
      orderStatus: ORDER_STATUS.NEW,
      customerNote: String(customerNote || '').trim(),
      cancellationTokenHash,
    });
  } catch (err) {
    await recalculateCustomerTotals(customerDoc._id).catch(() => {});
    throw err;
  }

  if (parsedTable) {
    await refreshTableOccupancy(parsedTable);
  }

  const sanitizedAdminOrder = sanitizeOrderForResponse(created);
  const sanitizedPublicOrder = sanitizeOrderForPublic(created);

  emitRoleEvent(['ADMIN'], 'order:created', { order: sanitizedAdminOrder });
  emitRoleEvent(['ADMIN'], 'customers:updated', { customerId: String(customerDoc._id) });
  if (parsedTable) {
    emitRealtimeEvent('table:updated', { tableNumber: parsedTable });
  }

  return sendSuccess(
    res,
    { ...sanitizedPublicOrder, cancellationToken },
    'Dining order placed successfully.',
    201
  );
});

export const listOrders = asyncHandler(async (req, res) => {
  const { status, tableNumber, search } = req.query;
  const filter = {};

  if (tableNumber && Number.isInteger(Number(tableNumber))) {
    filter.tableNumber = Number(tableNumber);
  }
  if (search && String(search).trim()) {
    const q = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(q, 'i');
    filter.$or = [
      { orderCode: regex },
      { customerName: regex },
      { customerMobile: regex },
      { 'items.productName': regex },
    ];
  }

  const rawOrders = await Order.find(filter)
    .select('-cancellationTokenHash')
    .sort({ createdAt: -1 })
    .lean();

  let sanitized = rawOrders.map(sanitizeOrderForResponse);
  if (status && ORDER_STATUS_LIST.includes(status)) {
    const normalizedFilter = normalizeOrderStatus(status);
    sanitized = sanitized.filter((o) => o.orderStatus === normalizedFilter);
  }

  return sendSuccess(res, sanitized);
});

export const listKitchenOrders = asyncHandler(async (req, res) => {
  const { status, tableNumber } = req.query;
  const filter = {
    orderStatus: { $in: CHEF_VISIBLE_STATUSES },
  };

  if (status && CHEF_VISIBLE_STATUSES.includes(status)) {
    filter.orderStatus = status;
  }
  if (tableNumber && Number.isInteger(Number(tableNumber))) {
    filter.tableNumber = Number(tableNumber);
  }

  const rawOrders = await Order.find(filter)
    .select('-cancellationTokenHash -customerMobile -customer')
    .sort({ acceptedAt: 1, createdAt: 1 })
    .lean();

  const sanitized = rawOrders
    .map(sanitizeOrderForKitchen)
    .filter((ord) => isKitchenVisibleStatus(ord.orderStatus));

  return sendSuccess(res, sanitized);
});

export const getOrderById = asyncHandler(async (req, res) => {
  const query = buildOrderLookupQuery(req.params.id);
  if (!query) {
    return sendError(res, 'Order identifier is required.', 400);
  }

  const order = await Order.findOne(query).select('-cancellationTokenHash').lean();
  if (!order) {
    return sendError(res, 'Order not found.', 404);
  }
  return sendSuccess(res, sanitizeOrderForPublic(order));
});

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { orderStatus, reason } = req.body || {};
  if (!ADMIN_UPDATABLE_STATUSES.includes(orderStatus)) {
    return sendError(res, 'Invalid orderStatus for Admin update.', 400);
  }

  const targetStatus =
    orderStatus === ORDER_STATUS.COMPLETED ? ORDER_STATUS.SERVED : orderStatus;

  const query = buildOrderLookupQuery(req.params.id);
  if (!query) {
    return sendError(res, 'Order identifier is required.', 400);
  }

  const order = await Order.findOne(query);
  if (!order) {
    return sendError(res, 'Order not found.', 404);
  }

  const currentStatus = normalizeOrderStatus(order.orderStatus, order.paymentStatus);

  if (currentStatus === ORDER_STATUS.CANCELLED || currentStatus === ORDER_STATUS.REJECTED) {
    return sendError(res, `${currentStatus} orders cannot be modified.`, 409);
  }

  if (currentStatus === ORDER_STATUS.SERVED) {
    return sendError(res, 'Completed/Served orders cannot change status.', 409);
  }

  if (targetStatus === ORDER_STATUS.ACCEPTED) {
    if (![ORDER_STATUS.NEW, ORDER_STATUS.PENDING].includes(currentStatus)) {
      return sendError(res, `Order ${order.orderCode} is already ${currentStatus}.`, 409);
    }
    order.acceptedAt = order.acceptedAt || new Date();
  }

  if (targetStatus === ORDER_STATUS.PREPARING) {
    if (currentStatus !== ORDER_STATUS.ACCEPTED) {
      return sendError(res, 'Only ACCEPTED orders can move to PREPARING.', 409);
    }
    order.preparingAt = order.preparingAt || new Date();
  }

  if (targetStatus === ORDER_STATUS.READY) {
    if (![ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING].includes(currentStatus)) {
      return sendError(res, 'Only ACCEPTED or PREPARING orders can move to READY.', 409);
    }
    order.readyAt = order.readyAt || new Date();
  }

  if (targetStatus === ORDER_STATUS.SERVED) {
    if (!CHEF_VISIBLE_STATUSES.includes(currentStatus)) {
      return sendError(
        res,
        'Order must be accepted by Admin before it can be marked served/completed.',
        409
      );
    }
    order.completedAt = order.completedAt || new Date();
  }

  if (targetStatus === ORDER_STATUS.REJECTED) {
    order.rejectedAt = new Date();
    order.rejectedReason = String(reason || '').trim();
    order.cancelledBy = 'ADMIN';
  }

  if (targetStatus === ORDER_STATUS.CANCELLED) {
    order.cancelledAt = new Date();
    order.cancelledBy = 'ADMIN';
  }

  order.orderStatus = targetStatus;
  await order.save();

  if (
    order.customer &&
    (targetStatus === ORDER_STATUS.REJECTED || targetStatus === ORDER_STATUS.CANCELLED)
  ) {
    await recalculateCustomerTotals(order.customer);
    emitRoleEvent(['ADMIN'], 'customers:updated', { customerId: String(order.customer) });
  }

  await refreshTableOccupancy(order.tableNumber);

  const sanitized = sanitizeOrderForResponse(order);
  syncOrderRealtimeEvents(order);
  if (order.tableNumber) {
    emitRealtimeEvent('table:updated', { tableNumber: order.tableNumber });
  }

  return sendSuccess(res, sanitized, `Order ${sanitized.orderCode} updated to ${sanitized.orderStatus}.`);
});

export const updateKitchenOrderStatus = asyncHandler(async (req, res) => {
  const { orderStatus } = req.body || {};
  if (!CHEF_UPDATABLE_STATUSES.includes(orderStatus)) {
    return sendError(
      res,
      'Forbidden: Chef can only transition orders to PREPARING or READY.',
      403
    );
  }

  const query = buildOrderLookupQuery(req.params.id);
  if (!query) {
    return sendError(res, 'Order identifier is required.', 400);
  }

  const order = await Order.findOne(query);
  if (!order) {
    return sendError(res, 'Order not found.', 404);
  }

  const currentStatus = normalizeOrderStatus(order.orderStatus, order.paymentStatus);

  if (!isKitchenVisibleStatus(currentStatus)) {
    return sendError(
      res,
      'Forbidden: Chef can only modify Admin-accepted orders in the active kitchen queue.',
      403
    );
  }

  if (orderStatus === ORDER_STATUS.PREPARING && currentStatus !== ORDER_STATUS.ACCEPTED) {
    return sendError(res, 'Only ACCEPTED orders can be marked PREPARING.', 409);
  }

  if (orderStatus === ORDER_STATUS.READY && currentStatus !== ORDER_STATUS.PREPARING) {
    return sendError(res, 'Only PREPARING orders can be marked READY.', 409);
  }

  order.orderStatus = orderStatus;
  if (orderStatus === ORDER_STATUS.PREPARING) {
    order.preparingAt = order.preparingAt || new Date();
  } else if (orderStatus === ORDER_STATUS.READY) {
    order.readyAt = order.readyAt || new Date();
  }

  await order.save();

  const sanitizedKitchen = sanitizeOrderForKitchen(order);
  syncOrderRealtimeEvents(order);

  return sendSuccess(
    res,
    sanitizedKitchen,
    `Kitchen updated ${sanitizedKitchen.orderCode} to ${sanitizedKitchen.orderStatus}.`
  );
});

export const cancelOrderByCustomer = asyncHandler(async (req, res) => {
  const query = buildOrderLookupQuery(req.params.id);
  if (!query) {
    return sendError(res, 'Order identifier is required.', 400);
  }

  const submittedToken =
    req.body?.cancellationToken || req.headers['x-cancellation-token'] || '';

  const order = await Order.findOne(query).select('+cancellationTokenHash');
  if (!order) {
    return sendError(res, 'Order not found.', 404);
  }

  if (!verifyCancellationToken(submittedToken, order.cancellationTokenHash)) {
    return sendError(res, 'Valid cancellation token is required to cancel this order.', 403);
  }

  const currentStatus = normalizeOrderStatus(order.orderStatus, order.paymentStatus);

  if (currentStatus === ORDER_STATUS.CANCELLED || currentStatus === ORDER_STATUS.REJECTED) {
    return sendError(res, 'This order has already been cancelled.', 409);
  }

  if (currentStatus === ORDER_STATUS.SERVED) {
    return sendError(res, 'Served orders cannot be cancelled.', 409);
  }

  if (
    order.paymentStatus === PAYMENT_STATUS.PAID ||
    CHEF_VISIBLE_STATUSES.includes(currentStatus)
  ) {
    return sendError(res, 'Please contact restaurant staff to cancel this accepted/paid order.', 409);
  }

  order.orderStatus = ORDER_STATUS.CANCELLED;
  order.cancelledAt = new Date();
  order.cancelledBy = 'CUSTOMER';
  await order.save();

  if (order.customer) {
    await recalculateCustomerTotals(order.customer);
    emitRoleEvent(['ADMIN'], 'customers:updated', { customerId: String(order.customer) });
  }

  await refreshTableOccupancy(order.tableNumber);

  const sanitizedPublic = sanitizeOrderForPublic(order);
  syncOrderRealtimeEvents(order);
  if (order.tableNumber) {
    emitRealtimeEvent('table:updated', { tableNumber: order.tableNumber });
  }

  return sendSuccess(res, sanitizedPublic, `Order ${sanitizedPublic.orderCode} has been cancelled.`);
});
