/* Mavan — AI creator matching for a job (POST /api/match). Shared by Vercel and Netlify.

   The team admin calls this with its own login token. Nothing here can see more
   than that login can: the job and creator data come from the database function
   public.match_context(), which only works for people in public.admins.

   How it ranks
     1. A simple points score (niche, platform, audience size, location, track record)
        sorts every approved creator, so there's always an answer, even without AI.
     2. If ANTHROPIC_API_KEY is set, Claude reads the job and the best candidates and
        returns a ranked list with a score, the reasons, any concerns and a content idea.
        Only what helps judge the fit is sent: no names, emails or profile links.
     3. The result is saved (public.save_matches) so the admin page can show it later.

   Environment variables (set on the host, never in the code):
     SUPABASE_URL, SUPABASE_ANON_KEY   same as /api/config
     ANTHROPIC_API_KEY                 optional. Without it, matching uses the points score.
     MATCH_MODEL                       optional. Default: claude-opus-5-5
*/

import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';
const MAX_CANDIDATES = 60;

const reply = (status, body) => ({ status, body });
const str = (v, max = 400) =>
  String(v ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, max);
const norm = (v) => String(v ?? '').toLowerCase().trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ---------- 1. points score ---------- */
export function ruleScore(c, job) {
  let score = 0;
  const why = [];
  const worry = [];
  const niches = (job.niches || []).filter(Boolean);
  const platforms = (job.platforms || []).filter(Boolean);
  const sizes = (job.audience_sizes || []).filter(Boolean);
  const place = norm(job.location);

  if (!niches.length) score += 15;
  else if (niches.some((n) => norm(n) === norm(c.niche))) {
    score += 35;
    why.push(`${c.niche} creator`);
  } else if (niches.some((n) => (norm(n).split(/[^a-z]+/)[0] || '#').length > 2 && `${norm(c.bio)} ${norm(c.niche)}`.includes(norm(n).split(/[^a-z]+/)[0]))) {
    score += 15;
    why.push('Posts about related topics');
  } else worry.push(`Niche is ${c.niche || 'not set'}`);

  // The main platform, plus any other profiles the creator added (with follower counts)
  const others = (Array.isArray(c.socials) ? c.socials : []).filter((x) => x && x.platform);
  const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
  if (!platforms.length) score += 10;
  else if (platforms.some((p) => norm(p) === norm(c.platform))) {
    score += 20;
    why.push(`Posts on ${c.platform}`);
  } else {
    const hit = others.find((x) => platforms.some((p) => norm(p) === norm(x.platform)));
    if (hit) {
      score += 18;
      why.push(`Also posts on ${hit.platform}${Number(hit.followers) > 0 ? ` (${fmt(Number(hit.followers))} followers)` : ''}`);
    } else worry.push(`Main platform is ${c.platform || 'not set'}`);
  }

  if (!sizes.length) score += 10;
  else if (sizes.includes(c.audience)) {
    score += 15;
    why.push(`${c.audience} audience`);
  } else score += 3;

  if (!place) score += 10;
  else {
    const parts = place.split(/,|\/|\band\b|\bor\b/).map((s) => s.trim()).filter((s) => s.length >= 3);
    if (parts.some((p) => norm(c.city).includes(p))) {
      score += 15;
      why.push(`Based in ${c.city}`);
    } else worry.push(`Based in ${c.city || 'an unknown place'}`);
  }

  const done = Number(c.completed) || 0;
  if (done) {
    score += Math.min(10, done * 3);
    why.push(`${done} finished deal${done === 1 ? '' : 's'} with us`);
  }
  if (c.rating) {
    score += (Number(c.rating) - 3) * 3;
    if (c.rating >= 4) why.push(`Team rating ${c.rating}/5`);
    if (c.rating <= 2) worry.push(`Team rating ${c.rating}/5`);
  }
  const reviewed = Number(c.videos_reviewed) || 0;
  if (reviewed >= 2 && (Number(c.approved_first_try) || 0) / reviewed >= 0.7) {
    score += 5;
    why.push('Videos usually approved first time');
  }
  const declined = Number(c.declined) || 0;
  if (declined) score -= Math.min(9, declined * 3);
  const active = Number(c.active) || 0;
  if (active >= 3) {
    score -= 5;
    worry.push(`Already has ${active} open offers`);
  }
  return {
    creator_id: c.id,
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasons: why.join('. ') || 'Approved creator',
    concerns: worry.join('. '),
    angle: '',
  };
}

/* ---------- 2. Claude ---------- */
const SCHEMA = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string' },
          score: { type: 'integer' },
          reasons: { type: 'string' },
          concerns: { type: 'string' },
          angle: { type: 'string' },
        },
        required: ['ref', 'score', 'reasons', 'concerns', 'angle'],
        additionalProperties: false,
      },
    },
  },
  required: ['matches'],
  additionalProperties: false,
};

const SYSTEM = `You help Mavan, a creator partnerships agency, pick which content creators should get a paid brand job.
You get the job (what the brand wants, who they need, the videos to make) and a list of approved creators.
Each creator has a short ref, their niche, main platform, audience size, their other platforms (with follower counts when known), city, a short bio, their usual rates,
their history with Mavan (finished deals, open offers, declined offers, how often videos are approved first time),
and optional private notes from the Mavan team (rating 1-5, tags, follower count, average views, notes).
"rule_score" is a simple points score the website already worked out; use your own judgement, it is only a hint.

Rank the creators who fit this job best. For each one give:
- score: 0-100. 90+ excellent fit, 70-89 strong, 50-69 possible, under 50 weak.
- reasons: one or two short sentences with the concrete facts that make them a fit.
- concerns: one short sentence on any risk (budget, location, workload, mismatch), or an empty string.
- angle: one short, specific video idea this creator could make for this job, in their style.
Only use facts that are in the data. Never invent follower counts, results or past work.
Use the refs exactly as given. Write in plain, friendly English.`;

async function aiRank({ job, brand, candidates, env, makeClient }) {
  const want = Math.min(candidates.length, Math.max(5, (Number(job.creator_count) || 1) * 3), 15);
  const refs = new Map();
  const people = candidates.map((c, k) => {
    const ref = `c${k + 1}`;
    refs.set(ref, c.id);
    return {
      ref,
      niche: str(c.niche, 80),
      platform: str(c.platform, 40),
      audience: str(c.audience, 40),
      other_platforms: (Array.isArray(c.socials) ? c.socials : []).slice(0, 12).map((x) => ({ platform: str(x.platform, 40), followers: Number(x.followers) > 0 ? Number(x.followers) : null })),
      city: str(c.city, 80),
      bio: str(c.bio, 600),
      rates: str(c.rates, 200),
      finished_deals: Number(c.completed) || 0,
      open_offers: Number(c.active) || 0,
      declined_offers: Number(c.declined) || 0,
      videos_reviewed: Number(c.videos_reviewed) || 0,
      approved_first_try: Number(c.approved_first_try) || 0,
      team_rating: c.rating ?? null,
      team_tags: (c.tags || []).slice(0, 10),
      followers: c.followers ?? null,
      avg_views: c.avg_views ?? null,
      team_notes: str(c.team_notes, 600),
      rule_score: c.rule_score,
    };
  });
  const input = {
    job: {
      brand: str(brand.name, 120),
      brand_industry: str(brand.industry, 80),
      brand_city: str(brand.city, 80),
      title: str(job.title, 160),
      goal: str(job.goal, 3000),
      product: str(job.product, 300),
      key_message: str(job.key_message, 1000),
      platforms: job.platforms || [],
      niches: job.niches || [],
      audience_sizes: job.audience_sizes || [],
      location: str(job.location, 120),
      creators_needed: Number(job.creator_count) || 1,
      fee_per_creator: `${Number(job.creator_fee) || 0} ${job.currency || 'USD'}`,
      videos: (job.videos || []).slice(0, 20),
    },
    creators: people,
  };

  const client = makeClient
    ? makeClient(env)
    : new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 55_000, maxRetries: 0 });
  const response = await client.beta.messages.create({
    model: env.MATCH_MODEL || MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Here is the job and the creators as JSON:\n\n${JSON.stringify(input)}\n\nReturn the best ${want} creators for this job, best first.`,
      },
    ],
  });
  if (response.stop_reason !== 'end_turn') throw new Error(`AI stopped early (${response.stop_reason})`);
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const parsed = JSON.parse(text);
  const seen = new Set();
  return (Array.isArray(parsed.matches) ? parsed.matches : [])
    .filter((m) => m && refs.has(m.ref) && !seen.has(m.ref) && seen.add(m.ref))
    .map((m) => ({
      creator_id: refs.get(m.ref),
      score: Math.max(0, Math.min(100, Math.round(Number(m.score) || 0))),
      reasons: str(m.reasons, 1000),
      concerns: str(m.concerns, 600),
      angle: str(m.angle, 600),
    }))
    .sort((a, b) => b.score - a.score);
}

/* ---------- Supabase calls, as the signed-in admin ---------- */
async function rpc(env, token, fn, args, fetchImpl) {
  const url = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const res = await fetchImpl(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error((data && data.message) || `Database error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * @param {{ method: string, authorization?: string|null, body: unknown, env: Record<string, string|undefined>,
 *           fetchImpl?: typeof fetch, makeClient?: (env: object) => any }} req
 */
export async function handleMatch({ method, authorization, body, env, fetchImpl = fetch, makeClient }) {
  if (method !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  const token = /^Bearer\s+([\w.-]{20,})$/i.exec(String(authorization || ''))?.[1];
  if (!token) return reply(401, { ok: false, error: 'Please log in again.' });
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(String(env.SUPABASE_URL || '').trim())) {
    return reply(500, { ok: false, error: 'Matching isn’t set up yet (SUPABASE_URL is missing).' });
  }
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const campaignId = body && typeof body === 'object' ? String(body.campaign_id || '') : '';
  if (!UUID.test(campaignId)) return reply(400, { ok: false, error: 'Missing job.' });

  let ctx;
  try {
    ctx = await rpc(env, token, 'match_context', { p_campaign: campaignId }, fetchImpl);
  } catch (err) {
    if (err.status === 401) return reply(401, { ok: false, error: 'Please log in again.' });
    return reply(403, { ok: false, error: str(err.message, 200) || 'Only the Mavan team can run matching.' });
  }
  const job = (ctx && ctx.campaign) || {};
  const brand = (ctx && ctx.brand) || {};
  const all = Array.isArray(ctx && ctx.creators) ? ctx.creators : [];
  const candidates = all
    .filter((c) => !c.already_offered)
    .map((c) => ({ ...c, rule_score: ruleScore(c, job).score }))
    .sort((a, b) => b.rule_score - a.rule_score)
    .slice(0, MAX_CANDIDATES);

  if (!candidates.length) {
    await rpc(env, token, 'save_matches', { p_campaign: campaignId, p_matches: [], p_source: 'rules' }, fetchImpl).catch(() => {});
    return reply(200, {
      ok: true,
      source: 'rules',
      matches: [],
      note: all.length ? 'Every approved creator already has this offer.' : 'No approved creators yet. Approve some creators first.',
    });
  }

  let matches;
  let source = 'rules';
  let note = '';
  if (env.ANTHROPIC_API_KEY || makeClient) {
    try {
      matches = await aiRank({ job, brand, candidates, env, makeClient });
      if (matches.length) source = 'ai';
    } catch (err) {
      const detail = err instanceof Anthropic.APIError ? `${err.status} ${err.name}` : err.name;
      console.error('Match: AI ranking failed, using the points score instead:', detail, str(err.message, 300));
      note = 'The AI couldn’t rank this job just now, so this list uses the points score. Try again in a minute.';
    }
  } else {
    note = 'Add ANTHROPIC_API_KEY in Vercel to turn on AI matching. This list uses the points score.';
  }
  if (source === 'rules') {
    matches = candidates.map((c) => ruleScore(c, job)).sort((a, b) => b.score - a.score).slice(0, 15);
  }

  try {
    await rpc(env, token, 'save_matches', { p_campaign: campaignId, p_matches: matches, p_source: source }, fetchImpl);
  } catch (err) {
    console.error('Match: could not save the matches', str(err.message, 300));
  }
  return reply(200, { ok: true, source, matches, note });
}
