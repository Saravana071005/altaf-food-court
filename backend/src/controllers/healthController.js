import { ensureDatabaseReady, getDatabaseHealth } from '../config/db.js';
import { env, isCloudinaryConfigured } from '../config/env.js';
import { seedInitialDatabase } from '../services/seedService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function getHealth(req, res) {
  try {
    await ensureDatabaseReady(seedInitialDatabase);
  } catch (error) {
    console.error('[Health] MongoDB Atlas check failed:', error.message);
  }

  const db = getDatabaseHealth();
  return sendSuccess(
    res,
    {
      service: 'altaf-food-court-backend',
      status: db.connected ? 'healthy' : 'degraded',
      runtime: env.desktopMode ? 'electron-desktop' : 'node-server',
      realtimeMode: 'socket.io',
      primaryDatabase: 'mongodb-atlas',
      dbConnected: db.connected,
      dbState: db.state,
      dbConfigured: db.configured,
      dbHost: db.host,
      dbName: db.database,
      dbPoolMaxSize: db.poolMaxSize,
      dbTransactionsSupported: db.transactionsSupported,
      dbErrorCategory: db.errorCategory,
      dbError: db.error,
      envDiagnostics: db.envDiagnostics,
      cloudinaryConfigured: isCloudinaryConfigured(),
      corsConfiguredOrigins: env.allowedOrigins.length,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    db.connected
      ? 'Backend & MongoDB Atlas database healthy.'
      : db.error || 'Backend running; MongoDB Atlas database not connected.'
  );
}
