import express from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  checkPhoneVerification,
  createIdentityVerificationSession,
  getIdentityAdminSummary,
  getMyIdentityStatus,
  receiveSmileIdWebhook,
  reviewIdentityApplication,
  startPhoneVerification,
} from '../controllers/identityVerificationController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();
const customerOnly = [protect, authorizeRoles('customer', 'member')];
const adminOnly = [protect, authorizeRoles('admin')];
const phoneRequestLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many verification code requests. Please try again later.' },
});
const phoneCheckLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many verification attempts. Please try again later.' },
});

router.post('/webhooks/smile-id', receiveSmileIdWebhook);
router.get('/status', ...customerOnly, getMyIdentityStatus);
router.post('/phone/start', ...customerOnly, phoneRequestLimit, startPhoneVerification);
router.post('/phone/check', ...customerOnly, phoneCheckLimit, checkPhoneVerification);
router.post('/session', ...customerOnly, createIdentityVerificationSession);
router.get('/admin/summary', ...adminOnly, getIdentityAdminSummary);
router.patch('/admin/users/:userId/review', ...adminOnly, reviewIdentityApplication);

export default router;