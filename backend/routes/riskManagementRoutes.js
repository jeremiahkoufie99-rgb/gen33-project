import express from 'express';
import {
  getNotifications,
  getRiskSummary,
  markNotificationRead,
  updateDefaultCase,
} from '../controllers/riskManagementController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/notifications', protect, getNotifications);
router.patch('/notifications/:id/read', protect, markNotificationRead);
router.get('/summary', protect, authorizeRoles('admin'), getRiskSummary);
router.patch('/defaults/:id', protect, authorizeRoles('admin'), updateDefaultCase);

export default router;