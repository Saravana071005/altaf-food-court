import { Router } from 'express';
import {
  changeOwnPassword,
  createChefAccount,
  deleteChefAccount,
  getCurrentUser,
  getSetupStatus,
  initializeOwnerSetup,
  listChefAccounts,
  login,
  logout,
  updateChefAccount,
} from '../controllers/authController.js';
import { requireAdminOnly, requireAuth } from '../middleware/authMiddleware.js';
import { requireDatabase } from '../middleware/dbReadyMiddleware.js';

const router = Router();

router.use(requireDatabase);
router.get('/setup-status', getSetupStatus);
router.post('/setup', initializeOwnerSetup);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', requireAuth, getCurrentUser);
router.patch('/password', requireAuth, changeOwnPassword);

// Strictly Admin-only Chef access management routes
router.get('/chefs', requireAuth, requireAdminOnly, listChefAccounts);
router.post('/chefs', requireAuth, requireAdminOnly, createChefAccount);
router.patch('/chefs/:id', requireAuth, requireAdminOnly, updateChefAccount);
router.delete('/chefs/:id', requireAuth, requireAdminOnly, deleteChefAccount);

export default router;
