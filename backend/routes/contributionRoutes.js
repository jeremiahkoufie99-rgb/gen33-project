import express from 'express';
import {
  getContributions,
  getContributionById,
  getContributionBalance,
  getContributionStatistics,
  getContributionReceipt,
  createContribution,
  confirmContribution,
  updateContribution,
  deleteContribution,
} from '../controllers/contributionController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.route('/')
  .get(protect, getContributions)
  .post(protect, authorizeRoles('collector', 'admin'), createContribution);

router.get('/statistics', protect, getContributionStatistics);
router.get('/balance', protect, getContributionBalance);
router.get('/:id/receipt', protect, getContributionReceipt);
router.post('/:id/confirm', protect, authorizeRoles('admin'), confirmContribution);

router.route('/:id')
  .get(protect, getContributionById)
  .put(protect, authorizeRoles('collector', 'admin'), updateContribution)
  .patch(protect, authorizeRoles('collector', 'admin'), updateContribution)
  .delete(protect, authorizeRoles('admin'), deleteContribution);

export default router;
