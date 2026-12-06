import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from './app.ts';

let cachedApp: ((req: IncomingMessage, res: ServerResponse) => unknown) | null = null;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.url) {
      const parsed = new URL(req.url, 'http://localhost');
      const forwardedPath = parsed.searchParams.get('__path');
      if (forwardedPath !== null) {
        parsed.searchParams.delete('__path');
        const qs = parsed.searchParams.toString();
        req.url = `/api/${forwardedPath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
      }
    }

    if (!cachedApp) {
      cachedApp = createApiApp() as unknown as (
        req: IncomingMessage,
        res: ServerResponse
      ) => unknown;
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('Vercel API handler error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'حدث خطأ غير متوقع في خادم التطبيق',
      })
    );
  }
}
