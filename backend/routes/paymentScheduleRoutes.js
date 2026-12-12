import express from 'express';
import {
  createContributionPlan,
  createPaymentSchedule,
  getPaymentSchedules,
} from '../controllers/paymentScheduleController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/plans', protect, authorizeRoles('collector', 'admin'), createContributionPlan);

router.route('/')
  .get(protect, getPaymentSchedules)
  .post(protect, authorizeRoles('collector', 'admin'), createPaymentSchedule);

export default router;
