import type { IncomingMessage, ServerResponse } from 'http';
import { getTursoStatusSnapshot } from '../_turso.js';

interface ServerlessResponse extends ServerResponse {
  status: (code: number) => ServerlessResponse;
  json: (data: unknown) => void;
}

export default function handler(req: IncomingMessage, res: ServerlessResponse) {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }
  res.status(200).json(getTursoStatusSnapshot());
}
