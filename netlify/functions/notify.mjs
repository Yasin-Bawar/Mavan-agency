/* Mavan — creator email alerts (POST /api/notify). Logic in lib/notify.js. */

import { handleNotify } from '../../lib/notify.js';

export default async (req) => {
  const result = await handleNotify({
    method: req.method,
    secret: req.headers.get('x-notify-secret'),
    body: req.method === 'POST' ? await req.text() : null,
    env: process.env,
  });
  return Response.json(result.body, { status: result.status });
};

export const config = { path: '/api/notify' };
