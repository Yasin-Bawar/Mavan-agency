/* Mavan — public settings for the creator pages (GET /api/config). Logic in lib/config.js. */

import { handleConfig } from '../../lib/config.js';

export default async (req) => {
  const result = handleConfig({ method: req.method, env: process.env });
  return Response.json(result.body, { status: result.status, headers: result.headers });
};

export const config = { path: '/api/config' };
