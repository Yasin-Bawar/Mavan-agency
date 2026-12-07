/* Mavan — creator invite emails (POST /api/invites), used by the team admin.
   Logic in lib/invites.js; Netlify uses netlify/functions/invites.mjs. */

import { handleInvites } from '../lib/invites.js';

export default async function handler(req, res) {
  const result = await handleInvites({
    method: req.method,
    authorization: req.headers.authorization,
    notifySecret: req.headers['x-notify-secret'],
    body: req.body,
    env: process.env,
  });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
}
