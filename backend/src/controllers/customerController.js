import mongoose from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Order } from '../models/Order.js';
import { recalculateCustomerTotals } from '../services/customerService.js';
import { asyncHandler, sendError, sendSuccess } from '../utils/apiResponse.js';
import { sanitizeOrderForResponse } from './orderController.js';

function formatCustomerDoc(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const alternateNames = Array.isArray(obj.alternateNames)
    ? obj.alternateNames.filter((n) => n && n !== obj.name)
    : [];
  return {
    _id: String(obj._id),
    name: obj.name,
    alternateNames,
    mobileNumber: obj.mobileNumber,
    firstOrderDate: obj.firstOrderDate || obj.createdAt,
    lastOrderDate: obj.lastOrderDate || obj.createdAt,
    totalOrders: Number(obj.totalOrders || 0),
    totalAmountSpent: Number(obj.totalAmountSpent || 0),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

export const listCustomers = asyncHandler(async (req, res) => {
  const rawSearch = String(req.query.search || '').trim();
  const filter = {};

  if (rawSearch) {
    const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    const compactDigits = rawSearch.replace(/[\s+-]/g, '').replace(/^91(?=[6-9]\d{9}$)/, '');
    const conditions = [{ name: regex }, { alternateNames: regex }, { mobileNumber: regex }];
    if (compactDigits && /^\d+$/.test(compactDigits)) {
      conditions.push({ mobileNumber: new RegExp(compactDigits, 'i') });
    }
    filter.$or = conditions;
  }

  const rawCustomers = await Customer.find(filter)
    .sort({ lastOrderDate: -1, createdAt: -1 })
    .lean();

  const customers = rawCustomers.map(formatCustomerDoc);
  const summary = {
    totalCustomers: customers.length,
    totalOrders: customers.reduce((s, c) => s + c.totalOrders, 0),
    totalRevenue: customers.reduce((s, c) => s + c.totalAmountSpent, 0),
    repeatCustomers: customers.filter((c) => c.totalOrders > 1).length,
  };

  return sendSuccess(res, { customers, summary });
});

export const getCustomerOrderHistory = asyncHandler(async (req, res) => {
  const { customerId } = req.params;
  if (!mongoose.isValidObjectId(customerId)) {
    return sendError(res, 'Valid customer ID is required.', 400);
  }

  const customerDoc = await recalculateCustomerTotals(customerId);
  if (!customerDoc) {
    return sendError(res, 'Customer record not found.', 404);
  }

  const rawOrders = await Order.find({
    $or: [{ customer: customerDoc._id }, { customerMobile: customerDoc.mobileNumber }],
  })
    .select('-cancellationTokenHash')
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(res, {
    customer: formatCustomerDoc(customerDoc),
    orders: rawOrders.map(sanitizeOrderForResponse),
  });
});

export const exportAllCustomerHistories = asyncHandler(async (req, res) => {
  const rawCustomers = await Customer.find()
    .sort({ lastOrderDate: -1, createdAt: -1 })
    .lean();

  const allOrders = await Order.find({
    $or: [{ customer: { $ne: null } }, { customerMobile: { $ne: '' } }],
  })
    .select('-cancellationTokenHash')
    .sort({ createdAt: -1 })
    .lean();

  const ordersByMobile = new Map();
  const ordersByCustomerId = new Map();

  for (const rawOrd of allOrders) {
    const sanitized = sanitizeOrderForResponse(rawOrd);
    if (sanitized.customer) {
      const cid = String(sanitized.customer);
      if (!ordersByCustomerId.has(cid)) ordersByCustomerId.set(cid, []);
      ordersByCustomerId.get(cid).push(sanitized);
    } else if (sanitized.customerMobile) {
      const mob = sanitized.customerMobile;
      if (!ordersByMobile.has(mob)) ordersByMobile.set(mob, []);
      ordersByMobile.get(mob).push(sanitized);
    }
  }

  const entries = rawCustomers.map((doc) => {
    const customer = formatCustomerDoc(doc);
    const byId = ordersByCustomerId.get(customer._id) || [];
    const byMob = ordersByMobile.get(customer.mobileNumber) || [];
    const seen = new Set(byId.map((o) => String(o._id)));
    const merged = [...byId, ...byMob.filter((o) => !seen.has(String(o._id)))];
    merged.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return {
      customer,
      orders: merged,
    };
  });

  const summary = {
    totalCustomers: entries.length,
    totalOrders: entries.reduce((s, e) => s + e.customer.totalOrders, 0),
    totalRevenue: entries.reduce((s, e) => s + e.customer.totalAmountSpent, 0),
  };

  return sendSuccess(res, { summary, entries });
});
