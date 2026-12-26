/* Mavan — invite emails to creators and to brands, shared by the Netlify and Vercel functions.
   Each invite row has a kind ('creator' or 'brand'): it picks the default email, the link
   (the creators or the brands page) and the sender.

   POST /api/invites   (team only: needs the admin's Supabase login token)
     { action: 'preview', template, id? }   -> { subject, html, text } (nothing is sent)
     { action: 'test',    template, id? }   -> sends one copy to the logged-in admin
     { action: 'send',    template, ids, limit? } -> sends up to 100 invites through Resend
   POST /api/invites   (the database only: header x-notify-secret = NOTIFY_SECRET)
     { action: 'deliver', template, invites } -> automatic sending. Every minute (and the
       moment Start is pressed) the database (private.invite_tick in supabase/creators.sql)
       hands over everything left of today's limit, up to 100 per request; this sends them
       in one Resend batch and reports back with record_invite_results.
   GET/POST /api/unsubscribe?t=<token>      (public: the link in every invite)

   Keeping invites out of spam: one personal, plain email per person (no images, no
   tracking pixels, a single link), a real reply-to, one-click unsubscribe headers, emails
   whose domain can't receive mail are skipped before sending, and the database warms the
   domain up slowly and pauses sending when bounces or spam reports pile up.

   Every invite carries who we are, the reason they got it, our postal address and a
   one-click unsubscribe (Canada's anti-spam law, and Gmail/Yahoo bulk-sender rules).
   The database (supabase/creators.sql) decides who may be emailed: never twice, never
   after an unsubscribe, never someone who already has an account.

   Environment variables (set on the host, never in the code):
     RESEND_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY   required
     RESEND_API_KEY_2 optional. A second Resend account, for senders set to "Account 2" on the Senders page
     NOTIFY_ADDRESS   required here. Your business postal address, shown in every invite.
     INVITE_FROM      optional. Default: NOTIFY_FROM or "Mavan Creators <creators@mavan.app>"
     INVITE_FROM_BRANDS optional. Default: "Mavan Creator Partnerships <partners@mavan.app>"
     NOTIFY_REPLY_TO  optional. Default: CONTACT_TO or hello@mavan.app
     NOTIFY_SECRET    needed for automatic sending (the same value as the database's notify_secret)
*/

import { resolveMx, resolve4, resolve6 } from 'node:dns/promises';
import { timingSafeEqual } from 'node:crypto';

const RESEND_BATCH = 'https://api.resend.com/emails/batch';
const RESEND_ONE = 'https://api.resend.com/emails';
// www: mavan.app redirects to www.mavan.app, and servers posting here don't follow redirects
const SITE = 'https://www.mavan.app';
// The link in every invite: the creators page, or the brands page for brand invites
const JOINS = { creator: 'https://www.mavan.app/partners/creators/', brand: 'https://www.mavan.app/partners/brands/' };
const kindOf = (k) => (k === 'brand' ? 'brand' : 'creator');
const UNSUB = `${SITE}/api/unsubscribe`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BATCH = 100;
const MAX_DELIVER = 100; // Resend takes at most 100 emails in one batch request

export const DEFAULT_TEMPLATE = {
  sender: 'The Mavan team',
  subject: '{first_name|Quick question}: paid brand deals for your content?',
  body: `Hi {first_name|there},

I came across your {platform|} content and liked what you're making. I think the right brands would too.

I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We bring you paid marketing campaigns from local and Canadian brands (Reels, TikToks and Stories), each with a clear brief. You make the content and get paid.

Here's the best part: you only pay us when a deal is closed. No deal, no payment. You see every offer before you say yes, and saying no costs you nothing.

Small creators are welcome too.

If that sounds good, you can join in 2 minutes: {join_link}

Or just reply to this email with any questions. I read every reply.`,
};

// Keep in step with BRAND_TEMPLATE in assets/js/admin-app.js
export const BRAND_TEMPLATE = {
  sender: 'The Mavan team',
  subject: 'Creators for {company|your brand}?',
  body: `Hi there,

I came across {company|your business} and think local creators could do great things for it.

I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We match brands with Canadian content creators who make Reels, TikToks and Stories that get people talking. You tell us your goal and budget, we find the right creators, write a clear brief and handle the back-and-forth.

You approve every creator before anything starts. There's no sign-up fee or monthly retainer: we only earn a commission when a deal goes ahead.

Would it help if I sent over a few creators who'd be a good fit for {company|your brand}? You can see how it works here: {join_link}

Or just reply to this email. I read every reply.`,
};
const DEFAULTS = { creator: DEFAULT_TEMPLATE, brand: BRAND_TEMPLATE };

const REASONS = {
  creator: {
    profile: (v) => `your business email is public on your ${v.platform || 'social media'} profile`,
    website: () => 'your email is listed on your website for collaborations',
    shared: () => 'you shared your email with us',
  },
  brand: {
    profile: () => 'your business email is public on your social media profile',
    website: () => 'your email is listed on your business website',
    shared: () => 'you shared your email with us',
  },
};

const reply = (status, body) => ({ status, body });
const str = (v, max = 300) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, max);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------- template ---------- */
// {industry} is the brand list's name for the niche column
const FIELDS = ['first_name', 'handle', 'platform', 'niche', 'city', 'company', 'website', 'industry'];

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

/* Emails saved before Dec 2026 said "free to join, with no fees or contracts" and
   "handle the agreement". The team now covers terms in person, so those lines are
   taken out of every invite, and the old intro gains where Mavan is based.
   Keep in step with freshenBody in assets/js/admin-app.js and the update in creators.sql. */
export function freshenBody(body) {
  return String(body ?? '')
    .replace("I'm reaching out from Mavan Creator Partnerships. We connect", "I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We connect")
    .replace('We find the brand, write a clear brief for every video and handle the agreement.', 'We find the brand and write a clear brief for every video.')
    .replace(/It[’']s free to join, with no fees or contracts\.\s*/g, '')
    .replace(/,?\s*with no fees or contracts/gi, '');
}

// Earlier default emails. A saved email that is still one of these (unedited) gets the
// current default. Keep in step with assets/js/admin-app.js.
export const OLD_SUBJECTS = ['An invite for {first_name|you}: paid brand deals with Mavan'];
export const OLD_BODIES = [`Hi {first_name|there},

I came across your {platform|} content and liked what you're making.

I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We connect creators with local and Canadian brands that want paid Reels, TikToks and Stories. We find the brand and write a clear brief for every video. You make the content and get paid.

Small creators are welcome, and you see every offer in your dashboard before you say yes.

You can join in 2 minutes: {join_link}`];
const same = (a, b) => String(a).replace(/\s+/g, ' ').trim() === String(b).replace(/\s+/g, ' ').trim();

const brandGreeting = (body) => String(body).replace(/^(\s*(?:hi|hello|hey|dear))\s+\{first_name(?:\|[^{}]*)?\}/i, '$1 there');

export function cleanTemplate(t, kind = 'creator') {
  const o = t && typeof t === 'object' ? t : {};
  const def = DEFAULTS[kindOf(kind)];
  const old = kindOf(kind) === 'creator';
  const subject = str(o.subject, 160);
  const raw = String(o.body ?? '').replace(/\r\n?/g, '\n').slice(0, 4000);
  // Brand invites always open with "Hi there," (keep in step with brandGreeting in admin-app.js)
  const body = (old ? freshenBody(raw) : brandGreeting(raw)).trim();
  return {
    sender: str(o.sender, 80) || def.sender,
    subject: !subject || (old && OLD_SUBJECTS.some((x) => same(x, subject))) ? def.subject : subject,
    body: !body || (old && OLD_BODIES.some((x) => same(x, body))) ? def.body : body,
  };
}

/** Build one invite. Footer (reason, address, unsubscribe) is always added. */
export function render(template, invite, env) {
  const kind = kindOf(invite.kind);
  const JOIN = JOINS[kind];
  const t = cleanTemplate(template, kind);
  const v = Object.fromEntries(FIELDS.map((k) => [k, str(invite[k === 'industry' ? 'niche' : k], 120)]));
  const unsub = `${UNSUB}?t=${encodeURIComponent(invite.token || 'preview')}`;
  const reason = (REASONS[kind][invite.source] || REASONS[kind].profile)(v);
  const address = str(env.NOTIFY_ADDRESS, 200);

  const subject = fill(t.subject, v).replace(/\s+,/g, ',').replace(/,\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const body = fill(t.body, v);
  const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  // One plain link (no buttons or images): personal-looking emails land in the main inbox
  const hasLink = /\{join_link\}/.test(body);
  const linkHtml = `<a href="${JOIN}" style="color:#e2531a">${JOIN.replace('https://', '')}</a>`;
  const htmlParas = paras
    .map((p) => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, '<br>').replace(/\{join_link\}/g, linkHtml)}</p>`)
    .join('\n');
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#ffffff">
<div style="max-width:560px;margin:0 auto;padding:28px 20px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15.5px;line-height:1.6;color:#1f1f1d">
${htmlParas}
${hasLink ? '' : `<p style="margin:0 0 16px">${kind === 'brand' ? 'See how it works' : 'Join here'}: ${linkHtml}</p>\n`}<p style="margin:22px 0 0">${esc(t.sender)}<br><span style="color:#6b6b67">Mavan Creator Partnerships · Hamilton, Ontario, Canada · <a href="mailto:hello@mavan.app" style="color:#6b6b67">hello@mavan.app</a></span></p>
<p style="margin:30px 0 0;padding-top:16px;border-top:1px solid #eee;font-size:12px;line-height:1.6;color:#8a8a85">
You're getting this one-time invite because ${esc(reason)}. Not interested? <a href="${unsub}" style="color:#8a8a85">Unsubscribe</a> and we won't email you again.${address ? `<br>Mavan · ${esc(address)}` : ''}
</p>
</div>
</body></html>`;
  const text = [
    paras.map((p) => p.replace(/\{join_link\}/g, JOIN)).join('\n\n'),
    '',
    hasLink ? '' : `${kind === 'brand' ? 'See how it works' : 'Join here'}: ${JOIN}\n`,
    t.sender,
    'Mavan Creator Partnerships · Hamilton, Ontario, Canada · hello@mavan.app',
    '',
    '---',
    `You're getting this one-time invite because ${reason}. Not interested? Unsubscribe: ${unsub}`,
    address ? `Mavan · ${address}` : '',
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { subject, html, text, unsub, kind };
}

/** A sender chosen on the Senders page: { from_name, email, reply_to } (null = the default address). */
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
export function cleanSender(x) {
  if (!x || typeof x !== 'object') return null;
  const email = str(x.email, 120).toLowerCase();
  const name = str(x.from_name, 60).replace(/[<>"\r\n]/g, '').trim();
  const replyTo = str(x.reply_to, 120).toLowerCase();
  if (!EMAIL_RE.test(email) || !name) return null;
  return { from: `${name} <${email}>`, reply_to: EMAIL_RE.test(replyTo) ? replyTo : '', account: Number(x.account) === 2 ? 2 : 1 };
}

/** The Resend key for a sender's account (1 = RESEND_API_KEY, 2 = RESEND_API_KEY_2), and its name for messages. */
const keyName = (sender) => (sender && sender.account === 2 ? 'RESEND_API_KEY_2' : 'RESEND_API_KEY');
const resendKey = (env, sender) => String(env[keyName(sender)] || '').trim();

const mailFor = (env, to, mail, sender = null) => ({
  from:
    (sender && sender.from) ||
    (mail.kind === 'brand'
      ? env.INVITE_FROM_BRANDS || 'Mavan Creator Partnerships <partners@mavan.app>'
      : env.INVITE_FROM || env.NOTIFY_FROM || 'Mavan Creators <creators@mavan.app>'),
  to: [to],
  reply_to: (sender && sender.reply_to) || env.NOTIFY_REPLY_TO || env.CONTACT_TO || 'hello@mavan.app',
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
// Calls as the public (anon) role. Newer sb_publishable_ keys aren't JWTs, so they go in apikey only.
const anonHeaders = (env) => {
  const key = sbKey(env);
  return { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json' };
};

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

const SAMPLES = {
  creator: { first_name: 'Sara', handle: '@sara.eats', platform: 'Instagram', niche: 'Food & drink', city: 'Halifax', source: 'profile', token: 'preview', kind: 'creator' },
  brand: { first_name: 'Maria', company: 'Bella Napoli', website: 'https://example.com', niche: 'Restaurant', city: 'Hamilton', source: 'website', token: 'preview', kind: 'brand' },
};

/**
 * @param {{ method: string, authorization?: string|null, notifySecret?: string|null, body: unknown, env: Record<string, string|undefined>, fetchImpl?: typeof fetch, lookupDomain?: (domain: string) => Promise<boolean> }} req
 */
export async function handleInvites({ method, authorization, notifySecret, body, env, fetchImpl = fetch, lookupDomain = domainTakesMail }) {
  if (method !== 'POST') return reply(405, { ok: false, error: 'Use POST.' });
  if (notifySecret) return deliver({ notifySecret, body, env, fetchImpl, lookupDomain });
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
  if (!['preview', 'test', 'send', 'accounts'].includes(action)) return reply(400, { ok: false, error: 'Unknown action.' });

  try {
    const isAdmin = await rpc(env, token, 'is_admin', {}, fetchImpl);
    if (isAdmin !== true) return reply(403, { ok: false, error: 'Only the Mavan team can send invites.' });
  } catch (err) {
    return reply(err.status === 401 ? 401 : 502, { ok: false, error: err.status === 401 ? 'Please log in again.' : 'Couldn’t reach the database. Try again.' });
  }

  if (action === 'accounts') return reply(200, { ok: true, accounts: { 1: !!resendKey(env, null), 2: !!resendKey(env, { account: 2 }) } });

  const kind = kindOf(body.kind);
  const template = cleanTemplate(body.template, kind);
  // A real invite to preview / test with (or a sample if none is chosen)
  let sample = SAMPLES[kind];
  const oneId = str(body.id, 40);
  if (UUID.test(oneId)) {
    const rows = await rest(env, token, `/rest/v1/invites?id=eq.${oneId}&select=first_name,handle,platform,niche,city,source,kind,company,website`, { fetchImpl }).catch(() => []);
    if (rows && rows[0]) sample = { ...rows[0], token: 'preview' };
  }

  // The address to send from (Senders page); none = the website's default
  let sender = null;
  const senderId = str(body.sender_id, 40);
  if (action !== 'preview' && UUID.test(senderId)) {
    let rows = await rest(env, token, `/rest/v1/invite_senders?id=eq.${senderId}&select=from_name,email,reply_to,active,account`, { fetchImpl }).catch(() => null);
    // Before the latest creators.sql there's no account column: every sender uses account 1
    if (!rows) rows = await rest(env, token, `/rest/v1/invite_senders?id=eq.${senderId}&select=from_name,email,reply_to,active`, { fetchImpl }).catch(() => null);
    if (!rows || !rows[0]) return reply(400, { ok: false, error: 'That sender was removed. Choose another one.' });
    if (!rows[0].active && action === 'send') return reply(400, { ok: false, error: `${rows[0].email} is turned off in Senders.` });
    sender = cleanSender(rows[0]);
  }

  if (action === 'preview') {
    const mail = render(template, sample, env);
    return reply(200, { ok: true, subject: mail.subject, html: mail.html, text: mail.text, missingAddress: !str(env.NOTIFY_ADDRESS) });
  }

  const apiKey = resendKey(env, sender);
  if (!apiKey) {
    return reply(500, { ok: false, error: sender && sender.account === 2 ? 'This sender uses Resend account 2: add its key in Vercel as RESEND_API_KEY_2, then redeploy.' : 'Add RESEND_API_KEY in Vercel to send invites.' });
  }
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
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(mailFor(env, me.email, mail, sender)),
    }).catch(() => null);
    if (!res || !res.ok) {
      const why = res ? await res.text().catch(() => '') : '';
      console.error('Invites: test send failed', res && res.status, why);
      return reply(502, { ok: false, error: resendError(res && res.status, why, keyName(sender)) });
    }
    return reply(200, { ok: true, to: me.email, from: sender ? sender.from : '' });
  }

  // send
  const ids = (Array.isArray(body.ids) ? body.ids : []).map((x) => str(x, 40)).filter((x) => UUID.test(x)).slice(0, 2000);
  if (!ids.length) return reply(400, { ok: false, error: 'Choose who to invite.' });
  const limit = Math.min(MAX_BATCH, Math.max(1, Math.round(Number(body.limit) || MAX_BATCH)));

  let claimed;
  try {
    claimed = await rpc(env, token, 'claim_invites', UUID.test(senderId) ? { p_ids: ids, p_limit: limit, p_sender: senderId } : { p_ids: ids, p_limit: limit }, fetchImpl);
  } catch (err) {
    return reply(502, { ok: false, error: str(err.message, 200) || 'Couldn’t reach the database.' });
  }
  if (!Array.isArray(claimed) || !claimed.length) return reply(200, { ok: true, sent: 0, failed: 0, note: 'Nobody left to send to in this list.' });

  const emails = claimed.map((inv) => mailFor(env, inv.email, render(template, inv, env), sender));
  let results;
  try {
    const res = await fetchImpl(RESEND_BATCH, {
      method: 'POST',
      // No retry key needed: claim_invites already stops the same people being sent twice
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(emails),
    });
    const raw = await res.text();
    if (!res.ok) {
      console.error('Invites: Resend batch failed', res.status, raw);
      const msg = resendError(res.status, raw, keyName(sender));
      results = claimed.map((c) => ({ id: c.id, ok: false, error: msg }));
    } else {
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      results = batchResults(claimed, data);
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

/** Match Resend's batch reply to the people in it (ids come back in the same order). */
function batchResults(people, data) {
  const sentIds = Array.isArray(data && data.data) ? data.data : [];
  const errs = Array.isArray(data && data.errors) ? data.errors : [];
  const errAt = new Map(errs.map((e) => [Number(e.index), str(e.message, 300)]));
  let k = 0;
  return people.map((c, i) => {
    if (errAt.has(i)) return { id: c.id, ok: false, error: errAt.get(i) };
    const got = sentIds[errs.length ? k++ : i];
    if (!sentIds.length) return { id: c.id, ok: false, error: 'Resend didn’t confirm this email' };
    return { id: c.id, ok: true, error: '', resend_id: str(got && got.id, 100) };
  });
}

/** Can this email's domain receive mail? (No MX and no address = a made-up or dead domain.) */
const domainCache = new Map();
export async function domainTakesMail(domain) {
  if (domainCache.has(domain)) return domainCache.get(domain);
  let ok = true;
  try {
    const mx = await resolveMx(domain);
    ok = mx.some((r) => r.exchange && r.exchange !== '.');
  } catch (e) {
    // No MX record: mail can still go to the domain's own address. Any other DNS error: don't hold it back.
    if (e && ['ENOTFOUND', 'ENODATA', 'ENONAME'].includes(e.code)) {
      const a = await Promise.any([resolve4(domain), resolve6(domain)]).catch(() => null);
      ok = !!(a && a.length);
    }
  }
  domainCache.set(domain, ok);
  return ok;
}

const sameSecret = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};

/* ---------- automatic sending (called by the database) ---------- */
async function deliver({ notifySecret, body, env, fetchImpl, lookupDomain }) {
  if (!env.NOTIFY_SECRET || !sameSecret(notifySecret, env.NOTIFY_SECRET)) return reply(401, { ok: false, error: 'Not allowed.' });
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(sbBase(env)) || !sbKey(env)) return reply(500, { ok: false, error: 'SUPABASE_URL / SUPABASE_ANON_KEY missing.' });
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== 'object' || !['deliver', 'ping'].includes(body.action)) return reply(400, { ok: false, error: 'Invalid request.' });
  if (body.action === 'ping') return ping({ env, fetchImpl, senders: Array.isArray(body.senders) ? body.senders.slice(0, 20) : [] });
  const given = Array.isArray(body.invites) ? body.invites.slice(0, MAX_DELIVER) : [];
  const valid = (p) => p && UUID.test(str(p.id, 40)) && UUID.test(str(p.token, 40)) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(p.email, 200));
  const people = given.filter(valid);
  // Rows that came in broken can't be sent: say so instead of leaving them hanging
  const broken = given.filter((p) => p && UUID.test(str(p.id, 40)) && !valid(p)).map((p) => ({ id: p.id, ok: false, error: 'This row has no valid email, so it wasn’t sent.' }));
  if (!people.length) return reply(200, { ok: true, sent: 0, results: broken });
  const sender = cleanSender(body.sender);
  const template = cleanTemplate(body.template, body.kind || people[0].kind);

  // Tell the database what happened. The same results also go back in this reply, so the
  // database can read them from there if this call doesn't get through.
  let reported = { ok: false, detail: '' };
  const report = async (results) => {
    const res = await fetchImpl(`${sbBase(env)}/rest/v1/rpc/record_invite_results`, {
      method: 'POST',
      headers: anonHeaders(env),
      body: JSON.stringify({ p_secret: env.NOTIFY_SECRET, p_results: results }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    const text = res.ok ? '' : await res.text().catch(() => '');
    if (!res.ok) console.error('Invites: could not record results', res.status, text);
    reported = { ok: !!res.ok, detail: res.ok ? '' : `${res.status} ${str(text, 200)}`.trim() };
  };

  // These can't be sent: say why, and stop the whole run when the problem affects every email
  const stopAll = async (error) => {
    const results = [...people.map((p) => ({ id: p.id, ok: false, error, stop: true })), ...broken];
    await report(results);
    return reply(200, { ok: false, error, results, reported: reported.ok });
  };
  const apiKey = resendKey(env, sender);
  if (!apiKey) return stopAll(sender && sender.account === 2 ? 'This sender uses Resend account 2: add its key in Vercel as RESEND_API_KEY_2, then redeploy and press Start again.' : 'Add RESEND_API_KEY in Vercel to send invites.');
  if (!str(env.NOTIFY_ADDRESS)) return stopAll('Add your business postal address in Vercel as NOTIFY_ADDRESS. The law requires it in every invite.');

  // Skip addresses whose domain can't receive email (they would bounce and hurt the domain)
  const checks = await Promise.all(
    people.map((p) => {
      const domain = str(p.email, 200).split('@').pop().toLowerCase();
      return Promise.race([lookupDomain(domain), new Promise((r) => setTimeout(() => r(true), 4000))]).catch(() => true);
    }),
  );
  // If even gmail.com looks dead, it's the DNS lookup that's broken here: don't skip anyone
  if (checks.includes(false) && !(await lookupDomain('gmail.com').catch(() => false))) checks.fill(true);
  const skipped = people.filter((_, i) => !checks[i]).map((p) => ({ id: p.id, ok: false, error: 'This email’s domain doesn’t accept mail, so it wasn’t sent.' }));
  const go = people.filter((_, i) => checks[i]);

  let results = [];
  if (go.length) {
    try {
      const res = await fetchImpl(RESEND_BATCH, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(go.map((p) => mailFor(env, p.email, render(template, p, env), sender))),
      });
      const raw = await res.text();
      if (!res.ok) {
        console.error('Invites: Resend batch failed', res.status, raw);
        const error = resendError(res.status, raw, keyName(sender));
        const quota = /daily|monthly|quota/i.test(raw);
        const stop = res.status === 401 || res.status === 403 || quota || /domain/i.test(error);
        const retry = !stop && (res.status === 429 || res.status >= 500);
        results = go.map((p) => ({ id: p.id, ok: false, error, stop, retry }));
      } else {
        let data = null;
        try {
          data = JSON.parse(raw);
        } catch {
          data = null;
        }
        results = batchResults(go, data);
      }
    } catch (err) {
      console.error('Invites: request to Resend failed', err);
      results = go.map((p) => ({ id: p.id, ok: false, error: 'Couldn’t reach Resend.', retry: true }));
    }
  }
  // Put a stop flag first so the database can pause with the reason
  const all = [...results, ...skipped, ...broken];
  await report(all);
  const sent = all.filter((r) => r.ok).length;
  return reply(200, { ok: true, sent, failed: all.length - sent, results: all, reported: reported.ok, reportError: reported.detail });
}

/* ---------- "Check sending setup" (called by the database, like automatic sending) ---------- */
async function ping({ env, fetchImpl, senders = [] }) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  add('The database reached the website', true, 'Its secret matches NOTIFY_SECRET in Vercel.');

  const sbOk = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(sbBase(env)) && !!sbKey(env);
  if (!sbOk) {
    add('The website can report back to the database', false, 'Add SUPABASE_URL and SUPABASE_ANON_KEY (the publishable key) in Vercel, then redeploy.');
  } else {
    const res = await fetchImpl(`${sbBase(env)}/rest/v1/rpc/record_invite_results`, {
      method: 'POST',
      headers: anonHeaders(env),
      body: JSON.stringify({ p_secret: env.NOTIFY_SECRET, p_results: [] }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    const text = res.ok ? '' : str(await res.text().catch(() => ''), 300);
    add(
      'The website can report back to the database',
      !!res.ok,
      res.ok
        ? 'Works.'
        : res.status === 401 || /api key/i.test(text)
          ? `Supabase refused the key (${res.status}). Put the project’s publishable (anon) key in Vercel as SUPABASE_ANON_KEY, then redeploy.`
          : res.status === 404 || /could not find the function/i.test(text)
            ? 'The database is missing record_invite_results. Run supabase/creators.sql again.'
            : `Supabase answered ${res.status}: ${text}`,
    );
  }

  add('Postal address (NOTIFY_ADDRESS)', !!str(env.NOTIFY_ADDRESS), str(env.NOTIFY_ADDRESS) ? 'Set.' : 'Add your business postal address in Vercel as NOTIFY_ADDRESS, then redeploy.');

  const from = env.INVITE_FROM || env.NOTIFY_FROM || 'Mavan Creators <creators@mavan.app>';
  const domainOf = (addr) => ((/@([^>\s]+)>?\s*$/.exec(String(addr || '')) || [])[1] || '').toLowerCase();
  const fromDomain = domainOf(from);
  // The default address (account 1) plus every sender added on the Senders page, by Resend account
  const list = senders
    .map((x) => (typeof x === 'string' ? { email: x, account: 1 } : x && typeof x === 'object' ? x : null))
    .filter((x) => x && EMAIL_RE.test(str(x.email, 120)))
    .map((x) => ({ email: str(x.email, 120).toLowerCase(), account: Number(x.account) === 2 ? 2 : 1 }));
  const byAccount = { 1: new Set([fromDomain]), 2: new Set() };
  list.forEach((x) => byAccount[x.account].add(domainOf(x.email)));
  for (const acct of [1, 2]) {
    const domains = [...byAccount[acct]].filter(Boolean);
    if (acct === 2 && !domains.length && !env.RESEND_API_KEY_2) continue;  // no second account in use
    const name = acct === 2 ? 'RESEND_API_KEY_2' : 'RESEND_API_KEY';
    const label = `Resend account ${acct} (${name})`;
    const key = String(env[name] || '').trim();
    if (!key) {
      add(label, false, `Add ${name} in Vercel, then redeploy.${acct === 2 ? ` Used by: ${list.filter((x) => x.account === 2).map((x) => x.email).join(', ')}.` : ''}`);
      continue;
    }
    const res = await fetchImpl('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
    let data = null;
    try {
      data = res ? JSON.parse(await res.text()) : null;
    } catch {
      data = null;
    }
    if (res && res.ok && data && Array.isArray(data.data)) {
      if (!domains.length) add(label, true, 'Set. No sender uses this account yet.');
      for (const dom of domains) {
        const d = data.data.find((x) => String(x.name || '').toLowerCase() === dom);
        add(
          `Sending domain ${dom} (account ${acct})`,
          !!d && d.status === 'verified',
          !d
            ? `${dom} isn’t in Resend account ${acct}. Add it there in Resend > Domains and verify it${dom === fromDomain && acct === 1 ? ', or set INVITE_FROM to an address on a verified domain' : ''}, or set the sender to the account that has it. Resend’s free plan allows only one domain per account.`
            : d.status === 'verified'
              ? 'Verified in Resend.'
              : `Resend says it’s “${d.status}”. Finish the DNS steps in Resend > Domains.`,
        );
      }
    } else if (res && (res.status === 401 || res.status === 403) && /restricted|sending/i.test(JSON.stringify(data || {}))) {
      add(label, true, 'Set (a sending-only key, so its domains can’t be checked from here: make sure they show Verified in Resend > Domains).');
    } else if (res && (res.status === 401 || res.status === 403)) {
      add(label, false, `Resend refused the key. Make a new one in that Resend account (API Keys) and put it in Vercel as ${name}.`);
    } else {
      add(label, true, `Set, but Resend couldn’t be checked just now (${res ? res.status : 'no answer'}).`);
    }
  }
  add('Default sender address', true, from);
  if (list.length) add('Senders added in the admin', true, list.map((x) => `${x.email} (account ${x.account})`).join(', '));
  return reply(200, { ok: checks.every((c) => c.ok), checks });
}

function resendError(status, raw, keyVar = 'RESEND_API_KEY') {
  const msg = (() => {
    try {
      return JSON.parse(raw).message || '';
    } catch {
      return '';
    }
  })();
  if (/domain.*not verified|verify a domain/i.test(msg)) return 'Your sending domain isn’t verified in Resend yet. Verify it in Resend > Domains.';
  if (/daily|monthly|quota/i.test(`${msg} ${raw}`)) return 'Resend’s sending quota for your plan was reached (the free plan allows 100 emails a day, alerts included). Lower the daily limit or upgrade Resend, then press Start again tomorrow.';
  if (status === 429) return 'Resend’s sending limit was reached. Wait a minute and try again.';
  if (status === 401 || status === 403) return `Resend refused the key. Check ${keyVar} in Vercel.`;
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
      headers: anonHeaders(env),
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
