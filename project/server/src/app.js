import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import categoryRoutes from './routes/categories.routes.js';
import locationRoutes from './routes/locations.routes.js';
import userRoutes from './routes/users.routes.js';
import itemRoutes from './routes/items.routes.js';
import alertRoutes from './routes/alerts.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import csvRoutes from './routes/csv.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

// Builds the Express app without starting it, so tests can mount it directly.
export function createApp() {
  const app = express();

  app.set('trust proxy', env.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/locations', locationRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api', csvRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
