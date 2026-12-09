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


const app = express();

const allowedOrigins = new Set([
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  ...(process.env.FRONTEND_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean),
]);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
}));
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

  connectDBWithRetry();
});

server.on('error', (error) => {
  console.error(`Backend could not listen on port ${PORT}:`, error.message);
  process.exitCode = 1;
});
