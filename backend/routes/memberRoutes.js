import express from 'express';
import {
  getMembers,
  getMemberById,
  createMember,
  updateMember,
  deleteMember,
} from '../controllers/memberController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.route('/')
  .get(protect, getMembers)
  .post(protect, authorizeRoles('collector', 'admin'), createMember);

router.route('/:id')
  .get(protect, getMemberById)
  .put(protect, authorizeRoles('collector', 'admin'), updateMember)
  .delete(protect, authorizeRoles('collector', 'admin'), deleteMember);

export default router;
