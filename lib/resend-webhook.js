/* Mavan — bounces and spam reports from Resend (POST /api/resend-webhook).

   In Resend > Webhooks, add https://www.mavan.app/api/resend-webhook with the events
   email.bounced and email.complained, then copy its signing secret (starts with whsec_)
   into Vercel as RESEND_WEBHOOK_SECRET (a second Resend account's webhook: RESEND_WEBHOOK_SECRET_2). A bounce stops that address being emailed again;
   a spam report unsubscribes the person. Too many of either pauses automatic sending
   (see private.invite_tick in supabase/creators.sql).

   Requests are checked with Resend's signature (Svix), so nobody else can post here.
*/

import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;
const reply = (status, body) => ({ status, body });

/** Check a Svix signature: HMAC-SHA256 of "id.timestamp.body" with the base64 secret. */
export function verifySignature({ secret, id, timestamp, signature, rawBody, now = Date.now() }) {
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > TOLERANCE_SECONDS) return false;
  let key;
  try {
    key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');
  } catch {
    return false;
  }
  if (!key.length) return false;
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();
  return String(signature)
    .split(' ')
    .map((part) => part.split(','))
    .some(([version, sig]) => {
      if (version !== 'v1' || !sig) return false;
      const got = Buffer.from(sig, 'base64');
      return got.length === expected.length && timingSafeEqual(got, expected);
    });
}

/**
 * @param {{ method: string, headers: { get(name: string): string|null }, rawBody: string, env: Record<string, string|undefined>, fetchImpl?: typeof fetch }} req
 */
export async function handleResendWebhook({ method, headers, rawBody, env, fetchImpl = fetch }) {
  if (method !== 'POST') return reply(405, { ok: false });
  // One signing secret per Resend account (RESEND_WEBHOOK_SECRET_2 for a second account)
  const secrets = [env.RESEND_WEBHOOK_SECRET, env.RESEND_WEBHOOK_SECRET_2].filter(Boolean);
  if (!secrets.length || !env.NOTIFY_SECRET) {
    console.error('Resend webhook: add RESEND_WEBHOOK_SECRET and NOTIFY_SECRET in Vercel');
    return reply(500, { ok: false, error: 'Not set up.' });
  }
  const ok = secrets.some((secret) =>
    verifySignature({
      secret,
      id: headers.get('svix-id'),
      timestamp: headers.get('svix-timestamp'),
      signature: headers.get('svix-signature'),
      rawBody,
    }),
  );
  if (!ok) return reply(401, { ok: false, error: 'Bad signature.' });

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return reply(400, { ok: false });
  }
  const type = String(event && event.type);
  const emailId = String((event && event.data && event.data.email_id) || '').slice(0, 100);
  if (!['email.bounced', 'email.complained'].includes(type) || !emailId) return reply(200, { ok: true, ignored: true });
  // A temporary bounce (full mailbox, server busy) isn't a reason to give up on someone
  const bounceType = String((event.data.bounce && event.data.bounce.type) || '');
  if (type === 'email.bounced' && /transient|temporary|soft/i.test(bounceType)) return reply(200, { ok: true, ignored: true });

  const base = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  try {
    const res = await fetchImpl(`${base}/rest/v1/rpc/record_invite_event`, {
      method: 'POST',
      headers: { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_secret: env.NOTIFY_SECRET, p_resend_id: emailId, p_event: type }),
    });
    if (!res.ok) throw new Error(`status ${res.status}: ${await res.text().catch(() => '')}`);
    return reply(200, { ok: true, matched: (await res.json()) === true });
  } catch (err) {
    console.error('Resend webhook: could not record event', err);
    return reply(502, { ok: false }); // Resend retries later
  }
}
