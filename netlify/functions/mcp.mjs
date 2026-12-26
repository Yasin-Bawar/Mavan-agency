/* Mavan — Claude connector (MCP) at /api/mcp?key=mvl_... Logic in lib/mcp.js. */

import { handleMcp } from '../../lib/mcp.js';

export default async (req) => {
  const url = new URL(req.url);
  const result = await handleMcp({
    method: req.method,
    query: Object.fromEntries(url.searchParams),
    authorization: req.headers.get('authorization'),
    body: req.method === 'POST' ? await req.text() : null,
    env: process.env,
  });
  const headers = { 'Cache-Control': 'no-store', ...(result.headers || {}) };
  if (result.body === null) return new Response(null, { status: result.status, headers });
  return Response.json(result.body, { status: result.status, headers });
};

export const config = { path: '/api/mcp' };
