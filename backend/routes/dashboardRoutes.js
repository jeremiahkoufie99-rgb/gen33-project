import express from 'express';
import { getDashboardSummary } from '../controllers/dashboardController.js';
import { authorizeRoles, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/summary', protect, authorizeRoles('collector', 'admin'), getDashboardSummary);

export default router;
