/* Mavan — creator invite emails (POST /api/invites). Logic in lib/invites.js. */

import { handleInvites } from '../../lib/invites.js';

export default async (req) => {
  const result = await handleInvites({
    method: req.method,
    authorization: req.headers.get('authorization'),
    notifySecret: req.headers.get('x-notify-secret'),
    body: req.method === 'POST' ? await req.text() : null,
    env: process.env,
  });
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/invites' };
