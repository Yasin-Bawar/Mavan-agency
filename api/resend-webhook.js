/* Mavan — bounces and spam reports from Resend (POST /api/resend-webhook).
   Uses a Web-standard handler so the raw body is available for the signature check.
   Logic in lib/resend-webhook.js; Netlify uses netlify/functions/resend-webhook.mjs. */

import { handleResendWebhook } from '../lib/resend-webhook.js';

export async function POST(request) {
  const result = await handleResendWebhook({
    method: 'POST',
    headers: request.headers,
    rawBody: await request.text(),
    env: process.env,
  });
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
