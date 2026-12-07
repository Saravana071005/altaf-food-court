import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { normalizeUserRole, User } from '../models/User.js';

let ioInstance = null;

export function initSocketServer(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true,
    },
  });

  ioInstance.on('connection', async (socket) => {
    const rawToken =
      socket.handshake?.auth?.token ||
      (socket.handshake?.headers?.authorization || '').replace(/^Bearer\s+/i, '');

    if (rawToken) {
      try {
        const decoded = jwt.verify(String(rawToken).trim(), env.jwtSecret);
        const user = await User.findById(decoded.sub).select('role isActive').lean();
        if (user && user.isActive !== false) {
          const normalizedRole = normalizeUserRole(user.role);
          if (normalizedRole === 'ADMIN') {
            socket.join('role:ADMIN');
            socket.join('role:CHEF');
          } else if (normalizedRole === 'CHEF') {
            socket.join('role:CHEF');
          }
        }
      } catch {
        // Keep socket connected only to public events if token invalid
      }
    }

    socket.on('disconnect', () => {});
  });

  return ioInstance;
}

export function emitRealtimeEvent(eventName, payload = {}) {
  if (!ioInstance) return;
  ioInstance.emit(eventName, {
    ...payload,
    emittedAt: new Date().toISOString(),
  });
}

export function emitRoleEvent(roles, eventName, payload = {}) {
  if (!ioInstance) return;
  const targetRoles = Array.isArray(roles) ? roles : [roles];
  const enriched = {
    ...payload,
    emittedAt: new Date().toISOString(),
  };

  let emitter = ioInstance;
  for (const role of targetRoles) {
    emitter = emitter.to(`role:${normalizeUserRole(role)}`);
  }
  emitter.emit(eventName, enriched);
}
