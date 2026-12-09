import express from 'express';
import {
  createPayout,
  deletePayout,
  getPayoutReceipt,
  getPayouts,
  markPayoutPaid,
  updatePayout,
} from '../controllers/payoutController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.route('/')
  .get(protect, getPayouts)
  .post(protect, authorizeRoles('collector', 'admin'), createPayout);

router.patch('/:id/mark-paid', protect, authorizeRoles('collector', 'admin'), markPayoutPaid);
router.get('/:id/receipt', protect, getPayoutReceipt);

router.route('/:id')
  .put(protect, authorizeRoles('admin'), updatePayout)
  .delete(protect, authorizeRoles('admin'), deletePayout);

export default router;
