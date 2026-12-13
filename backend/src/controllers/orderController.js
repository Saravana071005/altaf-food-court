import mongoose from 'mongoose';
import {
  CHEF_VISIBLE_STATUSES,
  isKitchenVisibleStatus,
  normalizeOrderStatus,
  ORDER_STATUS,
  ORDER_STATUS_LIST,
} from '../constants/orderStatus.js';
import { PAYMENT_METHODS, PAYMENT_STATUS } from '../constants/payment.js';
import { TABLE_COUNT, TABLE_OCCUPANCY } from '../constants/tables.js';
import { withMongoTransaction } from '../config/db.js';
import { Order } from '../models/Order.js';
import { Table } from '../models/Table.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  claimCouponUsageInTx,
  releaseCouponUsageForOrderInTx,
  validateCouponAndCalculateOrder,
} from '../services/couponService.js';
import { recalculateCustomerTotals, upsertCustomerOnOrderCreate } from '../services/customerService.js';
import {
  emitOrderRoomEvent,
  emitRealtimeEvent,
  emitRoleEvent,
  markLocalOrderEmit,
} from '../services/socketService.js';
import { syncTableStateDoc, validateCustomerDiningQr } from '../services/tableQrService.js';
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

export function normalizeStoredOrderType(rawType) {
  return rawType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING';
}

export async function findOrderDocByParam(idParam, session = null) {
  const key = String(idParam || '').trim();
  if (!key) return null;
  if (mongoose.Types.ObjectId.isValid(key)) {
    return Order.findById(key).select('+cancellationTokenHash').session(session);
  }
  const normalizedCode = key.startsWith('#') ? key : `#${key}`;
  return Order.findOne({ orderCode: normalizedCode })
    .select('+cancellationTokenHash')
    .session(session);
}

export function sanitizeOrderForResponse(doc) {
  if (!doc) return null;
  const copy = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  copy._id = String(copy._id);
  if (copy.customer) {
    copy.customer = String(copy.customer._id || copy.customer);
  }
  if (copy.appliedCoupon?.couponId) {
    copy.appliedCoupon = {
      ...copy.appliedCoupon,
      couponId: String(copy.appliedCoupon.couponId._id || copy.appliedCoupon.couponId),
    };
  }
  copy.items = (copy.items || []).map((it) => ({
    ...it,
    product: it.product ? String(it.product._id || it.product) : null,
  }));
  delete copy.cancellationTokenHash;
  delete copy.cancellationToken;
  copy.orderType = normalizeStoredOrderType(copy.orderType);
  copy.orderStatus = normalizeOrderStatus(copy.orderStatus, copy.paymentStatus);
  copy.customerName = copy.customerName || '';
  copy.customerMobile = copy.customerMobile || '';
  copy.originalSubtotalAmount = Number(
    copy.originalSubtotalAmount ?? copy.subtotalAmount ?? copy.totalAmount ?? 0
  );
  copy.productOfferDiscountAmount = Number(copy.productOfferDiscountAmount ?? 0);
  copy.eligibleSubtotalAmount = Number(copy.eligibleSubtotalAmount ?? 0);
  copy.subtotalAmount = Number(copy.subtotalAmount ?? copy.totalAmount ?? 0);
  copy.couponDiscountAmount = Number(copy.couponDiscountAmount ?? 0);
  copy.totalSavingsAmount = Number(
    copy.totalSavingsAmount ??
      copy.productOfferDiscountAmount + copy.couponDiscountAmount
  );
  copy.taxAmount = Number(copy.taxAmount ?? 0);
  return copy;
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

export async function refreshTableOccupancy(tableNumber, session = null, actor = null) {
  return syncTableStateDoc(tableNumber, { actor, session });
}

export function syncOrderRealtimeEvents(rawOrder) {
  const adminOrder = sanitizeOrderForResponse(rawOrder);
  const publicOrder = sanitizeOrderForPublic(rawOrder);
  const kitchenOrder = sanitizeOrderForKitchen(rawOrder);

  if (adminOrder?._id) {
    markLocalOrderEmit(adminOrder._id, 'updated');
  }

  emitRoleEvent(['ADMIN'], 'order_updated', { order: adminOrder });
  emitRoleEvent(['ADMIN'], 'order:updated', { order: adminOrder });

  emitOrderRoomEvent(publicOrder, 'order_updated', { order: publicOrder });
  emitOrderRoomEvent(publicOrder, 'order:updated', { order: publicOrder });

  if (isKitchenVisibleStatus(kitchenOrder.orderStatus)) {
    emitRoleEvent(['CHEF'], 'kitchen:order:updated', { order: kitchenOrder });
  } else {
    emitRoleEvent(['CHEF'], 'kitchen:order:removed', {
      orderId: String(kitchenOrder._id),
      orderCode: kitchenOrder.orderCode,
    });
  }

  if (adminOrder?.tableNumber) {
    emitRoleEvent(['ADMIN', 'WAITER'], 'table:monitoring:updated', {
      tableNumber: adminOrder.tableNumber,
      order: adminOrder.submittedByRole ? { _id: adminOrder._id, orderCode: adminOrder.orderCode } : undefined,
    });
  }
}

export async function executeCreateOrderCore({
  body = {},
  actorUser = null,
  isWaiterOrder = false,
} = {}) {
  const {
    tableNumber,
    orderType = 'DINING',
    items,
    paymentMethod = PAYMENT_METHODS.CASH,
    customerNote,
    customerName,
    customerMobile,
    mobileNumber,
    couponCode,
    customerQrToken,
    orderUpdatesConsent,
    marketingConsent,
    privacyAccepted,
    preferences,
    clientRequestId,
  } = body || {};

  const normalizedType = orderType === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING';
  let parsedTable = null;

  if (normalizedType === 'DINING') {
    parsedTable = Number(tableNumber);
    if (!Number.isInteger(parsedTable) || parsedTable < 1 || parsedTable > TABLE_COUNT) {
      throw Object.assign(new Error(`Valid dining tableNumber (1 to ${TABLE_COUNT}) is required.`), {
        statusCode: 400,
      });
    }
  }

  const rawNameInput = String(customerName || '').trim();
  const rawMobileInput = String((customerMobile ?? mobileNumber) || '').trim();

  let finalCustomerName = '';
  let finalCustomerMobile = '';

  if (!isWaiterOrder || rawNameInput) {
    const nameValidation = validateCustomerName(
      rawNameInput || (isWaiterOrder ? `Table 0${parsedTable || 1} Guest` : '')
    );
    if (!nameValidation.valid) {
      throw Object.assign(new Error(nameValidation.error), { statusCode: 400 });
    }
    finalCustomerName = nameValidation.name;
  } else {
    finalCustomerName = `Table 0${parsedTable || 1} Guest`;
  }

  if (!isWaiterOrder || rawMobileInput) {
    const mobileValidation = normalizeIndianMobile(rawMobileInput);
    if (!mobileValidation.valid) {
      throw Object.assign(new Error(mobileValidation.error), { statusCode: 400 });
    }
    finalCustomerMobile = mobileValidation.normalized;
  }

  const cleanPaymentMethod = [PAYMENT_METHODS.CASH, PAYMENT_METHODS.UPI].includes(paymentMethod)
    ? paymentMethod
    : isWaiterOrder
    ? PAYMENT_METHODS.CASH
    : '';
  if (!cleanPaymentMethod) {
    throw Object.assign(new Error('Only CASH or UPI payment methods are supported.'), {
      statusCode: 400,
    });
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw Object.assign(new Error('Order must contain at least one menu item.'), {
      statusCode: 400,
    });
  }

  const normalizedPricingItems = items.map((entry) => ({
    productId: entry.product || entry._id || entry.productId,
    quantity: entry.quantity,
  }));

  const cleanClientRequestId = String(clientRequestId || '').trim().slice(0, 80);
  if (cleanClientRequestId) {
    const existingDuplicate = await Order.findOne({ clientRequestId: cleanClientRequestId }).lean();
    if (existingDuplicate) {
      return {
        createdOrder: existingDuplicate,
        customerId: existingDuplicate.customer ? String(existingDuplicate.customer) : null,
        couponApplied: null,
        parsedTable: existingDuplicate.tableNumber,
        cancellationToken: '',
        deduplicated: true,
      };
    }
  }

  const cancellationToken = generateCancellationToken();
  const cancellationTokenHash = hashCancellationToken(cancellationToken);
  const orderTimestamp = new Date();

  try {
    const txRes = await withMongoTransaction(async (session) => {
      const opts = session ? { session } : {};
      let assignedWaiterRef = null;
      let assignedWaiterIdStr = '';
      let assignedWaiterNameStr = '';

      if (normalizedType === 'DINING') {
        const tblDoc = await Table.findOne({ tableNumber: parsedTable })
          .select('_id assignedWaiter assignedWaiterId assignedWaiterName customerQrStatus customerQrEnabled')
          .session(session)
          .lean();
        if (!tblDoc) {
          throw Object.assign(new Error('Scanned dining table record was not found.'), {
            statusCode: 400,
          });
        }
        if (!isWaiterOrder) {
          await validateCustomerDiningQr({
            rawQrInput: customerQrToken || '',
            tableNumberParam: parsedTable,
            recordScan: false,
          });
        }
        assignedWaiterRef = tblDoc.assignedWaiter || null;
        assignedWaiterIdStr = tblDoc.assignedWaiterId || '';
        assignedWaiterNameStr = tblDoc.assignedWaiterName || '';
      }

      if (isWaiterOrder && actorUser) {
        assignedWaiterRef = mongoose.Types.ObjectId.isValid(String(actorUser.id))
          ? new mongoose.Types.ObjectId(String(actorUser.id))
          : assignedWaiterRef;
        assignedWaiterIdStr = actorUser.adminId || assignedWaiterIdStr;
        assignedWaiterNameStr = actorUser.name || assignedWaiterNameStr;
      }

      const pricing = await validateCouponAndCalculateOrder(
        {
          couponCode: couponCode || '',
          rawItems: normalizedPricingItems,
          customerMobile: finalCustomerMobile || null,
          rejectUnavailable: true,
        },
        session
      );

      if (pricing.coupon) {
        const claimed = await claimCouponUsageInTx(
          pricing.coupon,
          pricing.couponDiscountAmount,
          session
        );
        if (!claimed) {
          throw Object.assign(
            new Error(
              `Coupon "${pricing.coupon.code}" has reached its maximum usage limit or is no longer active.`
            ),
            { statusCode: 409 }
          );
        }
      }

      const orderCode = await generateUniqueOrderCode(session);
      let customerDoc = null;
      if (finalCustomerMobile) {
        customerDoc = await upsertCustomerOnOrderCreate(
          {
            name: finalCustomerName,
            mobileNumber: finalCustomerMobile,
            orderTotal: pricing.totalAmount,
            orderDate: orderTimestamp,
            orderUpdatesConsent,
            marketingConsent,
            privacyAccepted: Boolean(privacyAccepted),
            preferences,
          },
          session
        );
      }

      const snap = pricing.appliedCouponSnapshot;
      const [inserted] = await Order.create(
        [
          {
            orderCode,
            orderType: normalizedType,
            tableNumber: parsedTable,
            customer: customerDoc?._id || null,
            customerName: finalCustomerName,
            customerMobile: finalCustomerMobile,
            items: pricing.items.map((it) => ({
              product: mongoose.Types.ObjectId.isValid(String(it.product))
                ? new mongoose.Types.ObjectId(String(it.product))
                : null,
              productId: it.productId,
              productName: it.productName,
              categoryName: it.categoryName || '',
              originalUnitPrice: it.originalUnitPrice ?? null,
              unitPrice: it.unitPrice,
              hasOffer: Boolean(it.hasOffer),
              offerLabel: it.offerLabel || '',
              offerSavingsPerUnit: it.offerSavingsPerUnit || 0,
              offerSavingsTotal: it.offerSavingsTotal || 0,
              couponDiscountShare: it.couponDiscountShare || 0,
              quantity: it.quantity,
              lineTotal: it.lineTotal,
              finalLineTotal: it.finalLineTotal ?? it.lineTotal,
            })),
            originalSubtotalAmount: pricing.originalSubtotalAmount,
            productOfferDiscountAmount: pricing.productOfferDiscountAmount,
            eligibleSubtotalAmount: pricing.eligibleSubtotal,
            subtotalAmount: pricing.subtotalAmount,
            couponDiscountAmount: pricing.couponDiscountAmount,
            totalSavingsAmount: pricing.totalSavingsAmount,
            appliedCoupon: snap
              ? {
                  couponId: mongoose.Types.ObjectId.isValid(String(snap.couponId))
                    ? new mongoose.Types.ObjectId(String(snap.couponId))
                    : null,
                  code: snap.code,
                  name: snap.name,
                  discountType: snap.discountType,
                  discountValue: snap.discountValue,
                  applicableScope: snap.applicableScope,
                  eligibleSubtotal: snap.eligibleSubtotal,
                  discountAmount: snap.discountAmount,
                }
              : undefined,
            couponUsageReleased: false,
            taxAmount: pricing.taxAmount,
            totalAmount: pricing.totalAmount,
            paymentMethod: cleanPaymentMethod,
            paymentStatus: PAYMENT_STATUS.PENDING,
            orderStatus: isWaiterOrder ? ORDER_STATUS.ACCEPTED : ORDER_STATUS.NEW,
            acceptedAt: isWaiterOrder ? orderTimestamp : null,
            kitchenSentAt: isWaiterOrder ? orderTimestamp : null,
            acceptedByAdminId: isWaiterOrder && actorUser?.adminId ? String(actorUser.adminId) : '',
            customerNote: String(customerNote || '').trim().slice(0, 200),
            cancellationTokenHash,
            submittedByRole: isWaiterOrder ? (actorUser?.role || 'WAITER') : 'CUSTOMER',
            assignedWaiter: assignedWaiterRef,
            assignedWaiterId: assignedWaiterIdStr,
            assignedWaiterName: assignedWaiterNameStr,
            clientRequestId: cleanClientRequestId || undefined,
            createdAt: orderTimestamp,
          },
        ],
        opts
      );

      if (parsedTable) {
        await refreshTableOccupancy(parsedTable, session, actorUser);
      }

      await recordAuditLog(
        {
          actor: actorUser,
          action: 'ORDER_CREATED',
          entityType: 'ORDER',
          entityId: String(inserted._id),
          summary: `New ${normalizedType} order ${orderCode} (₹${pricing.totalAmount}, ${cleanPaymentMethod})${
            isWaiterOrder && actorUser ? ` by ${actorUser.adminId}` : ''
          }`,
        },
        session
      );

      return {
        createdOrder: inserted.toObject(),
        customerId: customerDoc ? String(customerDoc._id) : null,
        couponApplied: pricing.coupon,
        parsedTable,
        cancellationToken,
        deduplicated: false,
      };
    });

    const sanitizedAdminOrder = sanitizeOrderForResponse(txRes.createdOrder);
    markLocalOrderEmit(txRes.createdOrder._id, 'created');
    emitRoleEvent(['ADMIN'], 'new_order', { order: sanitizedAdminOrder });
    emitRoleEvent(['ADMIN'], 'order:created', { order: sanitizedAdminOrder });
    if (isKitchenVisibleStatus(sanitizedAdminOrder.orderStatus)) {
      emitRoleEvent(['CHEF'], 'kitchen:order:updated', {
        order: sanitizeOrderForKitchen(txRes.createdOrder),
      });
    }
    if (txRes.customerId) {
      emitRoleEvent(['ADMIN'], 'customers:updated', { customerId: txRes.customerId });
    }
    if (txRes.couponApplied) {
      emitRoleEvent(['ADMIN'], 'coupon:updated', {
        action: 'redeemed',
        couponId: String(txRes.couponApplied._id),
      });
    }
    if (txRes.parsedTable) {
      emitRealtimeEvent('table:updated', { tableNumber: txRes.parsedTable });
      emitRoleEvent(['ADMIN', 'WAITER'], 'table:monitoring:updated', {
        tableNumber: txRes.parsedTable,
      });
    }

    return txRes;
  } catch (err) {
    if (err?.code === 11000 && cleanClientRequestId) {
      const raceExisting = await Order.findOne({ clientRequestId: cleanClientRequestId }).lean();
      if (raceExisting) {
        return {
          createdOrder: raceExisting,
          customerId: raceExisting.customer ? String(raceExisting.customer) : null,
          couponApplied: null,
          parsedTable: raceExisting.tableNumber,
          cancellationToken: '',
          deduplicated: true,
        };
      }
    }
    throw err;
  }
}

export const createOrder = asyncHandler(async (req, res) => {
  const { createdOrder, cancellationToken } = await executeCreateOrderCore({
    body: req.body,
    actorUser: null,
    isWaiterOrder: false,
  });
  const sanitizedPublicOrder = sanitizeOrderForPublic(createdOrder);

  return sendSuccess(
    res,
    { ...sanitizedPublicOrder, cancellationToken },
    'Dining order placed successfully.',
    201
  );
});

export const listOrders = asyncHandler(async (req, res) => {
  const { status, tableNumber, search, limit, page } = req.query;
  const filter = {};

  if (tableNumber && Number.isInteger(Number(tableNumber))) {
    filter.tableNumber = Number(tableNumber);
  }
  if (search && String(search).trim()) {
    const regex = new RegExp(
      String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    filter.$or = [
      { orderCode: regex },
      { customerName: regex },
      { customerMobile: regex },
      { 'items.productName': regex },
    ];
  }

  let query = Order.find(filter).sort({ createdAt: -1, _id: -1 });
  const parsedLimit = Number(limit);
  const parsedPage = Number(page);
  if (Number.isInteger(parsedLimit) && parsedLimit > 0 && parsedLimit <= 500) {
    const safePage = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    query = query.skip((safePage - 1) * parsedLimit).limit(parsedLimit);
  }

  const rawOrders = await query.lean();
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
    .sort({ acceptedAt: 1, createdAt: 1 })
    .lean();

  const sanitized = rawOrders
    .map(sanitizeOrderForKitchen)
    .filter((ord) => isKitchenVisibleStatus(ord.orderStatus));

  return sendSuccess(res, sanitized);
});

export const getOrderById = asyncHandler(async (req, res) => {
  const orderDoc = await findOrderDocByParam(req.params.id);
  if (!orderDoc) {
    return sendError(res, 'Order not found.', 404);
  }
  return sendSuccess(res, sanitizeOrderForPublic(orderDoc));
});

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { orderStatus, reason } = req.body || {};
  if (!ADMIN_UPDATABLE_STATUSES.includes(orderStatus)) {
    return sendError(res, 'Invalid orderStatus for Admin update.', 400);
  }

  const targetStatus =
    orderStatus === ORDER_STATUS.COMPLETED ? ORDER_STATUS.SERVED : orderStatus;

  const { updatedDoc, releasedCoupon, rawTable, rawCustomerId } = await withMongoTransaction(
    async (session) => {
      const opts = session ? { session } : {};
      const orderDoc = await findOrderDocByParam(req.params.id, session);
      if (!orderDoc) {
        throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
      }

      const currentStatus = normalizeOrderStatus(orderDoc.orderStatus, orderDoc.paymentStatus);

      if (currentStatus === ORDER_STATUS.CANCELLED || currentStatus === ORDER_STATUS.REJECTED) {
        throw Object.assign(new Error(`${currentStatus} orders cannot be modified.`), {
          statusCode: 409,
        });
      }
      if (currentStatus === ORDER_STATUS.SERVED) {
        throw Object.assign(new Error('Completed/Served orders cannot change status.'), {
          statusCode: 409,
        });
      }

      const now = new Date();
      if (targetStatus === ORDER_STATUS.ACCEPTED) {
        if (![ORDER_STATUS.NEW, ORDER_STATUS.PENDING].includes(currentStatus)) {
          throw Object.assign(
            new Error(`Order ${orderDoc.orderCode} is already ${currentStatus}.`),
            { statusCode: 409 }
          );
        }
        orderDoc.acceptedAt = orderDoc.acceptedAt || now;
        orderDoc.kitchenSentAt = orderDoc.kitchenSentAt || orderDoc.acceptedAt || now;
        orderDoc.acceptedByAdminId =
          orderDoc.acceptedByAdminId || req.user?.adminId || 'ADMIN';
      }

      if (targetStatus === ORDER_STATUS.PREPARING) {
        if (currentStatus !== ORDER_STATUS.ACCEPTED) {
          throw Object.assign(new Error('Only ACCEPTED orders can move to PREPARING.'), {
            statusCode: 409,
          });
        }
        orderDoc.preparingAt = orderDoc.preparingAt || now;
      }

      if (targetStatus === ORDER_STATUS.READY) {
        if (![ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING].includes(currentStatus)) {
          throw Object.assign(new Error('Only ACCEPTED or PREPARING orders can move to READY.'), {
            statusCode: 409,
          });
        }
        orderDoc.readyAt = orderDoc.readyAt || now;
      }

      if (targetStatus === ORDER_STATUS.SERVED) {
        if (!CHEF_VISIBLE_STATUSES.includes(currentStatus)) {
          throw Object.assign(
            new Error('Order must be accepted by Admin before it can be marked served/completed.'),
            { statusCode: 409 }
          );
        }
        orderDoc.servedAt = orderDoc.servedAt || now;
        orderDoc.completedAt = orderDoc.completedAt || now;
      }

      if (targetStatus === ORDER_STATUS.REJECTED) {
        orderDoc.rejectedAt = now;
        orderDoc.rejectedReason = String(reason || '').trim().slice(0, 200);
        orderDoc.cancelledBy = 'ADMIN';
      }

      if (targetStatus === ORDER_STATUS.CANCELLED) {
        orderDoc.cancelledAt = now;
        orderDoc.cancelledBy = 'ADMIN';
      }

      orderDoc.orderStatus = targetStatus;
      await orderDoc.save(opts);

      let released = false;
      if (targetStatus === ORDER_STATUS.REJECTED || targetStatus === ORDER_STATUS.CANCELLED) {
        released = await releaseCouponUsageForOrderInTx(orderDoc, session);
        if (orderDoc.customer) {
          await recalculateCustomerTotals(orderDoc.customer, session);
        }
      }

      if (orderDoc.tableNumber) {
        await refreshTableOccupancy(orderDoc.tableNumber, session, req.user);
      }

      await recordAuditLog(
        {
          actor: req.user,
          action: 'ORDER_STATUS_UPDATED',
          entityType: 'ORDER',
          entityId: String(orderDoc._id),
          summary: `Order ${orderDoc.orderCode} transitioned ${currentStatus} -> ${targetStatus}`,
        },
        session
      );

      return {
        updatedDoc: orderDoc.toObject(),
        releasedCoupon: released,
        rawTable: orderDoc.tableNumber,
        rawCustomerId: orderDoc.customer ? String(orderDoc.customer) : null,
      };
    }
  );

  if (releasedCoupon) {
    emitRoleEvent(['ADMIN'], 'coupon:updated', {
      action: 'released',
      orderId: String(updatedDoc._id),
    });
  }
  if (rawCustomerId && [ORDER_STATUS.REJECTED, ORDER_STATUS.CANCELLED].includes(targetStatus)) {
    emitRoleEvent(['ADMIN'], 'customers:updated', { customerId: rawCustomerId });
  }

  const sanitized = sanitizeOrderForResponse(updatedDoc);
  syncOrderRealtimeEvents(updatedDoc);
  if (rawTable) {
    emitRealtimeEvent('table:updated', { tableNumber: rawTable });
  }

  return sendSuccess(
    res,
    sanitized,
    `Order ${sanitized.orderCode} updated to ${sanitized.orderStatus}.`
  );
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

  const updatedDoc = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const orderDoc = await findOrderDocByParam(req.params.id, session);
    if (!orderDoc) {
      throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
    }

    const currentStatus = normalizeOrderStatus(orderDoc.orderStatus, orderDoc.paymentStatus);

    if (!isKitchenVisibleStatus(currentStatus)) {
      throw Object.assign(
        new Error('Forbidden: Chef can only modify Admin-accepted orders in the active kitchen queue.'),
        { statusCode: 403 }
      );
    }
    if (orderStatus === ORDER_STATUS.PREPARING && currentStatus !== ORDER_STATUS.ACCEPTED) {
      throw Object.assign(new Error('Only ACCEPTED orders can be marked PREPARING.'), {
        statusCode: 409,
      });
    }
    if (orderStatus === ORDER_STATUS.READY && currentStatus !== ORDER_STATUS.PREPARING) {
      throw Object.assign(new Error('Only PREPARING orders can be marked READY.'), {
        statusCode: 409,
      });
    }

    const now = new Date();
    orderDoc.orderStatus = orderStatus;
    if (orderStatus === ORDER_STATUS.PREPARING) {
      orderDoc.preparingAt = orderDoc.preparingAt || now;
    } else if (orderStatus === ORDER_STATUS.READY) {
      orderDoc.readyAt = orderDoc.readyAt || now;
    }

    await orderDoc.save(opts);
    if (orderDoc.tableNumber) {
      await refreshTableOccupancy(orderDoc.tableNumber, session, req.user);
    }
    return orderDoc.toObject();
  });

  const sanitizedKitchen = sanitizeOrderForKitchen(updatedDoc);
  syncOrderRealtimeEvents(updatedDoc);
  if (updatedDoc.tableNumber) {
    emitRealtimeEvent('table:updated', { tableNumber: updatedDoc.tableNumber });
  }

  return sendSuccess(
    res,
    sanitizedKitchen,
    `Kitchen updated ${sanitizedKitchen.orderCode} to ${sanitizedKitchen.orderStatus}.`
  );
});

export const cancelOrderByCustomer = asyncHandler(async (req, res) => {
  const submittedToken =
    req.body?.cancellationToken || req.headers['x-cancellation-token'] || '';

  const { updatedDoc, releasedCoupon, rawTable, rawCustomerId } = await withMongoTransaction(
    async (session) => {
      const opts = session ? { session } : {};
      const orderDoc = await findOrderDocByParam(req.params.id, session);
      if (!orderDoc) {
        throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
      }

      if (!verifyCancellationToken(submittedToken, orderDoc.cancellationTokenHash)) {
        throw Object.assign(
          new Error('Valid cancellation token is required to cancel this order.'),
          { statusCode: 403 }
        );
      }

      const currentStatus = normalizeOrderStatus(orderDoc.orderStatus, orderDoc.paymentStatus);
      if (currentStatus === ORDER_STATUS.CANCELLED || currentStatus === ORDER_STATUS.REJECTED) {
        throw Object.assign(new Error('This order has already been cancelled.'), {
          statusCode: 409,
        });
      }
      if (currentStatus === ORDER_STATUS.SERVED) {
        throw Object.assign(new Error('Served orders cannot be cancelled.'), { statusCode: 409 });
      }
      if (
        orderDoc.paymentStatus === PAYMENT_STATUS.PAID ||
        CHEF_VISIBLE_STATUSES.includes(currentStatus)
      ) {
        throw Object.assign(
          new Error('Please contact restaurant staff to cancel this accepted/paid order.'),
          { statusCode: 409 }
        );
      }

      orderDoc.orderStatus = ORDER_STATUS.CANCELLED;
      orderDoc.cancelledAt = new Date();
      orderDoc.cancelledBy = 'CUSTOMER';
      await orderDoc.save(opts);

      const released = await releaseCouponUsageForOrderInTx(orderDoc, session);
      if (orderDoc.customer) {
        await recalculateCustomerTotals(orderDoc.customer, session);
      }
      if (orderDoc.tableNumber) {
        await refreshTableOccupancy(orderDoc.tableNumber, session, req.user);
      }

      return {
        updatedDoc: orderDoc.toObject(),
        releasedCoupon: released,
        rawTable: orderDoc.tableNumber,
        rawCustomerId: orderDoc.customer ? String(orderDoc.customer) : null,
      };
    }
  );

  if (releasedCoupon) {
    emitRoleEvent(['ADMIN'], 'coupon:updated', {
      action: 'released',
      orderId: String(updatedDoc._id),
    });
  }
  if (rawCustomerId) {
    emitRoleEvent(['ADMIN'], 'customers:updated', { customerId: rawCustomerId });
  }

  const sanitizedPublic = sanitizeOrderForPublic(updatedDoc);
  syncOrderRealtimeEvents(updatedDoc);
  if (rawTable) {
    emitRealtimeEvent('table:updated', { tableNumber: rawTable });
  }

  return sendSuccess(res, sanitizedPublic, `Order ${sanitizedPublic.orderCode} has been cancelled.`);
});

export const validateDiningTableQr = asyncHandler(async (req, res) => {
  if (req.query?.t && !req.query?.ct && !req.query?.qr) {
    throw Object.assign(new Error('This QR code is available for authorized staff only.'), {
      statusCode: 403,
      qrStatus: 'WAITER_ONLY',
    });
  }
  const rawQrInput = req.query?.qr || req.query?.ct || '';
  const tableNumberParam = req.query?.table ?? null;
  const result = await validateCustomerDiningQr({
    rawQrInput,
    tableNumberParam,
    recordScan: true,
  });
  return sendSuccess(res, result, `Table 0${result.tableNumber} dining QR verified.`);
});
