import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { apiRouter } from './routes.ts';
import { isDatabaseConfigured } from '../db/index.ts';

export function createApiApp(): Express {
  const app = express();

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      dbConfigured: isDatabaseConfigured(),
      runtime: process.env.VERCEL ? 'vercel' : 'node',
    });
  });

  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      return res.status(503).json({
        error:
          'قاعدة البيانات غير مضبوطة على الخادم. يرجى إضافة متغير DATABASE_URL في إعدادات المشروع على Vercel ثم إعادة النشر.',
      });
    }
    next();
  });

  app.use('/api', apiRouter);

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'المسار البرمجي غير موجود (404)' });
  });

  return app;
}
