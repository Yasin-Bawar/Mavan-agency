/* Mavan — Claude connector (MCP) at /api/mcp?key=mvl_...
   Lets an AI assistant such as Claude Duet add the creators and brands it finds to the
   invite lists, check emails, and see how the lists are doing. Stateless MCP over HTTP
   (JSON-RPC in a POST). The key is made in the admin (Claude connector page); the database
   checks it (public.lead_api), so nothing secret is stored here.

   Env (Vercel): SUPABASE_URL, SUPABASE_ANON_KEY (already set for invites). */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER = { name: 'mavan-leads', title: 'Mavan leads', version: '1.0.0' };

const INSTRUCTIONS = `Mavan (www.mavan.app, Hamilton, Ontario) connects Canadian content creators with brands.
Use these tools to put people you find on Mavan's invite lists; the Mavan team's website then emails each one a personal invite.
- "creator" list: content creators (TikTok, Instagram, YouTube...) who could join Mavan for paid brand deals.
- "brand" list: businesses that could pay creators for content (restaurants, shops, salons, gyms, apps, local brands).
Rules: only add emails that are publicly listed for business (a social profile bio or the business's own website) or that the person gave to Mavan. Never guess, build or buy emails. Always say where they came from (source). Check emails first with check_emails to skip people already on a list.`;

const LEAD_PROPS = {
  email: { type: 'string', description: 'Their email address, exactly as published.' },
  first_name: { type: 'string', description: 'First name (or the name they go by). Used in the greeting.' },
  handle: { type: 'string', description: 'Creators: their @handle or profile link.' },
  platform: { type: 'string', description: 'Creators: main platform, e.g. TikTok, Instagram, YouTube.' },
  niche: { type: 'string', description: 'Creators: their niche (food, fitness...). Brands: their industry.' },
  city: { type: 'string', description: 'City they are based in.' },
  company: { type: 'string', description: 'Brands: the business name.' },
  website: { type: 'string', description: 'Brands: their website.' },
};

const TOOLS = [
  {
    name: 'add_leads',
    title: 'Add leads to an invite list',
    description:
      'Add creators or brands to a Mavan invite list (up to 200 per call, 1,000 a day). Each needs an email. People already on a list, who already joined, or who unsubscribed are skipped automatically. Only add emails published for business or given to Mavan, never guessed or bought.',
    inputSchema: {
      type: 'object',
      properties: {
        list: { type: 'string', enum: ['creator', 'brand'], description: '"creator" for content creators, "brand" for businesses.' },
        source: {
          type: 'string',
          enum: ['profile', 'website', 'shared'],
          description: 'Where the emails were found: "profile" = public social media bio, "website" = the business\'s own website, "shared" = they gave it to Mavan.',
        },
        note: { type: 'string', description: 'Optional short note for the team, e.g. "Hamilton restaurants from Google Maps, Dec 2026".' },
        leads: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'object', properties: LEAD_PROPS, required: ['email'] } },
      },
      required: ['list', 'source', 'leads'],
    },
    annotations: { title: 'Add leads', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'check_emails',
    title: 'Check emails',
    description: 'Check up to 500 emails before adding them: whether each is already on a list (and its status), already has a creator account or brand, or opted out of emails.',
    inputSchema: {
      type: 'object',
      properties: { emails: { type: 'array', minItems: 1, maxItems: 500, items: { type: 'string' } } },
      required: ['emails'],
    },
    annotations: { title: 'Check emails', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_summary',
    title: 'Invite list summary',
    description: 'How the creator and brand invite lists are doing: waiting to be sent, sent, joined, unsubscribed, failed, whether sending is on, and how many this link added today.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { title: 'List summary', readOnlyHint: true, openWorldHint: false },
  },
];

const sbBase = (env) => String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const sbKey = (env) => String(env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '').trim();
const anonHeaders = (env) => {
  const key = sbKey(env);
  return { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json' };
};

const KEY_RE = /^mvl_[a-f0-9]{64}$/;
export function keyFrom({ query, authorization }) {
  const q = String((query && (query.key || query.k)) || '').trim();
  if (KEY_RE.test(q)) return q;
  const b = /^Bearer\s+(\S+)$/i.exec(String(authorization || ''))?.[1] || '';
  return KEY_RE.test(b) ? b : '';
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const text = (obj, isError = false) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }], ...(isError ? { isError: true } : {}) });

async function callDb(env, fetchImpl, key, action, args) {
  const res = await fetchImpl(`${sbBase(env)}/rest/v1/rpc/lead_api`, {
    method: 'POST',
    headers: anonHeaders(env),
    body: JSON.stringify({ p_key: key, p_action: action, p_args: args || {} }),
  }).catch(() => null);
  if (!res) return { ok: false, error: 'Couldn’t reach the Mavan database. Try again in a minute.' };
  const raw = await res.text().catch(() => '');
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 404 || /could not find the function/i.test(raw)) return { ok: false, error: 'The Mavan database needs updating: run supabase/creators.sql in Supabase.' };
    return { ok: false, error: `The Mavan database answered ${res.status}.` };
  }
  return data && typeof data === 'object' ? data : { ok: false, error: 'Unexpected answer from the database.' };
}

function summarizeAdd(r) {
  if (!r.ok) return r.error;
  const lines = [`Added ${r.added} to the ${r.list} list (${r.ready_to_send} ready to be emailed).`];
  if (r.skipped_already_joined_or_unsubscribed) lines.push(`${r.skipped_already_joined_or_unsubscribed} were added but won't be emailed: they already joined or unsubscribed.`);
  if (r.skipped_already_on_a_list && r.skipped_already_on_a_list.length) lines.push(`Skipped ${r.skipped_already_on_a_list.length} already on a list: ${r.skipped_already_on_a_list.map((x) => `${x.email} (${x.list}, ${x.status})`).join(', ')}.`);
  if (r.skipped_invalid_email && r.skipped_invalid_email.length) lines.push(`Skipped ${r.skipped_invalid_email.length} invalid: ${r.skipped_invalid_email.join(', ')}.`);
  lines.push(r.sending_on ? 'Sending is on, so they will be emailed automatically.' : 'Sending is paused for this list: the team presses Start in the admin to email them.');
  return lines.join('\n');
}

async function handleOne(msg, ctx) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg && msg.id, -32600, 'Invalid request');
  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
  const isNote = id === undefined || id === null;
  if (method.startsWith('notifications/')) return null;
  if (method === 'initialize') {
    const want = String(params.protocolVersion || '');
    return ok(id, {
      protocolVersion: VERSIONS.includes(want) ? want : VERSIONS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER,
      instructions: INSTRUCTIONS,
    });
  }
  if (method === 'ping') return ok(id, {});
  if (method === 'tools/list') return ok(id, { tools: TOOLS });
  if (method === 'resources/list') return ok(id, { resources: [] });
  if (method === 'prompts/list') return ok(id, { prompts: [] });
  if (method === 'tools/call') {
    const name = String(params.name || '');
    const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    if (name === 'add_leads') {
      const r = await callDb(ctx.env, ctx.fetchImpl, ctx.key, 'add', { list: args.list, source: args.source, note: typeof args.note === 'string' ? args.note : '', leads: Array.isArray(args.leads) ? args.leads.slice(0, 201) : args.leads });
      return ok(id, { ...text(summarizeAdd(r), !r.ok), structuredContent: r });
    }
    if (name === 'check_emails') {
      const r = await callDb(ctx.env, ctx.fetchImpl, ctx.key, 'check', { emails: Array.isArray(args.emails) ? args.emails.slice(0, 500).map((e) => String(e)) : args.emails });
      return ok(id, { ...text(r.ok ? { results: r.results } : r.error, !r.ok), structuredContent: r });
    }
    if (name === 'list_summary') {
      const r = await callDb(ctx.env, ctx.fetchImpl, ctx.key, 'summary', {});
      return ok(id, { ...text(r.ok ? r : r.error, !r.ok), structuredContent: r });
    }
    return fail(id, -32602, `Unknown tool: ${name}`);
  }
  return isNote ? null : fail(id, -32601, `Method not found: ${method}`);
}

/**
 * @param {{ method: string, query?: Record<string, any>, authorization?: string, body: any, env: Record<string, string|undefined>, fetchImpl?: typeof fetch }} req
 * @returns {Promise<{ status: number, body: any, headers?: Record<string,string> }>}
 */
export async function handleMcp({ method, query, authorization, body, env, fetchImpl = fetch }) {
  if (method === 'OPTIONS') return { status: 204, body: null };
  if (method !== 'POST') return { status: 405, body: { error: 'Use POST (MCP over HTTP).' }, headers: { Allow: 'POST' } };
  const key = keyFrom({ query, authorization });
  if (!key) return { status: 401, body: fail(null, -32001, 'Add your connector key to the link: https://www.mavan.app/api/mcp?key=mvl_… (make one in the Mavan admin, Claude connector page).') };
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(sbBase(env)) || !sbKey(env)) return { status: 500, body: fail(null, -32002, 'The website is missing SUPABASE_URL / SUPABASE_ANON_KEY.') };
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return { status: 400, body: fail(null, -32700, 'Parse error') };
    }
  }
  const ctx = { env, fetchImpl, key };
  if (Array.isArray(body)) {
    if (!body.length || body.length > 20) return { status: 400, body: fail(null, -32600, 'Invalid batch') };
    const out = (await Promise.all(body.map((m) => handleOne(m, ctx)))).filter(Boolean);
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  const out = await handleOne(body, ctx);
  return out ? { status: 200, body: out } : { status: 202, body: null };
}
