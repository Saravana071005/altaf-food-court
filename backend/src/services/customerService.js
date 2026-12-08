import { Customer } from '../models/Customer.js';
import { Order } from '../models/Order.js';
import { ORDER_STATUS } from '../constants/orderStatus.js';

/**
 * Race-safe atomic customer upsert keyed uniquely on canonical 10-digit mobileNumber.
 * Retries once automatically if a concurrent insert wins the unique-index race (E11000).
 */
export async function upsertCustomerOnOrderCreate({
  name,
  mobileNumber,
  orderTotal,
  orderDate = new Date(),
}) {
  const buildUpdate = () => ({
    $setOnInsert: {
      mobileNumber,
      firstOrderDate: orderDate,
    },
    $set: {
      name,
      lastOrderDate: orderDate,
    },
    $addToSet: {
      alternateNames: name,
    },
    $inc: {
      totalOrders: 1,
      totalAmountSpent: Number(orderTotal || 0),
    },
  });

  try {
    return await Customer.findOneAndUpdate({ mobileNumber }, buildUpdate(), {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return Customer.findOneAndUpdate({ mobileNumber }, buildUpdate(), {
        new: true,
        upsert: false,
        runValidators: true,
      });
    }
    throw err;
  }
}

/**
 * Reconciles a customer's persisted summary stats from actual non-cancelled/non-rejected
 * database orders while preserving historical first/last timestamps cleanly.
 */
export async function recalculateCustomerTotals(customerIdOrDoc) {
  if (!customerIdOrDoc) return null;
  const customerId = customerIdOrDoc._id || customerIdOrDoc;
  const customer = await Customer.findById(customerId);
  if (!customer) return null;

  const orders = await Order.find({
    $or: [{ customer: customer._id }, { customerMobile: customer.mobileNumber }],
  })
    .select('orderStatus totalAmount createdAt')
    .sort({ createdAt: 1 })
    .lean();

  if (orders.length === 0) {
    return customer;
  }

  const activeOrders = orders.filter(
    (o) => ![ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED].includes(o.orderStatus)
  );

  const totalOrders = activeOrders.length;
  const totalAmountSpent = activeOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
  const firstOrderDate = orders[0].createdAt || customer.firstOrderDate;
  const lastOrderDate = orders[orders.length - 1].createdAt || customer.lastOrderDate;

  customer.totalOrders = totalOrders;
  customer.totalAmountSpent = totalAmountSpent;
  customer.firstOrderDate = firstOrderDate;
  customer.lastOrderDate = lastOrderDate;
  await customer.save();
  return customer;
}
