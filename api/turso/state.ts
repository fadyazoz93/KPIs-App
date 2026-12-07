import type { IncomingMessage, ServerResponse } from 'http';
import { deleteTursoState, getTursoState, saveTursoState } from '../_turso.js';

interface ServerlessRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ServerlessResponse extends ServerResponse {
  status: (code: number) => ServerlessResponse;
  json: (data: unknown) => void;
}

function getFreshParam(req: ServerlessRequest): string | undefined {
  const fromQuery = req.query?.fresh;
  if (typeof fromQuery === 'string') return fromQuery;
  if (Array.isArray(fromQuery)) return fromQuery[0];
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    return parsed.searchParams.get('fresh') ?? undefined;
  } catch {
    return undefined;
  }
}

function parseRequestBody(rawBody: unknown): unknown {
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody);
    } catch {
      return null;
    }
  }
  return rawBody;
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const freshParam = getFreshParam(req);
    const forceFresh = freshParam === '1' || freshParam === 'true';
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

    res.status(200).json({
      configured: true,
      exists: result.snapshot.exists,
      data: result.snapshot.data,
      version: result.snapshot.version,
      updatedAt: result.snapshot.updatedAt,
    });
    return;
  }

  if (method === 'PUT') {
    const result = await saveTursoState(parseRequestBody(req.body));
    res.status(result.status).json(result.body);
    return;
  }

  if (method === 'DELETE') {
    const result = await deleteTursoState();
    res.status(result.status).json(result.body);
    return;
  }

  res.setHeader('Allow', 'GET, PUT, DELETE');
  res.status(405).json({ error: 'Method Not Allowed' });
}
