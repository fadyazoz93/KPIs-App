import type { IncomingMessage, ServerResponse } from 'http';
import {
  applyIngestCorsHeaders,
  handleIngestDirectory,
  handleIngestPush,
} from './_ingest.js';

interface ServerlessRequest extends IncomingMessage {
  body?: unknown;
}

interface ServerlessResponse extends ServerResponse {
  status: (code: number) => ServerlessResponse;
  json: (data: unknown) => void;
}

async function readRequestBody(req: ServerlessRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    return req.body;
  }

  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += String(chunk);
      if (raw.length > 2 * 1024 * 1024) {
        resolve(null);
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : null);
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  applyIngestCorsHeaders(res);

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (method === 'GET') {
    const result = await handleIngestDirectory();
    res.status(result.status).json(result.body);
    return;
  }

  if (method === 'POST') {
    const body = await readRequestBody(req);
    const result = await handleIngestPush(body);
    res.status(result.status).json(result.body);
    return;
  }

  res.setHeader('Allow', 'GET, POST, OPTIONS');
  res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
