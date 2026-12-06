/* Mavan — AI creator matching for a job (POST /api/match), used by the team admin.
   Logic in lib/match.js; Netlify uses netlify/functions/match.mjs. */

import { handleMatch } from '../lib/match.js';

export default async function handler(req, res) {
  const result = await handleMatch({
    method: req.method,
    authorization: req.headers.authorization,
    body: req.body,
    env: process.env,
  });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
}
