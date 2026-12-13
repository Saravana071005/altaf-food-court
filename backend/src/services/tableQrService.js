import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ORDER_STATUS } from '../constants/orderStatus.js';
import { PAYMENT_STATUS } from '../constants/payment.js';
import { TABLE_ENGAGEMENT_STATUS, TABLE_OCCUPANCY } from '../constants/tables.js';
import { env } from '../config/env.js';
import { withMongoTransaction } from '../config/db.js';
import { AuditLog } from '../models/AuditLog.js';
import { Order } from '../models/Order.js';
import { Setting } from '../models/Setting.js';
import { Table } from '../models/Table.js';
import { TableAssignment } from '../models/TableAssignment.js';
import { CustomerQrToken } from '../models/CustomerQrToken.js';
import { TableQrToken } from '../models/TableQrToken.js';
import { User } from '../models/User.js';
import { recordAuditLog } from './auditService.js';

const AES_ALGO = 'aes-256-gcm';

function deriveQrEncryptionKey(kind = 'WAITER') {
  const namespace = kind === 'CUSTOMER' ? 'altaf-customer-qr' : 'altaf-waiter-qr';
  return crypto
    .createHash('sha256')
    .update(`${namespace}::${String(env.jwtSecret || 'fallback-dev-secret')}`)
    .digest();
}

export function hashQrToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '').trim()).digest('hex');
}

export function generateOpaqueQrToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function generatePublicRefCode() {
  return String(crypto.randomInt(100000, 999999));
}

export function encryptQrToken(rawToken, kind = 'WAITER') {
  const key = deriveQrEncryptionKey(kind);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(AES_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(rawToken), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptQrToken(payload, kind = 'WAITER') {
  const parts = String(payload || '').split('.');
  if (parts.length !== 3) return '';
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveQrEncryptionKey(kind);
    const decipher = crypto.createDecipheriv(AES_ALGO, key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

/**
 * Extracts opaque token either from raw token input or scanned QR URL.
 * Waiter mode reads ?t= / ?token= / /qr/... / /scan/... and never treats ?ct= as a waiter token.
 */
export function extractTokenFromScannedInput(rawInput, { allowCustomerParam = false } = {}) {
  const raw = String(rawInput || '').trim();
  if (!raw) return '';

  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    try {
      const parsed = raw.startsWith('/')
        ? new URL(raw, 'https://portal.local')
        : new URL(raw);
      if (allowCustomerParam) {
        const cToken = parsed.searchParams.get('ct');
        return cToken && cToken.trim() ? cToken.trim() : '';
      }
      if (parsed.searchParams.has('ct') && !parsed.searchParams.get('t') && !parsed.searchParams.get('token')) {
        return '';
      }
      const qToken = parsed.searchParams.get('t') || parsed.searchParams.get('token');
      if (qToken && qToken.trim()) {
        return qToken.trim();
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      const qrIdx = segments.findIndex((s) => s === 'qr' || s === 'scan');
      if (qrIdx >= 0 && segments[qrIdx + 1]) {
        return segments[qrIdx + 1].trim();
      }
    } catch {
      // fall through
    }
  }

  return raw;
}

export async function resolveWaiterBaseUrl(explicitBaseUrl = '') {
  const cleanExplicit = String(explicitBaseUrl || '').trim().replace(/\/+$/, '');
  if (cleanExplicit) return cleanExplicit;

  const envUrl = String(process.env.CLIENT_WAITER_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;

  const setting = await Setting.findOne({ key: 'restaurant' }).select('waiterAppUrl').lean();
  const dbUrl = String(setting?.waiterAppUrl || '').trim().replace(/\/+$/, '');
  if (dbUrl) return dbUrl;

  return 'http://localhost:5176';
}

export async function resolveOrderingBaseUrl(explicitBaseUrl = '') {
  const cleanExplicit = String(explicitBaseUrl || '').trim().replace(/\/+$/, '');
  if (cleanExplicit) return cleanExplicit;

  const envUrl = String(process.env.CLIENT_ORDERING_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;

  const setting = await Setting.findOne({ key: 'restaurant' }).select('orderingAppUrl').lean();
  const dbUrl = String(setting?.orderingAppUrl || '').trim().replace(/\/+$/, '');
  if (dbUrl) return dbUrl;

  return 'http://localhost:5173';
}

export function buildWaiterQrScanUrl(baseWaiterUrl, rawToken, publicRefCode = '') {
  const cleanBase = String(baseWaiterUrl || '').trim().replace(/\/+$/, '');
  if (!cleanBase || !rawToken) return '';
  const url = new URL(`${cleanBase}/scan`);
  url.searchParams.set('t', rawToken);
  if (publicRefCode) {
    url.searchParams.set('ref', publicRefCode);
  }
  return url.toString();
}

export function buildCustomerQrScanUrl(baseOrderingUrl, tableNumber, rawToken = '') {
  const cleanBase = String(baseOrderingUrl || '').trim().replace(/\/+$/, '');
  const tblNum = Number(tableNumber);
  if (!cleanBase || !Number.isInteger(tblNum) || tblNum < 1) return '';
  const url = new URL(`${cleanBase}/order`);
  url.searchParams.set('table', String(tblNum));
  if (rawToken) {
    url.searchParams.set('ct', rawToken);
  }
  return url.toString();
}

function getQrMetaByKind(kind = 'WAITER') {
  if (kind === 'CUSTOMER') {
    return {
      kind: 'CUSTOMER',
      Model: CustomerQrToken,
      label: 'Customer Dining QR',
      auditPrefix: 'CUSTOMER_QR',
    };
  }
  return {
    kind: 'WAITER',
    Model: TableQrToken,
    label: 'Waiter QR',
    auditPrefix: 'WAITER_QR',
  };
}

function resolveStatusFromLatestDoc(latestDoc) {
  if (!latestDoc) {
    return { status: 'NOT_GENERATED', isActive: false };
  }
  if (latestDoc.status === 'REVOKED') {
    return { status: 'REVOKED', isActive: false };
  }
  if (latestDoc.status === 'DISABLED' || latestDoc.isActive === false) {
    return { status: 'DISABLED', isActive: false };
  }
  return { status: 'ACTIVE', isActive: true };
}

async function syncTableSummaryFromQrState(
  tableIdOrNum,
  kind,
  { status, version, publicRefCode },
  session = null
) {
  const filter = mongoose.Types.ObjectId.isValid(String(tableIdOrNum))
    ? { _id: tableIdOrNum }
    : { tableNumber: Number(tableIdOrNum) };
  const opts = session ? { session } : {};

  if (kind === 'CUSTOMER') {
    const update = {
      customerQrStatus: status,
      customerQrEnabled: status === 'ACTIVE',
      ...(typeof version === 'number' ? { customerQrVersion: version } : {}),
      ...(publicRefCode !== undefined ? { customerQrPublicRefCode: publicRefCode } : {}),
    };
    await Table.updateOne(filter, { $set: update }, opts);
    return;
  }

  const update = {
    waiterQrStatus: status,
    waiterQrEnabled: status === 'ACTIVE',
    ...(publicRefCode ? { publicRefCode } : {}),
  };
  await Table.updateOne(filter, { $set: update }, opts);
}

async function ensureTableHasQrByKind(tableDoc, kind, createdByAdminId = 'SYSTEM') {
  if (!tableDoc?._id) return null;
  const { Model } = getQrMetaByKind(kind);

  const existingLatest = await Model.findOne({ tableNumber: tableDoc.tableNumber })
    .sort({ version: -1 })
    .select('+encryptedToken')
    .lean();

  if (existingLatest) {
    const resolved = resolveStatusFromLatestDoc(existingLatest);
    await syncTableSummaryFromQrState(tableDoc._id, kind, {
      status: resolved.status,
      version: existingLatest.version,
      publicRefCode: existingLatest.publicRefCode,
    });
    return existingLatest;
  }

  const rawToken = generateOpaqueQrToken();
  const tokenHash = hashQrToken(rawToken);
  const encryptedToken = encryptQrToken(rawToken, kind);
  const publicRefCode =
    kind === 'WAITER' && tableDoc.publicRefCode
      ? tableDoc.publicRefCode
      : generatePublicRefCode();

  try {
    const created = await Model.create({
      table: tableDoc._id,
      tableNumber: tableDoc.tableNumber,
      tokenHash,
      encryptedToken,
      publicRefCode,
      version: 1,
      qrType: kind,
      status: 'ACTIVE',
      isActive: true,
      createdByAdminId,
    });

    await syncTableSummaryFromQrState(tableDoc._id, kind, {
      status: 'ACTIVE',
      version: 1,
      publicRefCode,
    });

    return created.toObject();
  } catch (err) {
    if (err?.code === 11000) {
      return Model.findOne({ tableNumber: tableDoc.tableNumber })
        .sort({ version: -1 })
        .select('+encryptedToken')
        .lean();
    }
    throw err;
  }
}

export async function ensureTableHasWaiterQr(tableDoc, createdByAdminId = 'SYSTEM') {
  return ensureTableHasQrByKind(tableDoc, 'WAITER', createdByAdminId);
}

export async function ensureTableHasCustomerQr(tableDoc, createdByAdminId = 'SYSTEM') {
  return ensureTableHasQrByKind(tableDoc, 'CUSTOMER', createdByAdminId);
}

/**
 * Safely normalizes missing status/isActive metadata across existing Waiter & Customer QR collections
 * without modifying active/revoked token values or deleting existing records.
 */
export async function migrateTableQrRecordsSafe() {
  await Promise.all([
    TableQrToken.updateMany(
      { qrType: { $exists: false } },
      { $set: { qrType: 'WAITER' } }
    ),
    TableQrToken.updateMany(
      { status: 'ACTIVE', isActive: { $ne: true } },
      { $set: { isActive: true } }
    ),
    TableQrToken.updateMany(
      { status: 'REVOKED', isActive: { $ne: false } },
      { $set: { isActive: false } }
    ),
    TableQrToken.updateMany(
      { status: 'DISABLED', isActive: { $ne: false } },
      { $set: { isActive: false } }
    ),
    CustomerQrToken.updateMany(
      { status: 'ACTIVE', isActive: { $ne: true } },
      { $set: { isActive: true } }
    ),
    CustomerQrToken.updateMany(
      { status: { $in: ['DISABLED', 'REVOKED'] }, isActive: { $ne: false } },
      { $set: { isActive: false } }
    ),
  ]);

  const tables = await Table.find().sort({ tableNumber: 1 }).lean();
  for (const tbl of tables) {
    await ensureTableHasCustomerQr(tbl, 'SAFE_MIGRATION');
    const latestWaiter = await TableQrToken.findOne({ tableNumber: tbl.tableNumber })
      .sort({ version: -1 })
      .lean();
    const waiterSummary = resolveStatusFromLatestDoc(latestWaiter);
    await syncTableSummaryFromQrState(tbl._id, 'WAITER', {
      status: waiterSummary.status,
      publicRefCode: latestWaiter?.publicRefCode || tbl.publicRefCode || '',
    });
  }
}

async function generateOrRotateQrByKind({ tableNumber, kind, actor = null }) {
  const tblNum = Number(tableNumber);
  const { Model, label, auditPrefix } = getQrMetaByKind(kind);

  return withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const tableDoc = await Table.findOne({ tableNumber: tblNum }).session(session);
    if (!tableDoc) {
      throw Object.assign(new Error(`Table 0${tblNum} not found.`), { statusCode: 404 });
    }

    const adminId = actor?.adminId || 'ADMIN';
    const now = new Date();

    await Model.updateMany(
      { tableNumber: tblNum, status: { $in: ['ACTIVE', 'DISABLED'] } },
      {
        $set: {
          status: 'REVOKED',
          isActive: false,
          revokedAt: now,
          revokedByAdminId: adminId,
        },
      },
      opts
    );

    const lastDoc = await Model.findOne({ tableNumber: tblNum })
      .sort({ version: -1 })
      .select('version')
      .session(session)
      .lean();
    const nextVersion = Number(lastDoc?.version || 0) + 1;

    const rawToken = generateOpaqueQrToken();
    const tokenHash = hashQrToken(rawToken);
    const encryptedToken = encryptQrToken(rawToken, kind);
    const publicRefCode = generatePublicRefCode();

    const [created] = await Model.create(
      [
        {
          table: tableDoc._id,
          tableNumber: tblNum,
          tokenHash,
          encryptedToken,
          publicRefCode,
          version: nextVersion,
          qrType: kind,
          status: 'ACTIVE',
          isActive: true,
          createdByAdminId: adminId,
        },
      ],
      opts
    );

    await syncTableSummaryFromQrState(
      tableDoc._id,
      kind,
      {
        status: 'ACTIVE',
        version: nextVersion,
        publicRefCode,
      },
      session
    );

    await recordAuditLog(
      {
        actor,
        action: `${auditPrefix}_GENERATED`,
        entityType: 'TABLE',
        entityId: String(tableDoc._id),
        summary: `Generated ${label} v${nextVersion} (Ref ${publicRefCode}) for Table 0${tblNum}`,
        metadata: { tableNumber: tblNum, qrType: kind, version: nextVersion, publicRefCode },
      },
      session
    );

    return {
      tokenDoc: created.toObject(),
      rawToken,
      publicRefCode,
    };
  });
}

async function setQrActivationByKind({ tableNumber, kind, enabled, actor = null }) {
  const tblNum = Number(tableNumber);
  const { Model, label, auditPrefix } = getQrMetaByKind(kind);

  return withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const tableDoc = await Table.findOne({ tableNumber: tblNum }).session(session);
    if (!tableDoc) {
      throw Object.assign(new Error(`Table 0${tblNum} not found.`), { statusCode: 404 });
    }

    const latestDoc = await Model.findOne({ tableNumber: tblNum })
      .sort({ version: -1 })
      .select('+encryptedToken')
      .session(session);

    if (!latestDoc || latestDoc.status === 'REVOKED') {
      throw Object.assign(
        new Error(
          `${label} for Table 0${tblNum} is ${!latestDoc ? 'not generated' : 'revoked'}. Click Generate / Regenerate QR to create an active QR code.`
        ),
        { statusCode: 409 }
      );
    }

    const nextEnabled = Boolean(enabled);
    const nextStatus = nextEnabled ? 'ACTIVE' : 'DISABLED';
    const adminId = actor?.adminId || 'ADMIN';
    const now = new Date();

    if (nextEnabled) {
      // Ensure partial unique constraint consistency if any stale active record existed
      await Model.updateMany(
        { tableNumber: tblNum, status: 'ACTIVE', _id: { $ne: latestDoc._id } },
        { $set: { status: 'REVOKED', isActive: false, revokedAt: now, revokedByAdminId: adminId } },
        opts
      );
    }

    latestDoc.status = nextStatus;
    latestDoc.isActive = nextEnabled;
    latestDoc.disabledAt = nextEnabled ? null : now;
    latestDoc.disabledByAdminId = nextEnabled ? '' : adminId;
    await latestDoc.save(opts);

    await syncTableSummaryFromQrState(
      tableDoc._id,
      kind,
      {
        status: nextStatus,
        version: latestDoc.version,
        publicRefCode: latestDoc.publicRefCode,
      },
      session
    );

    await recordAuditLog(
      {
        actor,
        action: `${auditPrefix}_${nextEnabled ? 'ENABLED' : 'DISABLED'}`,
        entityType: 'TABLE',
        entityId: String(tableDoc._id),
        summary: `${nextEnabled ? 'Enabled' : 'Disabled'} ${label} v${latestDoc.version} for Table 0${tblNum}`,
        metadata: { tableNumber: tblNum, qrType: kind, version: latestDoc.version, isActive: nextEnabled },
      },
      session
    );

    return {
      tableNumber: tblNum,
      status: nextStatus,
      isActive: nextEnabled,
      version: latestDoc.version,
      publicRefCode: latestDoc.publicRefCode,
    };
  });
}

async function revokeQrByKind({ tableNumber, kind, actor = null }) {
  const tblNum = Number(tableNumber);
  const { Model, label, auditPrefix } = getQrMetaByKind(kind);

  return withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const tableDoc = await Table.findOne({ tableNumber: tblNum }).session(session);
    if (!tableDoc) {
      throw Object.assign(new Error(`Table 0${tblNum} not found.`), { statusCode: 404 });
    }

    const now = new Date();
    const adminId = actor?.adminId || 'ADMIN';

    const updateRes = await Model.updateMany(
      { tableNumber: tblNum, status: { $in: ['ACTIVE', 'DISABLED'] } },
      {
        $set: {
          status: 'REVOKED',
          isActive: false,
          revokedAt: now,
          revokedByAdminId: adminId,
        },
      },
      opts
    );

    await syncTableSummaryFromQrState(
      tableDoc._id,
      kind,
      { status: 'REVOKED' },
      session
    );

    await recordAuditLog(
      {
        actor,
        action: `${auditPrefix}_REVOKED`,
        entityType: 'TABLE',
        entityId: String(tableDoc._id),
        summary: `Revoked ${label} for Table 0${tblNum}`,
        metadata: { tableNumber: tblNum, qrType: kind, revokedCount: updateRes.modifiedCount || 0 },
      },
      session
    );

    return {
      tableNumber: tblNum,
      status: 'REVOKED',
      revokedCount: updateRes.modifiedCount || 0,
    };
  });
}

export async function listQrRecordsForTables({ kind = 'WAITER', baseUrl = '' }) {
  const { Model } = getQrMetaByKind(kind);
  const [tables, allTokens] = await Promise.all([
    Table.find().sort({ tableNumber: 1 }).lean(),
    Model.find().select('+encryptedToken').sort({ tableNumber: 1, version: -1 }).lean(),
  ]);

  const latestByTable = new Map();
  for (const doc of allTokens) {
    if (!latestByTable.has(doc.tableNumber)) {
      latestByTable.set(doc.tableNumber, doc);
    }
  }

  return tables.map((tbl) => {
    const latest = latestByTable.get(tbl.tableNumber) || null;
    const resolved = resolveStatusFromLatestDoc(latest);
    const isActive = resolved.status === 'ACTIVE';
    const rawToken =
      isActive && latest?.encryptedToken ? decryptQrToken(latest.encryptedToken, kind) : '';
    const qrValue =
      isActive && rawToken
        ? kind === 'CUSTOMER'
          ? buildCustomerQrScanUrl(baseUrl, tbl.tableNumber, rawToken)
          : buildWaiterQrScanUrl(baseUrl, rawToken, latest.publicRefCode)
        : '';

    return {
      tableNumber: tbl.tableNumber,
      capacity: tbl.capacity,
      qrType: kind,
      status: resolved.status,
      isActive,
      version: latest?.version || 0,
      publicRefCode: latest?.publicRefCode || (kind === 'WAITER' ? tbl.publicRefCode : tbl.customerQrPublicRefCode) || '',
      qrValue,
      ...(kind === 'CUSTOMER' ? { legacyPath: tbl.qrPath || `/order?table=${tbl.tableNumber}` } : {}),
      rawToken: isActive ? rawToken : '',
      lastScannedAt: latest?.lastScannedAt || null,
      disabledAt: latest?.disabledAt || null,
      revokedAt: latest?.revokedAt || null,
      updatedAt: latest?.updatedAt || tbl.updatedAt,
    };
  });
}

export async function generateOrRotateTableWaiterQr({ tableNumber, actor = null }) {
  return generateOrRotateQrByKind({ tableNumber, kind: 'WAITER', actor });
}

export async function setTableWaiterQrActivation({ tableNumber, enabled, actor = null }) {
  return setQrActivationByKind({ tableNumber, kind: 'WAITER', enabled, actor });
}

export async function revokeTableWaiterQr({ tableNumber, actor = null }) {
  return revokeQrByKind({ tableNumber, kind: 'WAITER', actor });
}

export async function generateOrRotateTableCustomerQr({ tableNumber, actor = null }) {
  return generateOrRotateQrByKind({ tableNumber, kind: 'CUSTOMER', actor });
}

export async function setTableCustomerQrActivation({ tableNumber, enabled, actor = null }) {
  return setQrActivationByKind({ tableNumber, kind: 'CUSTOMER', enabled, actor });
}

export async function revokeTableCustomerQr({ tableNumber, actor = null }) {
  return revokeQrByKind({ tableNumber, kind: 'CUSTOMER', actor });
}

/**
 * Validates Customer Dining QR (?table=N and/or ?ct=TOKEN).
 * Strictly isolated from Waiter QR records so waiter/staff data is never exposed publicly.
 */
export async function validateCustomerDiningQr({
  rawQrInput = '',
  tableNumberParam = null,
  recordScan = false,
} = {}) {
  const inputStr = String(rawQrInput || '').trim();
  let parsedTableFromUrl = null;
  let hasWaiterParam = false;

  if (/^https?:\/\//i.test(inputStr) || inputStr.startsWith('/')) {
    try {
      const parsed = inputStr.startsWith('/')
        ? new URL(inputStr, 'https://ordering.local')
        : new URL(inputStr);
      hasWaiterParam = Boolean(parsed.searchParams.get('t') || parsed.searchParams.get('token'));
      const tParam = parsed.searchParams.get('table');
      if (tParam !== null && tParam !== '') {
        parsedTableFromUrl = Number(tParam);
      }
    } catch {
      // ignore URL parse error
    }
  }

  if (hasWaiterParam) {
    throw Object.assign(
      new Error('This QR code is available for authorized staff only.'),
      { statusCode: 403, qrStatus: 'WAITER_ONLY' }
    );
  }

  const token = extractTokenFromScannedInput(inputStr, { allowCustomerParam: true });
  const requestedTable =
    tableNumberParam !== null && tableNumberParam !== ''
      ? Number(tableNumberParam)
      : parsedTableFromUrl;

  if (token) {
    if (token.length < 16) {
      throw Object.assign(new Error('Invalid dining table QR token format.'), {
        statusCode: 400,
        qrStatus: 'INVALID',
      });
    }

    const tokenHash = hashQrToken(token);
    const qrDoc = await CustomerQrToken.findOne({ tokenHash }).lean();
    if (!qrDoc) {
      throw Object.assign(new Error('Invalid or unrecognized dining table QR code.'), {
        statusCode: 404,
        qrStatus: 'INVALID',
      });
    }

    if (
      requestedTable !== null &&
      Number.isInteger(requestedTable) &&
      requestedTable > 0 &&
      requestedTable !== qrDoc.tableNumber
    ) {
      throw Object.assign(new Error('Dining QR code does not match the requested table.'), {
        statusCode: 400,
        qrStatus: 'INVALID',
      });
    }

    if (qrDoc.status === 'REVOKED') {
      throw Object.assign(
        new Error(
          `This dining QR code for Table 0${qrDoc.tableNumber} has been revoked or replaced. Please scan the updated table QR.`
        ),
        { statusCode: 403, qrStatus: 'REVOKED' }
      );
    }

    if (qrDoc.status === 'DISABLED' || qrDoc.isActive === false) {
      throw Object.assign(
        new Error(
          `Self-ordering QR for Table 0${qrDoc.tableNumber} is temporarily disabled by Admin.`
        ),
        { statusCode: 403, qrStatus: 'DISABLED' }
      );
    }

    if (recordScan) {
      CustomerQrToken.updateOne(
        { _id: qrDoc._id },
        { $set: { lastScannedAt: new Date() } }
      ).catch(() => {});
    }

    return {
      valid: true,
      tableNumber: qrDoc.tableNumber,
      status: 'ACTIVE',
      isActive: true,
      version: qrDoc.version,
      mode: 'TOKEN',
    };
  }

  if (!Number.isInteger(requestedTable) || requestedTable < 1 || requestedTable > 6) {
    throw Object.assign(new Error('Valid dining table number (1 to 6) or table QR is required.'), {
      statusCode: 400,
      qrStatus: 'INVALID',
    });
  }

  const tblDoc = await Table.findOne({ tableNumber: requestedTable })
    .select('tableNumber customerQrStatus customerQrEnabled customerQrVersion')
    .lean();

  if (!tblDoc) {
    throw Object.assign(new Error(`Table 0${requestedTable} was not found.`), {
      statusCode: 404,
      qrStatus: 'INVALID',
    });
  }

  const latestCustomerToken = await CustomerQrToken.findOne({ tableNumber: requestedTable })
    .sort({ version: -1 })
    .select('status isActive version')
    .lean();

  const resolved = latestCustomerToken
    ? resolveStatusFromLatestDoc(latestCustomerToken)
    : {
        status: tblDoc.customerQrStatus || (tblDoc.customerQrEnabled === false ? 'DISABLED' : 'ACTIVE'),
        isActive: tblDoc.customerQrEnabled !== false,
      };

  if (resolved.status === 'NOT_GENERATED') {
    throw Object.assign(
      new Error(`Customer Dining QR for Table 0${requestedTable} has not been generated yet.`),
      { statusCode: 403, qrStatus: 'NOT_GENERATED' }
    );
  }
  if (resolved.status === 'REVOKED') {
    throw Object.assign(
      new Error(`Customer Dining QR for Table 0${requestedTable} has been revoked by Admin.`),
      { statusCode: 403, qrStatus: 'REVOKED' }
    );
  }
  if (resolved.status === 'DISABLED' || !resolved.isActive) {
    throw Object.assign(
      new Error(`Self-ordering QR for Table 0${requestedTable} is temporarily disabled by Admin.`),
      { statusCode: 403, qrStatus: 'DISABLED' }
    );
  }

  return {
    valid: true,
    tableNumber: tblDoc.tableNumber,
    status: 'ACTIVE',
    isActive: true,
    version: latestCustomerToken?.version || tblDoc.customerQrVersion || 1,
    mode: 'LEGACY_PATH',
  };
}

/**
 * Public unauthenticated lookup for customer phone camera scans.
 * Strictly returns only a harmless staff-only notice and opaque public reference, never table numbers,
 * internal IDs, waiter names, orders, or product details.
 */
export async function lookupPublicQrNotice(rawInput) {
  const token = extractTokenFromScannedInput(rawInput, { allowCustomerParam: false });
  if (!token || token.length < 16) {
    return {
      authorizedStaffOnly: true,
      referenceCode: null,
      message: 'This QR code is available for authorized staff only.',
    };
  }

  const hash = hashQrToken(token);
  const qrDoc = await TableQrToken.findOne({
    tokenHash: hash,
    status: 'ACTIVE',
    isActive: { $ne: false },
  })
    .select('publicRefCode status')
    .lean();

  if (!qrDoc) {
    return {
      authorizedStaffOnly: true,
      referenceCode: null,
      message: 'This QR code is available for authorized staff only.',
    };
  }

  return {
    authorizedStaffOnly: true,
    referenceCode: `Table Reference: ${qrDoc.publicRefCode}`,
    message: 'This QR code is available for authorized staff only.',
  };
}

export function computeTableEngagementStatus(tableDoc, activeOrders = []) {
  if (activeOrders.length > 0) {
    const kitchenActive = activeOrders.some((o) =>
      [ORDER_STATUS.PREPARING, ORDER_STATUS.READY].includes(o.orderStatus)
    );
    if (kitchenActive) {
      return TABLE_ENGAGEMENT_STATUS.PREPARING;
    }

    const orderPending = activeOrders.some((o) =>
      [ORDER_STATUS.NEW, ORDER_STATUS.PENDING, ORDER_STATUS.ACCEPTED].includes(o.orderStatus)
    );
    if (orderPending) {
      return TABLE_ENGAGEMENT_STATUS.ORDER_PENDING;
    }

    const servedUnpaid = activeOrders.some(
      (o) =>
        (o.orderStatus === ORDER_STATUS.SERVED || o.orderStatus === ORDER_STATUS.COMPLETED) &&
        o.paymentStatus === PAYMENT_STATUS.PENDING
    );
    if (servedUnpaid) {
      return TABLE_ENGAGEMENT_STATUS.BILL_PENDING;
    }
  }

  if (tableDoc?.assignedWaiter || tableDoc?.activeAssignmentId) {
    return TABLE_ENGAGEMENT_STATUS.WAITER_ASSIGNED;
  }

  if (tableDoc?.occupancyStatus === TABLE_OCCUPANCY.OCCUPIED) {
    return TABLE_ENGAGEMENT_STATUS.OCCUPIED;
  }

  return TABLE_ENGAGEMENT_STATUS.AVAILABLE;
}

export async function syncTableStateDoc(tableNumber, { actor = null, session = null } = {}) {
  const tblNum = Number(tableNumber);
  if (!Number.isInteger(tblNum) || tblNum < 1) return null;
  const opts = session ? { session } : {};

  const tableDoc = await Table.findOne({ tableNumber: tblNum }).session(session);
  if (!tableDoc) return null;

  const activeOrders = await Order.find({
    tableNumber: tblNum,
    orderStatus: { $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED] },
    $or: [
      { orderStatus: { $nin: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] } },
      { paymentStatus: PAYMENT_STATUS.PENDING },
    ],
  })
    .select('orderStatus paymentStatus totalAmount')
    .session(session)
    .lean();

  const hasActiveOrders = activeOrders.length > 0;
  let releasedAssignment = false;

  if (hasActiveOrders) {
    tableDoc.occupancyStatus = TABLE_OCCUPANCY.HAS_ACTIVE_ORDER;
  } else {
    // Check if an active waiter assignment exists & orders are now fully billed/closed
    const hadAnyCompletedOrder = await Order.exists({
      tableNumber: tblNum,
      orderStatus: { $in: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] },
      paymentStatus: PAYMENT_STATUS.PAID,
    }).session(session);

    const activeAssign = await TableAssignment.findOne({
      tableNumber: tblNum,
      status: 'ACTIVE',
    }).session(session);

    if (activeAssign && hadAnyCompletedOrder) {
      // Only auto-release on bill closing if all table orders post-engagedAt are completed/paid
      const openSinceEngaged = await Order.countDocuments({
        tableNumber: tblNum,
        createdAt: { $gte: activeAssign.engagedAt },
        orderStatus: { $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED] },
        $or: [
          { orderStatus: { $nin: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] } },
          { paymentStatus: PAYMENT_STATUS.PENDING },
        ],
      }).session(session);

      const totalOrdersSinceEngaged = await Order.countDocuments({
        tableNumber: tblNum,
        createdAt: { $gte: activeAssign.engagedAt },
        orderStatus: { $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED] },
      }).session(session);

      if (totalOrdersSinceEngaged > 0 && openSinceEngaged === 0) {
        const now = new Date();
        activeAssign.status = 'RELEASED';
        activeAssign.releasedAt = now;
        activeAssign.releasedReason = 'BILL_CLOSED';
        await activeAssign.save(opts);

        tableDoc.activeAssignmentId = null;
        tableDoc.assignedWaiter = null;
        tableDoc.assignedWaiterId = '';
        tableDoc.assignedWaiterName = '';
        tableDoc.waiterScannedAt = null;
        tableDoc.engagedAt = null;
        tableDoc.lastReleasedAt = now;
        tableDoc.occupancyStatus = TABLE_OCCUPANCY.AVAILABLE;
        releasedAssignment = true;

        await recordAuditLog(
          {
            actor,
            action: 'TABLE_RELEASED',
            entityType: 'TABLE',
            entityId: String(tableDoc._id),
            summary: `Table 0${tblNum} auto-released after bill settlement (Waiter ${activeAssign.waiterId})`,
            metadata: {
              tableNumber: tblNum,
              assignmentId: String(activeAssign._id),
              waiterId: activeAssign.waiterId,
              reason: 'BILL_CLOSED',
            },
          },
          session
        );
      }
    }

    if (!releasedAssignment && tableDoc.occupancyStatus === TABLE_OCCUPANCY.HAS_ACTIVE_ORDER) {
      tableDoc.occupancyStatus = tableDoc.assignedWaiter
        ? TABLE_OCCUPANCY.OCCUPIED
        : TABLE_OCCUPANCY.AVAILABLE;
    }
  }

  tableDoc.engagementStatus = computeTableEngagementStatus(tableDoc, activeOrders);
  await tableDoc.save(opts);
  return { tableDoc: tableDoc.toObject(), releasedAssignment };
}

export async function scanWaiterQrAndAssignTable({
  rawQrInput,
  waiterUser,
  overrideAssignment = false,
}) {
  const rawStr = String(rawQrInput || '').trim();
  const isCustomerUrl =
    (/(^https?:\/\/|^\/)/i.test(rawStr) && /[?&]ct=/.test(rawStr) && !/[?&](t|token)=/.test(rawStr));
  if (isCustomerUrl) {
    throw Object.assign(
      new Error('This is a Customer Dining QR code. Scan the official staff Waiter QR code instead.'),
      { statusCode: 400 }
    );
  }

  const token = extractTokenFromScannedInput(rawStr, { allowCustomerParam: false });
  if (!token || token.length < 16) {
    throw Object.assign(new Error('Invalid QR code format. Scan an official table QR code.'), {
      statusCode: 400,
    });
  }

  const tokenHash = hashQrToken(token);

  return withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const qrDoc = await TableQrToken.findOne({ tokenHash }).session(session);
    if (!qrDoc) {
      throw Object.assign(new Error('Invalid or unrecognized table QR code.'), {
        statusCode: 404,
      });
    }
    if (qrDoc.status === 'REVOKED') {
      throw Object.assign(
        new Error(
          `This QR code for Table 0${qrDoc.tableNumber} has been revoked. Ask Admin to generate a new table QR.`
        ),
        { statusCode: 403 }
      );
    }
    if (qrDoc.status === 'DISABLED' || qrDoc.isActive === false) {
      throw Object.assign(
        new Error(
          `Waiter QR code for Table 0${qrDoc.tableNumber} is currently disabled by Admin.`
        ),
        { statusCode: 403 }
      );
    }

    const tableDoc = await Table.findOne({ tableNumber: qrDoc.tableNumber }).session(session);
    if (!tableDoc) {
      throw Object.assign(new Error('Associated table record not found.'), { statusCode: 404 });
    }

    const now = new Date();
    const isCallerAdmin = waiterUser.role === 'ADMIN';
    const waiterObjectId = new mongoose.Types.ObjectId(waiterUser.id);

    const existingAssign = await TableAssignment.findOne({
      tableNumber: qrDoc.tableNumber,
      status: 'ACTIVE',
    }).session(session);

    let assignmentDoc = existingAssign;
    let reentry = false;

    if (existingAssign) {
      const assignedSameWaiter = String(existingAssign.waiter) === String(waiterUser.id);
      if (assignedSameWaiter) {
        reentry = true;
        existingAssign.lastScannedAt = now;
        await existingAssign.save(opts);
        tableDoc.waiterScannedAt = now;
      } else if (isCallerAdmin && overrideAssignment) {
        existingAssign.status = 'OVERRIDDEN';
        existingAssign.releasedAt = now;
        existingAssign.releasedReason = 'ADMIN_OVERRIDE';
        await existingAssign.save(opts);

        const [createdAssign] = await TableAssignment.create(
          [
            {
              table: tableDoc._id,
              tableNumber: tableDoc.tableNumber,
              waiter: waiterObjectId,
              waiterId: waiterUser.adminId,
              waiterName: waiterUser.name,
              qrTokenId: qrDoc._id,
              assignmentType: 'ADMIN_REASSIGN',
              status: 'ACTIVE',
              scannedAt: now,
              lastScannedAt: now,
              engagedAt: now,
              assignedByAdminId: waiterUser.adminId,
            },
          ],
          opts
        );
        assignmentDoc = createdAssign;
      } else {
        await recordAuditLog(
          {
            actor: waiterUser,
            action: 'TABLE_ASSIGNMENT_CONFLICT',
            entityType: 'TABLE',
            entityId: String(tableDoc._id),
            summary: `Waiter "${waiterUser.adminId}" denied scan for Table 0${tableDoc.tableNumber} (already assigned to ${existingAssign.waiterId})`,
            metadata: {
              tableNumber: tableDoc.tableNumber,
              currentWaiterId: existingAssign.waiterId,
            },
          },
          session
        );
        throw Object.assign(
          new Error(
            `Table 0${tableDoc.tableNumber} is currently assigned to ${existingAssign.waiterName} (${existingAssign.waiterId}). Ask Admin to reassign or wait until the table is released.`
          ),
          { statusCode: 409 }
        );
      }
    } else {
      const [createdAssign] = await TableAssignment.create(
        [
          {
            table: tableDoc._id,
            tableNumber: tableDoc.tableNumber,
            waiter: waiterObjectId,
            waiterId: waiterUser.adminId,
            waiterName: waiterUser.name,
            qrTokenId: qrDoc._id,
            assignmentType: 'QR_SCAN',
            status: 'ACTIVE',
            scannedAt: now,
            lastScannedAt: now,
            engagedAt: now,
          },
        ],
        opts
      );
      assignmentDoc = createdAssign;
    }

    qrDoc.lastScannedAt = now;
    qrDoc.lastScannedByWaiter = waiterObjectId;
    await qrDoc.save(opts);

    tableDoc.activeAssignmentId = assignmentDoc._id;
    tableDoc.assignedWaiter = waiterObjectId;
    tableDoc.assignedWaiterId = waiterUser.adminId;
    tableDoc.assignedWaiterName = waiterUser.name;
    tableDoc.waiterScannedAt = assignmentDoc.scannedAt;
    tableDoc.engagedAt = assignmentDoc.engagedAt;

    const activeOrders = await Order.find({
      tableNumber: tableDoc.tableNumber,
      orderStatus: { $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED] },
      $or: [
        { orderStatus: { $nin: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] } },
        { paymentStatus: PAYMENT_STATUS.PENDING },
      ],
    })
      .select('orderStatus paymentStatus')
      .session(session)
      .lean();

    if (activeOrders.length > 0) {
      tableDoc.occupancyStatus = TABLE_OCCUPANCY.HAS_ACTIVE_ORDER;
    } else if (tableDoc.occupancyStatus === TABLE_OCCUPANCY.AVAILABLE) {
      tableDoc.occupancyStatus = TABLE_OCCUPANCY.OCCUPIED;
    }

    tableDoc.engagementStatus = computeTableEngagementStatus(tableDoc, activeOrders);
    await tableDoc.save(opts);

    await recordAuditLog(
      {
        actor: waiterUser,
        action: reentry ? 'WAITER_QR_SCANNED' : 'TABLE_ASSIGNED',
        entityType: 'TABLE',
        entityId: String(tableDoc._id),
        summary: reentry
          ? `Waiter "${waiterUser.adminId}" re-scanned Table 0${tableDoc.tableNumber}`
          : `Waiter "${waiterUser.adminId}" scanned QR and was assigned to Table 0${tableDoc.tableNumber}`,
        metadata: {
          tableNumber: tableDoc.tableNumber,
          assignmentId: String(assignmentDoc._id),
          qrVersion: qrDoc.version,
        },
      },
      session
    );

    return {
      reentry,
      tableNumber: tableDoc.tableNumber,
      assignment: assignmentDoc.toObject(),
      table: tableDoc.toObject(),
    };
  });
}

export async function adminReassignOrReleaseTable({
  tableNumber,
  targetWaiterId,
  action = 'ASSIGN',
  adminUser,
  notes = '',
}) {
  const tblNum = Number(tableNumber);

  return withMongoTransaction(async (session) => {
    const opts = session ? { session } : {};
    const tableDoc = await Table.findOne({ tableNumber: tblNum }).session(session);
    if (!tableDoc) {
      throw Object.assign(new Error(`Table 0${tblNum} not found.`), { statusCode: 404 });
    }

    const now = new Date();
    const existingAssign = await TableAssignment.findOne({
      tableNumber: tblNum,
      status: 'ACTIVE',
    }).session(session);

    if (action === 'RELEASE' || !targetWaiterId) {
      if (existingAssign) {
        existingAssign.status = 'RELEASED';
        existingAssign.releasedAt = now;
        existingAssign.releasedReason = 'ADMIN_RELEASE';
        if (notes) existingAssign.notes = String(notes).trim().slice(0, 200);
        await existingAssign.save(opts);
      }

      tableDoc.activeAssignmentId = null;
      tableDoc.assignedWaiter = null;
      tableDoc.assignedWaiterId = '';
      tableDoc.assignedWaiterName = '';
      tableDoc.waiterScannedAt = null;
      tableDoc.engagedAt = null;
      tableDoc.lastReleasedAt = now;

      const activeOrders = await Order.find({
        tableNumber: tblNum,
        orderStatus: { $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED] },
        $or: [
          { orderStatus: { $nin: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] } },
          { paymentStatus: PAYMENT_STATUS.PENDING },
        ],
      })
        .select('orderStatus paymentStatus')
        .session(session)
        .lean();

      tableDoc.occupancyStatus =
        activeOrders.length > 0 ? TABLE_OCCUPANCY.HAS_ACTIVE_ORDER : TABLE_OCCUPANCY.AVAILABLE;
      tableDoc.engagementStatus = computeTableEngagementStatus(tableDoc, activeOrders);
      await tableDoc.save(opts);

      await recordAuditLog(
        {
          actor: adminUser,
          action: 'TABLE_RELEASED',
          entityType: 'TABLE',
          entityId: String(tableDoc._id),
          summary: `Admin "${adminUser.adminId}" released waiter assignment on Table 0${tblNum}`,
          metadata: { tableNumber: tblNum, reason: 'ADMIN_RELEASE' },
        },
        session
      );

      return { table: tableDoc.toObject(), released: true, previousWaiterId: existingAssign?.waiter || null };
    }

    if (!mongoose.Types.ObjectId.isValid(String(targetWaiterId))) {
      throw Object.assign(new Error('Valid waiter user ID is required.'), { statusCode: 400 });
    }

    const targetWaiter = await User.findOne({
      _id: targetWaiterId,
      role: 'WAITER',
    })
      .select('_id adminId name isActive')
      .session(session)
      .lean();

    if (!targetWaiter) {
      throw Object.assign(new Error('Target waiter account not found.'), { statusCode: 404 });
    }
    if (targetWaiter.isActive === false) {
      throw Object.assign(new Error(`Waiter account "${targetWaiter.adminId}" is deactivated.`), {
        statusCode: 409,
      });
    }

    if (existingAssign) {
      existingAssign.status = 'OVERRIDDEN';
      existingAssign.releasedAt = now;
      existingAssign.releasedReason = 'ADMIN_OVERRIDE';
      await existingAssign.save(opts);
    }

    const [createdAssign] = await TableAssignment.create(
      [
        {
          table: tableDoc._id,
          tableNumber: tblNum,
          waiter: targetWaiter._id,
          waiterId: targetWaiter.adminId,
          waiterName: targetWaiter.name,
          assignmentType: 'ADMIN_REASSIGN',
          status: 'ACTIVE',
          scannedAt: now,
          lastScannedAt: now,
          engagedAt: now,
          assignedByAdminId: adminUser.adminId,
          notes: String(notes || '').trim().slice(0, 200),
        },
      ],
      opts
    );

    const activeOrders = await Order.find({
      tableNumber: tblNum,
      orderStatus: { $nin: [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED] },
      $or: [
        { orderStatus: { $nin: [ORDER_STATUS.SERVED, ORDER_STATUS.COMPLETED] } },
        { paymentStatus: PAYMENT_STATUS.PENDING },
      ],
    })
      .select('orderStatus paymentStatus')
      .session(session)
      .lean();

    tableDoc.activeAssignmentId = createdAssign._id;
    tableDoc.assignedWaiter = targetWaiter._id;
    tableDoc.assignedWaiterId = targetWaiter.adminId;
    tableDoc.assignedWaiterName = targetWaiter.name;
    tableDoc.waiterScannedAt = now;
    tableDoc.engagedAt = now;
    tableDoc.occupancyStatus =
      activeOrders.length > 0 ? TABLE_OCCUPANCY.HAS_ACTIVE_ORDER : TABLE_OCCUPANCY.OCCUPIED;
    tableDoc.engagementStatus = computeTableEngagementStatus(tableDoc, activeOrders);
    await tableDoc.save(opts);

    await recordAuditLog(
      {
        actor: adminUser,
        action: 'TABLE_REASSIGNED',
        entityType: 'TABLE',
        entityId: String(tableDoc._id),
        summary: `Admin "${adminUser.adminId}" assigned Table 0${tblNum} to Waiter "${targetWaiter.adminId}"`,
        metadata: {
          tableNumber: tblNum,
          waiterId: targetWaiter.adminId,
          previousWaiterId: existingAssign?.waiterId || '',
        },
      },
      session
    );

    return {
      table: tableDoc.toObject(),
      assignment: createdAssign.toObject(),
      previousWaiterId: existingAssign?.waiter || null,
    };
  });
}

export async function buildMonitoringPayload({ includeWaiters = false, waiterUserId = null } = {}) {
  const tableFilter = waiterUserId
    ? { assignedWaiter: new mongoose.Types.ObjectId(waiterUserId) }
    : {};

  const [tables, orders, waiterQrDocs, customerQrDocs, auditLogs, waiters] = await Promise.all([
    Table.find(tableFilter).sort({ tableNumber: 1 }).lean(),
    Order.find({ tableNumber: { $ne: null } })
      .sort({ createdAt: -1, _id: -1 })
      .limit(200)
      .lean(),
    TableQrToken.find().sort({ tableNumber: 1, version: -1 }).lean(),
    CustomerQrToken.find().sort({ tableNumber: 1, version: -1 }).lean(),
    includeWaiters
      ? AuditLog.find({
          action: {
            $in: [
              'WAITER_QR_SCANNED',
              'WAITER_QR_GENERATED',
              'WAITER_QR_ENABLED',
              'WAITER_QR_DISABLED',
              'WAITER_QR_REVOKED',
              'CUSTOMER_QR_GENERATED',
              'CUSTOMER_QR_ENABLED',
              'CUSTOMER_QR_DISABLED',
              'CUSTOMER_QR_REVOKED',
              'TABLE_ASSIGNED',
              'TABLE_REASSIGNED',
              'TABLE_RELEASED',
              'TABLE_ASSIGNMENT_CONFLICT',
              'ORDER_SERVED',
            ],
          },
        })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean()
      : Promise.resolve([]),
    includeWaiters
      ? User.find({ role: 'WAITER' })
          .select('_id adminId name isActive createdAt updatedAt')
          .sort({ adminId: 1 })
          .lean()
      : Promise.resolve([]),
  ]);

  const qrByTable = new Map();
  for (const doc of waiterQrDocs) {
    if (!qrByTable.has(doc.tableNumber)) qrByTable.set(doc.tableNumber, doc);
  }
  const customerQrByTable = new Map();
  for (const doc of customerQrDocs) {
    if (!customerQrByTable.has(doc.tableNumber)) customerQrByTable.set(doc.tableNumber, doc);
  }

  const monitoredTables = tables.map((tbl) => {
    const tblOrders = orders.filter((o) => Number(o.tableNumber) === Number(tbl.tableNumber));
    const activeOrders = tblOrders.filter(
      (o) =>
        o.orderStatus !== ORDER_STATUS.CANCELLED &&
        o.orderStatus !== ORDER_STATUS.REJECTED &&
        (o.orderStatus !== ORDER_STATUS.SERVED || o.paymentStatus === PAYMENT_STATUS.PENDING)
    );

    const productAggregation = new Map();
    const kitchenBreakdown = { pending: 0, accepted: 0, preparing: 0, ready: 0, served: 0 };

    for (const ord of activeOrders) {
      if (ord.orderStatus === ORDER_STATUS.NEW || ord.orderStatus === ORDER_STATUS.PENDING) {
        kitchenBreakdown.pending += 1;
      } else if (ord.orderStatus === ORDER_STATUS.ACCEPTED) {
        kitchenBreakdown.accepted += 1;
      } else if (ord.orderStatus === ORDER_STATUS.PREPARING) {
        kitchenBreakdown.preparing += 1;
      } else if (ord.orderStatus === ORDER_STATUS.READY) {
        kitchenBreakdown.ready += 1;
      } else if (
        ord.orderStatus === ORDER_STATUS.SERVED ||
        ord.orderStatus === ORDER_STATUS.COMPLETED
      ) {
        kitchenBreakdown.served += 1;
      }

      for (const item of ord.items || []) {
        const key = String(item.productId || item.productName);
        const existing = productAggregation.get(key) || {
          productId: item.productId || '',
          productName: item.productName,
          quantity: 0,
          statuses: [],
        };
        existing.quantity += Number(item.quantity || 0);
        if (!existing.statuses.includes(ord.orderStatus)) {
          existing.statuses.push(ord.orderStatus);
        }
        productAggregation.set(key, existing);
      }
    }

    const totalActiveAmount = activeOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const pendingPaymentAmount = activeOrders
      .filter((o) => o.paymentStatus === PAYMENT_STATUS.PENDING)
      .reduce((s, o) => s + Number(o.totalAmount || 0), 0);

    const engagementStatus = computeTableEngagementStatus(tbl, activeOrders);
    const qrInfo = qrByTable.get(tbl.tableNumber) || null;
    const customerQrInfo = customerQrByTable.get(tbl.tableNumber) || null;
    const waiterQrSummary = resolveStatusFromLatestDoc(qrInfo);
    const customerQrSummary = customerQrInfo
      ? resolveStatusFromLatestDoc(customerQrInfo)
      : {
          status: tbl.customerQrStatus || 'NOT_GENERATED',
          isActive: tbl.customerQrStatus === 'ACTIVE' && tbl.customerQrEnabled !== false,
        };
    const engagedAtMs = tbl.engagedAt ? Date.parse(tbl.engagedAt) : null;
    const engagementDurationMinutes =
      engagedAtMs && Number.isFinite(engagedAtMs)
        ? Math.max(0, Math.floor((Date.now() - engagedAtMs) / 60000))
        : 0;

    let billStatus = 'NO_BILL';
    if (activeOrders.length > 0) {
      billStatus = pendingPaymentAmount > 0 ? 'PENDING' : 'SETTLED';
    } else if (tblOrders.length > 0 && tblOrders[0]?.paymentStatus === PAYMENT_STATUS.PAID) {
      billStatus = 'SETTLED';
    }

    return {
      _id: String(tbl._id),
      tableNumber: Number(tbl.tableNumber),
      capacity: Number(tbl.capacity || 4),
      occupancyStatus:
        activeOrders.length > 0
          ? TABLE_OCCUPANCY.HAS_ACTIVE_ORDER
          : tbl.assignedWaiter
          ? tbl.occupancyStatus === TABLE_OCCUPANCY.AVAILABLE
            ? TABLE_OCCUPANCY.OCCUPIED
            : tbl.occupancyStatus
          : tbl.occupancyStatus,
      engagementStatus,
      assignedWaiter: tbl.assignedWaiter
        ? {
            _id: String(tbl.assignedWaiter),
            waiterId: tbl.assignedWaiterId || '',
            name: tbl.assignedWaiterName || '',
          }
        : null,
      waiterScannedAt: tbl.waiterScannedAt || null,
      engagedAt: tbl.engagedAt || null,
      lastReleasedAt: tbl.lastReleasedAt || null,
      engagementDurationMinutes,
      orderCount: activeOrders.length,
      activeOrders: activeOrders.map((o) => ({
        ...o,
        _id: String(o._id),
        customer: o.customer ? String(o.customer) : null,
      })),
      activeProducts: Array.from(productAggregation.values()),
      kitchenBreakdown,
      billStatus,
      totalActiveAmount,
      pendingPaymentAmount,
      hasActiveWaiterQr: waiterQrSummary.isActive,
      waiterQrStatus: waiterQrSummary.status,
      customerQrStatus: customerQrSummary.status,
      customerQrEnabled: customerQrSummary.isActive,
      qrVersion: qrInfo?.version || null,
      publicRefCode: qrInfo?.publicRefCode || tbl.publicRefCode || '',
    };
  });

  return {
    tables: monitoredTables,
    waiters: waiters.map((w) => ({
      id: String(w._id),
      _id: String(w._id),
      waiterId: w.adminId,
      adminId: w.adminId,
      name: w.name,
      isActive: w.isActive !== false,
    })),
    recentEvents: auditLogs,
    generatedAt: new Date().toISOString(),
  };
}
