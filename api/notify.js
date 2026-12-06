/* Mavan — creator email alerts (POST /api/notify), called by the Supabase database.
   Logic in lib/notify.js; Netlify uses netlify/functions/notify.mjs. */

import { handleNotify } from '../lib/notify.js';

export default async function handler(req, res) {
  const result = await handleNotify({
    method: req.method,
    secret: req.headers['x-notify-secret'],
    body: req.body,
    env: process.env,
  });
  return res.status(result.status).json(result.body);
}
