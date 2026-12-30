import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import { seedIfEmpty } from './seed.js';
import { UPLOADS_DIR } from './middleware/upload.js';
import authRoutes from './routes/auth.js';
import mastersRoutes from './routes/masters.js';
import ordersRoutes from './routes/orders.js';
import paymentsRoutes from './routes/payments.js';
import jobsRoutes from './routes/jobs.js';
import dashboardRoutes from './routes/dashboard.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'WoodCraft API', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/masters', mastersRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/dashboard', dashboardRoutes);

// Global error handler (drain unread multipart body so browsers receive JSON instead of ERR_CONNECTION_RESET)
app.use((err, req, res, next) => {
  console.error(err);
  const sendError = (status, message) => {
    if (res.headersSent) return;
    res.status(status).json({ message });
  };
  const status = err?.name === 'MulterError' ? 400 : err?.status || 500;
  const multerMessages = {
    LIMIT_FILE_SIZE: 'Uploaded file is too large (max 20 MB per file)',
    LIMIT_FILE_COUNT: 'Too many files uploaded in a single request',
    LIMIT_UNEXPECTED_FILE: `Unexpected upload field: ${err.field || 'unknown'}`,
  };
  const message =
    err?.name === 'MulterError'
      ? multerMessages[err.code] || err.message
      : err?.message || 'Internal Server Error';

  if (!req.readableEnded && req.headers['content-type']?.includes('multipart/form-data')) {
    req.resume();
    req.once('end', () => sendError(status, message));
    setTimeout(() => sendError(status, message), 1000);
    return;
  }
  sendError(status, message);
});

async function start() {
  await connectDB();
  await seedIfEmpty();
  const server = app.listen(PORT, () => {
    console.log(`WoodCraft server running on http://localhost:${PORT}`);
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.requestTimeout = 120000;
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
