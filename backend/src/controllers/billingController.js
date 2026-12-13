import { normalizeOrderStatus, ORDER_STATUS } from '../constants/orderStatus.js';
import { PAYMENT_METHODS, PAYMENT_STATUS } from '../constants/payment.js';
import { withMongoTransaction } from '../config/db.js';
import { Order } from '../models/Order.js';
import { recordAuditLog } from '../services/auditService.js';
import { emitRealtimeEvent, emitRoleEvent } from '../services/socketService.js';
import { asyncHandler, sendSuccess } from '../utils/apiResponse.js';
import { roundCurrency } from '../utils/pricing.js';
import {
  findOrderDocByParam,
  refreshTableOccupancy,
  sanitizeOrderForResponse,
  syncOrderRealtimeEvents,
} from './orderController.js';

export const getBilling = asyncHandler(async (req, res) => {
  const rawOrders = await Order.find().sort({ createdAt: -1, _id: -1 }).lean();
  const orders = rawOrders.map(sanitizeOrderForResponse);

  const nonCancelled = orders.filter(
    (o) => ![ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED].includes(o.orderStatus)
  );
  const pendingCashTotal = roundCurrency(
    nonCancelled
      .filter(
        (o) =>
          o.paymentStatus === PAYMENT_STATUS.PENDING &&
          o.paymentMethod === PAYMENT_METHODS.CASH
      )
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  );

  const pendingUpiTotal = roundCurrency(
    nonCancelled
      .filter(
        (o) =>
          o.paymentStatus === PAYMENT_STATUS.PENDING &&
          o.paymentMethod === PAYMENT_METHODS.UPI
      )
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  );

  const paidTotal = roundCurrency(
    nonCancelled
      .filter((o) => o.paymentStatus === PAYMENT_STATUS.PAID)
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  );

  return sendSuccess(res, {
    orders,
    summary: {
      pendingCashTotal,
      pendingUpiTotal,
      paidTotal,
      settledCount: nonCancelled.filter((o) => o.paymentStatus === PAYMENT_STATUS.PAID).length,
    },
  });
});

export const markOrderPaymentPaid = asyncHandler(async (req, res) => {
  const { updatedDoc, rawTable } = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const orderDoc = await findOrderDocByParam(req.params.orderId, session);
    if (!orderDoc) {
      throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
    }

    const currentStatus = normalizeOrderStatus(orderDoc.orderStatus, orderDoc.paymentStatus);

    if (currentStatus === ORDER_STATUS.CANCELLED || currentStatus === ORDER_STATUS.REJECTED) {
      throw Object.assign(new Error(`${currentStatus} orders cannot be marked as paid.`), {
        statusCode: 400,
      });
    }

    if (orderDoc.paymentStatus === PAYMENT_STATUS.PAID) {
      throw Object.assign(
        new Error(`Payment for ${orderDoc.orderCode} is already marked PAID.`),
        { statusCode: 409 }
      );
    }

    const now = new Date();
    const nextOrderStatus = [ORDER_STATUS.NEW, ORDER_STATUS.PENDING].includes(currentStatus)
      ? ORDER_STATUS.ACCEPTED
      : currentStatus;

    orderDoc.paymentStatus = PAYMENT_STATUS.PAID;
    orderDoc.paidAt = orderDoc.paidAt || now;
    orderDoc.orderStatus = nextOrderStatus;
    if ([ORDER_STATUS.NEW, ORDER_STATUS.PENDING].includes(currentStatus)) {
      orderDoc.acceptedAt = orderDoc.acceptedAt || now;
    }

    await orderDoc.save(opts);

    if (orderDoc.tableNumber) {
      await refreshTableOccupancy(orderDoc.tableNumber, session, req.user);
    }

    await recordAuditLog(
      {
        actor: req.user,
        action: 'PAYMENT_SETTLED',
        entityType: 'ORDER',
        entityId: String(orderDoc._id),
        summary: `Marked payment PAID for order ${orderDoc.orderCode} (₹${orderDoc.totalAmount})`,
      },
      session
    );

    return {
      updatedDoc: orderDoc.toObject(),
      rawTable: orderDoc.tableNumber,
    };
  });

  const updated = sanitizeOrderForResponse(updatedDoc);
  syncOrderRealtimeEvents(updatedDoc);
  if (rawTable) {
    emitRealtimeEvent('table:updated', { tableNumber: rawTable });
    emitRoleEvent(['ADMIN', 'WAITER'], 'table:monitoring:updated', { tableNumber: rawTable });
  }

  return sendSuccess(
    res,
    updated,
    `Payment confirmed for ${updated.orderCode}. Order is ${updated.orderStatus}.`
  );
});
