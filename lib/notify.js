/* Mavan — creator email alerts, shared by the Netlify and Vercel functions.

   The database (supabase/creators.sql) calls POST /api/notify when something
   happens: a new offer, an approval, a payment, a sign-up. This turns that event
   into a short branded email and sends it through Resend.

   Environment variables (set on the host, never in the code):
     RESEND_API_KEY   required. Same key the contact form uses.
     NOTIFY_SECRET    required. Must match private.settings 'notify_secret' in Supabase.
                      Without it every request is refused, so nobody else can send mail.
     NOTIFY_FROM      optional. Default: "Mavan Creators <creators@mavan.app>"
     NOTIFY_REPLY_TO  optional. Default: CONTACT_TO or hello@mavan.app
     NOTIFY_ADDRESS   optional. Postal address shown in the email footer.
*/

import { timingSafeEqual } from 'node:crypto';

const RESEND_URL = 'https://api.resend.com/emails';
// www: mavan.app redirects to www.mavan.app, and servers posting here don't follow redirects
const SITE = 'https://www.mavan.app';
const DASH = `${SITE}/partners/creators/dashboard/`;
const ADMIN = `${SITE}/partners/admin/`;
const REVIEW = `${SITE}/partners/brands/review/`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Link straight to one offer when we know its id
const dealLink = (d, fallback) => (UUID.test(String(d.id || '')) ? `${DASH}#deal/${d.id}` : fallback);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const reply = (status, body) => ({ status, body });
const str = (v, max = 300) =>
  String(v ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, max);
const esc = (v) => str(v, 4000).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const first = (name) => str(name, 80).split(' ')[0] || 'there';
const money = (fee, currency) => {
  const n = Number(fee);
  if (!Number.isFinite(n) || n <= 0) return '';
  const cur = currency === 'CAD' ? 'CAD' : 'USD';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n) + (cur === 'CAD' ? ' CAD' : '');
};
const date = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return '';
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

/* ---------- email layout ---------- */
const rowsHtml = (rows) =>
  rows.length
    ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:22px 0 0;border:1px solid #efe7e1;border-radius:14px">
${rows
  .map(
    ([k, v], i) =>
      `<tr><td style="padding:12px 16px;font-size:13px;color:#6b6b67;white-space:nowrap;vertical-align:top;${i ? 'border-top:1px solid #f3ece6;' : ''}">${esc(k)}</td><td style="padding:12px 16px;font-size:15px;font-weight:600;color:#141414;${i ? 'border-top:1px solid #f3ece6;' : ''}">${esc(v)}</td></tr>`
  )
  .join('\n')}
</table>`
    : '';

function layout({ preheader, eyebrow, heading, intro, rows = [], button, footnote, forCreator, forBrand, forVisitor, label = 'Creator Partnerships', dir = 'ltr', env }) {
  const address = str(env.NOTIFY_ADDRESS, 200);
  const foot = forCreator
    ? `You're getting this because you have a Mavan creator account. You can turn off email alerts in <a href="${DASH}#settings" style="color:#6b6b67">your dashboard settings</a>.`
    : forBrand
      ? 'You’re getting this because your Mavan contact added you as a reviewer for your brand’s creator videos. To stop, just reply and ask.'
      : forVisitor
        ? 'You’re getting this because you started a chat on mavan.app and we replied after you left. Reply to this email to keep talking.'
        : 'Mavan admin alert.';
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f6f1ec">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" style="background:#f6f1ec;padding:28px 12px"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:560px;font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
    <tr><td style="padding:0 6px 16px">
      <span style="display:inline-block;width:30px;height:30px;border-radius:9px;background:#141414;color:#fff;font-weight:800;font-size:17px;line-height:30px;text-align:center;vertical-align:middle">m</span>
      <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#141414;vertical-align:middle;margin-left:6px">mavan</span>
      ${label ? `<span style="font-size:12px;color:#9a3412;vertical-align:middle;margin-left:8px">${esc(label)}</span>` : ''}
    </td></tr>
    <tr><td dir="${dir === 'rtl' ? 'rtl' : 'ltr'}" style="background:#ffffff;border-radius:22px;padding:30px 28px;border:1px solid #efe7e1;text-align:${dir === 'rtl' ? 'right' : 'left'}">
      <p style="margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#ff5a1f">${esc(eyebrow)}</p>
      <h1 style="margin:0;font-size:26px;line-height:1.2;letter-spacing:-0.02em;color:#141414">${esc(heading)}</h1>
      <p style="margin:14px 0 0;font-size:15.5px;line-height:1.6;color:#3d3d3a">${intro}</p>
      ${rowsHtml(rows)}
      ${
        button
          ? `<p style="margin:26px 0 0"><a href="${button.href}" style="display:inline-block;padding:14px 22px;border-radius:999px;background:#ff5a1f;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none">${esc(button.label)} &rarr;</a></p>`
          : ''
      }
      ${footnote ? `<p style="margin:22px 0 0;font-size:13.5px;line-height:1.55;color:#6b6b67">${footnote}</p>` : ''}
    </td></tr>
    <tr><td style="padding:18px 10px 0;font-size:12px;line-height:1.6;color:#8a8a85">
      ${foot}${address ? `<br>Mavan · ${esc(address)}` : ''}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const toText = ({ heading, introText, rows = [], button, footnoteText }) =>
  [heading, '', introText, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', button ? `${button.label}: ${button.href}` : '', footnoteText || '']
    .filter((l, i, a) => !(l === '' && a[i - 1] === ''))
    .join('\n')
    .trim();

/* ---------- one builder per alert type ---------- */
function build(type, p) {
  const name = first(p.name);
  const d = p.deal && typeof p.deal === 'object' ? p.deal : {};
  const post = p.post && typeof p.post === 'object' ? p.post : {};
  const brand = str(d.brand || post.brand, 120);
  const title = str(d.title || post.title, 160);
  const fee = money(d.fee, d.currency);
  const due = date(d.due);
  const dealRows = [['Brand', brand], ['Offer', title], ['Fee', fee], ['Due', due], ['What to make', str(d.deliverables, 300)]].filter(([, v]) => v);
  const item = p.item && typeof p.item === 'object' ? p.item : {};
  const video = [str(item.title, 160), str(item.format, 40)].filter(Boolean).join(' · ');
  const version = Number(item.version) > 1 ? `Version ${Number(item.version)}` : '';
  const note = str(p.note, 2000);
  const body = str(p.body, 1000);
  const who = str(p.name, 80) || 'A creator';

  switch (type) {
    case 'new_offer':
      return {
        forCreator: true,
        subject: `New offer from ${brand}`,
        eyebrow: 'New offer',
        heading: `${brand} wants to work with you`,
        introText: `Hi ${name}, you have a new paid offer. Have a look and accept or decline it in your dashboard.`,
        rows: dealRows,
        button: { label: 'See the full brief', href: dealLink(d, `${DASH}#offers`) },
        footnoteText: 'Only say yes if it feels right. Declining is fine and never counts against you.',
      };
    case 'approved':
      return {
        forCreator: true,
        subject: 'Your Mavan creator profile is approved',
        eyebrow: 'Approved',
        heading: `You're in, ${name}`,
        introText: 'Your creator profile is approved. When a brand fits your audience, we will send the offer to your dashboard and email you right away.',
        button: { label: 'Open your dashboard', href: DASH },
        footnoteText: 'Tip: keep your profile link and audience size up to date so we can match you well.',
      };
    case 'deal_completed':
      return {
        forCreator: true,
        subject: `Your work for ${brand} is approved`,
        eyebrow: 'Work approved',
        heading: 'Nice work. It’s approved.',
        introText: `Hi ${name}, ${brand} has approved your content. We will email you again as soon as your payment is sent.`,
        rows: dealRows.filter(([k]) => k !== 'What to make' && k !== 'Due'),
        button: { label: 'See your work', href: dealLink(d, `${DASH}#work`) },
      };
    case 'video_approved':
      return {
        forCreator: true,
        subject: `Approved: ${str(item.title, 120) || 'your video'} for ${brand}`,
        eyebrow: 'Video approved',
        heading: 'Your video is approved',
        introText: `Hi ${name}, ${brand} approved “${str(item.title, 160) || 'your video'}”. ${note ? 'They left a note below.' : 'Nice work.'}`,
        rows: [['Offer', title], ['Video', video], ['Note', note]].filter(([, v]) => v),
        button: { label: 'See your progress', href: dealLink(d, `${DASH}#work`) },
        footnoteText: 'When every video in this offer is approved, we’ll send your payment.',
      };
    case 'video_changes':
      return {
        forCreator: true,
        subject: `Small changes for ${str(item.title, 120) || 'your video'} (${brand})`,
        eyebrow: 'Changes requested',
        heading: 'A few changes, then you’re done',
        introText: `Hi ${name}, ${brand} reviewed “${str(item.title, 160) || 'your video'}” and asked for a few changes. Upload a new version from your dashboard when it’s ready.`,
        rows: [['Offer', title], ['Video', video], ['What to change', note]].filter(([, v]) => v),
        button: { label: 'Upload a new version', href: dealLink(d, `${DASH}#work`) },
        footnoteText: 'Questions about the feedback? Send us a message from the offer page.',
      };
    case 'new_message':
      return {
        forCreator: true,
        subject: `New message about “${title}”`,
        eyebrow: 'Message from Mavan',
        heading: `A message about ${brand}`,
        introText: `Hi ${name}, the Mavan team replied about “${title}”.`,
        rows: [['Message', body]].filter(([, v]) => v),
        button: { label: 'Reply', href: dealLink(d, DASH) },
      };
    case 'deal_paid':
      return {
        forCreator: true,
        subject: fee ? `Payment sent: ${fee} from ${brand}` : `Payment sent for ${brand}`,
        eyebrow: 'Payment sent',
        heading: fee ? `${fee} is on its way` : 'Your payment is on its way',
        introText: `Hi ${name}, we have sent your payment for “${title}”. Thanks for the great work.`,
        rows: dealRows.filter(([k]) => k === 'Brand' || k === 'Offer' || k === 'Fee'),
        button: { label: 'See your earnings', href: `${DASH}#earnings` },
        footnoteText: 'If it hasn’t arrived in a few business days, just reply to this email.',
      };
    case 'deal_cancelled':
      return {
        forCreator: true,
        subject: `Offer from ${brand} was cancelled`,
        eyebrow: 'Offer cancelled',
        heading: 'This offer was cancelled',
        introText: `Hi ${name}, the offer “${title}” from ${brand} has been cancelled. Nothing else is needed from you. Sorry about that.`,
        button: { label: 'Open your dashboard', href: DASH },
      };
    case 'new_post': {
      const isUpdate = post.kind === 'update';
      const closes = date(post.closes_on);
      return {
        forCreator: true,
        subject: isUpdate ? title : `New opportunity: ${title}`,
        eyebrow: isUpdate ? 'From Mavan' : 'New opportunity',
        heading: title,
        introText: isUpdate
          ? `Hi ${name}, there’s a new update from Mavan in your dashboard.`
          : `Hi ${name}, a new opportunity is open. If it fits you, tap “I’m interested” in your dashboard and we’ll be in touch.`,
        rows: isUpdate ? [] : [['Brand', brand], ['Fee', str(post.fee_range, 60)], ['Closes', closes]].filter(([, v]) => v),
        button: { label: isUpdate ? 'Read it' : 'See the opportunity', href: `${DASH}#opportunities` },
      };
    }
    case 'admin_new_creator': {
      const c = p.creator && typeof p.creator === 'object' ? p.creator : {};
      return {
        subject: `New creator sign-up: ${str(p.name, 80) || str(c.email)}`,
        eyebrow: 'New creator',
        heading: `${str(p.name, 80) || 'Someone'} signed up`,
        introText: 'A new creator account is waiting for review. Approve it from the admin page.',
        rows: [['Email', str(c.email)], ['Platform', str(c.platform)], ['Profile', str(c.profile_url)], ['Audience', str(c.audience)], ['Niche', str(c.niche)], ['Based in', str(c.city)]].filter(([, v]) => v),
        button: { label: 'Review creators', href: `${ADMIN}#creators` },
      };
    }
    case 'admin_deal_update': {
      const verb = { accepted: 'accepted', declined: 'declined', submitted: 'submitted work for' }[d.status] || 'updated';
      return {
        subject: `${str(p.name, 80)} ${verb} “${title}”`,
        eyebrow: `Offer ${d.status === 'submitted' ? 'submitted' : d.status || 'update'}`,
        heading: `${str(p.name, 80)} ${verb} an offer`,
        introText: `${brand}: “${title}”.`,
        rows: [['Creator', `${str(p.name, 80)} (${str(p.creator_email)})`], ['Fee', fee], ['Content link', str(d.link, 500)], ['Note', str(d.note, 1000)]].filter(([, v]) => v && v !== ' ()'),
        button: { label: 'Open the offer', href: UUID.test(String(d.id || '')) ? `${ADMIN}#deal/${d.id}` : `${ADMIN}#deals` },
      };
    }
    case 'admin_new_submission':
      return {
        subject: `New video to review: ${who} · ${str(item.title, 100)}`,
        eyebrow: 'New video',
        heading: `${who} sent a video`,
        introText: `${brand}: “${title}”.${version ? ` This is ${version.toLowerCase()}.` : ''} The brand reviewer has been emailed too.`,
        rows: [['Creator', `${who} (${str(p.creator_email)})`], ['Video', video], ['Note', str(item.note, 1000)]].filter(([, v]) => v && v !== ' ()'),
        button: { label: 'Review it', href: `${ADMIN}#review` },
      };
    case 'admin_brand_review':
      return {
        subject: `${brand} ${p.decision === 'approved' ? 'approved' : 'asked for changes on'} ${str(item.title, 100)} (${who})`,
        eyebrow: p.decision === 'approved' ? 'Brand approved' : 'Brand asked for changes',
        heading: `${brand} ${p.decision === 'approved' ? 'approved a video' : 'asked for changes'}`,
        introText: `${who} · “${title}”. The creator has been emailed.`,
        rows: [['Video', video], ['Version', String(Number(item.version) || 1)], ['Note', note]].filter(([, v]) => v),
        button: { label: 'Open the offer', href: UUID.test(String(d.id || '')) ? `${ADMIN}#deal/${d.id}` : `${ADMIN}#deals` },
      };
    case 'admin_ready_to_pay':
      return {
        subject: `Ready to pay: ${who} · ${title}${fee ? ` (${fee})` : ''}`,
        eyebrow: 'Ready to pay',
        heading: 'Every video is approved',
        introText: `${who} finished “${title}” for ${brand}. Pay them, then mark it paid in the admin so they get an email.`,
        rows: [['Creator', `${who} (${str(p.creator_email)})`], ['Amount', fee]].filter(([, v]) => v && v !== ' ()'),
        button: { label: 'Open payouts', href: `${ADMIN}#payouts` },
      };
    case 'admin_new_message':
      return {
        subject: `Message from ${who} about “${title}”`,
        eyebrow: 'Creator message',
        heading: `${who} sent a message`,
        introText: `${brand}: “${title}”.`,
        rows: [['Message', body], ['Creator email', str(p.creator_email)]].filter(([, v]) => v),
        button: { label: 'Reply in admin', href: UUID.test(String(d.id || '')) ? `${ADMIN}#deal/${d.id}` : `${ADMIN}#deals` },
      };
    case 'admin_new_chat': {
      const topics = { websites: 'Websites & software', brand: 'Brand', creator: 'Creator', other: 'Other' };
      const chatId = UUID.test(String(p.chat_id || '')) ? p.chat_id : '';
      return {
        label: 'Live chat',
        subject: `New chat from ${who === 'A creator' ? 'a visitor' : who}`,
        eyebrow: 'Live chat',
        heading: `${who === 'A creator' ? 'Someone' : who} is waiting in the chat`,
        introText: 'Reply in the admin while they are still on the site. If they leave, your reply is emailed to them.',
        rows: [['Message', str(p.body, 1500)], ['Topic', topics[p.topic] || ''], ['Email', str(p.email, 200)], ['Page', str(p.page, 300)]].filter(([, v]) => v),
        button: { label: 'Reply now', href: `${ADMIN}#chat${chatId ? `/${chatId}` : ''}` },
      };
    }
    case 'chat_reply': {
      const fa = p.lang === 'fa';
      const page = /^\/[\w\-./]*$/.test(String(p.page || '')) ? p.page : fa ? '/afg/' : '/websites/';
      const href = `${SITE}${page}#chat`;
      return fa
        ? {
            forVisitor: true, label: '', dir: 'rtl',
            subject: 'ماوان به پیام تان جواب داد',
            eyebrow: 'Mavan',
            heading: `سلام ${name === 'there' ? '' : name}، جواب ما رسید`,
            introText: str(p.body, 1500),
            button: { label: 'ادامهٔ گپ', href },
            footnoteText: 'می‌تانین به همین ایمیل هم جواب بتین.',
          }
        : {
            forVisitor: true, label: '',
            subject: 'Mavan replied to your chat',
            eyebrow: 'Mavan',
            heading: `Hi ${name}, we replied`,
            introText: str(p.body, 1500),
            button: { label: 'Continue the chat', href },
            footnoteText: 'You can also just reply to this email.',
          };
    }
    case 'brand_new_submission':
      return {
        forBrand: true,
        subject: `New video to review: ${str(item.title, 120) || title}`,
        eyebrow: 'Ready for your review',
        heading: `${who} sent a video for ${brand}`,
        introText: `A new video for “${title}” is ready. Watch it, then approve it or ask for changes. It only takes a minute.`,
        rows: [['Video', video], ['Version', version]].filter(([, v]) => v),
        button: { label: 'Review the video', href: REVIEW },
        footnoteText: 'Log in with this email address. We’ll send you a one-time sign-in link, no password needed.',
      };
    case 'brand_invite': {
      const b = str(p.brand, 120) || 'your brand';
      return {
        forBrand: true,
        subject: `Review creator videos for ${b}`,
        eyebrow: 'Mavan Creator Partnerships',
        heading: `You can now review videos for ${b}`,
        introText: 'Mavan added you as a reviewer. When a creator sends a video for one of your jobs, you’ll get an email, watch it, and approve it or ask for changes, all in one page.',
        button: { label: 'Open the review page', href: REVIEW },
        footnoteText: 'Log in with this email address. We’ll send you a one-time sign-in link, no password needed.',
      };
    }
    case 'admin_interest':
      return {
        subject: `${str(p.name, 80)} is interested in “${title}”`,
        eyebrow: 'Interest',
        heading: `${str(p.name, 80)} is interested`,
        introText: `${str(p.name, 80)} (${str(p.creator_email)}) tapped “I’m interested” on “${title}”${brand ? ` for ${brand}` : ''}.`,
        button: { label: 'Open admin', href: `${ADMIN}#posts` },
      };
    default:
      return null;
  }
}

/**
 * @param {{ method: string, secret?: string|null, body: unknown, env: Record<string, string|undefined> }} req
 */
export async function handleNotify({ method, secret, body, env }) {
  if (method !== 'POST') return reply(405, { ok: false });
  if (!env.NOTIFY_SECRET || !secret || !safeEqual(secret, env.NOTIFY_SECRET)) return reply(401, { ok: false });

  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  if (!body || typeof body !== 'object') return reply(400, { ok: false, error: 'Invalid request.' });

  const to = str(body.to, 200);
  if (!EMAIL_RE.test(to)) return reply(400, { ok: false, error: 'Bad recipient.' });
  const mail = build(str(body.type, 40), body);
  if (!mail) return reply(400, { ok: false, error: 'Unknown alert type.' });
  if (!env.RESEND_API_KEY) {
    console.error('Notify: RESEND_API_KEY is not set');
    return reply(500, { ok: false });
  }

  const subject = str(mail.subject, 180);
  const html = layout({ ...mail, preheader: mail.introText, intro: esc(mail.introText), footnote: mail.footnoteText && esc(mail.footnoteText), env });
  const text = toText(mail);

  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.NOTIFY_FROM || 'Mavan Creators <creators@mavan.app>',
        to: [to],
        reply_to: env.NOTIFY_REPLY_TO || env.CONTACT_TO || 'hello@mavan.app',
        subject,
        html,
        text,
      }),
    });
    if (!res.ok) {
      console.error('Notify: Resend responded', res.status, await res.text());
      return reply(502, { ok: false });
    }
    return reply(200, { ok: true });
  } catch (err) {
    console.error('Notify: request to Resend failed', err);
    return reply(502, { ok: false });
  }
}

// Exposed for the local preview script only
export const _preview = { build, layout, toText, esc };
