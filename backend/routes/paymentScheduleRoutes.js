import express from 'express';
import {
  createPaymentSchedule,
  getPaymentSchedules,
} from '../controllers/paymentScheduleController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.route('/')
  .get(protect, getPaymentSchedules)
  .post(protect, authorizeRoles('collector', 'admin'), createPaymentSchedule);

export default router;
