/* Mavan — bounces and spam reports from Resend (POST /api/resend-webhook). Logic in lib/resend-webhook.js. */

import { handleResendWebhook } from '../../lib/resend-webhook.js';

export default async (req) => {
  const result = await handleResendWebhook({
    method: req.method,
    headers: req.headers,
    rawBody: req.method === 'POST' ? await req.text() : '',
    env: process.env,
  });
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/resend-webhook' };
