/* Mavan — AI creator matching for a job (POST /api/match). Logic in lib/match.js. */

import { handleMatch } from '../../lib/match.js';

export default async (req) => {
  const result = await handleMatch({
    method: req.method,
    authorization: req.headers.get('authorization'),
    body: req.method === 'POST' ? await req.text() : null,
    env: process.env,
  });
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/match' };
