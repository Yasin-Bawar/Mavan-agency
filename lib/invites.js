/* Mavan — creator invite emails, shared by the Netlify and Vercel functions.

   POST /api/invites   (team only: needs the admin's Supabase login token)
     { action: 'preview', template, id? }   -> { subject, html, text } (nothing is sent)
     { action: 'test',    template, id? }   -> sends one copy to the logged-in admin
     { action: 'send',    template, ids, limit? } -> sends up to 50 invites through Resend
   GET/POST /api/unsubscribe?t=<token>      (public: the link in every invite)

   Every invite carries who we are, the reason they got it, our postal address and a
   one-click unsubscribe (Canada's anti-spam law, and Gmail/Yahoo bulk-sender rules).
   The database (supabase/creators.sql) decides who may be emailed: never twice, never
   after an unsubscribe, never someone who already has an account.

   Environment variables (set on the host, never in the code):
     RESEND_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY   required
     NOTIFY_ADDRESS   required here. Your business postal address, shown in every invite.
     INVITE_FROM      optional. Default: NOTIFY_FROM or "Mavan Creators <creators@mavan.app>"
     NOTIFY_REPLY_TO  optional. Default: CONTACT_TO or hello@mavan.app
*/

const RESEND_BATCH = 'https://api.resend.com/emails/batch';
const RESEND_ONE = 'https://api.resend.com/emails';
const SITE = 'https://mavan.app';
const JOIN = `${SITE}/partners/creators/join/`;
const UNSUB = `${SITE}/api/unsubscribe`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BATCH = 50;

export const DEFAULT_TEMPLATE = {
  sender: 'The Mavan team',
  subject: 'An invite for {first_name|you}: paid brand deals with Mavan',
  body: `Hi {first_name|there},

I came across your {platform|} content and liked what you're making.

I'm reaching out from Mavan Creator Partnerships. We connect creators with local and Canadian brands that want paid Reels, TikToks and Stories. We find the brand, write a clear brief for every video and handle the agreement. You make the content and get paid.

It's free to join, with no fees or contracts. Small creators are welcome, and you see every offer in your dashboard before you say yes.

You can join in 2 minutes: {join_link}`,
};

const REASONS = {
  profile: (v) => `your business email is public on your ${v.platform || 'social media'} profile`,
  website: () => 'your email is listed on your website for collaborations',
  shared: () => 'you shared your email with us',
};

const reply = (status, body) => ({ status, body });
const str = (v, max = 300) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, max);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------- template ---------- */
const FIELDS = ['first_name', 'handle', 'platform', 'niche', 'city'];

/** Fill {key} and {key|fallback}. Missing values use the fallback (or nothing). */
function fill(text, v) {
  return text
    .replace(/\{(\w+)(?:\|([^{}]*))?\}/g, (m, key, fallback) => {
      if (key === 'join_link') return m; // replaced later, so it can become a real link
      if (!FIELDS.includes(key)) return m;
      return str(v[key], 120) || (fallback ?? '');
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ ([,.!?;:])/g, '$1');
}

export function cleanTemplate(t) {
  const o = t && typeof t === 'object' ? t : {};
  return {
    sender: str(o.sender, 80) || DEFAULT_TEMPLATE.sender,
    subject: str(o.subject, 160) || DEFAULT_TEMPLATE.subject,
    body: String(o.body ?? '').replace(/\r\n?/g, '\n').slice(0, 4000).trim() || DEFAULT_TEMPLATE.body,
  };
}

/** Build one invite. Footer (reason, address, unsubscribe) is always added. */
export function render(template, invite, env) {
  const t = cleanTemplate(template);
  const v = Object.fromEntries(FIELDS.map((k) => [k, str(invite[k], 120)]));
  const unsub = `${UNSUB}?t=${encodeURIComponent(invite.token || 'preview')}`;
  const reason = (REASONS[invite.source] || REASONS.profile)(v);
  const address = str(env.NOTIFY_ADDRESS, 200);

  const subject = fill(t.subject, v).replace(/\s+,/g, ',').replace(/,\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const body = fill(t.body, v);
  const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  const linkHtml = `<a href="${JOIN}" style="color:#e2531a;font-weight:600">${JOIN.replace('https://', '')}</a>`;
  const htmlParas = paras
    .map((p) => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, '<br>').replace(/\{join_link\}/g, linkHtml)}</p>`)
    .join('\n');
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#ffffff">
<div style="max-width:560px;margin:0 auto;padding:28px 20px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15.5px;line-height:1.6;color:#1f1f1d">
${htmlParas}
<p style="margin:22px 0 0"><a href="${JOIN}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#ff5a1f;color:#ffffff;font-weight:700;text-decoration:none">Join Mavan, it's free &rarr;</a></p>
<p style="margin:26px 0 0">${esc(t.sender)}<br><span style="color:#6b6b67">Mavan Creator Partnerships · <a href="mailto:hello@mavan.app" style="color:#6b6b67">hello@mavan.app</a></span></p>
<p style="margin:30px 0 0;padding-top:16px;border-top:1px solid #eee;font-size:12px;line-height:1.6;color:#8a8a85">
You're getting this one-time invite because ${esc(reason)}. Not interested? <a href="${unsub}" style="color:#8a8a85">Unsubscribe</a> and we won't email you again.${address ? `<br>Mavan · ${esc(address)}` : ''}
</p>
</div>
</body></html>`;
  const text = [
    paras.map((p) => p.replace(/\{join_link\}/g, JOIN)).join('\n\n'),
    '',
    `Join Mavan: ${JOIN}`,
    '',
    t.sender,
    'Mavan Creator Partnerships · hello@mavan.app',
    '',
    '---',
    `You're getting this one-time invite because ${reason}. Not interested? Unsubscribe: ${unsub}`,
    address ? `Mavan · ${address}` : '',
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { subject, html, text, unsub };
}

const mailFor = (env, to, mail) => ({
  from: env.INVITE_FROM || env.NOTIFY_FROM || 'Mavan Creators <creators@mavan.app>',
  to: [to],
  reply_to: env.NOTIFY_REPLY_TO || env.CONTACT_TO || 'hello@mavan.app',
  subject: mail.subject,
  html: mail.html,
  text: mail.text,
  headers: {
    'List-Unsubscribe': `<${mail.unsub}>, <mailto:hello@mavan.app?subject=unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  },
});

/* ---------- Supabase, as the signed-in admin ---------- */
const sbBase = (env) => String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const sbKey = (env) => String(env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '').trim();

async function rest(env, token, path, { method = 'GET', body, fetchImpl }) {
  const res = await fetchImpl(`${sbBase(env)}${path}`, {
    method,
    headers: { apikey: sbKey(env), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error((data && (data.message || data.msg)) || `Database error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}
const rpc = (env, token, fn, args, fetchImpl) => rest(env, token, `/rest/v1/rpc/${fn}`, { method: 'POST', body: args, fetchImpl });

const SAMPLE = { first_name: 'Sara', handle: '@sara.eats', platform: 'Instagram', niche: 'Food & drink', city: 'Halifax', source: 'profile', token: 'preview' };

/**
 * @param {{ method: string, authorization?: string|null, body: unknown, env: Record<string, string|undefined>, fetchImpl?: typeof fetch }} req
 */
export async function handleInvites({ method, authorization, body, env, fetchImpl = fetch }) {
  if (method !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  const token = /^Bearer\s+([\w.-]{20,})$/i.exec(String(authorization || ''))?.[1];
  if (!token) return reply(401, { ok: false, error: 'Please log in again.' });
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(sbBase(env)) || !sbKey(env)) {
    return reply(500, { ok: false, error: 'Invites aren’t set up yet: add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel.' });
  }
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== 'object') return reply(400, { ok: false, error: 'Invalid request.' });
  const action = str(body.action, 20);
  if (!['preview', 'test', 'send'].includes(action)) return reply(400, { ok: false, error: 'Unknown action.' });

  try {
    const isAdmin = await rpc(env, token, 'is_admin', {}, fetchImpl);
    if (isAdmin !== true) return reply(403, { ok: false, error: 'Only the Mavan team can send invites.' });
  } catch (err) {
    return reply(err.status === 401 ? 401 : 502, { ok: false, error: err.status === 401 ? 'Please log in again.' : 'Couldn’t reach the database. Try again.' });
  }

  const template = cleanTemplate(body.template);
  // A real invite to preview / test with (or a sample if none is chosen)
  let sample = SAMPLE;
  const oneId = str(body.id, 40);
  if (UUID.test(oneId)) {
    const rows = await rest(env, token, `/rest/v1/invites?id=eq.${oneId}&select=first_name,handle,platform,niche,city,source`, { fetchImpl }).catch(() => []);
    if (rows && rows[0]) sample = { ...rows[0], token: 'preview' };
  }

  if (action === 'preview') {
    const mail = render(template, sample, env);
    return reply(200, { ok: true, subject: mail.subject, html: mail.html, text: mail.text, missingAddress: !str(env.NOTIFY_ADDRESS) });
  }

  if (!env.RESEND_API_KEY) return reply(500, { ok: false, error: 'Add RESEND_API_KEY in Vercel to send invites.' });
  if (!str(env.NOTIFY_ADDRESS)) {
    return reply(400, { ok: false, error: 'Add your business postal address in Vercel as NOTIFY_ADDRESS first. The law requires it in every invite.' });
  }

  if (action === 'test') {
    let me;
    try {
      me = await rest(env, token, '/auth/v1/user', { fetchImpl });
    } catch {
      return reply(401, { ok: false, error: 'Please log in again.' });
    }
    const mail = render(template, sample, env);
    mail.subject = `[Test] ${mail.subject}`;
    const res = await fetchImpl(RESEND_ONE, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(mailFor(env, me.email, mail)),
    }).catch(() => null);
    if (!res || !res.ok) {
      const why = res ? await res.text().catch(() => '') : '';
      console.error('Invites: test send failed', res && res.status, why);
      return reply(502, { ok: false, error: resendError(res && res.status, why) });
    }
    return reply(200, { ok: true, to: me.email });
  }

  // send
  const ids = (Array.isArray(body.ids) ? body.ids : []).map((x) => str(x, 40)).filter((x) => UUID.test(x)).slice(0, 2000);
  if (!ids.length) return reply(400, { ok: false, error: 'Choose who to invite.' });
  const limit = Math.min(MAX_BATCH, Math.max(1, Math.round(Number(body.limit) || MAX_BATCH)));

  let claimed;
  try {
    claimed = await rpc(env, token, 'claim_invites', { p_ids: ids, p_limit: limit }, fetchImpl);
  } catch (err) {
    return reply(502, { ok: false, error: str(err.message, 200) || 'Couldn’t reach the database.' });
  }
  if (!Array.isArray(claimed) || !claimed.length) return reply(200, { ok: true, sent: 0, failed: 0, note: 'Nobody left to send to in this list.' });

  const emails = claimed.map((inv) => mailFor(env, inv.email, render(template, inv, env)));
  let results;
  try {
    const res = await fetchImpl(RESEND_BATCH, {
      method: 'POST',
      // No retry key needed: claim_invites already stops the same people being sent twice
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(emails),
    });
    const raw = await res.text();
    if (!res.ok) {
      console.error('Invites: Resend batch failed', res.status, raw);
      const msg = resendError(res.status, raw);
      results = claimed.map((c) => ({ id: c.id, ok: false, error: msg }));
    } else {
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      const sentIds = Array.isArray(data && data.data) ? data.data : [];
      const errs = Array.isArray(data && data.errors) ? data.errors : [];
      const errAt = new Map(errs.map((e) => [Number(e.index), str(e.message, 300)]));
      results = claimed.map((c, i) => (errAt.has(i) ? { id: c.id, ok: false, error: errAt.get(i) } : { id: c.id, ok: sentIds.length ? true : false, error: sentIds.length ? '' : 'Resend didn’t confirm this email' }));
    }
  } catch (err) {
    console.error('Invites: request to Resend failed', err);
    results = claimed.map((c) => ({ id: c.id, ok: false, error: 'Couldn’t reach Resend. Try again.' }));
  }

  try {
    await rpc(env, token, 'finish_invites', { p_results: results }, fetchImpl);
  } catch (err) {
    console.error('Invites: could not record results', err);
  }
  const sent = results.filter((r) => r.ok).length;
  return reply(200, { ok: true, sent, failed: results.length - sent, error: sent ? '' : (results[0] && results[0].error) || '' });
}

function resendError(status, raw) {
  const msg = (() => {
    try {
      return JSON.parse(raw).message || '';
    } catch {
      return '';
    }
  })();
  if (/domain.*not verified|verify a domain/i.test(msg)) return 'Your sending domain isn’t verified in Resend yet. Verify it in Resend > Domains.';
  if (status === 429) return 'Resend’s sending limit was reached. Wait a minute and try again.';
  if (status === 401 || status === 403) return 'Resend refused the key. Check RESEND_API_KEY in Vercel.';
  return str(msg, 200) || `Resend error ${status || ''}`.trim();
}

/* ---------- unsubscribe (public) ---------- */
const page = (title, text, form = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Mavan</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#faf7f4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141414">
<main style="max-width:420px;margin:24px;padding:34px;border-radius:24px;background:#fff;border:1px solid #efe7e1;text-align:center">
<p style="margin:0 0 18px;font-weight:700;font-size:18px">mavan</p>
<h1 style="margin:0;font-size:24px;letter-spacing:-0.02em">${esc(title)}</h1>
<p style="margin:12px 0 0;color:#6b6b67;line-height:1.6">${text}</p>${form}
</main></body></html>`;

/**
 * @param {{ method: string, query: Record<string, any>, env: Record<string, string|undefined>, fetchImpl?: typeof fetch }} req
 * @returns {Promise<{ status: number, html: string }>}
 */
export async function handleUnsubscribe({ method, query, env, fetchImpl = fetch }) {
  const t = str(query && query.t, 40);
  if (!UUID.test(t)) return { status: 400, html: page('Link not recognised', 'This unsubscribe link looks incomplete. Reply to our email with “unsubscribe” and we’ll remove you.') };
  if (method === 'GET' || method === 'HEAD') {
    // A button, so link scanners that open every URL don't unsubscribe people by accident
    return {
      status: 200,
      html: page('Unsubscribe from Mavan invites?', 'We won’t email you again.', `<form method="post" action="?t=${t}" style="margin:22px 0 0"><button type="submit" style="padding:13px 22px;border:0;border-radius:999px;background:#141414;color:#fff;font:inherit;font-weight:700;cursor:pointer">Unsubscribe</button></form>`),
    };
  }
  if (method !== 'POST') return { status: 405, html: page('Not allowed', 'Please use the link in the email.') };
  try {
    const res = await fetchImpl(`${sbBase(env)}/rest/v1/rpc/unsubscribe_invite`, {
      method: 'POST',
      headers: { apikey: sbKey(env), Authorization: `Bearer ${sbKey(env)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: t }),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const ok = await res.json();
    if (ok !== true) return { status: 200, html: page('Already done', 'This address isn’t on our invite list. You won’t get more invites from us.') };
    return { status: 200, html: page('You’re unsubscribed', 'You won’t get any more invites from Mavan. Sorry for the bother.') };
  } catch (err) {
    console.error('Unsubscribe failed', err);
    return { status: 502, html: page('Something went wrong', 'Please try again, or reply to our email with “unsubscribe” and we’ll remove you by hand.') };
  }
}
