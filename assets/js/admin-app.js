/* Mavan — team admin ("super admin"): brands, jobs with a brief for every video,
   AI creator matching, offers, video review, payouts, creators and opportunities.
   Needs app-core.js. Only people listed in public.admins can read or change anything
   here; the database enforces that, this page only hides what they can't use. */
(() => {
  'use strict';
  const M = window.Mavan;
  if (!M) return;
  const { $, $$, esc, icon, safeUrl, money, totals, fmtDate, ago, daysLeft, initials, friendly, busy, toast, showError, modal } = M;
  const { DEAL_STATUS, ITEM_STATUS, briefHtml, itemMeta, versionHtml, hydrateMedia, lines } = M;

  const CREATOR_STATUS = { pending: ['Pending', 'warn'], approved: ['Approved', 'ok'], paused: ['Paused', ''] };
  const JOB_STATUS = { draft: ['Draft', ''], open: ['Finding creators', 'accent'], active: ['In progress', 'info'], done: ['Done', 'ok'], cancelled: ['Cancelled', 'bad'] };
  const pill = (map, s) => M.pill(map, s);
  const NICHES = ['Food & drink', 'Beauty & skincare', 'Fitness & health', 'Fashion', 'Home & living', 'Travel', 'Tech & gaming', 'Family & parenting', 'Local businesses', 'Lifestyle', 'Other'];
  const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'Other'];
  const AUDIENCES = ['Under 5K', '5K–20K', '20K–100K', '100K+'];
  const FORMATS = ['Reel', 'TikTok', 'Story', 'YouTube Short', 'YouTube video', 'Post', 'Photo', 'Other'];
  const ASPECTS = ['9:16', '1:1', '4:5', '16:9'];
  const OPEN_DEAL = ['offered', 'accepted', 'submitted', 'changes'];
  const LIVE_DEAL = ['offered', 'accepted', 'submitted', 'changes', 'completed', 'paid'];

  const VIEWS = {
    overview: ['Overview', 'What needs you today.'],
    jobs: ['Jobs', 'Every brand job, from brief to paid.'],
    brands: ['Brands', 'The brands you work with, and who reviews their videos.'],
    creators: ['Creators', 'Approve new sign-ups, rate creators and keep private notes.'],
    review: ['Review', 'Videos waiting for approval. The brand can review too; whoever goes first decides.'],
    deals: ['Offers', 'Every offer and where it stands.'],
    payouts: ['Payouts', 'Approved work to pay, and what you’ve paid.'],
    posts: ['Opportunities', 'Open briefs and updates every creator sees.'],
    invites: ['Creator invites', 'Import your list and Mavan emails each creator a personal invite to join.'],
    brandinvites: ['Brand invites', 'Import your list of businesses and Mavan emails each one a personal pitch for creator campaigns.'],
    senders: ['Senders', 'The email addresses invites go out from. Choose one for each list on the invite pages.'],
    connect: ['Claude connector', 'Let Claude (for example Claude Duet) add the creators and brands it finds to your invite lists.'],
    chat: ['Chat', 'Live chats from the website. New messages show up here straight away.'],
  };
  const CHAT_TOPICS = { websites: 'Websites & software', brand: 'Brand', creator: 'Creator', other: 'Other' };
  // Same rule as private.chat_waiting in creators.sql: the visitor wrote after our last reply and after we last looked
  const chatWaiting = (c) => {
    if (c.status !== 'open' || !c.last_visitor_at) return false;
    const v = Date.parse(c.last_visitor_at);
    return v > Math.max(c.last_team_at ? Date.parse(c.last_team_at) : 0, c.team_seen_at ? Date.parse(c.team_seen_at) : 0);
  };
  const INVITE_STATUS = { new: ['Not sent', ''], sending: ['Sending', 'warn'], sent: ['Sent', 'info'], failed: ['Failed', 'bad'], bounced: ['Bounced', 'bad'], joined: ['Joined', 'ok'], unsubscribed: ['Unsubscribed', 'bad'] };
  const ZONES = [
    ['America/St_Johns', 'Newfoundland'], ['America/Halifax', 'Atlantic (Halifax)'], ['America/Toronto', 'Eastern (Toronto)'],
    ['America/Winnipeg', 'Central (Winnipeg)'], ['America/Edmonton', 'Mountain (Calgary, Edmonton)'], ['America/Vancouver', 'Pacific (Vancouver)'],
  ];
  const hourLabel = (h) => `${String(h % 24).padStart(2, '0')}:00`;
  const SOURCES = { profile: 'Public on their social profile', website: 'Listed on their website', shared: 'They gave it to us' };
  const BRAND_SOURCES = { website: 'Listed on their business website', profile: 'Public on their social profile', shared: 'They gave it to us' };
  const sourcesFor = (kind) => (kind === 'brand' ? BRAND_SOURCES : SOURCES);
  // Keep in step with BRAND_TEMPLATE in lib/invites.js
  const BRAND_TEMPLATE = {
    sender: 'The Mavan team',
    subject: 'Creators for {company|your brand}?',
    body: `Hi there,

I came across {company|your business} and think local creators could do great things for it.

I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We match brands with Canadian content creators who make Reels, TikToks and Stories that get people talking. You tell us your goal and budget, we find the right creators, write a clear brief and handle the back-and-forth.

You approve every creator before anything starts. There's no sign-up fee or monthly retainer: we only earn a commission when a deal goes ahead.

Would it help if I sent over a few creators who'd be a good fit for {company|your brand}? You can see how it works here: {join_link}

Or just reply to this email. I read every reply.`,
  };
  // Keep in step with DEFAULT_TEMPLATE in lib/invites.js
  const INVITE_TEMPLATE = {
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
  // Same as freshenBody in lib/invites.js: older saved emails lose the fees/contracts lines
  const freshenBody = (body) =>
    String(body ?? '')
      .replace("I'm reaching out from Mavan Creator Partnerships. We connect", "I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We connect")
      .replace('We find the brand, write a clear brief for every video and handle the agreement.', 'We find the brand and write a clear brief for every video.')
      .replace(/It[’']s free to join, with no fees or contracts\.\s*/g, '')
      .replace(/,?\s*with no fees or contracts/gi, '');
  // Earlier default emails: an unedited one gets the current default (same as lib/invites.js)
  const OLD_SUBJECTS = ['An invite for {first_name|you}: paid brand deals with Mavan'];
  const OLD_BODIES = [`Hi {first_name|there},

I came across your {platform|} content and liked what you're making.

I'm reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We connect creators with local and Canadian brands that want paid Reels, TikToks and Stories. We find the brand and write a clear brief for every video. You make the content and get paid.

Small creators are welcome, and you see every offer in your dashboard before you say yes.

You can join in 2 minutes: {join_link}`];
  const same = (a, b) => String(a).replace(/\s+/g, ' ').trim() === String(b).replace(/\s+/g, ' ').trim();
  const freshen = (t) => {
    const body = freshenBody(t.body);
    return {
      ...t,
      subject: OLD_SUBJECTS.some((x) => same(x, t.subject)) ? INVITE_TEMPLATE.subject : t.subject,
      body: OLD_BODIES.some((x) => same(x, body)) ? INVITE_TEMPLATE.body : body,
    };
  };
  const TEMPLATES = { creator: INVITE_TEMPLATE, brand: BRAND_TEMPLATE };
  const TPL_KEYS = { creator: 'mavan.inviteTemplate', brand: 'mavan.brandInviteTemplate' };
  // Brand invites always open with "Hi there," (same as brandGreeting in lib/invites.js)
  const brandGreeting = (body) => String(body ?? '').replace(/^(\s*(?:hi|hello|hey|dear))\s+\{first_name(?:\|[^{}]*)?\}/i, '$1 there');
  const tidyTpl = (t, kind) => {
    if (kind !== 'brand') return freshen({ ...INVITE_TEMPLATE, ...t });
    const o = { ...BRAND_TEMPLATE, ...t };
    return { ...o, body: brandGreeting(o.body) };
  };
  const loadTpl = (kind = 'creator') => {
    try {
      const t = JSON.parse(localStorage.getItem(TPL_KEYS[kind]) || 'null');
      return t && t.body ? tidyTpl(t, kind) : { ...TEMPLATES[kind] };
    } catch {
      return { ...TEMPLATES[kind] };
    }
  };
  const saveTpl = (t, kind = 'creator') => {
    try {
      localStorage.setItem(TPL_KEYS[kind], JSON.stringify(t));
    } catch {
      /* private mode: the template just isn't remembered */
    }
  };

  /* ---------- CSV import ---------- */
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function parseCsv(text) {
    const src = String(text || '').replace(/^\uFEFF/, '');
    const firstLine = src.split(/\r?\n/)[0] || '';
    const delim = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < src.length; i += 1) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"' && src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"' && cell === '') quoted = true;
      else if (ch === delim) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && src[i + 1] === '\n') i += 1;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    row.push(cell);
    rows.push(row);
    return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  }
  /* ---------- Excel (.xlsx) import, read in the browser ----------
     An .xlsx file is a zip of XML files. We read the first sheet's cells as text. */
  async function readXlsx(buf) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser can’t open Excel files. Update it, or save the sheet as CSV.');
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    const dec = new TextDecoder();
    let end = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i -= 1) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) throw new Error('That doesn’t look like an Excel (.xlsx) file.');
    const files = {};
    let p = dv.getUint32(end + 16, true);
    for (let k = dv.getUint16(end + 10, true); k > 0 && dv.getUint32(p, true) === 0x02014b50; k -= 1) {
      const nameLen = dv.getUint16(p + 28, true);
      files[dec.decode(u8.subarray(p + 46, p + 46 + nameLen))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) };
      p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    const xml = async (name) => {
      const f = files[name];
      if (!f) return null;
      const start = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true);
      const raw = u8.subarray(start, start + f.size);
      let text;
      if (f.method === 0) text = dec.decode(raw);
      else if (f.method === 8) text = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      else throw new Error('That Excel file uses a format we can’t read. Save it as CSV.');
      return new DOMParser().parseFromString(text, 'application/xml');
    };
    const tags = (node, tag) => (node ? Array.from(node.getElementsByTagNameNS('*', tag)) : []);
    // The first sheet in the workbook
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wb = await xml('xl/workbook.xml');
    const rels = await xml('xl/_rels/workbook.xml.rels');
    const first = tags(wb, 'sheet')[0];
    if (first && rels) {
      const rid = first.getAttribute('r:id') || Array.from(first.attributes).find((a) => a.localName === 'id' && a.prefix)?.value;
      const target = tags(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
      if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    }
    const shared = tags(await xml('xl/sharedStrings.xml'), 'si').map((si) => tags(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''));
    const sheet = await xml(sheetPath);
    if (!sheet) throw new Error('Couldn’t find a sheet in that Excel file.');
    const colNum = (ref) => {
      const letters = (/^[A-Z]+/.exec(ref || '') || [''])[0];
      let n = 0;
      for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
      return n - 1;
    };
    return tags(sheet, 'row')
      .map((row) => {
        const out = [];
        tags(row, 'c').forEach((c, i) => {
          const type = c.getAttribute('t');
          const v = tags(c, 'v')[0]?.textContent ?? '';
          const val = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? tags(c, 't').map((t) => t.textContent).join('') : v;
          const at = c.getAttribute('r') ? colNum(c.getAttribute('r')) : i;
          out[at] = String(val).trim();
        });
        return Array.from(out, (x) => x || '');
      })
      .filter((r) => r.some(Boolean));
  }

  /** Turn rows into invites. Finds columns by their header; without headers, finds the email cell. */
  function rowsToInvites(rows) {
    if (!rows.length) return [];
    const head = rows[0].map((h) => h.toLowerCase());
    const hasHead = !head.some((h) => EMAIL.test(h));
    const col = (re) => (hasHead ? head.findIndex((h) => re.test(h)) : -1);
    const c = {
      email: col(/e-?mail/),
      first: col(/^first|first.?name/),
      name: col(/^(full.?)?name$|creator|contact/),
      handle: col(/handle|user.?name|^@|instagram|tiktok|account/),
      platform: col(/platform|network|channel/),
      niche: col(/niche|category|topic|industry/),
      city: col(/city|location|town|based/),
    };
    const get = (r, i) => (i >= 0 ? String(r[i] || '').trim() : '');
    return (hasHead ? rows.slice(1) : rows).map((r) => {
      const email = (get(r, c.email) || r.find((x) => EMAIL.test(String(x).trim())) || '').trim().toLowerCase().replace(/^mailto:/, '');
      const full = get(r, c.name);
      let handle = get(r, c.handle);
      if (handle && !/^https?:/i.test(handle) && !handle.startsWith('@') && !/\s/.test(handle)) handle = `@${handle}`;
      // A column called "Instagram" / "TikTok" / "YouTube" tells us the platform too
      const fromHead = handle && c.handle >= 0 ? (/tiktok/.test(head[c.handle]) ? 'TikTok' : /youtube/.test(head[c.handle]) ? 'YouTube' : /instagram/.test(head[c.handle]) ? 'Instagram' : '') : '';
      const plat = get(r, c.platform) || fromHead || (/tiktok/i.test(handle) ? 'TikTok' : /youtube/i.test(handle) ? 'YouTube' : /instagram/i.test(handle) ? 'Instagram' : '');
      // "Khan, Sara" -> Sara
      const given = full.includes(',') ? full.split(',')[1] : full;
      return {
        email,
        first_name: (get(r, c.first) || given.trim().split(/\s+/)[0] || '').replace(/[^\p{L}\p{M}'’ -]/gu, '').slice(0, 80),
        handle: handle.slice(0, 120),
        platform: plat.slice(0, 40),
        niche: get(r, c.niche).slice(0, 80),
        city: get(r, c.city).slice(0, 80),
      };
    });
  }

  // A list of businesses: email, contact name, company, website, industry, city
  function rowsToBrandInvites(rows) {
    if (!rows.length) return [];
    const head = rows[0].map((h) => h.toLowerCase());
    const hasHead = !head.some((h) => EMAIL.test(h));
    const col = (re) => (hasHead ? head.findIndex((h) => re.test(h)) : -1);
    const c = {
      email: col(/e-?mail/),
      first: col(/^first|first.?name/),
      contact: col(/contact|owner|person|manager|^(full.?)?name$/),
      company: col(/company|business|brand|store|shop|restaurant|organi[sz]ation/),
      website: col(/web|site|url|domain/),
      industry: col(/industry|category|niche|type|sector/),
      city: col(/city|location|town|based|area/),
    };
    // A sheet with only "Name" and no company column: that name is the business
    if (c.company < 0 && c.contact >= 0 && /^name$/.test(head[c.contact])) {
      c.company = c.contact;
      c.contact = -1;
    }
    const get = (r, i) => (i >= 0 ? String(r[i] || '').trim() : '');
    return (hasHead ? rows.slice(1) : rows).map((r) => {
      const email = (get(r, c.email) || r.find((x) => EMAIL.test(String(x).trim())) || '').trim().toLowerCase().replace(/^mailto:/, '');
      const full = get(r, c.contact);
      const given = full.includes(',') ? full.split(',')[1] : full;
      return {
        email,
        first_name: (get(r, c.first) || given.trim().split(/\s+/)[0] || '').replace(/[^\p{L}\p{M}'’ -]/gu, '').slice(0, 80),
        company: get(r, c.company).slice(0, 120),
        website: get(r, c.website).slice(0, 300),
        niche: get(r, c.industry).slice(0, 80),
        city: get(r, c.city).slice(0, 80),
      };
    });
  }

  async function start() {
    const sb = await M.client();
    const boot = $('#boot');
    const gate = (title, text, extra = '') => {
      boot.hidden = true;
      $('#app').hidden = true;
      const g = $('#gate');
      g.innerHTML = `<div class="gate-card"><span class="a-brand"><span class="brand-mark">${$('.app-side .brand-mark').innerHTML}</span>mavan</span><h1>${title}</h1><p>${text}</p>${extra}</div>`;
      g.hidden = false;
      return g;
    };
    if (!sb) return gate('Not set up yet', 'Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel, then reload this page.');

    const { data: sess } = await sb.auth.getSession();
    if (!sess.session) {
      const g = gate('Team log in', 'For the Mavan team only.', `
        <form class="auth-form" id="admin-login" novalidate style="text-align:left">
          <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" required></div>
          <div class="field"><label for="a-pass">Password</label><div class="a-pass"><input id="a-pass" type="password" autocomplete="current-password" required><button type="button" data-eye aria-label="Show password">${icon('i-eye')}</button></div></div>
          <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
          <button class="a-btn a-btn--dark a-btn--block" type="submit">Log in</button>
        </form>`);
      $('#admin-login', g).addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('button[type="submit"]', e.target);
        busy(btn, true);
        const { error } = await sb.auth.signInWithPassword({ email: $('#a-email').value.trim(), password: $('#a-pass').value });
        busy(btn, false);
        if (error) return showError($('[data-error]', e.target), friendly(error));
        location.reload();
      });
      return;
    }

    const { data: isAdmin } = await sb.rpc('is_admin');
    if (!isAdmin) {
      return gate('No access', 'This page is for the Mavan team. If you’re a creator, open your dashboard instead.',
        `<a class="a-btn a-btn--dark" href="${M.base}partners/creators/dashboard/">Creator dashboard</a><p><button class="auth-link" type="button" data-logout>Log out</button></p>`);
    }

    const user = sess.session.user;
    const state = {
      creators: [], notes: [], brands: [], socials: [], jobs: [], matches: [], deals: [], items: [], subs: [], msgs: [], posts: [], interests: [], invites: [],
      q: '', filter: 'all', matchInfo: {}, inviteFilter: 'all', tpl: loadTpl('creator'), inviteBusy: false, campaign: null, inviteStats: null,
      // Creator and brand invites share one list (each row has a kind), with a campaign, email and stats each
      ik: 'creator', allInvites: [], tpls: { creator: loadTpl('creator'), brand: loadTpl('brand') }, campaigns: {}, statsByKind: {}, tplEditedBy: {},
      chats: [], chatMsgs: [], chatMissing: false, alarmKey: '',
    };

    // Live chat (needs the latest creators.sql; the rest of the admin works without it)
    async function loadChats() {
      const [c, m] = await Promise.all([
        sb.from('chats').select('*').order('updated_at', { ascending: false }).limit(200),
        sb.from('chat_messages').select('*').order('id', { ascending: true }).limit(3000),
      ]);
      state.chatMissing = !!(c.error || m.error);
      state.chats = c.data || [];
      state.chatMsgs = m.data || [];
    }
    let chatLive = false; // real-time connection to the chat tables

    async function load() {
      const q = (t, order = 'created_at', asc = false) => sb.from(t).select('*').order(order, { ascending: asc });
      const res = await Promise.all([
        q('creators'), sb.from('creator_notes').select('*'), q('brands', 'name', true), q('campaigns'), sb.from('campaign_matches').select('*').order('score', { ascending: false }),
        q('deals'), q('deal_items', 'position', true), q('submissions', 'version'), q('deal_messages', 'created_at', true), q('posts'), sb.from('interests').select('*'),
        // Invites need the latest creators.sql; the rest of the admin works without it
        q('invites').then((r) => (r.error ? { data: [], missing: true } : r)),
      ]);
      const err = res.find((r) => r.error);
      if (err) throw err.error;
      [state.creators, state.notes, state.brands, state.jobs, state.matches, state.deals, state.items, state.subs, state.msgs, state.posts, state.interests, state.invites] = res.map((r) => r.data || []);
      state.invitesMissing = !!res[11].missing;
      state.allInvites = state.invites;
      // Creators' other platforms (needs the latest creators.sql; skipped if it isn't there yet)
      const socials = await sb.from('creator_socials').select('*').order('followers', { ascending: false, nullsFirst: false });
      state.socials = socials.error ? [] : socials.data || [];
      await loadChats();
      // Automatic sending (needs the latest creators.sql too): row 1 sends creators, row 2 brands
      if (!state.invitesMissing) {
        const [camps, sc, sbr] = await Promise.all([
          sb.from('invite_campaign').select('*').order('id'),
          sb.rpc('invite_stats', { p_kind: 'creator' }),
          sb.rpc('invite_stats', { p_kind: 'brand' }),
        ]);
        const rows = camps.error ? [] : camps.data || [];
        state.campaigns = { creator: rows.find((r) => r.id === 1) || null, brand: rows.find((r) => r.id === 2) || null };
        await loadSenders();
        // Before the latest creators.sql the stats function takes no list name
        const creatorStats = sc.error ? await sb.rpc('invite_stats') : sc;
        state.statsByKind = { creator: creatorStats.error ? null : creatorStats.data, brand: sbr.error ? null : sbr.data };
        // The saved email lives with the campaign, so it's the same on every computer
        ['creator', 'brand'].forEach((k) => {
          const c = state.campaigns[k];
          if (c && c.template && c.template.body && !state.tplEditedBy[k]) state.tpls[k] = tidyTpl(c.template, k);
        });
      }
      setInviteKind(state.ik);
    }
    // Sending addresses (Senders page). Missing until the latest creators.sql has run.
    async function loadSenders() {
      const [list, st] = await Promise.all([sb.from('invite_senders').select('*').order('created_at'), sb.rpc('invite_sender_stats')]);
      state.sendersMissing = !!list.error;
      state.senders = list.error ? [] : list.data || [];
      state.senderStats = st.error ? [] : st.data || [];
      // Which Resend accounts have a key in Vercel (the website says yes/no, never the key)
      if (!state.resendAccounts) {
        inviteApi({ action: 'accounts' })
          .then((r) => {
            state.resendAccounts = r.accounts;
            if (route.view === 'senders') render();
          })
          .catch(() => {});
      }
    }
    const acctOf = (x) => (Number(x && x.account) === 2 ? 2 : 1);
    const acctReady = (n) => !state.resendAccounts || !!state.resendAccounts[n];
    // Claude connector links (keys). Missing until the latest creators.sql has run.
    async function loadKeys() {
      const r = await sb.rpc('lead_keys');
      state.keysMissing = !!r.error;
      state.leadKeys = r.error ? [] : r.data || [];
    }
    const DUET_PROMPT = `Every weekday morning, find 20 new Canadian content creators (TikTok, Instagram, YouTube; food, beauty, fitness, lifestyle, local businesses) with 2,000 to 200,000 followers who list a business email in their public bio, and 20 local businesses in Hamilton and the GTA (restaurants, cafés, salons, gyms, shops) that list an email on their own website.
Before adding, use check_emails to skip anyone already on a list. Then add them with add_leads: creators to the "creator" list with source "profile", businesses to the "brand" list with source "website". Fill in first name, handle, platform, niche and city for creators, and company, website, industry and city for brands. Never guess or build an email address: only add emails that are published.
When done, tell me how many you added to each list, and show the list_summary.`;
    const senderById = (id) => (state.senders || []).find((x) => x.id === id) || null;
    const senderLine = (x) => `${x.from_name} <${x.email}>`;

    // Which list the invites page shows: its rows, email, campaign and stats
    function setInviteKind(kind) {
      state.ik = kind === 'brand' ? 'brand' : 'creator';
      state.invites = state.allInvites.filter((i) => (i.kind || 'creator') === state.ik);
      state.tpl = state.tpls[state.ik];
      state.campaign = state.campaigns[state.ik] || null;
      state.inviteStats = state.statsByKind[state.ik] || null;
    }
    const campId = () => (state.ik === 'brand' ? 2 : 1);
    // "Facebook 250K · TikTok": a creator's other platforms, biggest first
    const shortNum = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
    const othersOf = (id) => state.socials.filter((x) => x.creator_id === id);
    const othersLine = (id) => othersOf(id).map((x) => `<a href="${esc(safeUrl(x.url) || '#')}" target="_blank" rel="noopener noreferrer">${esc(x.platform)}${Number(x.followers) > 0 ? ` ${shortNum(Number(x.followers))}` : ''}</a>`).join(' · ');
    const setTpl = (t) => {
      state.tpl = t;
      state.tpls[state.ik] = t;
      state.tplEditedBy[state.ik] = true;
      saveTpl(t, state.ik);
    };
    try {
      await load();
    } catch (err) {
      return gate('Couldn’t load', esc(friendly(err)) + '<br><small>If you just updated the site, run the latest supabase/creators.sql in Supabase.</small>');
    }

    boot.hidden = true;
    $('#app').hidden = false;
    $$('[data-me-name]').forEach((el) => (el.textContent = 'Mavan team'));
    $$('[data-me-email]').forEach((el) => (el.textContent = user.email));
    $$('[data-me-initial]').forEach((el) => (el.textContent = initials('', user.email)));

    /* ---------- lookups ---------- */
    const creatorById = (id) => state.creators.find((c) => c.id === id) || {};
    const noteOf = (id) => state.notes.find((n) => n.creator_id === id) || {};
    const brandById = (id) => state.brands.find((b) => b.id === id) || {};
    const jobById = (id) => state.jobs.find((j) => j.id === id);
    const dealById = (id) => state.deals.find((d) => d.id === id);
    const itemsOf = (dealId) => state.items.filter((i) => i.deal_id === dealId);
    const subsOf = (itemId) => state.subs.filter((s) => s.item_id === itemId);
    const dealsOfJob = (jobId) => state.deals.filter((d) => d.campaign_id === jobId);
    const pendingSubs = () => state.subs.filter((s) => s.status === 'pending');
    const readyToPay = () => state.deals.filter((d) => d.status === 'completed');

    const who = (c, small = '') => `<div class="who"><span class="app-ava">${esc(initials(c.full_name, c.email))}</span><div><b>${esc(c.full_name || '(no name)')}</b>${small || (c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '')}</div></div>`;
    const logo = (name) => `<span class="brand-logo" aria-hidden="true">${esc(initials(name))}</span>`;
    const empty = (ico, title, text, action = '') => `<div class="empty"><span class="empty-ico">${icon(ico)}</span><b>${title}</b><p>${text}</p>${action}</div>`;
    const stars = (n) => (n ? `<span class="stars" aria-label="${n} out of 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>` : '');
    const progress = (d) => {
      const list = itemsOf(d.id);
      if (!list.length) return '';
      const ok = list.filter((i) => i.status === 'approved').length;
      return `<div class="vprogress vprogress--sm"><div class="vprogress-bar"><i style="width:${Math.round((ok / list.length) * 100)}%"></i></div><small>${ok}/${list.length} approved</small></div>`;
    };
    // What Mavan keeps on a job: the brand budget minus creator fees on live offers
    const jobMoney = (j) => {
      const fees = dealsOfJob(j.id).filter((d) => LIVE_DEAL.includes(d.status) && d.currency === j.currency).reduce((s, d) => s + Number(d.fee || 0), 0);
      const planned = fees || Number(j.creator_fee || 0) * Number(j.creator_count || 1);
      return { budget: Number(j.brand_budget || 0), fees, planned, margin: Number(j.brand_budget || 0) - planned };
    };

    /* ---------- invites: automatic sending card ---------- */
    /** How many sending days the list takes at the daily limit (with the warm-up, if on). */
    function sendPlan(c, queued) {
      const st = state.inviteStats || {};
      const noon = (d) => {
        const x = new Date(d);
        x.setHours(12, 0, 0, 0);
        return x;
      };
      const now = new Date();
      const startDay = c.started_on ? new Date(`${c.started_on}T12:00:00`) : noon(now);
      const day = noon(now);
      let left = queued;
      let days = 0;
      let last = null;
      for (let i = 0; i < 400 && left > 0; i += 1) {
        if (i) day.setDate(day.getDate() + 1);
        if (c.weekdays_only && (day.getDay() === 0 || day.getDay() === 6)) continue;
        let cap = c.warmup ? Math.min(c.daily_limit, 20 + 10 * Math.max(0, Math.round((day - startDay) / 864e5))) : c.daily_limit;
        if (!i) {
          if (now.getHours() >= c.end_hour) continue;
          cap = Math.max(0, cap - (st.today_sent || 0));
          if (!cap) continue;
        }
        left -= cap;
        days += 1;
        last = new Date(day);
      }
      return { days, last };
    }
    function planText(c, queued, html = true) {
      if (!c || !queued) return '';
      const { days, last } = sendPlan(c, queued);
      const b = (x) => (html ? `<b>${x}</b>` : x);
      const date = last ? last.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
      const rate = `up to ${c.daily_limit} a day${c.weekdays_only ? ' (Monday to Friday)' : ''}`;
      const warm = c.warmup && c.daily_limit > 20 ? `, starting at 20 a day while the warm-up is on` : '';
      return `${b(`${queued} waiting.`)} At ${rate}${warm}, that’s ${b(`${days} sending day${days === 1 ? '' : 's'}`)}: everyone has their invite by about ${b(esc(date))}.`;
    }

    // "Check sending setup": what the database and the website found, in plain words
    function checkBox() {
      const ck = state.inviteCheck || {};
      const items = ck.items || [];
      const bad = items.filter((x) => !x.ok).length;
      return `<div class="invite-check">
          <div class="invite-check-head"><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-invite-check ${ck.running ? 'disabled' : ''}>${icon('i-shield')}${ck.running ? 'Checking… (up to 30 seconds)' : 'Check sending setup'}</button>
          ${items.length ? `<b class="${bad ? 'is-bad' : 'is-ok'}">${bad ? `${bad} thing${bad === 1 ? '' : 's'} to fix` : 'Everything works'}</b>` : '<small>Tests the whole path automatic sending uses, without emailing anyone.</small>'}</div>
          ${items.length ? `<ul class="check-list">${items.map((x) => `<li class="${x.ok ? 'is-ok' : 'is-bad'}">${icon(x.ok ? 'i-check' : 'i-x-circle')}<span><b>${esc(x.name)}</b><small>${esc(x.detail)}</small></span></li>`).join('')}</ul>` : ''}
        </div>`;
    }

    function explainCheck(r, url) {
      const items = [];
      const cron = r && r.cron;
      if (cron) {
        if (!cron.scheduled) items.push({ ok: false, name: 'The 10-minute sender', detail: 'It isn’t scheduled. Run the latest supabase/creators.sql in Supabase (it turns on pg_cron and schedules it).' });
        else if (cron.last_status === 'failed') items.push({ ok: false, name: 'The 10-minute sender', detail: `Its last run failed: ${cron.last_message || 'no reason given'}. Run the latest supabase/creators.sql again.` });
        else items.push({ ok: true, name: 'The 10-minute sender', detail: cron.last_run ? `Scheduled. Last ran ${ago(cron.last_run)}.` : 'Scheduled.' });
      }
      if (!r || !r.done) {
        items.push({ ok: false, name: 'The database can call the website', detail: `No answer came back in 30 seconds${r && r.queued ? ` and ${r.queued} request${r.queued === 1 ? ' is' : 's are'} stuck in the queue` : ''}. The database’s web requests (pg_net) don’t seem to be going out. In Supabase open Database > Extensions, turn pg_net off and on again, then check again.` });
        return items;
      }
      if (r.status == null) {
        items.push({ ok: false, name: 'The database can call the website', detail: `It couldn’t reach ${url} (${r.error || (r.timed_out ? 'timed out' : 'no answer')}). Check the site is up, then check again.` });
        return items;
      }
      if (r.status === 401) {
        items.push({ ok: false, name: 'The database can call the website', detail: 'The website refused it. NOTIFY_SECRET in Vercel must be exactly the same as notify_secret in Supabase (run: select value from private.settings where key = \'notify_secret\'). Change it in Vercel, redeploy, then check again.' });
        return items;
      }
      if (r.status >= 300 && r.status < 400) {
        items.push({ ok: false, name: 'The database can call the website', detail: `${url} redirects somewhere else. Run the latest supabase/creators.sql, then check again.` });
        return items;
      }
      if (r.body && Array.isArray(r.body.checks)) return items.concat(r.body.checks);
      if (r.status === 400) {
        items.push({ ok: false, name: 'The website is up to date', detail: 'The website is still running an older version. Wait for Vercel to finish deploying, then check again.' });
        return items;
      }
      items.push({ ok: false, name: 'The database can call the website', detail: `The website answered ${r.status}: ${r.text || 'nothing'}` });
      return items;
    }

    async function runInviteCheck() {
      state.inviteCheck = { running: true };
      render();
      const missing = (e) => /PGRST202|could not find the function/i.test(`${e.code} ${e.message}`);
      const fail = (detail) => {
        state.inviteCheck = { items: [{ ok: false, name: 'The database', detail }] };
        render();
      };
      const start = await sb.rpc('invite_selftest');
      if (start.error) return fail(missing(start.error) ? 'Run the latest supabase/creators.sql in Supabase first, then check again.' : friendly(start.error));
      if (!start.data || !start.data.ok) return fail((start.data && start.data.error) || 'Couldn’t start the check.');
      let res = null;
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const got = await sb.rpc('invite_selftest_result', { p_request: start.data.request_id });
        if (got.error) return fail(friendly(got.error));
        res = got.data;
        if (res && res.done) break;
      }
      state.inviteCheck = { items: explainCheck(res, start.data.url) };
      render();
    }

    function autoCard(ready, queued) {
      const c = state.campaign;
      const st = state.inviteStats || {};
      const failed = state.invites.filter((i) => i.status === 'failed').length;
      const manual = `<details class="vupload-more invite-manual"><summary>Send some now by hand</summary>
          <p class="offer-note">Sends straight away, and counts toward today’s limit. Failed invites are only resent this way, or with “Try failed ones again”.</p>
          <div class="form-actions">
            <label class="sr-only" for="inv-batch">How many</label>
            <select id="inv-batch" data-batch>${[10, 25, 50, 100].map((x) => `<option value="${x}"${x === 100 ? ' selected' : ''}>${x} now</option>`).join('')}</select>
            <button type="button" class="a-btn a-btn--ghost" data-send-invites ${ready && !state.inviteBusy ? '' : 'disabled'}>${icon('i-arrow')}Send now</button>
          </div></details>`;
      if (!c) {
        return `<section class="card invite-send"><div class="card-head"><h2>3. Send</h2></div>
          <p class="offer-note">Run the latest supabase/creators.sql in Supabase to turn on automatic sending (up to 100 a day, by itself).</p>${manual}</section>`;
      }
      const shared = `<p class="offer-note">Creator and brand invites send through the same Resend account, so keep both daily limits together within your Resend plan (the free plan sends 100 a day, alerts included).</p>`;
      const zone = (ZONES.find(([z]) => z === c.timezone) || [c.timezone, c.timezone])[1];
      const when = `${c.weekdays_only ? 'Monday to Friday' : 'Every day'}, ${hourLabel(c.start_hour)}–${hourLabel(c.end_hour)} ${esc(zone)} time`;
      const done = !c.active && /^Done/.test(c.paused_reason || '');
      const hasPace = 'pace' in c;
      const spread = c.pace === 'spread';
      const gap = Math.max(1, Math.round(((c.end_hour - c.start_hour) * 60) / Math.max(1, st.today_limit || c.daily_limit)));
      const how = spread
        ? `Spread through your sending hours: about one every ${gap === 1 ? 'minute' : `${gap} minutes`}.`
        : 'They go out right away, one after another, and new ones are picked up every minute.';
      const snd = c.sender_id ? senderById(c.sender_id) : null;
      const fromNote = st.sender
        ? ` From ${esc(st.sender.email)}: ${st.sender.sent} of ${st.sender.limit} today across both lists.`
        : '';
      const status = c.active
        ? `<div class="auto-status auto-status--on"><span class="auto-dot"></span><div><b>Sending automatically</b><small>Today: ${st.today_sent ?? 0} of ${st.today_limit ?? c.daily_limit} sent.${fromNote} ${when}. ${how} You can close this page.</small></div></div>`
        : done
          ? `<div class="auto-status auto-status--done">${icon('i-check')}<div><b>All sent</b><small>${esc(c.paused_reason)}</small></div></div>`
          : c.paused_reason
            ? `<div class="auto-status auto-status--paused">${icon('i-clock')}<div><b>Paused</b><small>${esc(c.paused_reason)}</small></div></div>`
            : `<div class="auto-status">${icon('i-clock')}<div><b>Off</b><small>Press Start and the site emails your list by itself, a few at a time, even with this page closed.</small></div></div>`;
      const opt = (v, cur, label) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
      const zones = ZONES.some(([z]) => z === c.timezone) ? ZONES : [[c.timezone, c.timezone], ...ZONES];
      return `
          <section class="card invite-send">
            <div class="card-head"><h2>3. Send automatically</h2>${c.active
              ? `<button type="button" class="a-btn a-btn--ghost a-btn--sm" data-campaign-pause>${icon('i-x-circle')}Pause</button>`
              : `<button type="button" class="a-btn a-btn--accent" data-campaign-start ${queued ? '' : 'disabled'}>${icon('i-play')}${c.paused_reason && !done ? 'Start again' : 'Start sending'}</button>`}</div>
            ${status}
            ${queued ? `<p class="offer-note invite-plan">${planText(c, queued)}</p>` : ''}
            <form class="auto-form" data-campaign novalidate>
              ${'sender_id' in c ? `<div class="field field--wide"><label for="ac-sender">Send from</label><select id="ac-sender" name="sender_id">
                <option value="">Default address (set on the website)</option>
                ${(state.senders || []).map((x) => `<option value="${esc(x.id)}"${x.id === c.sender_id ? ' selected' : ''}${x.active ? '' : ' disabled'}>${esc(senderLine(x))}${x.active ? '' : ' (turned off)'}</option>`).join('')}
              </select><small class="hint">${snd ? `Replies go to ${esc(snd.reply_to || 'hello@mavan.app')}. ` : ''}<a href="#senders">Add or manage senders</a></small></div>` : ''}
              ${hasPace ? `<div class="field field--wide"><label for="ac-pace">Pace</label><select id="ac-pace" name="pace">
                <option value="spread"${spread ? ' selected' : ''}>Spread through the sending hours (recommended)</option>
                <option value="now"${spread ? '' : ' selected'}>All at once, as fast as possible</option>
              </select></div>` : ''}
              <div class="field"><label for="ac-limit">Most per day</label><input id="ac-limit" name="daily_limit" type="number" min="1" max="500" step="1" value="${esc(c.daily_limit)}" inputmode="numeric"></div>
              <div class="field"><label for="ac-start">From</label><select id="ac-start" name="start_hour">${Array.from({ length: 24 }, (_, h) => opt(h, c.start_hour, hourLabel(h))).join('')}</select></div>
              <div class="field"><label for="ac-end">Until</label><select id="ac-end" name="end_hour">${Array.from({ length: 24 }, (_, h) => opt(h + 1, c.end_hour, hourLabel(h + 1))).join('')}</select></div>
              <div class="field"><label for="ac-tz">Time zone</label><select id="ac-tz" name="timezone">${zones.map(([z, l]) => opt(z, c.timezone, l)).join('')}</select></div>
              <label class="a-check"><input type="checkbox" name="weekdays_only" ${c.weekdays_only ? 'checked' : ''}><span>Weekdays only</span></label>
              <label class="a-check"><input type="checkbox" name="warmup" ${c.warmup ? 'checked' : ''}><span>Warm up slowly: 20 on the first day, then 10 more each day until the limit</span></label>
            </form>
            ${failed ? `<p class="offer-note">${failed} failed. <button type="button" class="link" data-retry-failed>Try failed ones again</button></p>` : ''}
            ${checkBox()}
            ${shared}
            <details class="vupload-more invite-tips"><summary>${icon('i-shield')}Keeping invites out of spam</summary>
              <ul class="tips">
                <li><b>Already done for you:</b> one personal email per person with no images or tracking, a real reply-to address, a one-click unsubscribe, addresses on dead domains skipped, a slow warm-up, and sending pauses itself if invites bounce or get marked as spam.</li>
                <li><b>In Resend:</b> your domain must show <i>Verified</i> (SPF and DKIM records). Turn off open and click tracking for it.</li>
                <li><b>At your domain provider:</b> add a DMARC record: name <code>_dmarc</code>, type TXT, value <code>v=DMARC1; p=none;</code></li>
                <li><b>Resend’s free plan</b> sends 100 emails a day and 3,000 a month, and Mavan’s alerts count too. Keep the limit at about 80, or upgrade Resend.</li>
                <li><b>Before you start,</b> send yourself a test and check it lands in your main inbox, not Spam or Promotions. Reply to everyone who answers.</li>
              </ul></details>
            ${manual}
          </section>`;
    }

    /* =====================================================================
       Views
       ===================================================================== */
    function chatView() {
      if (state.chatMissing) {
        return `<section class="card">${empty('i-chat', 'Live chat isn’t switched on yet', 'Run the latest supabase/creators.sql in Supabase, then reload this page.')}</section>`;
      }
      const id = route.arg;
      const list = [...state.chats].sort((a, b) => (chatWaiting(b) - chatWaiting(a)) || (Date.parse(b.updated_at) - Date.parse(a.updated_at)));
      const c = state.chats.find((x) => x.id === id);
      const items = list.length
        ? list.map((x) => `<a class="chat-row${x.id === id ? ' is-current' : ''}${chatWaiting(x) ? ' is-waiting' : ''}${x.status === 'closed' ? ' is-closed' : ''}" href="#chat/${esc(x.id)}">
              <span class="app-ava">${esc(initials(x.name, x.email))}</span>
              <span class="chat-row-txt"><b>${esc(x.name || x.email || 'Visitor')}</b><small>${esc(x.last_message || '')}</small></span>
              <span class="chat-row-meta"><small>${esc(ago(x.updated_at))}</small>${chatWaiting(x) ? '<i class="chat-new">New</i>' : `<i class="chat-topic">${esc(CHAT_TOPICS[x.topic] || 'Other')}</i>`}</span>
            </a>`).join('')
        : `<p class="thread-empty">No chats yet. They appear here as soon as someone writes in the chat bubble on the website.</p>`;
      let thread;
      if (c) {
        const msgs = state.chatMsgs.filter((m) => m.chat_id === c.id);
        thread = `<section class="card chat-thread">
            <div class="chat-thread-head">
              <div class="who"><span class="app-ava">${esc(initials(c.name, c.email))}</span><div><b>${esc(c.name || 'Visitor')}</b><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></div></div>
              <div class="chat-actions">
                <a class="a-btn a-btn--ghost a-btn--sm" href="mailto:${esc(c.email)}">${icon('i-mail')}Email</a>
                <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-chat-status="${esc(c.id)}">${c.status === 'open' ? `${icon('i-check')}Close` : `${icon('i-repeat')}Reopen`}</button>
                <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-chat-delete="${esc(c.id)}">${icon('i-x-circle')}Delete</button>
              </div>
            </div>
            <p class="chat-meta">${esc(CHAT_TOPICS[c.topic] || 'Other')} · ${c.lang === 'fa' ? 'Dari page · ' : ''}${esc(c.page || '')} · started ${esc(ago(c.created_at))}${c.status === 'closed' ? ' · <b>Closed</b>' : ''}</p>
            <div class="thread-list chat-list" data-chat-scroll>${msgs.map((m) => `<div class="msg ${m.from_team ? 'msg--me' : 'msg--team'}"><div class="msg-bubble" dir="auto">${lines(m.body)}</div><small>${m.from_team ? 'Mavan' : esc(c.name || 'Visitor')} · ${esc(ago(m.created_at))}</small></div>`).join('')}</div>
            <form class="thread-form" data-chat-reply="${esc(c.id)}" novalidate>
              <label class="sr-only" for="chat-reply">Reply</label>
              <textarea id="chat-reply" name="body" maxlength="2000" rows="2" dir="auto" placeholder="Reply to ${esc((c.name || 'them').split(' ')[0])}… (Enter sends, Shift+Enter for a new line)" required></textarea>
              <button class="a-btn a-btn--dark a-btn--sm" type="submit">Send</button>
            </form>
            <p class="offer-note">They see your reply in the chat straight away. If they’ve left the page, it’s emailed to them.</p>
          </section>`;
      } else {
        thread = `<section class="card chat-thread chat-thread--empty">${empty('i-chat', list.length ? 'Pick a chat' : 'Waiting for the first chat', list.length ? 'Choose a conversation on the left to read it and reply.' : 'The orange chat bubble is on every page of the website.')}</section>`;
      }
      return `
        <div class="chat-admin">
          <section class="card chat-side">
            <div class="card-head"><h2>Conversations</h2><span class="chat-live" data-chat-live>${icon('i-zap')}Live</span></div>
            <div class="chat-rows">${items}</div>
          </section>
          ${thread}
        </div>
        <section class="card chat-alarm">
          <div class="card-head"><h2>${icon('i-bell')}Alarm on your computer</h2></div>
          <p class="offer-note">A small Windows app that rings loudly the moment someone writes in the chat, even when this page is closed. It starts by itself when the computer starts.</p>
          <ol class="chat-steps">
            <li>Install Python from <a href="https://www.python.org/downloads/" target="_blank" rel="noopener">python.org</a>. On the first screen, tick <b>Add python.exe to PATH</b>.</li>
            <li><a href="${M.base}assets/downloads/mavan-chat-alarm.py" download>Download the alarm app</a> and save it somewhere it can stay, for example your Documents folder.</li>
            <li>Double-click it, or open Command Prompt in that folder and run <code>python mavan-chat-alarm.py --install</code>. Paste your alarm key when it asks.</li>
          </ol>
          <div class="chat-key">
            ${state.alarmKey
              ? `<code data-key>${esc(state.alarmKey)}</code><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-copy-key>Copy</button>`
              : `<button type="button" class="a-btn a-btn--dark a-btn--sm" data-alarm-key>${icon('i-lock')}Show my alarm key</button>`}
          </div>
          <p class="offer-note">Keep the key private: it only lets the app see that a chat is waiting (name, topic and the first line), nothing else.</p>
        </section>`;
    }

    const views = {
      chat: () => chatView(),
      overview() {
        const pend = pendingSubs();
        const pay = readyToPay();
        const waiting = state.creators.filter((c) => c.status === 'pending');
        const activeJobs = state.jobs.filter((j) => ['open', 'active'].includes(j.status));
        const stale = state.deals.filter((d) => d.status === 'offered' && Date.now() - new Date(d.created_at) > 3 * 86400000);
        const short = activeJobs.filter((j) => dealsOfJob(j.id).filter((d) => LIVE_DEAL.includes(d.status) && d.status !== 'offered').length < j.creator_count);
        const late = state.items.filter((i) => {
          const d = dealById(i.deal_id);
          const due = i.due_date || (d && d.due_date);
          return d && ['accepted', 'changes'].includes(d.status) && ['todo', 'changes'].includes(i.status) && due && daysLeft(due) < 0;
        });
        const margin = activeJobs.concat(state.jobs.filter((j) => j.status === 'done')).map((j) => ({ fee: jobMoney(j).margin, currency: j.currency }));
        const att = [
          [pend.length, 'i-play', `${pend.length} video${pend.length === 1 ? '' : 's'} waiting for review`, '#review'],
          [pay.length, 'i-wallet', `${pay.length} creator${pay.length === 1 ? '' : 's'} ready to be paid (${totals(pay)})`, '#payouts'],
          [waiting.length, 'i-users', `${waiting.length} new creator${waiting.length === 1 ? '' : 's'} to approve`, '#creators'],
          [late.length, 'i-clock', `${late.length} video${late.length === 1 ? ' is' : 's are'} late`, '#deals'],
          [stale.length, 'i-inbox', `${stale.length} offer${stale.length === 1 ? ' has' : 's have'} had no reply for 3+ days`, '#deals'],
          [short.length, 'i-target', `${short.length} job${short.length === 1 ? ' needs' : 's need'} more creators`, '#jobs'],
        ].filter(([n]) => n);
        return `
          <div class="a-stats">
            <a class="a-stat" href="#jobs"><span class="a-stat-ico">${icon('i-briefcase')}</span><span><b>${activeJobs.length}</b><small>Live jobs</small></span></a>
            <a class="a-stat" href="#review"><span class="a-stat-ico">${icon('i-play')}</span><span><b>${pend.length}</b><small>Videos to review</small></span></a>
            <a class="a-stat" href="#payouts"><span class="a-stat-ico">${icon('i-wallet')}</span><span><b>${esc(totals(pay))}</b><small>Ready to pay</small></span></a>
            <a class="a-stat" href="#creators"><span class="a-stat-ico">${icon('i-users')}</span><span><b>${state.creators.filter((c) => c.status === 'approved').length}</b><small>Approved creators</small></span></a>
          </div>
          <div class="grid-2">
            <section class="card"><div class="card-head"><h2>Needs you</h2></div>
              ${att.length ? `<div class="todo">${att.map(([, ico, t, href]) => `<a class="todo-item" href="${href}"><span class="todo-ico">${icon(ico)}</span><span><b>${esc(t)}</b></span>${icon('i-arrow')}</a>`).join('')}</div>` : empty('i-check', 'All caught up', 'Nothing is waiting on you right now.')}
            </section>
            <section class="card"><div class="card-head"><h2>Money on live and done jobs</h2></div>
              <div class="money-row money-row--stack">
                <div class="money"><small>Brand budgets</small><b>${esc(totals(activeJobs.concat(state.jobs.filter((j) => j.status === 'done')).map((j) => ({ fee: j.brand_budget, currency: j.currency }))))}</b></div>
                <div class="money"><small>Creator fees</small><b>${esc(totals(activeJobs.concat(state.jobs.filter((j) => j.status === 'done')).map((j) => ({ fee: jobMoney(j).planned, currency: j.currency }))))}</b></div>
                <div class="money money--dark"><small>Mavan keeps</small><b>${esc(totals(margin))}</b></div>
              </div>
            </section>
          </div>
          <section class="card"><div class="card-head"><h2>Live jobs</h2><a href="#jobs">All jobs</a></div>
            ${activeJobs.length ? `<div class="jobs">${activeJobs.slice(0, 4).map(jobCard).join('')}</div>` : empty('i-briefcase', 'No live jobs', 'Add a brand, then create a job with a brief for each video.', `<a class="a-btn a-btn--accent a-btn--sm" href="#job/new">${icon('i-plus')}New job</a>`)}
          </section>`;
      },

      jobs() {
        const order = ['open', 'active', 'draft', 'done', 'cancelled'];
        const list = [...state.jobs].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
        return `
          <div class="toolbar"><a class="a-btn a-btn--accent" href="#job/new">${icon('i-plus')}New job</a>${state.brands.length ? '' : '<span class="offer-note">Add a brand first.</span>'}</div>
          ${list.length ? `<div class="jobs">${list.map(jobCard).join('')}</div>` : empty('i-briefcase', 'No jobs yet', 'A job is one brand brief: who you need, the money, the dates and a brief for every video. AI then finds the best creators for it.')}`;
      },

      brands() {
        return `
          <div class="toolbar"><button type="button" class="a-btn a-btn--accent" data-brand="">${icon('i-plus')}New brand</button></div>
          <section class="card">
            ${state.brands.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Brand</th><th>Contact</th><th>Video reviewers</th><th>Jobs</th><th></th></tr></thead><tbody>${state.brands
              .map((b) => {
                const jobs = state.jobs.filter((j) => j.brand_id === b.id);
                const site = safeUrl(b.website);
                return `<tr data-brand-row="${esc(b.id)}">
                  <td><div class="who">${logo(b.name)}<div><b>${esc(b.name)}</b><small>${esc([b.industry, b.city].filter(Boolean).join(' · '))}${site ? ` · <a href="${esc(site)}" target="_blank" rel="noopener noreferrer">Website ↗</a>` : ''}</small></div></div></td>
                  <td>${esc(b.contact_name || '-')}<small>${esc(b.contact_email)}</small></td>
                  <td>${b.review_emails.length ? b.review_emails.map((e) => `<small>${esc(e)}</small>`).join('') : '<small>None yet. You review for them.</small>'}</td>
                  <td>${jobs.length}<small>${jobs.filter((j) => ['open', 'active'].includes(j.status)).length} live</small></td>
                  <td class="row-actions"><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-brand="${esc(b.id)}">Edit</button><a class="a-btn a-btn--dark a-btn--sm" href="#job/new?brand=${esc(b.id)}">New job</a></td>
                </tr>`;
              })
              .join('')}</tbody></table></div>` : empty('i-layers', 'No brands yet', 'Add the brands you work with. Add a reviewer email and they can approve videos themselves at mavan.app/partners/brands/review/.')}
          </section>`;
      },

      creators() {
        const q = state.q.toLowerCase();
        const list = state.creators.filter(
          (c) => (state.filter === 'all' || c.status === state.filter) && (!q || [c.full_name, c.email, c.niche, c.city, c.platform, (noteOf(c.id).tags || []).join(' ')].join(' ').toLowerCase().includes(q))
        );
        const n = (s) => state.creators.filter((c) => c.status === s).length;
        return `
          <div class="a-stats">
            <div class="a-stat"><span class="a-stat-ico">${icon('i-users')}</span><span><b>${state.creators.length}</b><small>Creators</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-clock')}</span><span><b>${n('pending')}</b><small>Waiting for review</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-check')}</span><span><b>${n('approved')}</b><small>Approved</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-briefcase')}</span><span><b>${state.deals.filter((d) => OPEN_DEAL.includes(d.status)).length}</b><small>Open offers</small></span></div>
          </div>
          <section class="card">
            <div class="admin-tools">
              <input type="search" placeholder="Search name, email, niche, city, tag" value="${esc(state.q)}" data-q aria-label="Search creators">
              <select data-filter aria-label="Filter by status">
                ${['all', 'pending', 'approved', 'paused'].map((s) => `<option value="${s}"${s === state.filter ? ' selected' : ''}>${s === 'all' ? 'All statuses' : CREATOR_STATUS[s][0]}</option>`).join('')}
              </select>
            </div>
            ${list.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Platform</th><th>Niche · based in</th><th>Track record</th><th>Status</th><th></th></tr></thead><tbody>${list
              .map((c) => {
                const link = safeUrl(c.profile_url);
                const note = noteOf(c.id);
                const done = state.deals.filter((d) => d.creator_id === c.id && ['completed', 'paid'].includes(d.status)).length;
                return `<tr data-creator="${esc(c.id)}">
                  <td><a class="cv-link" href="#creator/${esc(c.id)}" title="See everything about ${esc(c.full_name || c.email)}">${who(c, `<small>${esc(c.email)}</small>`)}</a></td>
                  <td>${esc(c.platform || '-')} · ${esc(c.audience || '?')}${link ? `<small><a href="${esc(link)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-ink)">Profile ↗</a></small>` : ''}${othersOf(c.id).length ? `<small class="creator-others">Also: ${othersLine(c.id)}</small>` : ''}</td>
                  <td>${esc(c.niche || '-')}<small>${esc(c.city)}</small></td>
                  <td>${stars(note.rating) || '<small>Not rated</small>'}<small>${done} done${(note.tags || []).length ? ` · ${esc(note.tags.join(', '))}` : ''}</small></td>
                  <td><select data-creator-status aria-label="Status">${Object.entries(CREATOR_STATUS).map(([v, [t]]) => `<option value="${v}"${v === c.status ? ' selected' : ''}>${t}</option>`).join('')}</select><small>Joined ${esc(fmtDate(c.created_at))}</small></td>
                  <td class="row-actions"><a class="a-btn a-btn--ghost a-btn--sm" href="#creator/${esc(c.id)}">${icon('i-eye')}View</a><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-notes="${esc(c.id)}">Notes</button><button type="button" class="a-btn a-btn--dark a-btn--sm" data-new-deal="${esc(c.id)}">Offer</button></td>
                </tr>`;
              })
              .join('')}</tbody></table></div>` : empty('i-users', 'No creators here yet', 'New sign-ups appear here, and you get an email for each one.')}
          </section>`;
      },

      connect() {
        if (state.keysMissing) return empty('i-link', 'Run the latest database update first', 'Open Supabase › SQL Editor, paste all of supabase/creators.sql and press Run. Then reload this page.');
        if (!state.leadKeys) return '<p class="offer-note">Loading…</p>';
        return `
          <div class="toolbar"><button type="button" class="a-btn a-btn--accent" data-key-new>${icon('i-plus')}Make a connector link</button>
            <span class="offer-note">Claude can then add leads, check emails and see your lists. It can’t send emails, see your settings or delete anything.</span></div>
          <section class="card"><div class="card-head"><h2>Your connector links</h2></div>
            ${state.leadKeys.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Name</th><th>Made</th><th>Last used</th><th class="num">Leads added</th><th></th></tr></thead><tbody>${state.leadKeys
              .map((k) => `<tr><td><b>${esc(k.name)}</b><small>Link ends in …${esc(k.hint)}</small></td><td>${esc(fmtDate(k.created_at))}</td><td>${k.last_used_at ? esc(ago(k.last_used_at)) : '<small>Not yet</small>'}</td><td class="num">${esc(k.leads_added)}</td>
                <td class="row-actions">${k.revoked ? '<span class="a-pill">Turned off</span>' : `<button type="button" class="a-btn a-btn--ghost a-btn--sm" data-key-revoke="${esc(k.id)}">Turn off</button>`}</td></tr>`)
              .join('')}</tbody></table></div>` : empty('i-link', 'No connector links yet', 'Make one, then paste it into Claude as a custom connector.')}
          </section>
          <section class="card"><div class="card-head"><h2>Connect it to Claude</h2></div>
            <ol class="tips sender-steps">
              <li>Press <b>Make a connector link</b> and copy the link. It’s shown only once, so keep it private, like a password.</li>
              <li>In Claude, open <b>Settings › Connectors › Add custom connector</b>. Name it <i>Mavan leads</i>, paste the link as the URL, leave the advanced settings empty and press <b>Add</b>.</li>
              <li>In Claude Duet, make sure the <i>Mavan leads</i> connector is on, then give it the instructions below, or ask it any time: “add these creators to Mavan”.</li>
              <li>New leads appear on <a href="#invites">Creator invites</a> and <a href="#brandinvites">Brand invites</a>, marked “Added by …”. They’re emailed when sending is on for that list.</li>
            </ol>
            <p class="offer-note">If a link ever leaks, press <b>Turn off</b> and make a new one.</p>
          </section>
          <section class="card"><div class="card-head"><h2>Instructions for Claude Duet</h2><button type="button" class="link" data-copy-prompt>Copy</button></div>
            <pre class="duet-prompt">${esc(DUET_PROMPT)}</pre>
          </section>`;
      },

      senders() {
        if (state.invitesMissing || state.sendersMissing) {
          return empty('i-gear', 'Run the latest database update first', 'Open Supabase › SQL Editor, paste all of supabase/creators.sql and press Run. Then reload this page.');
        }
        const stat = (id) => (state.senderStats || []).find((x) => x.id === id) || {};
        const used = (id) => ['creator', 'brand'].filter((k) => state.campaigns[k] && state.campaigns[k].sender_id === id).map((k) => (k === 'brand' ? 'Brand invites' : 'Creator invites'));
        const total = (state.senders || []).filter((x) => x.active).reduce((n, x) => n + (stat(x.id).today_limit ?? x.daily_limit), 0);
        return `
          <div class="toolbar"><button type="button" class="a-btn a-btn--accent" data-sender-edit="">${icon('i-plus')}Add a sender</button>
            <span class="offer-note">${state.senders.length ? `Together they can send up to <b>${total}</b> a day right now.` : 'Add an address on a domain you’ve verified in Resend, for example hello@mavan-partners.com.'}</span></div>
          ${state.resendAccounts ? `<div class="acct-strip">${[1, 2]
            .map((n) => `<span class="${state.resendAccounts[n] ? 'is-ok' : 'is-off'}">${icon(state.resendAccounts[n] ? 'i-check' : 'i-x-circle')}Resend account ${n}: ${state.resendAccounts[n] ? 'connected' : 'not set up'}</span>`)
            .join('')}</div>` : ''}
          ${state.senders.length ? `<div class="sender-list">${state.senders
            .map((x) => {
              const t = stat(x.id);
              const lists = used(x.id);
              return `<section class="card sender-card${x.active ? '' : ' is-off'}" data-sender="${esc(x.id)}">
                <div class="sender-head"><div><b>${esc(x.from_name)}</b><span>${esc(x.email)}</span></div>
                  ${x.active ? '<span class="a-pill a-pill--ok">On</span>' : '<span class="a-pill">Off</span>'}</div>
                <dl class="cv-list">
                  <div class="cv-row"><dt>Resend account</dt><dd>Account ${acctOf(x)}<small>${acctReady(acctOf(x)) ? `Key: ${acctOf(x) === 2 ? 'RESEND_API_KEY_2' : 'RESEND_API_KEY'} in Vercel` : `<span class="is-bad">Not set up: add ${acctOf(x) === 2 ? 'RESEND_API_KEY_2' : 'RESEND_API_KEY'} in Vercel</span>`}</small></dd></div>
                  <div class="cv-row"><dt>Replies go to</dt><dd>${esc(x.reply_to || 'hello@mavan.app (default)')}</dd></div>
                  <div class="cv-row"><dt>Today</dt><dd><b>${t.today_sent ?? 0}</b> of ${t.today_limit ?? x.daily_limit} sent<small>${x.warmup && (t.today_limit ?? x.daily_limit) < x.daily_limit ? `Warming up: rises by 10 a day until ${x.daily_limit}` : `Most per day: ${x.daily_limit}, both lists together`}</small></dd></div>
                  <div class="cv-row"><dt>Last 7 days</dt><dd>${t.week_sent ?? 0} sent${t.week_bounced ? ` · <span class="is-bad">${t.week_bounced} bounced</span>` : ''}<small>${t.total_sent ?? 0} sent in total</small></dd></div>
                  <div class="cv-row"><dt>Used by</dt><dd>${lists.length ? esc(lists.join(' and ')) : '<span class="cv-none">Not chosen on an invite page yet</span>'}</dd></div>
                </dl>
                <div class="sender-actions">
                  <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-sender-test="${esc(x.id)}">${icon('i-mail')}Send me a test</button>
                  <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-sender-edit="${esc(x.id)}">Edit</button>
                  <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-sender-toggle="${esc(x.id)}">${x.active ? 'Turn off' : 'Turn on'}</button>
                  <button type="button" class="link link--danger" data-sender-delete="${esc(x.id)}">Delete</button>
                </div>
              </section>`;
            })
            .join('')}</div>` : ''}
          <section class="card"><div class="card-head"><h2>Adding a new domain</h2></div>
            <ol class="tips sender-steps">
              <li><b>In Resend › Domains</b>, add the domain (for example <code>mavan-partners.com</code>) and add the DNS records it shows at your domain provider. Wait until it says <i>Verified</i>. Turn off open and click tracking for it.</li>
              <li><b>At your domain provider</b>, also add DMARC: name <code>_dmarc</code>, type TXT, value <code>v=DMARC1; p=none;</code></li>
              <li><b>Here</b>, press <i>Add a sender</i>, use an address on that domain, keep warm-up on, and press <i>Send me a test</i>.</li>
              <li><b>On Creator invites or Brand invites</b>, choose it under <i>Send from</i>, then press <i>Check sending setup</i>.</li>
            </ol>
            <h3 class="sender-sub">Using a second Resend account</h3>
            <ol class="tips sender-steps">
              <li>In the second Resend account, add and verify the domain (as above), then go to <b>API Keys › Create API key</b> with <i>Sending access</i>.</li>
              <li>In <b>Vercel › your project › Settings › Environment Variables</b>, add it as <code>RESEND_API_KEY_2</code>, then redeploy (Deployments › ⋯ › Redeploy). The key never goes in this page, so it can’t leak from the admin.</li>
              <li>In that Resend account, go to <b>Webhooks › Add</b>: <code>https://www.mavan.app/api/resend-webhook</code> with <i>email.bounced</i> and <i>email.complained</i>. Copy its signing secret into Vercel as <code>RESEND_WEBHOOK_SECRET_2</code>, so bounces from it are caught too.</li>
              <li>Here, edit the sender and set <b>Resend account</b> to <i>Account 2</i>. The status above turns to “connected”.</li>
            </ol>
            <p class="offer-note">Resend’s free plan allows <b>one domain</b> and <b>100 emails a day</b> in total. To send from a second domain or more than 100 a day, upgrade Resend (Pro). The same Resend key sends from every verified domain, so nothing changes on the website. A brand-new domain should warm up: start at 20 a day and rise slowly, or invites land in spam.</p>
          </section>`;
      },

      review() {
        const list = pendingSubs().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        if (!list.length) return empty('i-check', 'Nothing to review', 'New videos show up here, and you get an email for each one.');
        return `<div class="review-list">${list.map((s) => reviewCard(s)).join('')}</div>`;
      },

      deals() {
        return `
          <div class="toolbar"><button type="button" class="a-btn a-btn--accent" data-new-deal="">${icon('i-plus')}Quick offer</button><span class="offer-note">For a full brief and AI matching, create a job instead.</span></div>
          <section class="card">
            ${state.deals.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Offer</th><th>Progress</th><th class="num">Fee</th><th>Status</th></tr></thead><tbody>${state.deals
              .map((d) => {
                const c = creatorById(d.creator_id);
                const unread = state.msgs.filter((m) => m.deal_id === d.id).slice(-1)[0];
                return `<tr data-deal="${esc(d.id)}">
                  <td>${who(c)}</td>
                  <td><a href="#deal/${esc(d.id)}"><b>${esc(d.brand_name)}</b> · ${esc(d.title)}</a><small>${esc(d.deliverables)}${d.due_date ? ` · due ${esc(fmtDate(d.due_date))}` : ''}</small>${unread && !unread.from_team ? `<small class="new-msg">${icon('i-mail')}New message</small>` : ''}</td>
                  <td>${progress(d) || '<small>-</small>'}</td>
                  <td class="num">${esc(money(d.fee, d.currency))}</td>
                  <td><select data-deal-status aria-label="Status">${Object.entries(DEAL_STATUS).map(([v, [t]]) => `<option value="${v}"${v === d.status ? ' selected' : ''}>${t}</option>`).join('')}</select><small>${esc(ago(d.updated_at))}</small></td>
                </tr>`;
              })
              .join('')}</tbody></table></div>` : empty('i-briefcase', 'No offers yet', 'Create a job and let AI pick the creators, or send a quick offer.')}
          </section>`;
      },

      payouts() {
        const due = readyToPay();
        const paid = state.deals.filter((d) => d.status === 'paid').sort((a, b) => new Date(b.paid_at || b.updated_at) - new Date(a.paid_at || a.updated_at));
        return `
          <div class="money-row">
            <div class="money money--dark"><small>To pay now</small><b>${esc(totals(due))}</b></div>
            <div class="money"><small>Paid so far</small><b>${esc(totals(paid))}</b></div>
            <div class="money"><small>Still in progress</small><b>${esc(totals(state.deals.filter((d) => ['accepted', 'submitted', 'changes'].includes(d.status))))}</b></div>
          </div>
          <section class="card"><div class="card-head"><h2>Ready to pay</h2></div>
            ${due.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Offer</th><th>Pay to</th><th class="num">Amount</th><th></th></tr></thead><tbody>${due
              .map((d) => {
                const c = creatorById(d.creator_id);
                return `<tr data-deal="${esc(d.id)}"><td>${who(c)}</td><td><a href="#deal/${esc(d.id)}">${esc(d.brand_name)} · ${esc(d.title)}</a><small>Approved ${esc(fmtDate(d.completed_at || d.updated_at))}</small></td>
                  <td>${c.payout_method ? `${esc(c.payout_method)}<small>${esc(c.payout_details)}</small>` : '<small class="warn-text">Not set. Ask the creator.</small>'}</td>
                  <td class="num"><b>${esc(money(d.fee, d.currency))}</b></td>
                  <td><button type="button" class="a-btn a-btn--accent a-btn--sm" data-pay="${esc(d.id)}">${icon('i-check')}Mark paid</button></td></tr>`;
              })
              .join('')}</tbody></table></div>` : empty('i-wallet', 'Nothing to pay', 'When every video in an offer is approved, it shows up here.')}
          </section>
          ${paid.length ? `<section class="card"><div class="card-head"><h2>Paid</h2></div><div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Offer</th><th>Paid</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>${paid
            .map((d) => `<tr><td>${who(creatorById(d.creator_id))}</td><td><a href="#deal/${esc(d.id)}">${esc(d.brand_name)} · ${esc(d.title)}</a></td><td>${esc(fmtDate(d.paid_at || d.updated_at))}</td><td>${esc(d.payout_ref || '-')}</td><td class="num">${esc(money(d.fee, d.currency))}</td></tr>`)
            .join('')}</tbody></table></div></section>` : ''}`;
      },

      brandinvites() {
        return views.invites();
      },

      invites() {
        if (state.invitesMissing) return empty('i-mail', 'One more step', 'Run the latest supabase/creators.sql in Supabase to turn on invites.');
        const brand = state.ik === 'brand';
        if (brand && !state.campaigns.brand) return empty('i-mail', 'One more step', 'Run the latest supabase/creators.sql in Supabase to turn on brand invites.');
        const SRC = sourcesFor(state.ik);
        const all = state.invites;
        const n = (...st) => all.filter((i) => st.includes(i.status)).length;
        const ready = n('new', 'failed');
        const queued = n('new');
        const t = state.tpl;
        const f = state.inviteFilter;
        const list = all.filter((i) => f === 'all' || (f === 'ready' ? ['new', 'failed'].includes(i.status) : i.status === f));
        const q = state.q.toLowerCase();
        const shown = q ? list.filter((i) => [i.email, i.first_name, i.company, i.website, i.handle, i.niche, i.city].join(' ').toLowerCase().includes(q)) : list;
        return `
          <div class="a-stats">
            <div class="a-stat"><span class="a-stat-ico">${icon('i-inbox')}</span><span><b>${queued}</b><small>Waiting to be sent</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-mail')}</span><span><b>${n('sent')}</b><small>Sent</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-check')}</span><span><b>${n('joined')}</b><small>Joined</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-x-circle')}</span><span><b>${n('unsubscribed')}</b><small>Unsubscribed</small></span></div>
          </div>
          <div class="grid-2 grid-2--even">
            <section class="card">
              <div class="card-head"><h2>1. Add ${brand ? 'brands' : 'creators'}</h2></div>
              <form class="invite-import" data-import novalidate>
                <label class="drop"><input type="file" name="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"><span class="drop-ico">${icon('i-file')}</span><span class="drop-text"><b data-file-label>Choose an Excel or CSV file</b><small>.xlsx or .csv. From Google Sheets: File &gt; Download &gt; Excel</small></span></label>
                <details class="vupload-more"><summary>Or paste the list</summary><div class="field"><label for="inv-paste" class="sr-only">Paste</label><textarea id="inv-paste" name="paste" rows="5" placeholder="${brand ? 'email, contact name, company, website, industry, city&#10;maria@example.com, Maria Rossi, Bella Napoli, bellanapoli.ca, Restaurant, Hamilton' : 'email, name, handle, platform, niche, city&#10;sara@example.com, Sara Khan, @sara.eats, Instagram, Food, Halifax'}"></textarea></div></details>
                <p class="offer-note">${brand
                  ? 'Columns we read from the first sheet: email (needed), contact name or first name, company (or business), website, industry, city. Each email is written from these, so the more you fill in, the more personal it reads. Duplicates, brands you already work with and anyone who unsubscribed are skipped.'
                  : 'Columns we read from the first sheet: email (needed), name or first name, handle, platform, niche, city. Each person’s email is written from these, so the more you fill in, the more personal it reads. Duplicates, existing creators and anyone who unsubscribed are skipped.'}</p>
                <div class="field"><label for="inv-src">Where did you get these emails?</label>
                  <select id="inv-src" name="source" required><option value="">Choose one</option>${Object.entries(SRC).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
                  <small class="hint">Only invite people who made their email public for business, or gave it to you. Never a bought or scraped list.</small></div>
                <div class="field"><label for="inv-note">Note <span class="opt">(optional, e.g. “${brand ? 'Business websites, Dec 2026' : 'Instagram bios, Dec 2026'}”)</span></label><input id="inv-note" name="note" maxlength="300"></div>
                <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
                <button class="a-btn a-btn--dark" type="submit">${icon('i-plus')}Add to the list</button>
              </form>
            </section>
            <section class="card">
              <div class="card-head"><h2>2. Your email</h2><button type="button" class="link" data-tpl-reset>Reset</button></div>
              <form class="invite-tpl" data-tpl novalidate>
                <div class="field"><label for="tpl-sender">Signed by</label><input id="tpl-sender" name="sender" maxlength="80" value="${esc(t.sender)}"></div>
                <div class="field"><label for="tpl-subject">Subject</label><input id="tpl-subject" name="subject" maxlength="160" value="${esc(t.subject)}"></div>
                <div class="field"><label for="tpl-body">Message</label><textarea id="tpl-body" name="body" rows="11" maxlength="4000">${esc(t.body)}</textarea>
                  <small class="hint">${brand
                    ? 'Every brand email opens with “Hi there,”. Personalise the rest with {company}, {industry}, {city}, {website}. Add a fallback for blanks like {company|your brand}. {join_link} becomes www.mavan.app/partners/brands/.'
                    : 'Personalise with {first_name}, {handle}, {platform}, {niche}, {city}. Add a fallback for blanks like {first_name|there}. {join_link} becomes www.mavan.app/partners/creators/.'} Your postal address and an unsubscribe link are added at the bottom automatically.</small></div>
                <div class="form-actions"><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-preview>${icon('i-eye')}Preview</button><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-test-send>${icon('i-mail')}Send me a test</button><small class="hint" data-tpl-saved aria-live="polite"></small></div>
              </form>
            </section>
          </div>
${autoCard(ready, queued)}
          <section class="card">
            <div class="admin-tools">
              <input type="search" placeholder="${brand ? 'Search email, name, company, website, industry, city' : 'Search email, name, handle, niche, city'}" value="${esc(state.q)}" data-q aria-label="Search invites">
              <select data-invite-filter aria-label="Filter by status">${[['all', 'Everyone'], ['ready', 'Waiting to be sent'], ['sent', 'Sent'], ['failed', 'Failed'], ['bounced', 'Bounced'], ['joined', 'Joined'], ['unsubscribed', 'Unsubscribed']].map(([v, l]) => `<option value="${v}"${v === f ? ' selected' : ''}>${l}</option>`).join('')}</select>
              ${all.length ? `<button type="button" class="a-btn a-btn--ghost a-btn--sm" data-invites-clear>${icon('i-x-circle')}Remove everyone</button>` : ''}
            </div>
            ${shown.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>${brand ? 'Contact' : 'Creator'}</th><th>${brand ? 'Business' : 'Profile'}</th><th>Source</th><th>Status</th><th></th></tr></thead><tbody>${shown
              .slice(0, 500)
              .map((i) => `<tr data-invite="${esc(i.id)}">
                <td><b>${esc(i.first_name || '-')}</b><small>${esc(i.email)}</small></td>
                <td>${esc((brand ? [i.company, i.website] : [i.handle, i.platform]).filter(Boolean).join(' · ') || '-')}<small>${esc([i.niche, i.city].filter(Boolean).join(' · '))}</small></td>
                <td><small>${esc(SRC[i.source] || i.source)}${i.source_note ? ` · ${esc(i.source_note)}` : ''}</small></td>
                <td>${pill(INVITE_STATUS, i.status)}<small>${i.status === 'failed' ? esc(i.error) : i.status === 'bounced' ? 'The address doesn’t exist. Not emailed again.' : i.sent_at ? `Sent ${esc(ago(i.sent_at))}` : `Added ${esc(ago(i.created_at))}`}</small></td>
                <td class="row-actions"><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-invite-email title="See the email this person gets">${icon('i-eye')}Email</button>${['new', 'failed', 'bounced'].includes(i.status) ? `<button type="button" class="a-btn a-btn--ghost a-btn--sm" data-invite-remove>Remove</button>` : i.status === 'sending' && Date.now() - new Date(i.updated_at) > 15 * 60000 ? `<button type="button" class="a-btn a-btn--ghost a-btn--sm" data-invite-reset title="Stuck: check Resend before sending again">Mark failed</button>` : ''}</td>
              </tr>`)
              .join('')}</tbody></table></div>${shown.length > 500 ? `<p class="offer-note">Showing the first 500 of ${shown.length}. Search to find others.</p>` : ''}` : empty('i-mail', all.length ? 'Nobody here' : brand ? 'No brands added yet' : 'No creators added yet', all.length ? 'Try another filter.' : 'Add your list above. Nothing is sent until you press Start.')}
          </section>`;
      },

      posts() {
        return `
          <div class="toolbar"><button type="button" class="a-btn a-btn--accent" data-new-post>${icon('i-plus')}New post</button></div>
          ${state.posts.length ? `<div class="opps">${state.posts
            .map((p) => {
              const fans = state.interests.filter((i) => i.post_id === p.id).map((i) => creatorById(i.creator_id));
              return `<article class="opp" data-post="${esc(p.id)}">
                <div class="opp-top"><span class="a-pill ${p.kind === 'update' ? 'a-pill--info' : 'a-pill--accent'}">${p.kind === 'update' ? 'Update' : 'Opportunity'}</span>${p.is_open ? '' : '<span class="a-pill">Closed</span>'}</div>
                <h3>${esc(p.title)}</h3>
                <p>${esc([p.brand_name, p.fee_range, p.niche, p.closes_on ? `closes ${fmtDate(p.closes_on)}` : ''].filter(Boolean).join(' · '))}</p>
                ${p.kind === 'opportunity' ? `<p><b style="color:var(--ink)">${fans.length} interested</b>${fans.length ? `: ${fans.map((c) => esc(c.full_name || c.email)).join(', ')}` : ''}</p>` : ''}
                <div class="opp-foot"><small>${esc(ago(p.created_at))}</small>
                  <span style="display:flex;gap:8px">
                    <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-toggle-post>${p.is_open ? 'Close' : 'Reopen'}</button>
                    <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-delete-post aria-label="Delete">Delete</button>
                  </span></div>
              </article>`;
            })
            .join('')}</div>` : empty('i-megaphone', 'Nothing posted yet', 'Post an open brief (approved creators can say they’re interested) or an update for everyone.')}`;
      },
    };

    /* ---------- pieces ---------- */
    function jobCard(j) {
      const b = brandById(j.brand_id);
      const deals = dealsOfJob(j.id).filter((d) => LIVE_DEAL.includes(d.status));
      const yes = deals.filter((d) => d.status !== 'offered').length;
      const items = deals.flatMap((d) => itemsOf(d.id));
      const ok = items.filter((i) => i.status === 'approved').length;
      const toReview = deals.flatMap((d) => state.subs.filter((s) => s.deal_id === d.id && s.status === 'pending')).length;
      return `<a class="jcard" href="#job/${esc(j.id)}">
        <div class="jcard-top">${logo(b.name)}<div><small>${esc(b.name || 'Brand')}</small><h3>${esc(j.title)}</h3></div>${pill(JOB_STATUS, j.status)}</div>
        <div class="jcard-stats">
          <span><b>${yes}/${j.creator_count}</b><small>creators</small></span>
          <span><b>${(j.items || []).length}</b><small>video${(j.items || []).length === 1 ? '' : 's'} each</small></span>
          <span><b>${items.length ? `${ok}/${items.length}` : '-'}</b><small>approved</small></span>
          <span><b>${j.post_by ? esc(fmtDate(j.post_by, { month: 'short', day: 'numeric' })) : '-'}</b><small>post by</small></span>
        </div>
        ${toReview ? `<span class="jcard-flag">${icon('i-play')}${toReview} to review</span>` : ''}
      </a>`;
    }

    function reviewCard(s) {
      const d = dealById(s.deal_id) || {};
      const i = state.items.find((x) => x.id === s.item_id) || {};
      const c = creatorById(s.creator_id);
      const older = subsOf(i.id).filter((x) => x.id !== s.id && x.status !== 'pending');
      return `<article class="card review" data-sub-card="${esc(s.id)}">
        <div class="review-head">${who(c, `<small>${esc(d.brand_name)} · <a href="#deal/${esc(d.id)}">${esc(d.title)}</a></small>`)}<div class="review-what"><b>${esc(i.title)}</b><small>${itemMeta(i)}</small></div></div>
        <div class="review-grid">
          <div>${versionHtml(s)}</div>
          <div class="review-side">
            <details class="vbrief-body"><summary>The brief for this video</summary>${briefHtml(i)}</details>
            ${older.length ? `<details class="vold"><summary>Earlier versions (${older.length})</summary>${older.map((x) => versionHtml(x)).join('')}</details>` : ''}
            <div class="review-actions">
              <button type="button" class="a-btn a-btn--accent" data-review="approve" data-sub="${esc(s.id)}">${icon('i-check')}Approve</button>
              <button type="button" class="a-btn a-btn--ghost" data-review="changes" data-sub="${esc(s.id)}">Ask for changes</button>
            </div>
          </div>
        </div>
      </article>`;
    }

    /* ---------- job: detail ---------- */
    function jobView(id) {
      const j = jobById(id);
      if (!j) return empty('i-briefcase', 'Job not found', 'It may have been deleted.', '<a class="a-btn a-btn--dark a-btn--sm" href="#jobs">All jobs</a>');
      const b = brandById(j.brand_id);
      const m = jobMoney(j);
      const deals = dealsOfJob(j.id);
      const info = state.matchInfo[j.id] || {};
      const offered = new Set(deals.filter((d) => !['declined', 'cancelled'].includes(d.status)).map((d) => d.creator_id));
      const matches = state.matches.filter((x) => x.campaign_id === j.id && !offered.has(x.creator_id));
      const source = matches[0] && matches[0].source;
      const want = Math.max(0, j.creator_count - deals.filter((d) => LIVE_DEAL.includes(d.status)).length);
      const facts = [
        ['Brand pays', j.brand_budget > 0 ? money(j.brand_budget, j.currency) : '-'],
        ['Fee per creator', j.creator_fee > 0 ? money(j.creator_fee, j.currency) : '-'],
        ['Mavan keeps', j.brand_budget > 0 ? `${money(m.margin, j.currency)}${m.fees ? '' : ' (planned)'}` : '-'],
        ['Creators', `${j.creator_count}`],
        ['Reply by', fmtDate(j.respond_by) || '-'],
        ['Drafts due', fmtDate(j.draft_due) || '-'],
        ['Post by', fmtDate(j.post_by) || '-'],
        ['Usage rights', j.usage_rights || '-'],
      ];
      const want_ = [j.niches.join(', '), j.platforms.join(', '), j.audience_sizes.join(', '), j.location].filter(Boolean).join(' · ');
      return `
        <a class="back-link" href="#jobs">${icon('i-arrow')}All jobs</a>
        <section class="deal-hero">
          ${logo(b.name)}
          <div class="deal-hero-main"><small>${esc(b.name)}</small><h2>${esc(j.title)}</h2><div class="deal-hero-pills">${pill(JOB_STATUS, j.status)}${want_ ? `<span class="a-pill a-pill--plain">${esc(want_)}</span>` : ''}</div></div>
          <div class="deal-hero-actions">
            <select data-job-status aria-label="Job status">${Object.entries(JOB_STATUS).map(([v, [t]]) => `<option value="${v}"${v === j.status ? ' selected' : ''}>${t}</option>`).join('')}</select>
            <a class="a-btn a-btn--ghost a-btn--sm" href="#job/${esc(j.id)}/edit">Edit job</a>
          </div>
        </section>
        <div class="deal-grid">
          <div class="deal-main">
            <section class="card match" id="matches">
              <div class="card-head"><h2>${icon('i-sparkle')}Best creators for this job</h2>${source ? `<span class="a-pill ${source === 'ai' ? 'a-pill--accent' : 'a-pill--plain'}">${source === 'ai' ? 'Ranked by AI' : 'Points score'}</span>` : ''}</div>
              ${info.note ? `<div class="a-msg a-msg--warn">${icon('i-bell')}<span>${esc(info.note)}</span></div>` : ''}
              ${
                info.busy
                  ? `<div class="match-busy"><span class="a-spin"></span><div><b>Finding the best creators…</b><small>Reading the brief and every approved creator. This takes up to a minute.</small></div></div>`
                  : matches.length
                    ? `<form data-send-offers novalidate>
                        <ol class="match-list">${matches
                          .map((x, k) => {
                            const c = creatorById(x.creator_id);
                            const note = noteOf(c.id);
                            const link = safeUrl(c.profile_url);
                            return `<li class="match-row">
                              <label class="match-pick"><input type="checkbox" name="pick" value="${esc(c.id)}"${k < want ? ' checked' : ''}><span class="sr-only">Pick ${esc(c.full_name)}</span></label>
                              <div class="match-score" style="--s:${x.score}"><b>${x.score}</b></div>
                              <div class="match-main">
                                <div class="match-who"><b>${esc(c.full_name || c.email)}</b>${stars(note.rating)}<small>${esc([c.niche, `${c.platform} ${c.audience}`.trim(), c.city].filter(Boolean).join(' · '))}${link ? ` · <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Profile ↗</a>` : ''}${othersOf(c.id).length ? `<br>Also: ${othersLine(c.id)}` : ''}</small></div>
                                <p>${esc(x.reasons)}</p>
                                ${x.angle ? `<p class="match-angle">${icon('i-sparkle')}<span><b>Idea:</b> ${esc(x.angle)}</span></p>` : ''}
                                ${x.concerns ? `<p class="match-concern">${icon('i-x-circle')}<span>${esc(x.concerns)}</span></p>` : ''}
                              </div>
                            </li>`;
                          })
                          .join('')}</ol>
                        <div class="match-foot">
                          <div class="field"><label for="mf">Fee per creator (${esc(j.currency)})</label><input id="mf" name="fee" type="number" min="0" step="1" value="${esc(Number(j.creator_fee) || 0)}"></div>
                          <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
                          <button class="a-btn a-btn--accent" type="submit" ${['done', 'cancelled'].includes(j.status) ? 'disabled' : ''}>${icon('i-arrow')}Send offer to picked creators</button>
                          <button class="a-btn a-btn--ghost a-btn--sm" type="button" data-match="${esc(j.id)}">Run again</button>
                        </div>
                      </form>`
                    : `<div class="match-empty"><p>${(j.items || []).length ? 'AI reads the brief and every approved creator, then ranks who fits best and why.' : 'Add the videos to the brief first so creators know exactly what to make.'}</p>
                        <button type="button" class="a-btn a-btn--accent" data-match="${esc(j.id)}">${icon('i-sparkle')}Find the best creators</button></div>`
              }
            </section>

            <section class="card"><div class="card-head"><h2>Creators on this job</h2><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-job-offer="${esc(j.id)}">${icon('i-plus')}Add a creator</button></div>
              ${deals.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Status</th><th>Videos</th><th class="num">Fee</th></tr></thead><tbody>${deals
                .map((d) => `<tr><td>${who(creatorById(d.creator_id))}</td><td>${pill(DEAL_STATUS, d.status)}<small>${esc(ago(d.updated_at))}</small></td><td>${progress(d) || '-'}<small><a href="#deal/${esc(d.id)}">Open offer</a></small></td><td class="num">${esc(money(d.fee, d.currency))}</td></tr>`)
                .join('')}</tbody></table></div>` : '<p class="offer-note">No offers sent yet. Pick creators above.</p>'}
            </section>

            <section class="card"><div class="card-head"><h2>The brief</h2></div>
              ${j.goal ? `<div class="prose">${M.linkify(j.goal)}</div>` : ''}
              ${j.product || j.key_message ? `<dl class="kv">${j.product ? `<div><dt>Product</dt><dd>${esc(j.product)}</dd></div>` : ''}${j.key_message ? `<div><dt>Key message</dt><dd>${lines(j.key_message)}</dd></div>` : ''}</dl>` : ''}
              ${(j.items || []).length ? `<div class="vlist vlist--plain">${j.items
                .map((it, k) => `<article class="vbrief"><header class="vbrief-head"><span class="vbrief-num">${k + 1}<small>/${j.items.length}</small></span><div><h3>${esc(it.title || `Video ${k + 1}`)}</h3><div class="vbrief-meta">${itemMeta(it)}</div></div></header><details class="vbrief-body"><summary>Brief</summary>${briefHtml(it)}</details></article>`)
                .join('')}</div>` : '<p class="offer-note">No videos in this brief yet. <a href="#job/' + esc(j.id) + '/edit">Add them</a>.</p>'}
            </section>
          </div>
          <aside class="deal-side">
            <section class="card deal-facts"><dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>
            <section class="card"><div class="card-head"><h2>Brand reviewers</h2></div>
              ${b.review_emails && b.review_emails.length ? `<p class="offer-note">${b.review_emails.map(esc).join('<br>')}</p><p class="offer-note">They get an email for each new video and approve it at mavan.app/partners/brands/review/.</p>` : '<p class="offer-note">No reviewer yet, so you approve videos for this brand.</p>'}
              <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-brand="${esc(b.id)}">Edit brand</button>
            </section>
          </aside>
        </div>`;
    }

    /* ---------- job: create / edit ---------- */
    const chips = (name, list, chosen) =>
      `<div class="chip-list">${list.map((v) => `<label class="chip"><input type="checkbox" name="${name}" value="${esc(v)}"${chosen.includes(v) ? ' checked' : ''}><span>${esc(v)}</span></label>`).join('')}</div>`;
    const opts = (list, cur) => list.map((v) => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');

    function itemEditor(it = {}, k = 0) {
      const f = (key, label, ph, rows = 2, max = 2000) =>
        `<div class="field full"><label>${label}</label><textarea data-k="${key}" rows="${rows}" maxlength="${max}" placeholder="${esc(ph)}">${esc(it[key] || '')}</textarea></div>`;
      return `<article class="item-ed" data-item>
        <header><span class="vbrief-num" data-num>${k + 1}</span><b data-item-title>${esc(it.title || 'New video')}</b><span class="spacer"></span>
          <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-item-copy>Duplicate</button>
          <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-item-remove aria-label="Remove video">Remove</button></header>
        <div class="form-grid form-grid--4">
          <div class="field"><label>Format</label><select data-k="format">${opts(FORMATS, it.format || 'Reel')}</select></div>
          <div class="field span-3"><label>Video title</label><input data-k="title" maxlength="160" value="${esc(it.title || '')}" placeholder="e.g. First-sip reaction"></div>
          <div class="field"><label>Length</label><input data-k="length" maxlength="40" value="${esc(it.length || '')}" placeholder="30–45 sec"></div>
          <div class="field"><label>Shape</label><select data-k="aspect"><option value="">Any</option>${opts(ASPECTS, it.aspect || '')}</select></div>
          <div class="field span-2"><label>Due date <span class="opt">(optional)</span></label><input data-k="due_date" type="date" value="${esc(it.due_date || '')}"></div>
          ${f('hook', 'Hook (first 3 seconds)', 'How the video should open to stop the scroll', 2, 600)}
          ${f('talking_points', 'What to say', 'Key points, in the creator’s own words', 3)}
          ${f('shots', 'Shots to film', 'Scene by scene: e.g. 1. Walk in  2. Close-up of the drink  3. First sip reaction', 3)}
          ${f('must_include', 'Must include', 'Product on screen, @mentions, link, discount code, call to action', 2, 1000)}
          ${f('avoid', 'Please avoid', 'Competitor brands, claims, music with lyrics…', 2, 1000)}
          ${f('caption', 'Caption, tags and links', 'Caption idea, hashtags, accounts to tag', 2, 1000)}
          ${f('examples', 'Examples we like', 'Links to reference videos', 2, 1000)}
          ${f('music', 'Music and sound', 'Trending sound, voiceover, no music…', 1, 300)}
        </div>
      </article>`;
    }

    function jobEditor(id, brandId = '') {
      const j = id ? jobById(id) : null;
      if (id && !j) return empty('i-briefcase', 'Job not found', '');
      if (!state.brands.length) {
        return empty('i-layers', 'Add a brand first', 'Every job belongs to a brand.', `<button type="button" class="a-btn a-btn--accent" data-brand="">${icon('i-plus')}New brand</button>`);
      }
      const v = j || { brand_id: brandId, title: '', goal: '', product: '', key_message: '', platforms: [], niches: [], audience_sizes: [], location: '', creator_count: 1, brand_budget: '', creator_fee: '', currency: 'CAD', respond_by: '', draft_due: '', post_by: '', usage_rights: 'Organic posting on the creator’s account. The brand may share and repost for 90 days.', items: [{ format: 'Reel', aspect: '9:16' }], status: 'open' };
      return `
        <a class="back-link" href="${j ? `#job/${esc(j.id)}` : '#jobs'}">${icon('i-arrow')}${j ? 'Back to the job' : 'All jobs'}</a>
        <form class="job-form" id="job-form" data-id="${esc(j ? j.id : '')}" novalidate>
          <section class="card"><div class="card-head"><h2>1. The job</h2></div>
            <div class="form-grid">
              <div class="field"><label for="jb">Brand</label><select id="jb" name="brand_id" required><option value="">Choose a brand</option>${state.brands.map((b) => `<option value="${esc(b.id)}"${b.id === v.brand_id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>
              <div class="field"><label for="jt">Job title</label><input id="jt" name="title" maxlength="160" required value="${esc(v.title)}" placeholder="e.g. Winter menu launch"></div>
              <div class="field full"><label for="jg">What the brand wants</label><textarea id="jg" name="goal" rows="4" maxlength="3000" placeholder="The goal, the story, the feeling. Creators read this first.">${esc(v.goal)}</textarea></div>
              <div class="field"><label for="jp">Product or service</label><input id="jp" name="product" maxlength="300" value="${esc(v.product)}" placeholder="e.g. Maple latte"></div>
              <div class="field"><label for="jk">Key message</label><input id="jk" name="key_message" maxlength="1000" value="${esc(v.key_message)}" placeholder="The one thing viewers should remember"></div>
            </div>
          </section>
          <section class="card"><div class="card-head"><h2>2. Who you need</h2><small class="offer-note">AI uses this to rank creators</small></div>
            <fieldset class="field"><legend>Niches</legend>${chips('niches', NICHES, v.niches)}</fieldset>
            <fieldset class="field"><legend>Platforms</legend>${chips('platforms', PLATFORMS, v.platforms)}</fieldset>
            <fieldset class="field"><legend>Audience size</legend>${chips('audience_sizes', AUDIENCES, v.audience_sizes)}</fieldset>
            <div class="form-grid">
              <div class="field"><label for="jl">Where should they be?</label><input id="jl" name="location" maxlength="120" value="${esc(v.location)}" placeholder="e.g. Halifax, Nova Scotia (or leave empty)"></div>
              <div class="field"><label for="jn">How many creators?</label><input id="jn" name="creator_count" type="number" min="1" max="100" value="${esc(v.creator_count)}"></div>
            </div>
          </section>
          <section class="card"><div class="card-head"><h2>3. Money and dates</h2></div>
            <div class="form-grid form-grid--3">
              <div class="field"><label for="jbb">Brand pays Mavan</label><input id="jbb" name="brand_budget" type="number" min="0" step="1" value="${esc(v.brand_budget)}" placeholder="Total for the job"><small class="hint">Only the team sees this.</small></div>
              <div class="field"><label for="jcf">Fee per creator</label><input id="jcf" name="creator_fee" type="number" min="0" step="1" value="${esc(v.creator_fee)}" placeholder="What each creator gets"></div>
              <div class="field"><label for="jc">Currency</label><select id="jc" name="currency">${opts(['CAD', 'USD'], v.currency)}</select></div>
              <div class="field"><label for="jr">Creators reply by</label><input id="jr" name="respond_by" type="date" value="${esc(v.respond_by || '')}"></div>
              <div class="field"><label for="jd">Videos due for review</label><input id="jd" name="draft_due" type="date" value="${esc(v.draft_due || '')}"></div>
              <div class="field"><label for="jpb">Posted by</label><input id="jpb" name="post_by" type="date" value="${esc(v.post_by || '')}"></div>
              <div class="field full"><label for="ju">Usage rights</label><input id="ju" name="usage_rights" maxlength="500" value="${esc(v.usage_rights)}"></div>
            </div>
            <p class="offer-note" data-margin></p>
          </section>
          <section class="card"><div class="card-head"><h2>4. The videos</h2><small class="offer-note">Every creator on this job makes these</small></div>
            <div class="items" data-items>${(v.items || []).map((it, k) => itemEditor(it, k)).join('')}</div>
            <button type="button" class="a-btn a-btn--ghost" data-item-add>${icon('i-plus')}Add a video</button>
          </section>
          <div class="job-save card">
            <label class="a-check"><input type="checkbox" name="ready" ${v.status === 'draft' ? '' : 'checked'}><span>Ready: find creators for this job now</span></label>
            <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
            <button class="a-btn a-btn--accent" type="submit">${j ? 'Save changes' : `${icon('i-sparkle')}Save and find creators`}</button>
            ${j && dealsOfJob(j.id).length ? '<p class="offer-note">Changes apply to new offers. Offers already sent keep their brief.</p>' : ''}
          </div>
        </form>`;
    }

    function readJobForm(form) {
      const fd = new FormData(form);
      const items = $$('[data-item]', form).map((el) => {
        const o = {};
        $$('[data-k]', el).forEach((f) => {
          const val = String(f.value || '').trim();
          if (val) o[f.dataset.k] = val;
        });
        return o;
      });
      const num = (k) => Math.max(0, Number(fd.get(k)) || 0);
      return {
        brand_id: fd.get('brand_id') || '',
        title: String(fd.get('title') || '').trim(),
        goal: String(fd.get('goal') || '').trim(),
        product: String(fd.get('product') || '').trim(),
        key_message: String(fd.get('key_message') || '').trim(),
        niches: fd.getAll('niches'),
        platforms: fd.getAll('platforms'),
        audience_sizes: fd.getAll('audience_sizes'),
        location: String(fd.get('location') || '').trim(),
        creator_count: Math.min(100, Math.max(1, Math.round(Number(fd.get('creator_count')) || 1))),
        brand_budget: num('brand_budget'),
        creator_fee: num('creator_fee'),
        currency: fd.get('currency') === 'USD' ? 'USD' : 'CAD',
        respond_by: fd.get('respond_by') || null,
        draft_due: fd.get('draft_due') || null,
        post_by: fd.get('post_by') || null,
        usage_rights: String(fd.get('usage_rights') || '').trim(),
        items,
        ready: !!fd.get('ready'),
      };
    }

    function updateMargin(form) {
      const v = readJobForm(form);
      const out = $('[data-margin]', form);
      if (!out) return;
      if (!v.brand_budget) return (out.textContent = '');
      const fees = v.creator_fee * v.creator_count;
      const keep = v.brand_budget - fees;
      out.innerHTML = `${v.creator_count} creator${v.creator_count === 1 ? '' : 's'} × ${esc(money(v.creator_fee, v.currency))} = ${esc(money(fees, v.currency))} in fees. <b style="color:${keep < 0 ? 'var(--bad, #b42318)' : 'var(--ink)'}">Mavan keeps ${esc(money(keep, v.currency))}${v.brand_budget ? ` (${Math.round((keep / v.brand_budget) * 100)}%)` : ''}.</b>`;
    }

    /* ---------- offer: detail ---------- */
    /* ---------- one creator: everything we know ---------- */
    function creatorView(id) {
      const c = state.creators.find((x) => x.id === id);
      if (!c) return empty('i-users', 'Creator not found', 'They may have been removed. <a href="#creators">Back to creators</a>');
      const note = noteOf(c.id);
      const link = safeUrl(c.profile_url);
      const deals = state.deals.filter((d) => d.creator_id === c.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      const subs = state.subs.filter((x) => x.creator_id === c.id);
      const firstTry = subs.filter((x) => x.version === 1 && x.status === 'approved').length;
      const reviewed = new Set(subs.filter((x) => ['approved', 'changes'].includes(x.status)).map((x) => x.item_id)).size;
      const paid = deals.filter((d) => d.status === 'paid');
      const due = deals.filter((d) => d.status === 'completed');
      const open = deals.filter((d) => OPEN_DEAL.includes(d.status));
      const done = deals.filter((d) => ['completed', 'paid'].includes(d.status));
      const declined = deals.filter((d) => d.status === 'declined');
      const liked = state.interests.filter((i) => i.creator_id === c.id).map((i) => state.posts.find((p) => p.id === i.post_id)).filter(Boolean);
      const invite = (state.allInvites || []).find((i) => i.email === String(c.email || '').toLowerCase());
      const row = (label, value) => `<div class="cv-row"><dt>${esc(label)}</dt><dd>${value || '<span class="cv-none">Not added</span>'}</dd></div>`;
      const ext = (url, text) => (safeUrl(url) ? `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>` : esc(text));
      return `
        <div class="cv-head card">
          <div class="cv-who"><span class="app-ava cv-ava">${esc(initials(c.full_name, c.email))}</span>
            <div><b>${esc(c.full_name || '(no name)')}</b><a href="mailto:${esc(c.email)}">${esc(c.email)}</a><small>Joined ${esc(fmtDate(c.created_at))}${note.rating ? ` · ${stars(note.rating)}` : ''}</small></div></div>
          <div class="cv-actions" data-creator="${esc(c.id)}">
            <label class="sr-only" for="cv-status">Status</label>
            <select id="cv-status" data-creator-status>${Object.entries(CREATOR_STATUS).map(([v, [t]]) => `<option value="${v}"${v === c.status ? ' selected' : ''}>${t}</option>`).join('')}</select>
            <a class="a-btn a-btn--ghost a-btn--sm" href="mailto:${esc(c.email)}">${icon('i-mail')}Email</a>
            <button type="button" class="a-btn a-btn--ghost a-btn--sm" data-notes="${esc(c.id)}">Notes</button>
            <button type="button" class="a-btn a-btn--dark a-btn--sm" data-new-deal="${esc(c.id)}">Send offer</button>
          </div>
        </div>
        <div class="a-stats">
          <div class="a-stat"><span class="a-stat-ico">${icon('i-briefcase')}</span><span><b>${open.length}</b><small>Open offers</small></span></div>
          <div class="a-stat"><span class="a-stat-ico">${icon('i-check')}</span><span><b>${done.length}</b><small>Deals finished</small></span></div>
          <div class="a-stat"><span class="a-stat-ico">${icon('i-wallet')}</span><span><b>${esc(totals(paid) || '$0')}</b><small>Paid so far</small></span></div>
          <div class="a-stat"><span class="a-stat-ico">${icon('i-play')}</span><span><b>${reviewed ? `${Math.round((firstTry / reviewed) * 100)}%` : '-'}</b><small>Videos approved first time</small></span></div>
        </div>
        <div class="grid-2 grid-2--even">
          <section class="card"><div class="card-head"><h2>Profile</h2></div><dl class="cv-list">
            ${row('Status', pill(CREATOR_STATUS, c.status))}
            ${row('Niche', esc(c.niche))}
            ${row('Based in', esc(c.city))}
            ${row('Usual rates', esc(c.rates))}
            ${row('About them', c.bio ? `<span class="cv-bio">${esc(c.bio)}</span>` : '')}
            ${row('Email alerts', c.email_notifications ? 'On' : 'Off')}
            ${row('Came from', invite ? `Invite list (${esc(SOURCES[invite.source] || invite.source)}${invite.source_note ? ` · ${esc(invite.source_note)}` : ''})` : 'Signed up directly')}
          </dl></section>
          <section class="card"><div class="card-head"><h2>Platforms</h2></div><dl class="cv-list">
            ${row(`Main: ${c.platform || 'platform'}`, `${link ? ext(link, c.profile_url.replace(/^https?:\/\//, '')) : ''}${c.audience ? `<small>${esc(c.audience)} audience</small>` : ''}`)}
            ${othersOf(c.id).map((x) => row(x.platform, `${ext(x.url, x.url.replace(/^https?:\/\//, ''))}${Number(x.followers) > 0 ? `<small>${Number(x.followers).toLocaleString('en-US')} followers</small>` : ''}`)).join('') || '<p class="offer-note">No other platforms added yet.</p>'}
          </dl></section>
          <section class="card"><div class="card-head"><h2>Team notes</h2><button type="button" class="link" data-notes="${esc(c.id)}">Edit</button></div><dl class="cv-list">
            ${row('Rating', stars(note.rating))}
            ${row('Tags', (note.tags || []).length ? note.tags.map((t) => `<span class="a-pill">${esc(t)}</span>`).join(' ') : '')}
            ${row('Followers (checked)', note.followers != null ? Number(note.followers).toLocaleString('en-US') : '')}
            ${row('Average views', note.avg_views != null ? Number(note.avg_views).toLocaleString('en-US') : '')}
            ${row('Notes', note.notes ? `<span class="cv-bio">${esc(note.notes)}</span>` : '')}
          </dl><p class="offer-note">Only the Mavan team sees these.</p></section>
          <section class="card"><div class="card-head"><h2>Payouts</h2></div><dl class="cv-list">
            ${row('Payout method', esc(c.payout_method))}
            ${row('Payout details', esc(c.payout_details))}
            ${row('Paid so far', esc(totals(paid) || '$0'))}
            ${row('Ready to pay', due.length ? `${esc(totals(due))} <small><a href="#payouts">Go to payouts</a></small>` : 'Nothing right now')}
          </dl></section>
        </div>
        <section class="card"><div class="card-head"><h2>Offers and deals</h2><small>${deals.length} in total${declined.length ? ` · ${declined.length} declined` : ''}</small></div>
          ${deals.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Offer</th><th>Progress</th><th class="num">Fee</th><th>Status</th></tr></thead><tbody>${deals
            .map((d) => `<tr><td><a href="#deal/${esc(d.id)}"><b>${esc(d.brand_name)}</b> · ${esc(d.title)}</a><small>${esc(d.deliverables || '')}${d.due_date ? ` · due ${esc(fmtDate(d.due_date))}` : ''}</small></td><td>${progress(d) || '<small>-</small>'}</td><td class="num">${esc(money(d.fee, d.currency))}</td><td>${pill(DEAL_STATUS, d.status)}<small>${esc(ago(d.updated_at))}</small></td></tr>`)
            .join('')}</tbody></table></div>` : empty('i-briefcase', 'No offers yet', 'Send them an offer, or add them to a job.')}
        </section>
        ${liked.length ? `<section class="card"><div class="card-head"><h2>Opportunities they’re interested in</h2></div><ul class="cv-liked">${liked.map((p) => `<li><b>${esc(p.title)}</b><small>${esc(ago(p.created_at))}</small></li>`).join('')}</ul></section>` : ''}
        <p class="offer-note"><a href="#creators">← Back to all creators</a></p>`;
    }

    function dealView(id) {
      const d = dealById(id);
      if (!d) return empty('i-inbox', 'Offer not found', '', '<a class="a-btn a-btn--dark a-btn--sm" href="#deals">All offers</a>');
      const c = creatorById(d.creator_id);
      const list = itemsOf(d.id);
      const msgs = state.msgs.filter((m) => m.deal_id === d.id);
      const job = d.campaign_id && jobById(d.campaign_id);
      return `
        <a class="back-link" href="${job ? `#job/${esc(job.id)}` : '#deals'}">${icon('i-arrow')}${job ? 'Back to the job' : 'All offers'}</a>
        <section class="deal-hero">
          ${logo(d.brand_name)}
          <div class="deal-hero-main"><small>${esc(d.brand_name)}${job ? ` · <a href="#job/${esc(job.id)}">${esc(job.title)}</a>` : ''}</small><h2>${esc(d.title)}</h2><div class="deal-hero-pills">${pill(DEAL_STATUS, d.status)}<span class="a-pill a-pill--plain">${esc(money(d.fee, d.currency))}</span></div></div>
          <div class="deal-hero-actions" data-deal="${esc(d.id)}">
            <select data-deal-status aria-label="Status">${Object.entries(DEAL_STATUS).map(([v, [t]]) => `<option value="${v}"${v === d.status ? ' selected' : ''}>${t}</option>`).join('')}</select>
            ${d.status === 'completed' ? `<button type="button" class="a-btn a-btn--accent a-btn--sm" data-pay="${esc(d.id)}">${icon('i-check')}Mark paid</button>` : ''}
          </div>
        </section>
        <div class="deal-grid">
          <div class="deal-main">
            ${list.length ? `<section class="vlist"><div class="vlist-head"><h2>Videos</h2>${progress(d)}</div>${list
              .map((i, k) => {
                const subs = subsOf(i.id).sort((a, b) => b.version - a.version);
                const latest = subs[0];
                return `<article class="vbrief vbrief--${esc(i.status)}">
                  <header class="vbrief-head"><span class="vbrief-num">${k + 1}<small>/${list.length}</small></span><div><h3>${esc(i.title)}</h3><div class="vbrief-meta">${itemMeta(i)}</div></div>${M.pill(ITEM_STATUS, i.status)}</header>
                  <details class="vbrief-body"><summary>The brief for this video</summary>${briefHtml(i)}</details>
                  ${latest ? `<div class="vversions">${versionHtml(latest)}${latest.status === 'pending' ? `<div class="review-actions"><button type="button" class="a-btn a-btn--accent a-btn--sm" data-review="approve" data-sub="${esc(latest.id)}">${icon('i-check')}Approve</button><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-review="changes" data-sub="${esc(latest.id)}">Ask for changes</button></div>` : ''}${subs.length > 1 ? `<details class="vold"><summary>Earlier versions (${subs.length - 1})</summary>${subs.slice(1).map((x) => versionHtml(x)).join('')}</details>` : ''}</div>` : '<p class="offer-note">Not sent yet.</p>'}
                </article>`;
              })
              .join('')}</section>` : `<section class="card"><div class="card-head"><h2>Content</h2></div>${safeUrl(d.submission_url) ? `<a href="${esc(safeUrl(d.submission_url))}" target="_blank" rel="noopener noreferrer">${esc(d.submission_url)}</a>` : '<p class="offer-note">Nothing submitted yet.</p>'}</section>`}
            ${d.brief ? `<section class="card"><div class="card-head"><h2>Brief</h2></div><div class="prose">${M.linkify(d.brief)}</div></section>` : ''}
          </div>
          <aside class="deal-side">
            <section class="card"><div class="card-head"><h2>Creator</h2></div>${who(c)}
              <dl class="kv kv--tight">${[['Platform', `${c.platform || '-'} · ${c.audience || '?'}`], ['Based in', c.city || '-'], ['Rates', c.rates || '-'], ['Pay to', c.payout_method ? `${c.payout_method} · ${c.payout_details}` : 'Not set'], ['Their note', d.creator_note || '-'], ['Accepted', fmtDate(d.accepted_at) || '-'], ['Paid', d.paid_at ? `${fmtDate(d.paid_at)}${d.payout_ref ? ` · ${d.payout_ref}` : ''}` : '-']]
                .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
                .join('')}</dl>
            </section>
            <section class="card thread"><div class="card-head"><h2>Messages</h2></div>
              ${msgs.length ? `<div class="thread-list">${msgs.map((m) => `<div class="msg ${m.from_team ? 'msg--me' : 'msg--team'}"><div class="msg-bubble">${lines(m.body)}</div><small>${m.from_team ? 'Mavan team' : esc(c.full_name || 'Creator')} · ${esc(ago(m.created_at))}</small></div>`).join('')}</div>` : '<p class="thread-empty">No messages yet. The creator gets an email when you write.</p>'}
              <form class="thread-form" data-message="${esc(d.id)}" novalidate>
                <label class="sr-only" for="msg-body">Message</label>
                <textarea id="msg-body" name="body" maxlength="2000" rows="2" placeholder="Write to ${esc((c.full_name || 'the creator').split(' ')[0])}…" required></textarea>
                <button class="a-btn a-btn--dark a-btn--sm" type="submit">Send</button>
              </form>
            </section>
          </aside>
        </div>`;
    }

    /* =====================================================================
       Router
       ===================================================================== */
    let route = { view: 'overview', arg: '', sub: '', query: '' };
    function render() {
      const { view, arg, sub, query } = route;
      let title;
      let subtitle = '';
      let html;
      let nav = view;
      if (view === 'job') {
        nav = 'jobs';
        if (arg === 'new' || sub === 'edit') {
          title = arg === 'new' ? 'New job' : 'Edit job';
          subtitle = 'The brief creators will see, and who you need.';
          html = jobEditor(arg === 'new' ? '' : arg, new URLSearchParams(query).get('brand') || '');
        } else {
          const j = jobById(arg);
          title = j ? j.title : 'Job';
          subtitle = j ? brandById(j.brand_id).name || '' : '';
          html = jobView(arg);
        }
      } else if (view === 'creator') {
        nav = 'creators';
        const c = creatorById(arg);
        title = c && c.id ? c.full_name || c.email || 'Creator' : 'Creator';
        subtitle = c && c.id ? [c.niche, c.city].filter(Boolean).join(' · ') : '';
        html = creatorView(arg);
      } else if (view === 'deal') {
        nav = 'deals';
        const d = dealById(arg);
        title = d ? `${creatorById(d.creator_id).full_name || 'Creator'}` : 'Offer';
        subtitle = d ? `${d.brand_name} · ${d.title}` : '';
        html = dealView(arg);
      } else {
        if (!views[view]) route.view = 'overview';
        if (route.view === 'invites' || route.view === 'brandinvites') setInviteKind(route.view === 'brandinvites' ? 'brand' : 'creator');
        if (route.view === 'connect' && !state.leadKeys && !state.keysLoading) {
          state.keysLoading = true;
          loadKeys().finally(() => {
            state.keysLoading = false;
            if (route.view === 'connect') render();
          });
        }
        [title, subtitle] = VIEWS[route.view];
        html = views[route.view]();
        nav = route.view;
      }
      const head = `${esc(title)}${subtitle ? `<small>${esc(subtitle)}</small>` : ''}`;
      $('#view-title').innerHTML = head;
      $('#view-title-m').innerHTML = head;
      $$('[data-view]').forEach((a) => (a.dataset.view === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
      $('#view').innerHTML = html;
      const set = (k, n) => $$(`[data-count="${k}"]`).forEach((el) => {
        el.textContent = n;
        el.hidden = !n;
      });
      set('creators', state.creators.filter((c) => c.status === 'pending').length);
      set('review', pendingSubs().length);
      set('payouts', readyToPay().length);
      set('chat', state.chats.filter(chatWaiting).length);
      set('deals', state.deals.filter((d) => (state.msgs.filter((m) => m.deal_id === d.id).slice(-1)[0] || {}).from_team === false).length);
      syncNavGroups();
      document.title = `${title} | Mavan admin`;
      const form = $('#job-form');
      if (form) updateMargin(form);
      if (route.view === 'chat') afterChatRender();
      hydrateMedia(sb, $('#view')).catch(() => {});
    }
    // Sidebar groups: the one holding the current page opens; the rest stay as the team left them.
    // A folded group shows the total of the counts inside it.
    const navSaved = () => {
      try {
        return JSON.parse(localStorage.getItem('mavan-nav-groups') || '{}') || {};
      } catch {
        return {};
      }
    };
    function syncNavGroups() {
      const saved = navSaved();
      $$('.nav-group').forEach((g) => {
        const here = !!g.querySelector('[aria-current="page"]');
        g.classList.toggle('has-current', here);
        if (here) g.open = true;
        else if (g.dataset.navGroup in saved) g.open = !!saved[g.dataset.navGroup];
        const total = $$('.nav-group-items .count', g).reduce((n, el) => n + (el.hidden ? 0 : Number(el.textContent) || 0), 0);
        const badge = g.querySelector('[data-group-count]');
        if (badge) {
          badge.textContent = total;
          badge.hidden = !total;
        }
      });
    }
    $$('.nav-group').forEach((g) =>
      g.querySelector('summary').addEventListener('click', () => {
        // Remember what the team opens or closes by hand (after the click toggles it)
        setTimeout(() => {
          const saved = navSaved();
          saved[g.dataset.navGroup] = g.open;
          try {
            localStorage.setItem('mavan-nav-groups', JSON.stringify(saved));
          } catch {
            /* private mode: just don't remember */
          }
        });
      }),
    );
    const go = () => {
      const [path, query = ''] = location.hash.replace('#', '').split('?');
      const [view, arg = '', sub = ''] = path.split('/');
      route = { view: view || 'overview', arg, sub, query };
      render();
    };
    window.addEventListener('hashchange', () => {
      go();
      window.scrollTo({ top: 0 });
    });
    go();
    /* ---------- live chat: real-time updates ---------- */
    function setChatCount() {
      const n = state.chats.filter(chatWaiting).length;
      $$('[data-count="chat"]').forEach((el) => {
        el.textContent = n;
        el.hidden = !n;
      });
      syncNavGroups();
    }
    // Re-draw the chat page without losing what's being typed
    function rerenderChat() {
      setChatCount();
      if (route.view !== 'chat') return;
      const ta = $('#chat-reply');
      const draft = ta ? ta.value : '';
      const focused = ta && document.activeElement === ta;
      const sameChat = ta && ta.closest('[data-chat-reply]').dataset.chatReply === route.arg;
      const y = window.scrollY;
      render();
      window.scrollTo({ top: y });
      const ta2 = $('#chat-reply');
      if (ta2 && sameChat) {
        ta2.value = draft;
        if (focused) ta2.focus();
      }
    }
    function afterChatRender() {
      const sc = $('[data-chat-scroll]');
      if (sc) sc.scrollTop = sc.scrollHeight;
      const live = $('[data-chat-live]');
      if (live) live.classList.toggle('is-off', !chatLive);
      // Opening a chat marks it as seen, which also stops the alarm app
      const c = state.chats.find((x) => x.id === route.arg);
      if (c && chatWaiting(c) && !document.hidden) {
        c.team_seen_at = new Date().toISOString();
        setChatCount();
        sb.from('chats').update({ team_seen_at: c.team_seen_at }).eq('id', c.id).then(() => {});
      }
    }
    let audio;
    const ding = () => {
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        if (audio.state === 'suspended') audio.resume();
        [0, 0.18].forEach((t, i) => {
          const o = audio.createOscillator();
          const g = audio.createGain();
          o.frequency.value = i ? 1046 : 784;
          g.gain.setValueAtTime(0.0001, audio.currentTime + t);
          g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.3);
          o.connect(g).connect(audio.destination);
          o.start(audio.currentTime + t);
          o.stop(audio.currentTime + t + 0.32);
        });
      } catch {
        /* no sound available */
      }
    };
    let flashTimer = 0;
    const flash = (text) => {
      if (!document.hidden) return;
      clearInterval(flashTimer);
      const original = document.title;
      let on = false;
      flashTimer = setInterval(() => {
        on = !on;
        document.title = on ? text : original;
      }, 1000);
      const stop = () => {
        if (document.hidden) return;
        clearInterval(flashTimer);
        document.title = original;
        document.removeEventListener('visibilitychange', stop);
        if (route.view === 'chat') afterChatRender();
      };
      document.addEventListener('visibilitychange', stop);
    };
    const visitorWrote = (m) => {
      const c = state.chats.find((x) => x.id === m.chat_id);
      const name = (c && c.name) || 'a visitor';
      ding();
      flash(`New chat: ${name}`);
      if (!(route.view === 'chat' && route.arg === m.chat_id)) toast(`New chat message from ${name}.`);
    };
    if (!state.chatMissing && sb.channel) {
      sb.channel('mavan-chat')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, ({ new: m }) => {
          if (!m || state.chatMsgs.some((x) => x.id === m.id)) return;
          state.chatMsgs.push(m);
          const c = state.chats.find((x) => x.id === m.chat_id);
          if (c) {
            c.last_message = String(m.body).slice(0, 300);
            c.updated_at = m.created_at;
            if (m.from_team) c.last_team_at = c.team_seen_at = m.created_at;
            else {
              c.last_visitor_at = m.created_at;
              c.status = 'open';
            }
          }
          if (!m.from_team) visitorWrote(m);
          if (c) rerenderChat();
          else loadChats().then(rerenderChat);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'chats' }, ({ eventType, new: n, old }) => {
          if (eventType === 'DELETE') state.chats = state.chats.filter((x) => x.id !== (old && old.id));
          else if (n && n.id) {
            const i = state.chats.findIndex((x) => x.id === n.id);
            if (i >= 0) state.chats[i] = { ...state.chats[i], ...n };
            else state.chats.unshift(n);
          }
          rerenderChat();
        })
        .subscribe((status) => {
          const was = chatLive;
          chatLive = status === 'SUBSCRIBED';
          // Back online after a drop: catch up on anything missed
          if (chatLive && !was) loadChats().then(rerenderChat);
          const live = $('[data-chat-live]');
          if (live) live.classList.toggle('is-off', !chatLive);
        });
    }
    // Safety net when real-time isn't connected: check every 20 seconds
    setInterval(async () => {
      if (chatLive || state.chatMissing) return;
      const before = Math.max(0, ...state.chatMsgs.filter((m) => !m.from_team).map((m) => m.id));
      await loadChats();
      const fresh = state.chatMsgs.filter((m) => !m.from_team && m.id > before);
      if (before && fresh.length) visitorWrote(fresh[fresh.length - 1]);
      rerenderChat();
    }, 20000);
    setChatCount();

    const refresh = async () => {
      await load();
      const y = window.scrollY;
      render();
      window.scrollTo({ top: y });
    };

    /* =====================================================================
       Actions
       ===================================================================== */
    async function editBrand(id) {
      const b = id ? brandById(id) : { name: '', website: '', instagram: '', industry: '', city: '', contact_name: '', contact_email: '', review_emails: [], notes: '' };
      const ok = await modal({
        title: id ? `Edit ${b.name}` : 'New brand',
        sub: 'Reviewers get an email and can approve videos themselves.',
        submit: id ? 'Save' : 'Add brand',
        body: `
          <div class="form-grid">
            <div class="field"><label for="b-n">Brand name</label><input id="b-n" name="name" maxlength="120" required value="${esc(b.name)}"></div>
            <div class="field"><label for="b-i">Industry</label><input id="b-i" name="industry" maxlength="80" value="${esc(b.industry)}" placeholder="e.g. Café"></div>
            <div class="field"><label for="b-w">Website</label><input id="b-w" name="website" maxlength="300" value="${esc(b.website)}" placeholder="https://"></div>
            <div class="field"><label for="b-ig">Instagram</label><input id="b-ig" name="instagram" maxlength="300" value="${esc(b.instagram)}" placeholder="https://instagram.com/…"></div>
            <div class="field"><label for="b-c">City</label><input id="b-c" name="city" maxlength="80" value="${esc(b.city)}"></div>
            <div class="field"><label for="b-cn">Contact name</label><input id="b-cn" name="contact_name" maxlength="120" value="${esc(b.contact_name)}"></div>
            <div class="field"><label for="b-ce">Contact email</label><input id="b-ce" name="contact_email" type="email" maxlength="200" value="${esc(b.contact_email)}"></div>
            <div class="field"><label for="b-r">Video reviewers <span class="opt">(emails, comma separated)</span></label><input id="b-r" name="review_emails" maxlength="1000" value="${esc((b.review_emails || []).join(', '))}" placeholder="owner@brand.com"></div>
          </div>
          <div class="field"><label for="b-no">Notes <span class="opt">(team only)</span></label><textarea id="b-no" name="notes" maxlength="2000">${esc(b.notes)}</textarea></div>`,
        onSubmit: async (_f, d) => {
          const name = String(d.name || '').trim();
          if (!name) throw new Error('Add the brand name.');
          const fix = (u) => {
            const s = String(u || '').trim();
            return s && !/^https?:\/\//i.test(s) ? `https://${s}` : s;
          };
          const emails = String(d.review_emails || '').split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean);
          const bad = emails.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e));
          if (bad) throw new Error(`“${bad}” isn’t a valid email.`);
          const row = { name, industry: String(d.industry || '').trim(), website: fix(d.website), instagram: fix(d.instagram), city: String(d.city || '').trim(), contact_name: String(d.contact_name || '').trim(), contact_email: String(d.contact_email || '').trim(), review_emails: emails.slice(0, 10), notes: String(d.notes || '').trim() };
          const { error } = id ? await sb.from('brands').update(row).eq('id', id) : await sb.from('brands').insert(row);
          if (error) throw error;
        },
      });
      if (ok) {
        toast(id ? 'Brand saved.' : 'Brand added. New reviewers have been emailed.');
        await refresh();
      }
    }

    async function editNotes(id) {
      const c = creatorById(id);
      const n = noteOf(id);
      const ok = await modal({
        title: c.full_name || c.email,
        sub: `${esc([c.niche, c.platform, c.audience, c.city].filter(Boolean).join(' · '))}${c.bio ? `<br>“${esc(c.bio)}”` : ''}`,
        submit: 'Save notes',
        body: `
          <p class="offer-note">Only the team sees these. AI matching uses them to rank creators.</p>
          <div class="form-grid">
            <div class="field"><label for="n-r">Rating</label><select id="n-r" name="rating"><option value="">Not rated</option>${[5, 4, 3, 2, 1].map((r) => `<option value="${r}"${n.rating === r ? ' selected' : ''}>${'★'.repeat(r)} ${r}/5</option>`).join('')}</select></div>
            <div class="field"><label for="n-t">Tags <span class="opt">(comma separated)</span></label><input id="n-t" name="tags" maxlength="300" value="${esc((n.tags || []).join(', '))}" placeholder="reliable, great on camera, fast"></div>
            <div class="field"><label for="n-f">Followers</label><input id="n-f" name="followers" type="number" min="0" value="${esc(n.followers ?? '')}"></div>
            <div class="field"><label for="n-v">Average views</label><input id="n-v" name="avg_views" type="number" min="0" value="${esc(n.avg_views ?? '')}"></div>
          </div>
          <div class="field"><label for="n-n">Notes</label><textarea id="n-n" name="notes" maxlength="2000">${esc(n.notes || '')}</textarea></div>
          <dl class="kv kv--tight"><div><dt>Rates</dt><dd>${esc(c.rates || '-')}</dd></div><div><dt>Pay to</dt><dd>${esc(c.payout_method ? `${c.payout_method} · ${c.payout_details}` : 'Not set')}</dd></div></dl>`,
        onSubmit: async (_f, d) => {
          const int = (v) => (String(v).trim() === '' ? null : Math.max(0, Math.round(Number(v) || 0)));
          const { error } = await sb.from('creator_notes').upsert({
            creator_id: id,
            rating: d.rating ? Number(d.rating) : null,
            tags: String(d.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12),
            followers: int(d.followers),
            avg_views: int(d.avg_views),
            notes: String(d.notes || '').trim(),
            updated_at: new Date().toISOString(),
          });
          if (error) throw error;
        },
      });
      if (ok) {
        toast('Notes saved.');
        await refresh();
      }
    }

    async function quickOffer(creatorId, jobId = '') {
      const job = jobId ? jobById(jobId) : null;
      const approved = state.creators.filter((c) => c.status === 'approved' || c.id === creatorId);
      if (!approved.length) return toast('Approve a creator first.', true);
      if (job) {
        const ok = await modal({
          title: 'Add a creator to this job',
          sub: 'They get the full brief by email and in their dashboard.',
          submit: 'Send offer',
          body: `<div class="field"><label for="q-c">Creator</label><select id="q-c" name="creator_id">${approved.map((c) => `<option value="${esc(c.id)}">${esc(c.full_name || c.email)} · ${esc(c.niche)} · ${esc(c.platform)}</option>`).join('')}</select></div>
                 <div class="field"><label for="q-f">Fee (${esc(job.currency)})</label><input id="q-f" name="fee" type="number" min="0" value="${esc(Number(job.creator_fee) || 0)}"></div>`,
          onSubmit: async (_f, d) => {
            const { data, error } = await sb.rpc('send_campaign_offers', { p_campaign: job.id, p_creators: [d.creator_id], p_fee: Number(d.fee) || 0 });
            if (error) throw error;
            if (!data) throw new Error('This creator already has this offer.');
          },
        });
        if (ok) {
          toast('Offer sent. The creator has been emailed.');
          await refresh();
        }
        return;
      }
      const ok = await modal({
        title: 'Quick offer',
        sub: 'One creator, a short brief. For a detailed brief per video, create a job.',
        submit: 'Send offer',
        body: `
          <div class="field"><label for="d-c">Creator</label><select id="d-c" name="creator_id" required>${approved
            .map((c) => `<option value="${esc(c.id)}"${c.id === creatorId ? ' selected' : ''}>${esc(c.full_name || c.email)} · ${esc(c.platform)} ${esc(c.audience)}</option>`)
            .join('')}</select></div>
          <div class="form-grid">
            <div class="field"><label for="d-b">Brand</label><select id="d-b" name="brand_id"><option value="">Other (type below)</option>${state.brands.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="d-bn">Brand name <span class="opt">(if not in the list)</span></label><input id="d-bn" name="brand_name" maxlength="120"></div>
            <div class="field"><label for="d-t">Offer title</label><input id="d-t" name="title" maxlength="160" required placeholder="e.g. 2 Reels for the spring menu"></div>
            <div class="field"><label for="d-f">Fee to the creator</label><input id="d-f" name="fee" type="number" min="0" step="1" required placeholder="250"></div>
            <div class="field"><label for="d-cur">Currency</label><select id="d-cur" name="currency"><option>CAD</option><option>USD</option></select></div>
            <div class="field"><label for="d-due">Due date <span class="opt">(optional)</span></label><input id="d-due" name="due_date" type="date"></div>
            <div class="field"><label for="d-n">How many videos?</label><input id="d-n" name="count" type="number" min="1" max="20" value="1"></div>
            <div class="field"><label for="d-fm">Format</label><select id="d-fm" name="format">${opts(FORMATS, 'Reel')}</select></div>
          </div>
          <div class="field"><label for="d-brief">Brief</label><textarea id="d-brief" name="brief" maxlength="4000" placeholder="What the brand wants, key messages, dos and don’ts, usage rights."></textarea></div>`,
        onSubmit: async (_f, d) => {
          if (!d.brand_id && !String(d.brand_name).trim()) throw new Error('Choose a brand or type its name.');
          if (!String(d.title).trim()) throw new Error('Add a title.');
          const fee = Number(d.fee);
          if (!(fee >= 0)) throw new Error('Add the fee (0 if it’s still to agree).');
          const n = Math.min(20, Math.max(1, Math.round(Number(d.count) || 1)));
          const items = Array.from({ length: n }, (_, k) => ({ format: d.format, title: n > 1 ? `${d.format} ${k + 1}` : String(d.title).trim() }));
          const { error } = await sb.rpc('create_offer', {
            p_creator: d.creator_id,
            p_offer: { brand_id: d.brand_id || '', brand_name: String(d.brand_name || '').trim(), title: String(d.title).trim(), fee, currency: d.currency, due_date: d.due_date || '', brief: String(d.brief || '').trim() },
            p_items: items,
          });
          if (error) throw error;
        },
      });
      if (ok) {
        toast('Offer sent. The creator has been emailed.');
        await refresh();
        location.hash = 'deals';
      }
    }

    async function newPost() {
      const ok = await modal({
        title: 'New post',
        sub: 'Opportunities go to approved creators. Updates go to everyone.',
        submit: 'Post',
        body: `
          <div class="form-grid">
            <div class="field"><label for="p-k">Type</label><select id="p-k" name="kind"><option value="opportunity">Opportunity (open brief)</option><option value="update">Update / news</option></select></div>
            <div class="field"><label for="p-t">Title</label><input id="p-t" name="title" maxlength="160" required placeholder="e.g. Food creators in Halifax"></div>
            <div class="field"><label for="p-b">Brand <span class="opt">(optional)</span></label><input id="p-b" name="brand_name" maxlength="120"></div>
            <div class="field"><label for="p-f">Fee range <span class="opt">(optional)</span></label><input id="p-f" name="fee_range" maxlength="60" placeholder="$100–$300"></div>
            <div class="field"><label for="p-n">Niche <span class="opt">(optional)</span></label><input id="p-n" name="niche" maxlength="80" placeholder="Food & drink"></div>
            <div class="field"><label for="p-c">Closes on <span class="opt">(optional)</span></label><input id="p-c" name="closes_on" type="date"></div>
          </div>
          <div class="field"><label for="p-l">Link <span class="opt">(optional)</span></label><input id="p-l" name="link_url" type="url" maxlength="500" placeholder="https://"></div>
          <div class="field"><label for="p-body">Details</label><textarea id="p-body" name="body" maxlength="4000"></textarea></div>
          <label class="a-check"><input type="checkbox" name="notify" checked><span>Email creators about this post</span></label>`,
        onSubmit: async (_f, d) => {
          if (!String(d.title).trim()) throw new Error('Add a title.');
          const link = String(d.link_url || '').trim();
          if (link && !safeUrl(link)) throw new Error('The link should start with https://');
          const { error } = await sb.from('posts').insert({
            kind: d.kind === 'update' ? 'update' : 'opportunity',
            title: String(d.title).trim(),
            brand_name: String(d.brand_name || '').trim(),
            fee_range: String(d.fee_range || '').trim(),
            niche: String(d.niche || '').trim(),
            closes_on: d.closes_on || null,
            link_url: link,
            body: String(d.body || '').trim(),
            notify: !!d.notify,
          });
          if (error) throw error;
        },
      });
      if (ok) {
        toast('Posted.');
        await refresh();
      }
    }

    async function runMatch(jobId) {
      state.matchInfo[jobId] = { busy: true };
      render();
      let out = {};
      try {
        const { data } = await sb.auth.getSession();
        const res = await fetch(`${M.base}api/match`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({ campaign_id: jobId }),
        });
        out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) throw new Error(out.error || 'Matching didn’t work. Please try again.');
        state.matchInfo[jobId] = { note: out.note || '' };
        await load();
        if (!out.matches.length) toast(out.note || 'No creators to suggest.', true);
      } catch (err) {
        state.matchInfo[jobId] = { note: friendly(err) };
      }
      if (route.view === 'job' && route.arg === jobId) {
        render();
        const box = $('#matches');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    async function review(subId, decision) {
      const s = state.subs.find((x) => x.id === subId);
      const i = s && state.items.find((x) => x.id === s.item_id);
      const ok = await modal({
        title: decision === 'approve' ? 'Approve this video?' : 'Ask for changes',
        sub: esc(i ? i.title : ''),
        submit: decision === 'approve' ? 'Approve' : 'Send feedback',
        body: `<div class="field"><label for="r-note">${decision === 'approve' ? 'Note for the creator <span class="opt">(optional)</span>' : 'What should they change?'}</label><textarea id="r-note" name="note" maxlength="2000" rows="4" ${decision === 'approve' ? '' : 'required'} placeholder="${decision === 'approve' ? 'Great energy!' : 'Be specific: what to change and where in the video.'}"></textarea></div>`,
        onSubmit: async (_f, d) => {
          const note = String(d.note || '').trim();
          if (decision === 'changes' && !note) throw new Error('Tell the creator what to change.');
          const { error } = await sb.rpc('review_submission', { p_submission: subId, p_decision: decision, p_note: note });
          if (error) throw error;
        },
      });
      if (ok) {
        toast(decision === 'approve' ? 'Approved. The creator has been emailed.' : 'Feedback sent to the creator.');
        await refresh();
      }
    }

    async function markPaid(id) {
      const d = dealById(id);
      const c = creatorById(d.creator_id);
      const ok = await modal({
        title: `Mark ${money(d.fee, d.currency)} as paid?`,
        sub: `${esc(c.full_name || c.email)} gets an email that their payment is on its way.`,
        submit: 'Mark paid',
        body: `${c.payout_method ? `<p class="offer-note">Pay to: <b>${esc(c.payout_method)}</b> · ${esc(c.payout_details)}</p>` : '<p class="offer-note">This creator hasn’t added payout details yet.</p>'}
          <div class="field"><label for="pay-ref">Payment reference <span class="opt">(optional)</span></label><input id="pay-ref" name="ref" maxlength="200" placeholder="e.g. e-Transfer ref or PayPal ID"></div>`,
        onSubmit: async (_f, data) => {
          const { error } = await sb.from('deals').update({ status: 'paid', payout_ref: String(data.ref || '').trim() }).eq('id', id);
          if (error) throw error;
        },
      });
      if (ok) {
        toast('Marked paid. The creator has been emailed.');
        await refresh();
      }
    }

    /* ---------- invites ---------- */
    async function inviteApi(payload) {
      const { data } = await sb.auth.getSession();
      if (!data.session) throw new Error('Please log in again.');
      const res = await fetch(`${M.base}api/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ template: state.tpl, kind: state.ik, sender_id: (state.campaign && state.campaign.sender_id) || '', ...payload }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(out.error || `Something went wrong (${res.status}). Please try again.`);
      return out;
    }
    const sampleId = () => (state.invites.find((i) => ['new', 'failed'].includes(i.status)) || state.invites[0] || {}).id;

    async function importInvites(form) {
      const errBox = $('[data-error]', form);
      showError(errBox, '');
      const source = form.elements.source.value;
      const file = form.elements.file.files[0];
      const pasted = String(form.elements.paste.value || '').trim();
      if (!file && !pasted) return showError(errBox, 'Choose an Excel or CSV file, or paste your list.');
      if (!source) return showError(errBox, 'Say where these emails came from.');
      if (file && file.size > 5e6) return showError(errBox, 'That file is over 5 MB. Split it into smaller files.');
      if (file && /\.xls$/i.test(file.name)) return showError(errBox, 'That’s an old Excel file (.xls). In Excel choose File > Save As > Excel Workbook (.xlsx), or CSV.');
      let table;
      try {
        table = file && /\.xlsx$/i.test(file.name) ? await readXlsx(await file.arrayBuffer()) : parseCsv(file ? await file.text() : pasted);
      } catch (err) {
        return showError(errBox, err.message || 'Couldn’t read that file. Save it as CSV and try again.');
      }
      const rows = state.ik === 'brand' ? rowsToBrandInvites(table) : rowsToInvites(table);
      const seen = new Set();
      const good = [];
      let bad = 0;
      rows.forEach((r) => {
        if (!EMAIL.test(r.email) || r.email.length > 200) return (bad += 1);
        if (seen.has(r.email)) return;
        seen.add(r.email);
        good.push({ ...r, kind: state.ik, source, source_note: String(form.elements.note.value || '').trim().slice(0, 300) });
      });
      if (!good.length) return showError(errBox, 'No email addresses found. Check the first sheet has an email column.');
      if (good.length > 2000) return showError(errBox, `That’s ${good.length} people. Add up to 2,000 at a time.`);
      // An email can be on one list only (creators or brands)
      const already = good.filter((r) => state.allInvites.some((i) => i.email === r.email)).length;
      const btn = $('button[type="submit"]', form);
      busy(btn, true);
      let added = 0;
      try {
        for (let k = 0; k < good.length; k += 500) {
          const { data, error } = await sb.from('invites').upsert(good.slice(k, k + 500), { onConflict: 'email', ignoreDuplicates: true }).select('id');
          if (error) throw error;
          added += (data || []).length;
        }
      } catch (err) {
        busy(btn, false);
        return showError(errBox, friendly(err));
      }
      busy(btn, false);
      await refresh();
      const skipped = good.length - added;
      const queued = state.invites.filter((i) => i.status === 'new').length;
      toast(`${added} added.${skipped || already ? ` ${skipped || already} already on the list.` : ''}${bad ? ` ${bad} row${bad === 1 ? '' : 's'} without a valid email skipped.` : ''}${state.campaign && queued ? ` ${planText(state.campaign, queued, false)}` : ''}`);
    }

    async function previewInvite(forId) {
      const id = forId || sampleId();
      let out;
      try {
        out = await inviteApi({ action: 'preview', id });
      } catch (err) {
        return toast(friendly(err), true);
      }
      const person = state.invites.find((i) => i.id === id);
      await modal({
        title: out.subject,
        sub: `${forId ? 'The email this person gets' : person ? 'Preview with the first person on your list' : state.ik === 'brand' ? 'Preview with a sample business' : 'Preview with a sample creator'}. To: ${esc((person || {}).email || (state.ik === 'brand' ? 'maria@example.com' : 'sara@example.com'))}${out.missingAddress ? '<br><b style="color:var(--bad)">Add NOTIFY_ADDRESS (your postal address) in Vercel before sending.</b>' : ''}`,
        submit: 'Looks good',
        body: `<iframe class="mail-preview" title="Email preview" sandbox srcdoc="${esc(out.html)}"></iframe>`,
        onSubmit: async () => {},
      });
    }

    async function testInvite(btn) {
      busy(btn, true);
      try {
        const out = await inviteApi({ action: 'test', id: sampleId() });
        toast(`Test sent to ${out.to}${out.from ? ` from ${out.from}` : ''}. Check your inbox (and spam).`);
      } catch (err) {
        toast(friendly(err), true);
      }
      busy(btn, false);
    }

    async function sendInvites() {
      const ready = state.invites.filter((i) => ['new', 'failed'].includes(i.status));
      const size = Number(($('[data-batch]') || {}).value) || 25;
      const n = Math.min(size, ready.length);
      if (!n) return;
      const ok = await modal({
        title: `Send ${n} invite${n === 1 ? '' : 's'}?`,
        sub: 'They go out from your domain through Resend, one email per person. This can’t be undone.',
        submit: `Send ${n}`,
        body: `<p class="offer-note">First: ${ready.slice(0, 3).map((i) => esc(i.email)).join(', ')}${n > 3 ? ` and ${n - 3} more` : ''}.</p>
          <label class="a-check"><input type="checkbox" name="confirm" required><span>These people made their email public for business or gave it to us, and I’ve sent myself a test.</span></label>`,
        onSubmit: async (_f, d) => {
          if (!d.confirm) throw new Error('Please tick the box to confirm.');
          state.inviteBusy = true;
          const out = await inviteApi({ action: 'send', ids: ready.slice(0, n).map((i) => i.id), limit: n }).finally(() => (state.inviteBusy = false));
          state.lastSend = out;
        },
      });
      if (!ok) return;
      const r = state.lastSend || {};
      await refresh();
      if (r.sent) toast(`${r.sent} invite${r.sent === 1 ? '' : 's'} sent.${r.failed ? ` ${r.failed} failed: ${r.error || 'see the list'}.` : ''}`);
      else toast(r.error || r.note || 'Nothing was sent.', true);
    }

    async function saveCampaign(patch, okMsg) {
      const { data, error } = await sb.from('invite_campaign').update(patch).eq('id', campId()).select().single();
      if (error) {
        toast(friendly(error), true);
        return false;
      }
      state.campaign = data;
      state.campaigns[state.ik] = data;
      if (okMsg) toast(okMsg);
      return true;
    }

    async function newKey() {
      let made = '';
      const ok = await modal({
        title: 'Make a connector link',
        sub: 'Give it a name so you know where it’s used.',
        submit: 'Make link',
        body: `<div class="field"><label for="key-name">Name</label><input id="key-name" name="name" maxlength="60" value="Claude Duet" required></div>`,
        onSubmit: async (_f, d) => {
          const { data, error } = await sb.rpc('lead_key_create', { p_name: String(d.name || '').trim() || 'Claude Duet' });
          if (error) throw error;
          made = data;
        },
      });
      if (!ok || !made) return;
      const link = `${location.origin}/api/mcp?key=${made}`;
      await loadKeys();
      render();
      const shown = modal({
        title: 'Your connector link',
        sub: 'Copy it now: it won’t be shown again. Anyone with it can add leads, so keep it private.',
        submit: 'Done',
        body: `<div class="field"><label for="key-link">Link</label><input id="key-link" readonly value="${esc(link)}" onfocus="this.select()"></div>
          <button type="button" class="a-btn a-btn--dark a-btn--sm" data-copy-key="${esc(link)}">${icon('i-link')}Copy link</button>
          <p class="offer-note">In Claude: Settings › Connectors › Add custom connector › paste this as the URL.</p>`,
        onSubmit: async () => {},
      });
      // The pop-up sits outside the page's click handling, so its copy button gets its own
      const btn = $('#modal [data-copy-key]');
      if (btn) {
        btn.addEventListener('click', async () => {
          const ok = await navigator.clipboard.writeText(link).then(() => true).catch(() => false);
          if (!ok) $('#key-link').select();
          btn.textContent = ok ? 'Copied ✓' : 'Select the link above and copy it';
        });
      }
      await shown;
    }

    async function editSender(id) {
      const x = id ? senderById(id) : null;
      const ok = await modal({
        title: x ? 'Edit sender' : 'Add a sender',
        sub: 'Use an address on a domain that shows Verified in Resend › Domains.',
        submit: x ? 'Save' : 'Add sender',
        body: `
          <div class="form-grid">
            <div class="field"><label for="sd-n">From name</label><input id="sd-n" name="from_name" maxlength="60" required value="${esc(x ? x.from_name : 'Mavan Creator Partnerships')}"><small class="hint">What people see in their inbox</small></div>
            <div class="field"><label for="sd-e">Email address</label><input id="sd-e" name="email" type="email" maxlength="120" required value="${esc(x ? x.email : '')}" placeholder="hello@mavan-partners.com"></div>
            <div class="field"><label for="sd-r">Replies go to <span class="opt">(optional)</span></label><input id="sd-r" name="reply_to" type="email" maxlength="120" value="${esc(x ? x.reply_to : 'hello@mavan.app')}" placeholder="hello@mavan.app"><small class="hint">An inbox you read. Empty: hello@mavan.app</small></div>
            <div class="field"><label for="sd-a">Resend account</label><select id="sd-a" name="account">
              ${[1, 2].map((n) => `<option value="${n}"${acctOf(x) === n ? ' selected' : ''}>Account ${n} (${n === 2 ? 'RESEND_API_KEY_2' : 'RESEND_API_KEY'})${state.resendAccounts && !state.resendAccounts[n] ? ' · not set up yet' : ''}</option>`).join('')}
            </select><small class="hint">The Resend account where this domain is verified</small></div>
            <div class="field"><label for="sd-l">Most per day</label><input id="sd-l" name="daily_limit" type="number" min="1" max="500" required value="${esc(x ? x.daily_limit : 100)}" inputmode="numeric"><small class="hint">From this address, both lists together</small></div>
          </div>
          <label class="a-check"><input type="checkbox" name="warmup" ${!x || x.warmup ? 'checked' : ''}><span>Warm up slowly: 20 on the first day, then 10 more each day until the limit (keep this on for a new domain)</span></label>`,
        onSubmit: async (_f, d) => {
          const email = String(d.email || '').trim().toLowerCase();
          const reply = String(d.reply_to || '').trim().toLowerCase();
          const re = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
          if (!re.test(email)) throw new Error('Enter a valid email address to send from.');
          if (reply && !re.test(reply)) throw new Error('Enter a valid reply-to address, or leave it empty.');
          const row = {
            from_name: String(d.from_name || '').replace(/[<>"\r\n]/g, '').trim().slice(0, 60),
            email,
            reply_to: reply,
            daily_limit: Math.min(500, Math.max(1, Math.round(Number(d.daily_limit) || 100))),
            warmup: !!d.warmup,
            account: Number(d.account) === 2 ? 2 : 1,
          };
          if (!row.from_name) throw new Error('Enter the name people will see.');
          const { error } = x ? await sb.from('invite_senders').update(row).eq('id', x.id) : await sb.from('invite_senders').insert({ ...row, active: true });
          if (error) throw new Error(/duplicate|unique/i.test(error.message) ? 'That address is already a sender.' : friendly(error));
        },
      });
      if (!ok) return;
      await loadSenders();
      toast(x ? 'Sender saved.' : 'Sender added. Press “Send me a test”, then choose it on an invite page.');
      render();
    }

    async function deleteSender(id) {
      const x = senderById(id);
      const lists = ['creator', 'brand'].filter((k) => state.campaigns[k] && state.campaigns[k].sender_id === id);
      const ok = await modal({
        title: `Delete ${x.email}?`,
        sub: lists.length ? `${lists.map((k) => (k === 'brand' ? 'Brand invites' : 'Creator invites')).join(' and ')} will send from the default address instead.` : 'Invites already sent from it stay in the history.',
        submit: 'Delete sender',
        tone: 'dark',
        body: '',
        onSubmit: async () => {
          const { error } = await sb.from('invite_senders').delete().eq('id', id);
          if (error) throw error;
        },
      });
      if (!ok) return;
      await refresh();
      toast('Sender deleted.');
    }

    async function startSending() {
      const queued = state.invites.filter((i) => i.status === 'new').length;
      if (!queued) return toast(`Add ${state.ik === 'brand' ? 'brands' : 'creators'} to the list first.`, true);
      const c = state.campaign;
      const ok = await modal({
        title: 'Start sending invites?',
        sub: `Up to ${c.daily_limit} a day${c.warmup ? ' (starting at 20 while your domain warms up)' : ''}, ${c.weekdays_only ? 'Monday to Friday' : 'every day'} between ${hourLabel(c.start_hour)} and ${hourLabel(c.end_hour)}${c.pace === 'spread' ? ', spread evenly through those hours' : ''}. Sent from ${esc(c.sender_id && senderById(c.sender_id) ? senderLine(senderById(c.sender_id)) : 'the default address')}. Each person gets one email, written from their details. You can pause any time.`,
        submit: 'Start sending',
        body: `<p class="offer-note">${queued} waiting. The first ones: ${state.invites.filter((i) => i.status === 'new').slice(-3).map((i) => esc(i.email)).join(', ')}.</p>
          <label class="a-check"><input type="checkbox" name="confirm" required><span>These people made their email public for business or gave it to us, I’ve sent myself a test, and my domain is verified in Resend.</span></label>`,
        onSubmit: async (_f, d) => {
          if (!d.confirm) throw new Error('Please tick the box to confirm.');
          const { error } = await sb.from('invite_campaign').update({ active: true, template: state.tpl }).eq('id', campId());
          if (error) throw error;
        },
      });
      if (!ok) return;
      // Send straight away instead of waiting for the scheduler
      const now = await sb.rpc('invite_send_now');
      await refresh();
      if (now.error) toast('Sending is on. The first invites go out within a minute (during your sending hours).');
      else if (now.data > 0) toast(`Sending is on: ${now.data} invite${now.data === 1 ? '' : 's'} going out now.`);
      else toast('Sending is on. Nothing goes out right now: check your sending hours and today’s limit.');
    }

    let tplTimer = 0;
    const saveTplSoon = () => {
      clearTimeout(tplTimer);
      // Remember which list's email this is, in case the page changes before it saves
      const id = campId();
      const tpl = state.tpl;
      const has = !!state.campaign;
      tplTimer = setTimeout(async () => {
        if (!has) return;
        const { error } = await sb.from('invite_campaign').update({ template: tpl }).eq('id', id);
        const note = $('[data-tpl-saved]');
        if (note) note.textContent = error ? 'Couldn’t save. Check your connection.' : 'Saved';
      }, 800);
    };

    /* ---------- events ---------- */
    $('#view').addEventListener('click', async (e) => {
      const t = (sel) => e.target.closest(sel);
      let el;
      if ((el = t('[data-chat-status]'))) {
        const c = state.chats.find((x) => x.id === el.dataset.chatStatus);
        if (!c) return;
        const status = c.status === 'open' ? 'closed' : 'open';
        busy(el, true);
        const { error } = await sb.from('chats').update({ status, team_seen_at: new Date().toISOString() }).eq('id', c.id);
        busy(el, false);
        if (error) return toast(friendly(error), true);
        c.status = status;
        toast(status === 'closed' ? 'Chat closed. It opens again if they write.' : 'Chat reopened.');
        return rerenderChat();
      }
      if ((el = t('[data-chat-delete]'))) {
        const c = state.chats.find((x) => x.id === el.dataset.chatDelete);
        if (!c) return;
        const ok = await modal({
          title: 'Delete this chat?',
          sub: `The conversation with ${c.name || c.email} is removed for good.`,
          submit: 'Delete',
          body: '',
          onSubmit: async () => {
            const { error } = await sb.from('chats').delete().eq('id', c.id);
            if (error) throw new Error(friendly(error));
          },
        });
        if (!ok) return;
        state.chats = state.chats.filter((x) => x.id !== c.id);
        state.chatMsgs = state.chatMsgs.filter((m) => m.chat_id !== c.id);
        toast('Chat deleted.');
        location.hash = 'chat';
        return;
      }
      if ((el = t('[data-alarm-key]'))) {
        busy(el, true);
        const { data, error } = await sb.rpc('chat_alarm_key');
        busy(el, false);
        if (error) return toast(friendly(error), true);
        state.alarmKey = data || '';
        return rerenderChat();
      }
      if (t('[data-copy-key]')) {
        try {
          await navigator.clipboard.writeText(state.alarmKey);
          toast('Alarm key copied. Paste it into the alarm app.');
        } catch {
          toast('Select the key and copy it by hand.', true);
        }
        return;
      }
      if ((el = t('[data-new-deal]'))) return quickOffer(el.dataset.newDeal);
      if ((el = t('[data-job-offer]'))) return quickOffer('', el.dataset.jobOffer);
      if (t('[data-new-post]')) return newPost();
      if ((el = t('[data-brand]'))) return editBrand(el.dataset.brand);
      if ((el = t('[data-notes]'))) return editNotes(el.dataset.notes);
      if ((el = t('[data-match]'))) return runMatch(el.dataset.match);
      if ((el = t('[data-review]'))) return review(el.dataset.sub, el.dataset.review);
      if ((el = t('[data-pay]'))) return markPaid(el.dataset.pay);
      if (t('[data-preview]')) return previewInvite();
      if ((el = t('[data-invite-email]'))) return previewInvite(el.closest('[data-invite]').dataset.invite);
      if (t('[data-campaign-start]')) return startSending();
      if ((el = t('[data-sender-edit]'))) return editSender(el.dataset.senderEdit);
      if (t('[data-key-new]')) return newKey();
      if (t('[data-copy-prompt]')) {
        await navigator.clipboard.writeText(DUET_PROMPT).catch(() => null);
        return toast('Instructions copied.');
      }
      if ((el = t('[data-key-revoke]'))) {
        const id = el.dataset.keyRevoke;
        const ok = await modal({
          title: 'Turn off this connector link?',
          sub: 'Claude can’t add leads with it any more. Leads it already added stay on your lists.',
          submit: 'Turn off',
          tone: 'dark',
          onSubmit: async () => {
            const { error } = await sb.rpc('lead_key_revoke', { p_id: id });
            if (error) throw error;
          },
        });
        if (!ok) return;
        await loadKeys();
        toast('Link turned off.');
        return render();
      }
      if ((el = t('[data-sender-toggle]'))) {
        const x = senderById(el.dataset.senderToggle);
        const { error } = await sb.from('invite_senders').update({ active: !x.active }).eq('id', x.id);
        if (error) return toast(friendly(error), true);
        toast(x.active ? `${x.email} turned off. Lists using it pause until you turn it back on or choose another.` : `${x.email} turned on.`);
        await loadSenders();
        return render();
      }
      if ((el = t('[data-sender-delete]'))) return deleteSender(el.dataset.senderDelete);
      if ((el = t('[data-sender-test]'))) {
        busy(el, true);
        try {
          const out = await inviteApi({ action: 'test', kind: 'creator', template: state.tpls.creator, sender_id: el.dataset.senderTest, id: '' });
          toast(`Test sent to ${out.to} from ${out.from}. Check your inbox (and spam).`);
        } catch (err) {
          toast(friendly(err), true);
        }
        return busy(el, false);
      }
      if (t('[data-campaign-pause]')) {
        if (await saveCampaign({ active: false, paused_reason: 'Paused by you. Press Start again to carry on where you left off.' }, 'Sending paused.')) render();
        return;
      }
      if (t('[data-retry-failed]')) {
        const { error } = await sb.from('invites').update({ status: 'new', error: '', claimed_at: null, request_id: null }).eq('status', 'failed').eq('kind', state.ik);
        if (error) return toast(friendly(error), true);
        toast('Failed invites are back in the queue.');
        return refresh();
      }
      if (t('[data-invite-check]')) return runInviteCheck();
      if (t('[data-invites-clear]')) {
        const count = state.invites.length;
        const ok = await modal({
          title: `Remove all ${count} from the ${state.ik === 'brand' ? 'brand' : 'creator'} invite list?`,
          sub: `Everyone on this list is removed, including sent and failed ones, and its automatic sending stops. The ${state.ik === 'brand' ? 'creator' : 'brand'} list isn’t touched. Anyone whose email bounced stays blocked, so they’re never emailed again.`,
          submit: 'Remove everyone',
          body: '',
          onSubmit: async () => {
            const { error } = await sb.rpc('invites_clear', { p_kind: state.ik });
            if (!error) return;
            if (!/PGRST202|could not find the function/i.test(`${error.code} ${error.message}`)) throw new Error(friendly(error));
            // The database hasn't got the latest creators.sql yet (so it only holds creators)
            if (state.ik === 'brand') throw new Error('Run the latest supabase/creators.sql in Supabase first.');
            const del = await sb.from('invites').delete().not('id', 'is', null);
            if (del.error) throw new Error(friendly(del.error));
          },
        });
        if (!ok) return;
        state.invites = [];
        state.inviteFilter = 'all';
        toast(`Removed ${count} from the list.`);
        return refresh();
      }
      if ((el = t('[data-test-send]'))) return testInvite(el);
      if (t('[data-send-invites]')) return sendInvites();
      if (t('[data-tpl-reset]')) {
        if (!window.confirm('Go back to the original email text?')) return;
        setTpl({ ...TEMPLATES[state.ik] });
        saveTplSoon();
        return render();
      }
      if ((el = t('[data-invite-remove]'))) {
        const { error } = await sb.from('invites').delete().eq('id', el.closest('[data-invite]').dataset.invite);
        if (error) return toast(friendly(error), true);
        return refresh();
      }
      if ((el = t('[data-invite-reset]'))) {
        const { error } = await sb.from('invites').update({ status: 'failed', error: 'Marked failed by hand. Check Resend before sending again.' }).eq('id', el.closest('[data-invite]').dataset.invite);
        if (error) return toast(friendly(error), true);
        return refresh();
      }

      if (t('[data-item-add]')) {
        const box = $('[data-items]');
        box.insertAdjacentHTML('beforeend', itemEditor({ format: 'Reel', aspect: '9:16' }, $$('[data-item]', box).length));
        $$('[data-item]', box).slice(-1)[0].querySelector('[data-k="title"]').focus();
        return;
      }
      if ((el = t('[data-item-remove]'))) {
        const box = $('[data-items]');
        if ($$('[data-item]', box).length === 1) return toast('A job needs at least one video.', true);
        el.closest('[data-item]').remove();
        $$('[data-num]', box).forEach((n, k) => (n.textContent = k + 1));
        return;
      }
      if ((el = t('[data-item-copy]'))) {
        const card = el.closest('[data-item]');
        const o = {};
        $$('[data-k]', card).forEach((f) => (o[f.dataset.k] = f.value));
        card.insertAdjacentHTML('afterend', itemEditor(o, 0));
        $$('[data-num]', $('[data-items]')).forEach((n, k) => (n.textContent = k + 1));
        return;
      }

      if ((el = t('[data-toggle-post]'))) {
        const p = state.posts.find((x) => x.id === el.closest('[data-post]').dataset.post);
        busy(el, true);
        const { error } = await sb.from('posts').update({ is_open: !p.is_open }).eq('id', p.id);
        busy(el, false);
        if (error) return toast(friendly(error), true);
        return refresh();
      }
      if ((el = t('[data-delete-post]'))) {
        const id = el.closest('[data-post]').dataset.post;
        if (!window.confirm('Delete this post? Creators will no longer see it.')) return;
        const { error } = await sb.from('posts').delete().eq('id', id);
        if (error) return toast(friendly(error), true);
        toast('Deleted.');
        return refresh();
      }
    });

    // Chat reply: Enter sends, Shift+Enter adds a new line
    $('#view').addEventListener('keydown', (e) => {
      if (e.target.id === 'chat-reply' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        e.target.form.requestSubmit();
      }
    });
    $('#view').addEventListener('input', (e) => {
      const tpl = e.target.closest('[data-tpl]');
      if (tpl) {
        setTpl({ sender: tpl.elements.sender.value, subject: tpl.elements.subject.value, body: tpl.elements.body.value });
        const note = $('[data-tpl-saved]');
        if (note) note.textContent = 'Saving…';
        saveTplSoon();
        return;
      }
      const card = e.target.closest('[data-item]');
      if (card && e.target.dataset.k === 'title') $('[data-item-title]', card).textContent = e.target.value || 'New video';
      const form = e.target.closest('#job-form');
      if (form) updateMargin(form);
      const q = e.target.closest('[data-q]');
      if (!q) return;
      state.q = q.value;
      const pos = q.selectionStart;
      render();
      const again = $('[data-q]');
      again.focus();
      again.setSelectionRange(pos, pos);
    });

    $('#view').addEventListener('change', async (e) => {
      const cs = e.target.closest('[data-creator-status]');
      if (cs) {
        const id = cs.closest('[data-creator]').dataset.creator;
        const { error } = await sb.from('creators').update({ status: cs.value }).eq('id', id);
        if (error) return toast(friendly(error), true);
        toast(cs.value === 'approved' ? 'Approved. They’ve been emailed.' : 'Status updated.');
        return refresh();
      }
      const ds = e.target.closest('[data-deal-status]');
      if (ds) {
        const id = ds.closest('[data-deal]').dataset.deal;
        if (ds.value === 'paid') {
          ds.value = dealById(id).status;
          return markPaid(id);
        }
        const { error } = await sb.from('deals').update({ status: ds.value }).eq('id', id);
        if (error) return toast(friendly(error), true);
        toast(['completed', 'cancelled'].includes(ds.value) ? 'Updated. The creator has been emailed.' : 'Status updated.');
        return refresh();
      }
      const js = e.target.closest('[data-job-status]');
      if (js) {
        const { error } = await sb.from('campaigns').update({ status: js.value }).eq('id', route.arg);
        if (error) return toast(friendly(error), true);
        toast('Job updated.');
        return refresh();
      }
      const camp = e.target.closest('[data-campaign]');
      if (camp) {
        const f = camp.elements;
        const patch = {
          daily_limit: Math.min(500, Math.max(1, Math.round(Number(f.daily_limit.value) || 100))),
          start_hour: Number(f.start_hour.value),
          end_hour: Number(f.end_hour.value),
          timezone: f.timezone.value,
          weekdays_only: f.weekdays_only.checked,
          warmup: f.warmup.checked,
        };
        if (f.sender_id) patch.sender_id = f.sender_id.value || null;
        if (f.pace) patch.pace = f.pace.value === 'now' ? 'now' : 'spread';
        if (patch.end_hour <= patch.start_hour) {
          toast('“Until” has to be later than “From”.', true);
          return render();
        }
        if (await saveCampaign(patch, 'Saved.')) {
          const stats = await sb.rpc('invite_stats', { p_kind: state.ik });
          if (!stats.error) {
            state.inviteStats = stats.data;
            state.statsByKind[state.ik] = stats.data;
          }
          render();
        }
        return;
      }
      const inf = e.target.closest('[data-invite-filter]');
      if (inf) {
        state.inviteFilter = inf.value;
        return render();
      }
      if (e.target.matches('[data-import] input[type="file"]')) {
        const file = e.target.files[0];
        $('[data-file-label]', e.target.closest('form')).textContent = file ? file.name : 'Choose an Excel or CSV file';
        e.target.closest('.drop').classList.toggle('has-file', !!file);
        return;
      }
      const f = e.target.closest('[data-filter]');
      if (f) {
        state.filter = f.value;
        render();
      }
    });

    $('#view').addEventListener('submit', async (e) => {
      const form = e.target;
      if (form.id === 'job-form') {
        e.preventDefault();
        const errBox = $('[data-error]', form);
        showError(errBox, '');
        const v = readJobForm(form);
        if (!v.brand_id) return showError(errBox, 'Choose the brand.');
        if (!v.title) return showError(errBox, 'Give the job a title.');
        if (!v.items.length) return showError(errBox, 'Add at least one video.');
        const missing = v.items.findIndex((it) => !it.title);
        if (missing >= 0) return showError(errBox, `Give video ${missing + 1} a title.`);
        const id = form.dataset.id;
        const old = id ? jobById(id) : null;
        const { ready, ...row } = v;
        row.status = old && !['draft', 'open'].includes(old.status) ? old.status : ready ? 'open' : 'draft';
        const btn = $('button[type="submit"]', form);
        busy(btn, true);
        const res = id ? await sb.from('campaigns').update(row).eq('id', id).select().single() : await sb.from('campaigns').insert(row).select().single();
        busy(btn, false);
        if (res.error) return showError(errBox, friendly(res.error));
        await load();
        location.hash = `job/${res.data.id}`;
        toast(id ? 'Job saved.' : 'Job created.');
        // New, ready jobs: find creators straight away
        if (row.status === 'open' && (!id || !state.matches.some((m) => m.campaign_id === id))) runMatch(res.data.id);
        return;
      }
      if (form.matches('[data-import]')) {
        e.preventDefault();
        return importInvites(form);
      }
      if (form.matches('[data-tpl]')) {
        e.preventDefault();
        return;
      }
      if (form.matches('[data-campaign]')) {
        e.preventDefault();
        return;
      }
      if (form.matches('[data-send-offers]')) {
        e.preventDefault();
        const picks = $$('input[name="pick"]:checked', form).map((i) => i.value);
        const errBox = $('[data-error]', form);
        if (!picks.length) return showError(errBox, 'Pick at least one creator.');
        const fee = Math.max(0, Number(form.elements.fee.value) || 0);
        const btn = $('button[type="submit"]', form);
        busy(btn, true);
        const { data, error } = await sb.rpc('send_campaign_offers', { p_campaign: route.arg, p_creators: picks, p_fee: fee });
        busy(btn, false);
        if (error) return showError(errBox, friendly(error));
        toast(`${data} offer${data === 1 ? '' : 's'} sent. Each creator has been emailed the full brief.`);
        return refresh();
      }
      if (form.matches('[data-chat-reply]')) {
        e.preventDefault();
        const body = String(form.elements.body.value || '').trim();
        if (!body) return;
        const btn = $('button[type="submit"]', form);
        busy(btn, true);
        const { data, error } = await sb.from('chat_messages').insert({ chat_id: form.dataset.chatReply, from_team: true, body }).select().single();
        busy(btn, false);
        if (error) return toast(friendly(error), true);
        form.elements.body.value = '';
        if (data && !state.chatMsgs.some((m) => m.id === data.id)) state.chatMsgs.push(data);
        const c = data && state.chats.find((x) => x.id === data.chat_id);
        if (c) {
          c.last_message = body.slice(0, 300);
          c.updated_at = c.last_team_at = c.team_seen_at = data.created_at;
        }
        rerenderChat();
        const ta = $('#chat-reply');
        if (ta) ta.focus();
        return;
      }
      if (form.matches('[data-message]')) {
        e.preventDefault();
        const body = String(form.elements.body.value || '').trim();
        if (!body) return;
        const btn = $('button[type="submit"]', form);
        busy(btn, true);
        const { error } = await sb.from('deal_messages').insert({ deal_id: form.dataset.message, author_id: user.id, from_team: true, body });
        busy(btn, false);
        if (error) return toast(friendly(error), true);
        toast('Sent. The creator has been emailed.');
        return refresh();
      }
    });
  }

  document.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-logout]')) return;
    const sb = await M.client();
    if (sb) await sb.auth.signOut();
    location.reload();
  });

  start().catch((err) => console.error(err));
})();
