/* Mavan — one-click unsubscribe from creator invites. Logic in lib/invites.js. */

import { handleUnsubscribe } from '../../lib/invites.js';

export default async (req) => {
  const query = Object.fromEntries(new URL(req.url).searchParams);
  const result = await handleUnsubscribe({ method: req.method, query, env: process.env });
  return new Response(result.html, {
    status: result.status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
};

export const config = { path: '/api/unsubscribe' };
