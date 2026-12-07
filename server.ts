import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  deleteTursoState,
  getTursoState,
  getTursoStatusSnapshot,
  saveTursoState,
} from './api/_turso.js';
import {
  applyIngestCorsHeaders,
  handleIngestDirectory,
  handleIngestPush,
} from './api/_ingest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Lightweight configuration check (0 database reads)
  app.get('/api/turso/status', (_req: Request, res: Response) => {
    res.json(getTursoStatusSnapshot());
  });

  // Load / Restore state (Read-minimized: server memory cache + ETag; ?fresh=1 reads 1 single row)
  app.get('/api/turso/state', async (req: Request, res: Response) => {
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const result = await getTursoState(forceFresh);

    if (result.status !== 200) {
      res.status(result.status).json(result.body);
      return;
    }

    res.setHeader('ETag', result.etag);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    if (!forceFresh && req.headers['if-none-match'] === result.etag) {
      res.status(304).end();
      return;
    }

    res.json({
      configured: true,
      exists: result.snapshot.exists,
      data: result.snapshot.data,
      version: result.snapshot.version,
      updatedAt: result.snapshot.updatedAt,
    });
  });

  // Save / Upsert entire state in 1 single row (0 Turso reads; write-through cache update)
  app.put('/api/turso/state', async (req: Request, res: Response) => {
    const result = await saveTursoState(req.body);
    res.status(result.status).json(result.body);
  });

  // Delete all saved state from Turso (0 Turso reads; clears server memory cache)
  app.delete('/api/turso/state', async (_req: Request, res: Response) => {
    const result = await deleteTursoState();
    res.status(result.status).json(result.body);
  });

  // External apps push KPI compliance results directly into this app's matching card and month
  app.options(['/api/ingest', '/api/ingest/:kpi'], (_req: Request, res: Response) => {
    applyIngestCorsHeaders(res);
    res.status(204).end();
  });

  app.get('/api/ingest', async (req: Request, res: Response) => {
    applyIngestCorsHeaders(res);
    const q = req.query.kpi ?? req.query.kpiId ?? req.query.policyCode ?? req.query.code;
    const kpiTarget = typeof q === 'string' && q.trim() ? q.trim() : undefined;
    const result = await handleIngestDirectory(kpiTarget);
    res.status(result.status).json(result.body);
  });

  app.post('/api/ingest', async (req: Request, res: Response) => {
    applyIngestCorsHeaders(res);
    const q = req.query.kpi ?? req.query.kpiId ?? req.query.policyCode ?? req.query.code;
    const kpiTarget = typeof q === 'string' && q.trim() ? q.trim() : undefined;
    const result = await handleIngestPush(req.body, kpiTarget);
    res.status(result.status).json(result.body);
  });

  app.get('/api/ingest/:kpi', async (req: Request, res: Response) => {
    applyIngestCorsHeaders(res);
    const rawParam = req.params.kpi;
    const kpiTarget = (Array.isArray(rawParam) ? rawParam[0] : rawParam || '').trim();
    const result = await handleIngestDirectory(kpiTarget);
    res.status(result.status).json(result.body);
  });

  app.post('/api/ingest/:kpi', async (req: Request, res: Response) => {
    applyIngestCorsHeaders(res);
    const rawParam = req.params.kpi;
    const kpiTarget = (Array.isArray(rawParam) ? rawParam[0] : rawParam || '').trim();
    const result = await handleIngestPush(req.body, kpiTarget);
    res.status(result.status).json(result.body);
  });

  // Vite dev middleware vs Production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
