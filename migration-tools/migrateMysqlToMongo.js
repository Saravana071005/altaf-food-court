import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import mysql from 'mysql2/promise';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: process.env.MIGRATION_ENV_PATH || path.join(__dirname, '.env') });

const mysqlCfg = {
  host: (process.env.MYSQL_HOST || '127.0.0.1').trim(),
  port: Number(process.env.MYSQL_PORT || 3306),
  user: (process.env.MYSQL_USER || 'root').trim(),
  password: String(process.env.MYSQL_PASSWORD ?? ''),
  database: (process.env.MYSQL_DATABASE || 'altaf_food_court_exe').trim(),
  decimalNumbers: true,
  timezone: 'Z',
};

const mongoUri = (process.env.MONGODB_URI || '').trim();
const mongoDbName = (process.env.MONGODB_DATABASE || '').trim() || undefined;

function roundCurrency(v) {
  const n = Number(v || 0);
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
}

async function main() {
  if (!mongoUri || mongoUri.includes('<username>')) {
    throw new Error('Set MONGODB_URI in migration-tools/.env or environment variables.');
  }

  console.log(`[Migration] Connecting read-only to MySQL ${mysqlCfg.host}:${mysqlCfg.port}/${mysqlCfg.database}...`);
  const sqlConn = await mysql.createConnection(mysqlCfg);

  console.log('[Migration] Connecting to target MongoDB Atlas...');
  await mongoose.connect(mongoUri, {
    ...(mongoDbName ? { dbName: mongoDbName } : {}),
    serverSelectionTimeoutMS: 10000,
  });
  const db = mongoose.connection.db;

  try {
    // Ensure unique indexes exist before idempotent upserts
    await Promise.all([
      db.collection('users').createIndex({ adminId: 1 }, { unique: true }),
      db.collection('categories').createIndex({ slug: 1 }, { unique: true }),
      db.collection('products').createIndex({ productId: 1 }, { unique: true }),
      db.collection('restaurant_tables').createIndex({ tableNumber: 1 }, { unique: true }).catch(() => {}),
      db.collection('tables').createIndex({ tableNumber: 1 }, { unique: true }),
      db.collection('settings').createIndex({ key: 1 }, { unique: true }),
      db.collection('customers').createIndex({ mobileNumber: 1 }, { unique: true }),
      db.collection('coupons').createIndex({ code: 1 }, { unique: true }),
      db.collection('orders').createIndex({ orderCode: 1 }, { unique: true }),
    ]);

    const userMap = new Map();
    const catMap = new Map();
    const prodMap = new Map();
    const custMap = new Map();
    const couponMap = new Map();
    const idMappings = { users: {}, categories: {}, products: {}, customers: {}, coupons: {}, orders: {} };

    // 1. Users
    const [sqlUsers] = await sqlConn.query('SELECT * FROM users ORDER BY id ASC');
    for (const u of sqlUsers) {
      const res = await db.collection('users').findOneAndUpdate(
        { adminId: u.admin_id },
        {
          $setOnInsert: {
            adminId: u.admin_id,
            createdAt: u.created_at || new Date(),
          },
          $set: {
            name: u.name,
            role: u.role === 'OWNER' ? 'ADMIN' : u.role,
            passwordHash: u.password_hash,
            isActive: Boolean(u.is_active),
            createdBy: u.created_by || 'MYSQL_MIGRATION',
            legacyMysqlId: Number(u.id),
            updatedAt: u.updated_at || new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      userMap.set(Number(u.id), res._id);
      idMappings.users[u.id] = String(res._id);
    }

    // 2. Categories
    const [sqlCats] = await sqlConn.query('SELECT * FROM categories ORDER BY id ASC');
    for (const c of sqlCats) {
      const res = await db.collection('categories').findOneAndUpdate(
        { slug: c.slug },
        {
          $setOnInsert: { slug: c.slug, createdAt: c.created_at || new Date() },
          $set: {
            name: c.name,
            sortOrder: Number(c.sort_order || 0),
            isActive: Boolean(c.is_active),
            legacyMysqlId: Number(c.id),
            updatedAt: c.updated_at || new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      catMap.set(Number(c.id), res._id);
      idMappings.categories[c.id] = String(res._id);
    }

    // 3. Products
    const [sqlProds] = await sqlConn.query('SELECT * FROM products ORDER BY id ASC');
    for (const p of sqlProds) {
      const mappedCatId = catMap.get(Number(p.category_id));
      if (!mappedCatId) continue;
      const res = await db.collection('products').findOneAndUpdate(
        { productId: p.product_code },
        {
          $setOnInsert: { productId: p.product_code, createdAt: p.created_at || new Date() },
          $set: {
            productName: p.product_name,
            description: p.description || '',
            categoryId: mappedCatId,
            price: roundCurrency(p.price),
            offer: {
              isActive: Boolean(p.offer_is_active),
              offerPrice: p.offer_price !== null ? roundCurrency(p.offer_price) : null,
              label: p.offer_label || '',
              startDate: p.offer_start_date || null,
              expiryDate: p.offer_expiry_date || null,
            },
            imageUrl: p.image_url,
            cloudinaryPublicId: p.cloudinary_public_id || '',
            availability: p.availability || 'AVAILABLE',
            isVisible: Boolean(p.is_visible),
            isVeg: Boolean(p.is_veg),
            stockQuantity: p.stock_quantity ?? null,
            legacyMysqlId: Number(p.id),
            updatedAt: p.updated_at || new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      prodMap.set(Number(p.id), res._id);
      idMappings.products[p.id] = String(res._id);
    }

    // 4. Tables & Settings
    const [sqlTables] = await sqlConn.query('SELECT * FROM restaurant_tables ORDER BY table_number ASC');
    for (const t of sqlTables) {
      await db.collection('tables').updateOne(
        { tableNumber: Number(t.table_number) },
        {
          $setOnInsert: { tableNumber: Number(t.table_number), createdAt: t.created_at || new Date() },
          $set: {
            capacity: Number(t.capacity || 4),
            occupancyStatus: t.occupancy_status || 'AVAILABLE',
            qrPath: t.qr_path || `/order?table=${t.table_number}`,
            updatedAt: t.updated_at || new Date(),
          },
        },
        { upsert: true }
      );
    }

    const [sqlSettings] = await sqlConn.query("SELECT * FROM restaurant_settings WHERE setting_key = 'restaurant' LIMIT 1");
    if (sqlSettings[0]) {
      const s = sqlSettings[0];
      await db.collection('settings').updateOne(
        { key: 'restaurant' },
        {
          $setOnInsert: { key: 'restaurant', createdAt: s.created_at || new Date() },
          $set: {
            restaurantName: s.restaurant_name,
            tagline: s.tagline,
            address: s.address,
            phone: s.phone,
            openingHours: s.opening_hours,
            serviceRadiusKm: Number(s.service_radius_km || 5),
            upiId: s.upi_id,
            upiMerchantName: s.upi_merchant_name,
            upiQrImageUrl: s.upi_qr_image_url || '',
            upiQrPublicId: s.upi_qr_public_id || '',
            orderingAppUrl: s.ordering_app_url || 'http://localhost:5173',
            updatedAt: s.updated_at || new Date(),
          },
        },
        { upsert: true }
      );
    }

    // 5. Customers + Alternate Names
    const [sqlCusts] = await sqlConn.query('SELECT * FROM customers ORDER BY id ASC');
    const [sqlAltNames] = await sqlConn.query('SELECT customer_id, alt_name FROM customer_alternate_names');
    const altByCust = new Map();
    for (const a of sqlAltNames) {
      const cid = Number(a.customer_id);
      if (!altByCust.has(cid)) altByCust.set(cid, []);
      altByCust.get(cid).push(a.alt_name);
    }
    for (const c of sqlCusts) {
      const altNames = altByCust.get(Number(c.id)) || [];
      const res = await db.collection('customers').findOneAndUpdate(
        { mobileNumber: c.mobile_number },
        {
          $setOnInsert: {
            mobileNumber: c.mobile_number,
            firstOrderDate: c.first_order_date || c.created_at || new Date(),
            createdAt: c.created_at || new Date(),
            orderUpdatesConsent: true,
            marketingConsent: false,
            privacyPolicyVersion: '2026-v1',
          },
          $set: {
            name: c.name,
            lastOrderDate: c.last_order_date || c.created_at || new Date(),
            totalOrders: Number(c.total_orders || 0),
            totalAmountSpent: roundCurrency(c.total_amount_spent || 0),
            legacyMysqlId: Number(c.id),
            updatedAt: c.updated_at || new Date(),
          },
          ...(altNames.length ? { $addToSet: { alternateNames: { $each: altNames } } } : {}),
        },
        { upsert: true, returnDocument: 'after' }
      );
      custMap.set(Number(c.id), res._id);
      idMappings.customers[c.id] = String(res._id);
    }

    // 6. Coupons
    const [sqlCoupons] = await sqlConn.query('SELECT * FROM coupons ORDER BY id ASC');
    const [sqlCouponProds] = await sqlConn.query('SELECT coupon_id, product_id FROM coupon_products');
    const cpMap = new Map();
    for (const cp of sqlCouponProds) {
      const k = Number(cp.coupon_id);
      if (!cpMap.has(k)) cpMap.set(k, []);
      const pid = prodMap.get(Number(cp.product_id));
      if (pid) cpMap.get(k).push(pid);
    }
    for (const cp of sqlCoupons) {
      const res = await db.collection('coupons').findOneAndUpdate(
        { code: String(cp.code).toUpperCase() },
        {
          $setOnInsert: { code: String(cp.code).toUpperCase(), createdAt: cp.created_at || new Date() },
          $set: {
            name: cp.name,
            description: cp.description || '',
            discountType: cp.discount_type,
            discountValue: roundCurrency(cp.discount_value),
            applicableScope: cp.applicable_scope || 'ALL',
            applicableProductIds: cpMap.get(Number(cp.id)) || [],
            allowWithProductOffers: Boolean(cp.allow_with_product_offers),
            minCartValue: roundCurrency(cp.min_cart_value || 0),
            maxDiscountAmount: roundCurrency(cp.max_discount_amount || 0),
            startDate: cp.start_date,
            expiryDate: cp.expiry_date,
            maxUsageLimit: Number(cp.max_usage_limit || 0),
            perCustomerLimit: Number(cp.per_customer_limit || 0),
            usedCount: Number(cp.used_count || 0),
            totalDiscountGiven: roundCurrency(cp.total_discount_given || 0),
            status: cp.status || 'ACTIVE',
            createdBy: cp.created_by_user_id ? userMap.get(Number(cp.created_by_user_id)) || null : null,
            legacyMysqlId: Number(cp.id),
            updatedAt: cp.updated_at || new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      couponMap.set(Number(cp.id), res._id);
      idMappings.coupons[cp.id] = String(res._id);
    }

    // 7. Orders & Embedded Order Items
    const [sqlOrders] = await sqlConn.query('SELECT * FROM orders ORDER BY id ASC');
    const [sqlItems] = await sqlConn.query('SELECT * FROM order_items ORDER BY id ASC');
    const itemsByOrder = new Map();
    for (const it of sqlItems) {
      const oid = Number(it.order_id);
      if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
      itemsByOrder.get(oid).push({
        product: it.product_id ? prodMap.get(Number(it.product_id)) || null : null,
        productId: it.product_code,
        productName: it.product_name,
        categoryName: it.category_name || '',
        originalUnitPrice: it.original_unit_price !== null ? roundCurrency(it.original_unit_price) : null,
        unitPrice: roundCurrency(it.unit_price),
        hasOffer: Boolean(it.has_offer),
        offerLabel: it.offer_label || '',
        offerSavingsPerUnit: roundCurrency(it.offer_savings_per_unit || 0),
        offerSavingsTotal: roundCurrency(it.offer_savings_total || 0),
        couponDiscountShare: roundCurrency(it.coupon_discount_share || 0),
        quantity: Number(it.quantity),
        lineTotal: roundCurrency(it.line_total),
        finalLineTotal: roundCurrency(it.final_line_total ?? it.line_total),
      });
    }

    for (const o of sqlOrders) {
      const mappedCust = o.customer_id ? custMap.get(Number(o.customer_id)) || null : null;
      const mappedCoupon = o.applied_coupon_id ? couponMap.get(Number(o.applied_coupon_id)) || null : null;
      const orderItems = itemsByOrder.get(Number(o.id)) || [];

      const docSet = {
        orderType: o.order_type === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINING',
        tableNumber: o.table_number ?? null,
        customer: mappedCust,
        customerName: o.customer_name || '',
        customerMobile: o.customer_mobile || '',
        items: orderItems,
        originalSubtotalAmount: roundCurrency(o.original_subtotal_amount),
        productOfferDiscountAmount: roundCurrency(o.product_offer_discount_amount),
        eligibleSubtotalAmount: roundCurrency(o.eligible_subtotal_amount),
        subtotalAmount: roundCurrency(o.subtotal_amount),
        couponDiscountAmount: roundCurrency(o.coupon_discount_amount),
        totalSavingsAmount: roundCurrency(o.total_savings_amount),
        appliedCoupon: mappedCoupon || o.applied_coupon_code
          ? {
              couponId: mappedCoupon,
              code: o.applied_coupon_code || '',
              name: o.applied_coupon_name || '',
              discountType: o.applied_coupon_discount_type || '',
              discountValue: roundCurrency(o.applied_coupon_discount_value || 0),
              applicableScope: o.applied_coupon_scope || '',
              eligibleSubtotal: roundCurrency(o.eligible_subtotal_amount || 0),
              discountAmount: roundCurrency(o.coupon_discount_amount || 0),
            }
          : undefined,
        couponUsageReleased: Boolean(o.coupon_usage_released),
        taxAmount: roundCurrency(o.tax_amount),
        totalAmount: roundCurrency(o.total_amount),
        paymentMethod: o.payment_method,
        paymentStatus: o.payment_status,
        orderStatus: o.order_status,
        customerNote: o.customer_note || '',
        paidAt: o.paid_at || null,
        acceptedAt: o.accepted_at || null,
        preparingAt: o.preparing_at || null,
        readyAt: o.ready_at || null,
        completedAt: o.completed_at || null,
        rejectedAt: o.rejected_at || null,
        rejectedReason: o.rejected_reason || '',
        cancellationTokenHash: o.cancellation_token_hash || '',
        cancelledAt: o.cancelled_at || null,
        cancelledBy: o.cancelled_by || '',
        legacyMysqlId: Number(o.id),
        updatedAt: o.updated_at || new Date(),
      };

      const res = await db.collection('orders').findOneAndUpdate(
        { orderCode: o.order_code },
        {
          $setOnInsert: { orderCode: o.order_code, createdAt: o.created_at || new Date() },
          $set: docSet,
        },
        { upsert: true, returnDocument: 'after' }
      );
      idMappings.orders[o.id] = String(res._id);
    }

    // 8. Availability History & Audit Logs (idempotent via legacyMysqlId)
    const [sqlHist] = await sqlConn.query('SELECT * FROM availability_history ORDER BY id ASC');
    for (const h of sqlHist) {
      const prodObjId = prodMap.get(Number(h.product_id));
      if (!prodObjId) continue;
      await db.collection('availability_histories').updateOne(
        { legacyMysqlId: Number(h.id) },
        {
          $setOnInsert: { legacyMysqlId: Number(h.id) },
          $set: {
            product: prodObjId,
            previousAvailability: h.previous_availability,
            nextAvailability: h.next_availability,
            changedBy: h.changed_by || 'SYSTEM',
            changedAt: h.changed_at || new Date(),
          },
        },
        { upsert: true }
      );
    }

    const [sqlAudits] = await sqlConn.query('SELECT * FROM audit_logs ORDER BY id ASC');
    for (const a of sqlAudits) {
      await db.collection('audit_logs').updateOne(
        { legacyMysqlId: Number(a.id) },
        {
          $setOnInsert: { legacyMysqlId: Number(a.id) },
          $set: {
            actorUserId: a.actor_user_id ? userMap.get(Number(a.actor_user_id)) || null : null,
            actorAdminId: a.actor_admin_id || 'SYSTEM',
            actorRole: a.actor_role || 'SYSTEM',
            action: a.action,
            entityType: a.entity_type,
            entityId: a.entity_id || '',
            summary: a.summary || '',
            metadata: a.metadata_json || null,
            createdAt: a.created_at || new Date(),
          },
        },
        { upsert: true }
      );
    }

    // 9. Validation & Financial Reconciliation Report
    const [sqlTotals] = await sqlConn.query(
      'SELECT COALESCE(SUM(total_amount), 0) AS ordersTotal, COALESCE(SUM(coupon_discount_amount), 0) AS couponsDiscount FROM orders'
    );
    const [sqlCustTotals] = await sqlConn.query(
      'SELECT COALESCE(SUM(total_amount_spent), 0) AS custSpent FROM customers'
    );

    const mongoOrderAgg = await db.collection('orders').aggregate([
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          ordersTotal: { $sum: '$totalAmount' },
          couponsDiscount: { $sum: '$couponDiscountAmount' },
        },
      },
    ]).toArray();
    const mongoCustAgg = await db.collection('customers').aggregate([
      { $group: { _id: null, count: { $sum: 1 }, custSpent: { $sum: '$totalAmountSpent' } } },
    ]).toArray();

    const report = {
      migratedAt: new Date().toISOString(),
      counts: {
        users: { mysql: sqlUsers.length, mongodb: await db.collection('users').countDocuments() },
        categories: { mysql: sqlCats.length, mongodb: await db.collection('categories').countDocuments() },
        products: { mysql: sqlProds.length, mongodb: await db.collection('products').countDocuments() },
        tables: { mysql: sqlTables.length, mongodb: await db.collection('tables').countDocuments() },
        customers: { mysql: sqlCusts.length, mongodb: mongoCustAgg[0]?.count || 0 },
        coupons: { mysql: sqlCoupons.length, mongodb: await db.collection('coupons').countDocuments() },
        orders: { mysql: sqlOrders.length, mongodb: mongoOrderAgg[0]?.count || 0 },
      },
      financialReconciliation: {
        ordersTotal: {
          mysql: roundCurrency(sqlTotals[0]?.ordersTotal || 0),
          mongodb: roundCurrency(mongoOrderAgg[0]?.ordersTotal || 0),
        },
        couponsDiscountTotal: {
          mysql: roundCurrency(sqlTotals[0]?.couponsDiscount || 0),
          mongodb: roundCurrency(mongoOrderAgg[0]?.couponsDiscount || 0),
        },
        customersSpentTotal: {
          mysql: roundCurrency(sqlCustTotals[0]?.custSpent || 0),
          mongodb: roundCurrency(mongoCustAgg[0]?.custSpent || 0),
        },
      },
      idMappings,
    };

    const reportPath = path.join(
      __dirname,
      `migration-report-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`
    );
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');
    console.log('[Migration] Reconciliation Summary:', JSON.stringify({ counts: report.counts, financialReconciliation: report.financialReconciliation }, null, 2));
    console.log(`[Migration] Full report saved to: ${reportPath}`);
  } finally {
    await sqlConn.end().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error('[Migration] Failed:', err.message);
  process.exit(1);
});
