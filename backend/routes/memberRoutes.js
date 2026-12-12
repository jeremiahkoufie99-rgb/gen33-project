import express from 'express';
import {
  getMembers,
  getMemberById,
  createMember,
  updateMember,
  deleteMember,
  reviewMember,
} from '../controllers/memberController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';
import { acceptMemberAgreement, getMemberAgreement, upsertCirclePolicy } from '../controllers/circlePolicyController.js';
import {
  applySecurityDepositAction,
  recordSecurityDeposit,
  reviewGuarantor,
  submitGuarantor,
} from '../controllers/memberRiskController.js';

const router = express.Router();

router.route('/')
  .get(protect, getMembers)
  .post(protect, authorizeRoles('collector', 'admin'), createMember);

router.put('/circle-policy', protect, authorizeRoles('admin'), upsertCirclePolicy);
router.route('/:id')
  .get(protect, getMemberById)
  .put(protect, authorizeRoles('collector', 'admin'), updateMember)
  .delete(protect, authorizeRoles('collector', 'admin'), deleteMember);

router.patch('/:id/review', protect, authorizeRoles('admin'), reviewMember);
router.patch('/:memberId/guarantor', protect, authorizeRoles('customer'), submitGuarantor);
router.patch('/:memberId/guarantor/review', protect, authorizeRoles('admin'), reviewGuarantor);
router.post('/:memberId/security-deposit', protect, authorizeRoles('admin'), recordSecurityDeposit);
router.patch('/:memberId/security-deposit', protect, authorizeRoles('admin'), applySecurityDepositAction);
router.get('/:memberId/agreement', protect, getMemberAgreement);
router.post('/:memberId/agreement/accept', protect, authorizeRoles('customer'), acceptMemberAgreement);

export default router;
