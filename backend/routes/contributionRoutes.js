import express from 'express';
import {
  getContributions,
  getContributionById,
  getContributionBalance,
  getContributionReceipt,
  createContribution,
  updateContribution,
  deleteContribution,
} from '../controllers/contributionController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.route('/')
  .get(protect, getContributions)
  .post(protect, authorizeRoles('collector', 'admin'), createContribution);

router.get('/balance', protect, getContributionBalance);
router.get('/:id/receipt', protect, getContributionReceipt);

router.route('/:id')
  .get(protect, getContributionById)
  .put(protect, authorizeRoles('admin'), updateContribution)
  .delete(protect, authorizeRoles('admin'), deleteContribution);

export default router;
