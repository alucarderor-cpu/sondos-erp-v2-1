import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { apiRouter } from './routes.ts';
import { isDatabaseConfigured, pool } from '../db/index.ts';
import { ensureSchemaReady } from '../db/bootstrap.ts';

let schemaReady: Promise<void> | null = null;
function initializeSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = ensureSchemaReady().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

export function createApiApp(): Express {
  const app = express();

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      return res.status(503).json({ ok: false, dbConfigured: false, dbConnected: false, schemaReady: false });
    }
    try {
      await initializeSchema();
      await pool.query('SELECT 1');
      res.status(200).json({ ok: true, dbConfigured: true, dbConnected: true, schemaReady: true, runtime: process.env.VERCEL ? 'vercel' : 'node' });
    } catch (error) {
      console.error('Database readiness check failed:', error);
      res.status(503).json({ ok: false, dbConfigured: true, dbConnected: false, schemaReady: false });
    }
  });

  app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      return res.status(503).json({
        error: 'قاعدة البيانات غير مضبوطة على الخادم. راجع متغير SUPABASE_DB_URL في إعدادات Vercel.',
      });
    }
    try {
      await initializeSchema();
      next();
    } catch (error) {
      console.error('Database schema initialization failed:', error);
      res.status(503).json({ error: 'تعذر تجهيز قاعدة البيانات لتشغيل النظام. راجع سجل الخادم.' });
    }
  });

  app.use('/api', apiRouter);

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'المسار البرمجي غير موجود (404)' });
  });

  return app;
}
