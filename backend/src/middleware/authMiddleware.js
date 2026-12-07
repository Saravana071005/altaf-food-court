import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { normalizeUserRole, User } from '../models/User.js';
import { sendError } from '../utils/apiResponse.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return sendError(res, 'Authentication token required.', 401);
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(decoded.sub).select('-passwordHash');
    if (!user) {
      return sendError(res, 'Authenticated account no longer exists.', 401);
    }
    if (user.isActive === false) {
      return sendError(res, 'This account has been deactivated by the owner.', 403);
    }

    const normalizedRole = normalizeUserRole(user.role);
    req.user = {
      id: user._id.toString(),
      _id: user._id,
      adminId: user.adminId,
      name: user.name,
      role: normalizedRole,
      isActive: user.isActive !== false,
    };
    return next();
  } catch {
    return sendError(res, 'Invalid or expired authentication session.', 401);
  }
}

export function requireRole(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map(normalizeUserRole);
  return (req, res, next) => {
    const userRole = req.user ? normalizeUserRole(req.user.role) : '';
    if (!req.user || !normalizedAllowed.includes(userRole)) {
      return sendError(
        res,
        `Forbidden: requires ${normalizedAllowed.join(' or ')} role permission.`,
        403
      );
    }
    return next();
  };
}

export const requireAdminOnly = requireRole('ADMIN');
export const requireKitchenRole = requireRole('ADMIN', 'CHEF');

// Strict alias: all admin routes calling requireAdminRole allow ONLY authenticated ADMIN users
export const requireAdminRole = requireAdminOnly;
