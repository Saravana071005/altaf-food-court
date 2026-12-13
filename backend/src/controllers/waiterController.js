import mongoose from 'mongoose';
import { ORDER_STATUS } from '../constants/orderStatus.js';
import { PAYMENT_STATUS } from '../constants/payment.js';
import { TABLE_COUNT } from '../constants/tables.js';
import { withMongoTransaction } from '../config/db.js';
import { Category } from '../models/Category.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Table } from '../models/Table.js';
import { recordAuditLog } from '../services/auditService.js';
import { emitRealtimeEvent, emitRoleEvent, emitWaiterEvent } from '../services/socketService.js';
import {
  buildMonitoringPayload,
  lookupPublicQrNotice,
  scanWaiterQrAndAssignTable,
  syncTableStateDoc,
} from '../services/tableQrService.js';
import { asyncHandler, sendError, sendSuccess } from '../utils/apiResponse.js';
import { evaluateProductOffer } from '../utils/pricing.js';
import {
  executeCreateOrderCore,
  findOrderDocByParam,
  sanitizeOrderForKitchen,
  sanitizeOrderForResponse,
  syncOrderRealtimeEvents,
} from './orderController.js';

function sanitizeOrderForWaiter(doc) {
  const base = sanitizeOrderForResponse(doc);
  if (!base) return null;
  // Waiters never access customer phone/PII or payment method/status collection data
  delete base.customer;
  delete base.customerMobile;
  delete base.paymentMethod;
  delete base.paymentStatus;
  return base;
}

export const getPublicQrNotice = asyncHandler(async (req, res) => {
  const tokenParam = req.query?.t || req.query?.token || req.params?.token || '';
  const notice = await lookupPublicQrNotice(tokenParam);
  return sendSuccess(res, notice, notice.message);
});

export const scanWaiterTableQr = asyncHandler(async (req, res) => {
  const { token, qrValue, url, overrideAssignment } = req.body || {};
  const rawInput = token || qrValue || url || '';

  const scanRes = await scanWaiterQrAndAssignTable({
    rawQrInput: rawInput,
    waiterUser: req.user,
    overrideAssignment: Boolean(overrideAssignment),
  });

  emitRealtimeEvent('table:updated', { tableNumber: scanRes.tableNumber });
  emitRoleEvent(['ADMIN', 'WAITER'], 'table:monitoring:updated', {
    tableNumber: scanRes.tableNumber,
  });

  return sendSuccess(
    res,
    {
      tableNumber: scanRes.tableNumber,
      reentry: scanRes.reentry,
      redirectPath: `/table/${scanRes.tableNumber}`,
      assignment: scanRes.assignment,
    },
    scanRes.reentry
      ? `Table 0${scanRes.tableNumber} verified.`
      : `Assigned to Table 0${scanRes.tableNumber}.`
  );
});

export const listWaiterTables = asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'ADMIN';
  const [payload, completedOrdersCount] = await Promise.all([
    buildMonitoringPayload({
      includeWaiters: false,
      waiterUserId: null,
    }),
    Order.countDocuments({
      orderStatus: { $in: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] },
    }),
  ]);

  const tables = payload.tables.map((tbl) => {
    const isMine =
      tbl.assignedWaiter && String(tbl.assignedWaiter._id) === String(req.user.id);
    if (isAdmin || isMine) {
      return {
        ...tbl,
        isAssignedToMe: isMine,
        activeOrders: tbl.activeOrders.map(sanitizeOrderForWaiter),
      };
    }

    // Strict least privilege: unassigned waiters never receive active orders, customer info, or active product details for other waiters' tables
    return {
      _id: tbl._id,
      tableNumber: tbl.tableNumber,
      capacity: tbl.capacity,
      occupancyStatus: tbl.occupancyStatus,
      engagementStatus: tbl.engagementStatus,
      assignedWaiter: tbl.assignedWaiter
        ? {
            waiterId: tbl.assignedWaiter.waiterId,
            name: tbl.assignedWaiter.name,
          }
        : null,
      waiterScannedAt: tbl.waiterScannedAt,
      engagedAt: tbl.engagedAt,
      orderCount: tbl.orderCount,
      isAssignedToMe: false,
    };
  });

  return sendSuccess(res, {
    tables,
    completedOrdersCount: Number(completedOrdersCount || 0),
    generatedAt: payload.generatedAt,
  });
});

export const getWaiterTableDetails = asyncHandler(async (req, res) => {
  const tableNumber = Number(req.params.tableNumber);
  if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > TABLE_COUNT) {
    return sendError(res, `Valid tableNumber (1 to ${TABLE_COUNT}) is required.`, 400);
  }

  const tableDoc = await Table.findOne({ tableNumber }).lean();
  if (!tableDoc) {
    return sendError(res, `Table 0${tableNumber} not found.`, 404);
  }

  const isAdmin = req.user.role === 'ADMIN';
  const isAssignedWaiter =
    tableDoc.assignedWaiter && String(tableDoc.assignedWaiter) === String(req.user.id);

  if (!isAdmin && !isAssignedWaiter) {
    return sendError(
      res,
      tableDoc.assignedWaiter
        ? `Access denied: Table 0${tableNumber} is currently assigned to another waiter (${tableDoc.assignedWaiterName || tableDoc.assignedWaiterId}).`
        : `Access denied: Scan Table 0${tableNumber}'s QR code first to access its details and take orders.`,
      403
    );
  }

  const [monitoring, categories, products, tableOrders] = await Promise.all([
    buildMonitoringPayload({ waiterUserId: isAdmin ? null : req.user.id }),
    Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    Product.find({ isVisible: { $ne: false }, isDeleted: { $ne: true } })
      .populate('categoryId', 'name slug sortOrder')
      .sort({ displayOrder: 1, productName: 1 })
      .lean(),
    Order.find({ tableNumber })
      .sort({ createdAt: -1, _id: -1 })
      .limit(30)
      .lean(),
  ]);

  const monitoredTable =
    monitoring.tables.find((t) => Number(t.tableNumber) === tableNumber) || null;

  const activeOrders = tableOrders
    .filter(
      (o) =>
        o.orderStatus !== ORDER_STATUS.CANCELLED &&
        o.orderStatus !== ORDER_STATUS.REJECTED &&
        (o.orderStatus !== ORDER_STATUS.SERVED || o.paymentStatus === PAYMENT_STATUS.PENDING)
    )
    .map(sanitizeOrderForWaiter);

  const recentOrders = tableOrders.slice(0, 15).map(sanitizeOrderForWaiter);

  const enrichedProducts = products.map((p) => {
    const offer = evaluateProductOffer(p);
    return {
      ...p,
      _id: String(p._id),
      categoryId: p.categoryId
        ? {
            _id: String(p.categoryId._id || p.categoryId),
            name: p.categoryId.name || '',
            slug: p.categoryId.slug || '',
          }
        : null,
      effectivePrice: offer.effectivePrice,
      hasActiveOffer: offer.hasActiveOffer,
      offerSavings: offer.offerSavings,
    };
  });

  return sendSuccess(res, {
    table: monitoredTable
      ? {
          ...monitoredTable,
          activeOrders,
        }
      : {
          _id: String(tableDoc._id),
          tableNumber,
          capacity: tableDoc.capacity,
          occupancyStatus: tableDoc.occupancyStatus,
          engagementStatus: tableDoc.engagementStatus,
          assignedWaiter: {
            _id: String(tableDoc.assignedWaiter),
            waiterId: tableDoc.assignedWaiterId,
            name: tableDoc.assignedWaiterName,
          },
          waiterScannedAt: tableDoc.waiterScannedAt,
          engagedAt: tableDoc.engagedAt,
          activeOrders,
        },
    activeOrders,
    recentOrders,
    categories,
    products: enrichedProducts,
  });
});

export const createWaiterTableOrder = asyncHandler(async (req, res) => {
  const tableNumber = Number(req.params.tableNumber);
  if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > TABLE_COUNT) {
    return sendError(res, `Valid tableNumber (1 to ${TABLE_COUNT}) is required.`, 400);
  }

  const tableDoc = await Table.findOne({ tableNumber })
    .select('_id assignedWaiter assignedWaiterId assignedWaiterName')
    .lean();
  if (!tableDoc) {
    return sendError(res, `Table 0${tableNumber} not found.`, 404);
  }

  const isAdmin = req.user.role === 'ADMIN';
  const isAssignedWaiter =
    tableDoc.assignedWaiter && String(tableDoc.assignedWaiter) === String(req.user.id);
  if (!isAdmin && !isAssignedWaiter) {
    return sendError(
      res,
      `Access denied: Scan Table 0${tableNumber}'s QR code or obtain table assignment before placing an order.`,
      403
    );
  }

  const result = await executeCreateOrderCore({
    body: {
      ...req.body,
      tableNumber,
      orderType: 'DINING',
    },
    actorUser: req.user,
    isWaiterOrder: true,
  });

  const waiterOrder = sanitizeOrderForWaiter(result.createdOrder);

  return sendSuccess(
    res,
    {
      ...waiterOrder,
      deduplicated: Boolean(result.deduplicated),
    },
    result.deduplicated
      ? `Existing order ${waiterOrder.orderCode} returned safely.`
      : `Order ${waiterOrder.orderCode} sent for Table 0${tableNumber}.`,
    result.deduplicated ? 200 : 201
  );
});

export const markWaiterOrderServed = asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'ADMIN';

  const { updatedDoc, rawTable } = await withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const orderDoc = await findOrderDocByParam(req.params.id, session);
    if (!orderDoc) {
      throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
    }

    if (!orderDoc.tableNumber) {
      throw Object.assign(new Error('Only dining table orders can be marked served here.'), {
        statusCode: 400,
      });
    }

    const tableDoc = await Table.findOne({ tableNumber: orderDoc.tableNumber })
      .select('assignedWaiter assignedWaiterName')
      .session(session)
      .lean();

    const isAssignedWaiter =
      tableDoc?.assignedWaiter && String(tableDoc.assignedWaiter) === String(req.user.id);
    const isOrderOwnerWaiter =
      orderDoc.assignedWaiter && String(orderDoc.assignedWaiter) === String(req.user.id);

    if (!isAdmin && !isAssignedWaiter && !isOrderOwnerWaiter) {
      throw Object.assign(
        new Error('Forbidden: You are not assigned to this table.'),
        { statusCode: 403 }
      );
    }

    if (
      orderDoc.orderStatus === ORDER_STATUS.CANCELLED ||
      orderDoc.orderStatus === ORDER_STATUS.REJECTED
    ) {
      throw Object.assign(new Error(`Cannot serve a ${orderDoc.orderStatus} order.`), {
        statusCode: 409,
      });
    }

    if (
      orderDoc.orderStatus === ORDER_STATUS.SERVED ||
      orderDoc.orderStatus === ORDER_STATUS.COMPLETED
    ) {
      return { updatedDoc: orderDoc.toObject(), rawTable: orderDoc.tableNumber };
    }

    if (orderDoc.orderStatus !== ORDER_STATUS.READY && !isAdmin) {
      throw Object.assign(
        new Error('Order must be marked READY by the Kitchen before serving.'),
        { statusCode: 409 }
      );
    }

    const now = new Date();
    orderDoc.orderStatus = ORDER_STATUS.SERVED;
    orderDoc.servedAt = orderDoc.servedAt || now;
    orderDoc.completedAt = orderDoc.completedAt || now;
    orderDoc.servedByWaiterId = req.user.adminId;
    await orderDoc.save(opts);

    await syncTableStateDoc(orderDoc.tableNumber, { actor: req.user, session });

    await recordAuditLog(
      {
        actor: req.user,
        action: 'ORDER_SERVED',
        entityType: 'ORDER',
        entityId: String(orderDoc._id),
        summary: `Waiter "${req.user.adminId}" marked ${orderDoc.orderCode} SERVED at Table 0${orderDoc.tableNumber}`,
      },
      session
    );

    return { updatedDoc: orderDoc.toObject(), rawTable: orderDoc.tableNumber };
  });

  syncOrderRealtimeEvents(updatedDoc);
  emitRealtimeEvent('table:updated', { tableNumber: rawTable });
  emitRoleEvent(['ADMIN', 'WAITER'], 'table:monitoring:updated', { tableNumber: rawTable });
  if (updatedDoc.assignedWaiter) {
    emitWaiterEvent(updatedDoc.assignedWaiter, 'waiter:order:served', {
      order: sanitizeOrderForWaiter(updatedDoc),
    });
  }

  const sanitized = isAdmin
    ? sanitizeOrderForResponse(updatedDoc)
    : sanitizeOrderForWaiter(updatedDoc);

  return sendSuccess(
    res,
    sanitized,
    `Order ${updatedDoc.orderCode} marked as SERVED.`
  );
});
