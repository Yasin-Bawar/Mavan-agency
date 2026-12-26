/* Mavan — Claude connector (MCP) at /api/mcp?key=mvl_... Logic in lib/mcp.js. */

import { handleMcp } from '../lib/mcp.js';

export default async function handler(req, res) {
  const result = await handleMcp({
    method: req.method,
    query: req.query,
    authorization: req.headers.authorization,
    body: req.body,
    env: process.env,
  });
  res.setHeader('Cache-Control', 'no-store');
  Object.entries(result.headers || {}).forEach(([k, v]) => res.setHeader(k, v));
  if (result.body === null) return res.status(result.status).end();
  return res.status(result.status).json(result.body);
}
