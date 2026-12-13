import { Router } from 'express';
import {
  cancelOrderByCustomer,
  createOrder,
  getOrderById,
  listKitchenOrders,
  listOrders,
  updateKitchenOrderStatus,
  updateOrderStatus,
  validateDiningTableQr,
} from '../controllers/orderController.js';
import {
  requireAdminOnly,
  requireAuth,
  requireKitchenRole,
} from '../middleware/authMiddleware.js';
import { requireDatabase } from '../middleware/dbReadyMiddleware.js';

const router = Router();

router.use(requireDatabase);
router.get('/dining-qr/validate', validateDiningTableQr);
router.post('/', createOrder);
router.post('/:id/cancel', cancelOrderByCustomer);

// Chef + Admin kitchen queue strictly filtered to ACCEPTED | PREPARING | READY
router.get('/kitchen', requireAuth, requireKitchenRole, listKitchenOrders);
router.patch('/:id/kitchen-status', requireAuth, requireKitchenRole, updateKitchenOrderStatus);

// Full order listing and full Admin transitions strictly locked to ADMIN only
router.get('/', requireAuth, requireAdminOnly, listOrders);
router.patch('/:id/status', requireAuth, requireAdminOnly, updateOrderStatus);

// Public confirmation lookup for customer tracking (placed after specific routes like /kitchen)
router.get('/:id', getOrderById);

export default router;
