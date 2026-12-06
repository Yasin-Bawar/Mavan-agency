/* Mavan — public settings for the creator pages (GET /api/config).
   Logic in lib/config.js; Netlify uses netlify/functions/config.mjs. */

import { handleConfig } from '../lib/config.js';

export default function handler(req, res) {
  const result = handleConfig({ method: req.method, env: process.env });
  for (const [name, value] of Object.entries(result.headers || {})) res.setHeader(name, value);
  return res.status(result.status).json(result.body);
}
