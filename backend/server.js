import express from 'express';
import cors from 'cors';
import './config/env.js';
import mongoose from 'mongoose';
import connectDBWithRetry from './config/db.js';
import requireDatabase from './middleware/requireDatabase.js';

import authRoutes from './routes/authRoutes.js';
import memberRoutes from './routes/memberRoutes.js';
import contributionRoutes from './routes/contributionRoutes.js';
import paymentScheduleRoutes from './routes/paymentScheduleRoutes.js';
import payoutRoutes from './routes/payoutRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import riskManagementRoutes from './routes/riskManagementRoutes.js';
import identityVerificationRoutes from './routes/identityVerificationRoutes.js';
import { processPaymentReminders } from './utils/paymentReminderService.js';


const app = express();
const trustedProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS || '0', 10);
app.set('trust proxy', Number.isInteger(trustedProxyHops) && trustedProxyHops >= 0 ? trustedProxyHops : false);

const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://gen33-project.vercel.app',
  ...(process.env.FRONTEND_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean),
]);

const isLocalViteOrigin = (origin) => {
  try {
    const url = new URL(origin);
    const port = Number(url.port);
    return url.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && port >= 5173
      && port <= 5199;
  } catch {
    return false;
  }
};

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin) || isLocalViteOrigin(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
}));
app.use('/api/identity-verification/webhooks/smile-id', express.json({ limit: '256kb' }));
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (req, res) => {
  const databaseStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const databaseState = databaseStates[mongoose.connection.readyState] || 'unknown';
  const databaseConnected = databaseState === 'connected';

  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? 'ok' : 'degraded',
    api: 'ok',
    database: databaseConnected ? 'connected' : 'unavailable',
    databaseState,
    message: '🏦 Susu Management API is running',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', requireDatabase);
app.use('/api/auth', authRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/contributions', contributionRoutes);
app.use('/api/payment-schedules', paymentScheduleRoutes);
app.use('/api/payouts', payoutRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/risk-management', riskManagementRoutes);
app.use('/api/identity-verification', identityVerificationRoutes);

app.get('/', (req, res) => {
  res.json({ message: '🏦 Susu Management API — visit /api/health to check status' });
});

app.use((req, res) => {
  res.status(404).json({ message: 'API route not found.' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ message: 'Request body must contain valid JSON.' });
  }

  console.error('Request failed:', error.message);
  return res.status(500).json({ message: 'An unexpected server error occurred.' });
});
const PORT = process.env.PORT || 5001;

const server = app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`🔍 Health check: http://localhost:${PORT}/api/health`);

  connectDBWithRetry().then(() => processPaymentReminders()).catch((error) => {
    console.error('Initial reminder processing failed:', error.message);
  });
});

const reminderTimer = setInterval(() => {
  if (mongoose.connection.readyState !== 1) return;
  processPaymentReminders().catch((error) => {
    console.error('Scheduled reminder processing failed:', error.message);
  });
}, 15 * 60 * 1000);
reminderTimer.unref();

server.on('error', (error) => {
  console.error(`Backend could not listen on port ${PORT}:`, error.message);
  process.exitCode = 1;
});
