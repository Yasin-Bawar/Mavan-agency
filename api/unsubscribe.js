/* Mavan — one-click unsubscribe from creator invites (GET shows a button, POST unsubscribes).
   Logic in lib/invites.js; Netlify uses netlify/functions/unsubscribe.mjs. */

import { handleUnsubscribe } from '../lib/invites.js';

export default async function handler(req, res) {
  const result = await handleUnsubscribe({ method: req.method, query: req.query || {}, env: process.env });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(result.status).send(result.html);
}
