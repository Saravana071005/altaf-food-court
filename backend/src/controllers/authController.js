import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { normalizeUserRole, User } from '../models/User.js';
import { env } from '../config/env.js';
import { asyncHandler, sendError, sendSuccess } from '../utils/apiResponse.js';

function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    adminId: user.adminId,
    name: user.name,
    role: normalizeUserRole(user.role),
    isActive: user.isActive !== false,
    createdAt: user.createdAt,
  };
}

export const getSetupStatus = asyncHandler(async (req, res) => {
  const adminCount = await User.countDocuments({ role: { $in: ['ADMIN', 'OWNER'] } });
  const chefCount = await User.countDocuments({ role: 'CHEF' });
  return sendSuccess(res, {
    needsSetup: adminCount === 0,
    hasAdmin: adminCount > 0,
    hasChef: chefCount > 0,
  });
});

export const initializeOwnerSetup = asyncHandler(async (req, res) => {
  const existingAdmins = await User.countDocuments({ role: { $in: ['ADMIN', 'OWNER'] } });
  if (existingAdmins > 0) {
    return sendError(res, 'Initial setup has already been completed.', 409);
  }

  const { adminId, adminName, adminPassword, chefId, chefName, chefPassword } = req.body || {};
  const cleanAdminId = String(adminId || '').trim();
  const cleanAdminPass = String(adminPassword || '');

  if (cleanAdminId.length < 3) {
    return sendError(res, 'Admin ID must be at least 3 characters.', 400);
  }
  if (cleanAdminPass.length < 6) {
    return sendError(res, 'Admin password must be at least 6 characters.', 400);
  }

  const cleanChefId = String(chefId || '').trim();
  const cleanChefPass = String(chefPassword || '');
  if (cleanChefId || cleanChefPass) {
    if (cleanChefId.length < 3) {
      return sendError(res, 'Chef ID must be at least 3 characters.', 400);
    }
    if (cleanChefPass.length < 6) {
      return sendError(res, 'Chef password must be at least 6 characters.', 400);
    }
    if (cleanChefId.toLowerCase() === cleanAdminId.toLowerCase()) {
      return sendError(res, 'Admin ID and Chef ID must be distinct.', 400);
    }
  }

  const adminHash = await bcrypt.hash(cleanAdminPass, 10);
  const createdAdmin = await User.create({
    adminId: cleanAdminId,
    name: String(adminName || 'Altaf Owner Admin').trim(),
    role: 'ADMIN',
    passwordHash: adminHash,
    isActive: true,
    createdBy: 'INITIAL_SETUP',
  });

  let createdChef = null;
  if (cleanChefId && cleanChefPass) {
    const chefHash = await bcrypt.hash(cleanChefPass, 10);
    createdChef = await User.create({
      adminId: cleanChefId,
      name: String(chefName || 'Kitchen Chef').trim(),
      role: 'CHEF',
      passwordHash: chefHash,
      isActive: true,
      createdBy: cleanAdminId,
    });
  }

  const token = jwt.sign(
    { sub: createdAdmin._id.toString(), adminId: createdAdmin.adminId, role: 'ADMIN' },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return sendSuccess(
    res,
    {
      token,
      user: sanitizeUser(createdAdmin),
      chefCreated: createdChef ? sanitizeUser(createdChef) : null,
    },
    'Initial Admin and Chef access configured securely.',
    201
  );
});

export const login = asyncHandler(async (req, res) => {
  const { adminId, username, password, expectedRole } = req.body || {};
  const loginId = String(adminId || username || '').trim();
  if (!loginId || !password) {
    return sendError(res, 'User ID and password are required.', 400);
  }

  const user = await User.findOne({ adminId: loginId });
  if (!user) {
    return sendError(res, 'Invalid ID or password.', 401);
  }

  const validPassword = await bcrypt.compare(String(password), user.passwordHash);
  if (!validPassword) {
    return sendError(res, 'Invalid ID or password.', 401);
  }

  if (user.isActive === false) {
    return sendError(res, 'This account is deactivated. Contact the Admin.', 403);
  }

  const normalizedRole = normalizeUserRole(user.role);
  if (expectedRole) {
    const targetRole = normalizeUserRole(String(expectedRole).toUpperCase());
    if (normalizedRole !== targetRole) {
      return sendError(
        res,
        `This portal is for ${targetRole} accounts only. Please use the ${normalizedRole} login page.`,
        403
      );
    }
  }

  const token = jwt.sign(
    { sub: user._id.toString(), adminId: user.adminId, role: normalizedRole },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return sendSuccess(
    res,
    {
      token,
      user: sanitizeUser(user),
    },
    'Signed in successfully.'
  );
});

export const logout = asyncHandler(async (req, res) => {
  return sendSuccess(res, { loggedOut: true }, 'Logged out successfully.');
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  return sendSuccess(res, { user: req.user }, 'Authenticated user profile.');
});

export const changeOwnPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || String(newPassword).length < 6) {
    return sendError(res, 'Current password and new password (min 6 chars) are required.', 400);
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    return sendError(res, 'Account not found.', 404);
  }

  const matches = await bcrypt.compare(String(currentPassword), user.passwordHash);
  if (!matches) {
    return sendError(res, 'Current password is incorrect.', 401);
  }

  user.passwordHash = await bcrypt.hash(String(newPassword), 10);
  await user.save();

  return sendSuccess(res, { updated: true }, 'Password updated successfully.');
});

export const listChefAccounts = asyncHandler(async (req, res) => {
  const chefs = await User.find({ role: 'CHEF' })
    .select('-passwordHash')
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(
    res,
    chefs.map((c) => ({
      id: c._id.toString(),
      adminId: c.adminId,
      name: c.name,
      role: 'CHEF',
      isActive: c.isActive !== false,
      createdBy: c.createdBy || '',
      createdAt: c.createdAt,
    }))
  );
});

export const createChefAccount = asyncHandler(async (req, res) => {
  const { adminId, chefId, name, password } = req.body || {};
  const cleanId = String(chefId || adminId || '').trim();
  const cleanName = String(name || 'Kitchen Chef').trim();
  const rawPass = String(password || '');

  if (cleanId.length < 3) {
    return sendError(res, 'Chef ID must be at least 3 characters.', 400);
  }
  if (rawPass.length < 6) {
    return sendError(res, 'Chef password must be at least 6 characters.', 400);
  }

  const exists = await User.exists({ adminId: cleanId });
  if (exists) {
    return sendError(res, `User ID "${cleanId}" is already in use.`, 409);
  }

  const passwordHash = await bcrypt.hash(rawPass, 10);
  const created = await User.create({
    adminId: cleanId,
    name: cleanName,
    role: 'CHEF',
    passwordHash,
    isActive: true,
    createdBy: req.user.adminId,
  });

  return sendSuccess(res, sanitizeUser(created), `Chef account ${cleanId} created.`, 201);
});

export const updateChefAccount = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target || normalizeUserRole(target.role) !== 'CHEF') {
    return sendError(res, 'Chef account not found.', 404);
  }

  const { name, password, isActive } = req.body || {};
  if (name !== undefined && String(name).trim()) {
    target.name = String(name).trim();
  }
  if (isActive !== undefined) {
    target.isActive = Boolean(isActive);
  }
  if (password !== undefined && String(password) !== '') {
    if (String(password).length < 6) {
      return sendError(res, 'New Chef password must be at least 6 characters.', 400);
    }
    target.passwordHash = await bcrypt.hash(String(password), 10);
  }

  await target.save();
  return sendSuccess(res, sanitizeUser(target), `Chef account ${target.adminId} updated.`);
});

export const deleteChefAccount = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target || normalizeUserRole(target.role) !== 'CHEF') {
    return sendError(res, 'Chef account not found.', 404);
  }

  await target.deleteOne();
  return sendSuccess(res, { deletedId: req.params.id }, `Chef account ${target.adminId} deleted.`);
});
