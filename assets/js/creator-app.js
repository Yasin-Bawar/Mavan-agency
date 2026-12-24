/* Mavan — creator sign up, log in and dashboard. Needs app-core.js. */
(() => {
  'use strict';
  const M = window.Mavan;
  if (!M) return;
  const { $, $$, esc, icon, safeUrl, money, totals, fmtDate, ago, daysLeft, initials, firstName, friendly, busy, toast, showError, modal } = M;
  const page = document.body.dataset.app;
  const origin = location.origin;
  const DASH = `${origin}/partners/creators/dashboard/`;
  const LOGIN = `${origin}/partners/creators/login/`;
  const startedAt = Date.now();
  // Read the link type before Supabase clears it from the address bar
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));

  const NICHES = ['Food & drink', 'Beauty & skincare', 'Fitness & health', 'Fashion', 'Home & living', 'Travel', 'Tech & gaming', 'Family & parenting', 'Local businesses', 'Lifestyle', 'Other'];
  const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'Other'];
  const AUDIENCES = ['Under 5K', '5K–20K', '20K–100K', '100K+'];
  // Other social profiles: same list as the creator_socials table in creators.sql
  const SOCIAL_PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'X', 'Snapchat', 'Pinterest', 'LinkedIn', 'Twitch', 'Other'];
  const MAX_SOCIALS = 10;
  let socialSeq = 0;
  /** One profile row. saved: a dashboard row with Save / Remove; otherwise a sign-up row with Remove. */
  function socialRow(v = {}, saved = false) {
    socialSeq += 1;
    const k = socialSeq;
    const opts = [`<option value="">Choose</option>`, ...SOCIAL_PLATFORMS.map((p) => `<option${p === v.platform ? ' selected' : ''}>${p}</option>`)].join('');
    return `<div class="social-row" data-social-row${v.id ? ` data-social-id="${esc(v.id)}"` : ''}>
      <div class="field"><label for="sp-${k}">Platform</label><select id="sp-${k}" data-s="platform">${opts}</select></div>
      <div class="field field-url"><label for="su-${k}">Profile link</label><input id="su-${k}" data-s="url" type="url" inputmode="url" maxlength="300" placeholder="https://facebook.com/yourpage" value="${esc(v.url || '')}"></div>
      <div class="field"><label for="sf-${k}">Followers <span class="opt">(optional)</span></label><input id="sf-${k}" data-s="followers" type="text" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="e.g. 12,000" value="${v.followers != null && v.followers !== '' ? Number(v.followers).toLocaleString('en-US') : ''}"></div>
      ${saved
        ? `<div class="social-actions"><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-social-save>Save</button><button type="button" class="social-remove" data-social-remove aria-label="Remove this profile">${icon('i-x-circle')}</button></div>`
        : `<button type="button" class="social-remove" data-social-remove aria-label="Remove this platform">${icon('i-x-circle')}</button>`}
    </div>`;
  }
  /** Read one row: { platform, url, followers } or { error }. An empty row gives null. */
  function readSocial(row) {
    const get = (n) => String(($(`[data-s="${n}"]`, row) || {}).value || '').trim();
    let url = get('url');
    const platform = get('platform');
    const f = get('followers').replace(/[,\s]/g, '');
    if (!url && !platform && !f) return null;
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (!platform) return { error: 'Choose the platform for each profile you added.', el: $('[data-s="platform"]', row) };
    if (!url || !safeUrl(url) || !url.includes('.')) return { error: 'Add a link for each profile you added (or remove the empty one).', el: $('[data-s="url"]', row) };
    if (f && !/^\d{1,10}$/.test(f)) return { error: 'Followers should be a number, like 12000.', el: $('[data-s="followers"]', row) };
    return { platform, url: url.slice(0, 300), followers: f ? Math.min(Number(f), 2e9) : null };
  }

  /* =====================================================================
     Sign up
     ===================================================================== */
  async function joinPage() {
    const form = $('#join-form');
    const errBox = $('[data-error]', form);
    const sb = await M.client();
    // Accounts not switched on yet: still take the details as an application
    if (!sb) {
      $('[data-account]', form).hidden = true;
      $('#j-pass').required = false;
      $('button[type="submit"]', form).firstChild.textContent = 'Join the list';
    } else {
      const { data } = await sb.auth.getSession();
      if (data.session) location.replace(DASH);
    }

    const fieldError = (input, msg) => {
      const f = input.closest('.field') || input.closest('fieldset');
      if (f) f.classList.toggle('has-error', !!msg);
    };

    const socialList = $('[data-social-list]', form);
    form.addEventListener('click', (e) => {
      if (e.target.closest('[data-social-add]')) {
        if (!socialList || $$('[data-social-row]', socialList).length >= MAX_SOCIALS) return toast(`You can add up to ${MAX_SOCIALS} more platforms.`, true);
        socialList.insertAdjacentHTML('beforeend', socialRow());
        $('[data-social-row]:last-child [data-s="platform"]', socialList).focus();
        return;
      }
      const rm = e.target.closest('[data-social-remove]');
      if (rm) rm.closest('[data-social-row]').remove();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError(errBox, '');
      const d = Object.fromEntries(new FormData(form));
      // Other platforms (optional)
      const socials = [];
      for (const row of socialList ? $$('[data-social-row]', socialList) : []) {
        const s = readSocial(row);
        if (!s) continue;
        if (s.error) {
          showError(errBox, s.error);
          s.el && s.el.focus();
          return;
        }
        socials.push(s);
      }
      const v = {
        full_name: String(d.full_name || '').trim(),
        email: String(d.email || '').trim(),
        password: String(d.password || ''),
        platform: d.platform || '',
        profile_url: String(d.profile_url || '').trim(),
        audience: d.audience || '',
        niche: d.niche || '',
        city: String(d.city || '').trim(),
      };
      if (v.profile_url && !/^https?:\/\//i.test(v.profile_url)) v.profile_url = `https://${v.profile_url}`;

      const checks = [
        [$('#j-name'), v.full_name.length >= 2, 'Please add your name.'],
        [$('#j-email'), /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email), 'Please enter a valid email address.'],
        [$('#j-pass'), !sb || v.password.length >= 8, 'Your password needs at least 8 characters.'],
        [$('input[name="platform"]'), !!v.platform, 'Choose your main platform.'],
        [$('#j-link'), !!safeUrl(v.profile_url) && v.profile_url.includes('.'), 'Add the link to your profile.'],
        [$('input[name="audience"]'), !!v.audience, 'Choose your audience size.'],
        [$('#j-niche'), !!v.niche, 'Choose your niche.'],
        [$('#j-city'), v.city.length >= 2, 'Tell us where you’re based.'],
        [$('input[name="agree"]'), !!d.agree, 'Please agree to account emails so we can send you offers.'],
      ];
      checks.forEach(([el, ok]) => fieldError(el, !ok));
      const bad = checks.find(([, ok]) => !ok);
      if (bad) {
        showError(errBox, bad[2]);
        bad[0].focus({ preventScroll: false });
        return;
      }

      const btn = $('button[type="submit"]', form);
      busy(btn, true);
      try {
        // Bots fill the hidden field: pretend it worked
        if (d.website) {
          showStep('applied');
          return;
        }
        if (!sb) {
          const res = await fetch(`${M.base}api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: v.full_name,
              email: v.email,
              page: 'partners-creators',
              message: 'Creator sign-up from the join page (dashboard not switched on yet).',
              details: { 'Main platform': v.platform, 'Profile link': v.profile_url, 'Audience size': v.audience, Niche: v.niche, 'Based in': v.city },
              ...(socials.length ? { message: `Creator sign-up from the join page (dashboard not switched on yet).\n\nOther platforms:\n${socials.map((x) => `${x.platform}: ${x.url}${x.followers != null ? ` (${x.followers} followers)` : ''}`).join('\n')}` } : {}),
              website: d.website || '',
              elapsed: Date.now() - startedAt,
            }),
          });
          const out = await res.json().catch(() => ({}));
          if (!res.ok || !out.ok) throw new Error(out.error || 'We couldn’t send that right now. Please email hello@mavan.app.');
          showStep('applied');
          return;
        }
        const { data, error } = await sb.auth.signUp({
          email: v.email,
          password: v.password,
          options: {
            emailRedirectTo: DASH,
            data: { role: 'creator', full_name: v.full_name, platform: v.platform, profile_url: v.profile_url, audience: v.audience, niche: v.niche, city: v.city, socials },
          },
        });
        if (error) throw error;
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          throw new Error('User already registered');
        }
        if (data.session) {
          location.replace(DASH);
          return;
        }
        $('[data-email]').textContent = v.email;
        showStep('done');
        $('[data-resend]').onclick = async (ev) => {
          busy(ev.currentTarget, true);
          const { error: rErr } = await sb.auth.resend({ type: 'signup', email: v.email, options: { emailRedirectTo: DASH } });
          busy(ev.currentTarget, false);
          toast(rErr ? friendly(rErr) : 'Sent again. Check your inbox.', !!rErr);
        };
      } catch (err) {
        showError(errBox, friendly(err));
      } finally {
        busy(btn, false);
      }
    });

    form.addEventListener('input', (e) => fieldError(e.target, false));
    form.addEventListener('change', (e) => fieldError(e.target, false));
  }

  function showStep(name) {
    $$('[data-step]').forEach((el) => (el.hidden = el.dataset.step !== name));
    const shown = $(`[data-step="${name}"]`);
    if (shown) {
      const f = shown.querySelector('input');
      if (f && name !== 'done' && name !== 'applied') f.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  /* =====================================================================
     Log in, forgot password, set a new password
     ===================================================================== */
  async function loginPage() {
    const isRecovery = hash.get('type') === 'recovery';
    const linkError = hash.get('error_description');
    const sb = await M.client();
    const loginForm = $('#login-form');

    if (!sb) {
      showError($('[data-error]', loginForm), 'Creator accounts are opening very soon. We’ll email you when your dashboard is ready.');
      $$('input, button[type="submit"]', loginForm).forEach((el) => (el.disabled = true));
      return;
    }
    if (linkError) showError($('[data-error]', loginForm), friendly(linkError));

    let recovering = isRecovery;
    sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        recovering = true;
        showStep('reset');
      }
    });
    const { data } = await sb.auth.getSession();
    if (recovering && data.session) showStep('reset');
    else if (data.session) location.replace(DASH);
    if (location.hash === '#forgot') showStep('forgot');

    $$('[data-go]').forEach((a) =>
      a.addEventListener('click', (e) => {
        e.preventDefault();
        showStep(a.dataset.go);
      })
    );

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('[data-error]', loginForm);
      showError(errBox, '');
      const email = $('#l-email').value.trim();
      const password = $('#l-pass').value;
      if (!email || !password) return showError(errBox, 'Enter your email and password.');
      const btn = $('button[type="submit"]', loginForm);
      busy(btn, true);
      const { error } = await sb.auth.signInWithPassword({ email, password });
      busy(btn, false);
      if (error) return showError(errBox, friendly(error));
      location.replace(DASH);
    });

    const forgot = $('#forgot-form');
    forgot.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('[data-error]', forgot);
      const ok = $('[data-ok]', forgot);
      showError(errBox, '');
      ok.hidden = true;
      const email = $('#f-email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showError(errBox, 'Please enter a valid email address.');
      const btn = $('button[type="submit"]', forgot);
      busy(btn, true);
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: LOGIN });
      busy(btn, false);
      if (error) return showError(errBox, friendly(error));
      ok.innerHTML = `${icon('i-check')}<span>If there’s an account for ${esc(email)}, a reset link is on its way.</span>`;
      ok.hidden = false;
    });

    const reset = $('#reset-form');
    reset.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('[data-error]', reset);
      showError(errBox, '');
      const password = $('#r-pass').value;
      if (password.length < 8) return showError(errBox, 'Your password needs at least 8 characters.');
      const btn = $('button[type="submit"]', reset);
      busy(btn, true);
      const { error } = await sb.auth.updateUser({ password });
      busy(btn, false);
      if (error) return showError(errBox, friendly(error));
      location.replace(DASH);
    });
  }


  /* =====================================================================
     Dashboard
     ===================================================================== */
  const { DEAL_STATUS, ITEM_STATUS, briefHtml, itemMeta, versionHtml, hydrateMedia, uploadFile, fileSize, lines } = M;
  const pill = (status) => M.pill(DEAL_STATUS, status);
  const ipill = (status) => M.pill(ITEM_STATUS, status);
  const VIEWS = {
    overview: ['Overview', ''],
    offers: ['Offers', 'Brand offers sent to you. Read the brief, then accept the ones you like.'],
    work: ['My work', 'Offers you’ve accepted, from first video to payment.'],
    opportunities: ['Opportunities', 'Open briefs and news from Mavan.'],
    earnings: ['Earnings', 'What you’ve been paid and what’s on its way.'],
    profile: ['Profile', 'This is what we use to match you with brands.'],
    platforms: ['Platforms', 'Every platform you post on, with your follower counts. We use all of them to match you with brands.'],
    settings: ['Settings', 'Email alerts and your password.'],
    deal: ['Offer', ''],
  };
  const PAYOUTS = ['Interac e-Transfer', 'PayPal', 'Bank transfer', 'Other'];
  const MAX_UPLOAD = 500 * 1024 * 1024;

  async function dashboardPage() {
    const sb = await M.client();
    const boot = $('#boot');
    const gate = (title, text, actions) => {
      boot.hidden = true;
      $('#app').hidden = true;
      const g = $('#gate');
      g.innerHTML = `<div class="gate-card">
        <a class="a-brand" href="${M.base}partners/creators/"><span class="brand-mark">${$('.app-side .brand-mark').innerHTML}</span>mavan</a>
        <h1>${title}</h1><p>${text}</p>${actions || ''}</div>`;
      g.hidden = false;
    };
    if (!sb) {
      return gate('Dashboards open soon', 'Creator accounts are being switched on. We’ll email you as soon as yours is ready.',
        `<a class="a-btn a-btn--dark" href="${M.base}partners/creators/">Back to Mavan${icon('i-arrow')}</a>`);
    }
    const { data: sess } = await sb.auth.getSession();
    if (!sess.session) return location.replace(LOGIN);
    const user = sess.session.user;

    const state = { me: null, deals: [], items: [], subs: [], msgs: [], posts: [], interests: new Set(), socials: [], socialsMissing: false, loadedAt: 0 };

    async function load() {
      const [me, deals, items, subs, msgs, posts, ints, socials] = await Promise.all([
        sb.from('creators').select('*').eq('id', user.id).maybeSingle(),
        sb.from('deals').select('*').order('created_at', { ascending: false }),
        sb.from('deal_items').select('*').order('position'),
        sb.from('submissions').select('*').order('version', { ascending: false }),
        sb.from('deal_messages').select('*').order('created_at'),
        sb.from('posts').select('*').order('created_at', { ascending: false }),
        sb.from('interests').select('post_id'),
        // Other platforms need the latest creators.sql; the rest works without it
        sb.from('creator_socials').select('*').eq('creator_id', user.id).order('created_at'),
      ]);
      if (me.error) throw me.error;
      state.me = me.data;
      state.deals = deals.data || [];
      state.items = items.data || [];
      state.subs = subs.data || [];
      state.msgs = msgs.data || [];
      state.posts = posts.data || [];
      state.interests = new Set((ints.data || []).map((r) => r.post_id));
      state.socialsMissing = !!socials.error;
      state.socials = socials.data || [];
      state.loadedAt = Date.now();
    }

    try {
      await load();
    } catch (err) {
      return gate('We couldn’t load your dashboard', esc(friendly(err)), `<button class="a-btn a-btn--dark" type="button" onclick="location.reload()">Try again</button>`);
    }
    if (!state.me) {
      return gate('No creator profile here', 'This login doesn’t have a creator profile. If you’re on the Mavan team, use the admin page.',
        `<button class="a-btn a-btn--dark" type="button" data-logout>Log out${icon('i-logout')}</button>`);
    }

    // Shell
    boot.hidden = true;
    $('#app').hidden = false;
    $$('[data-me-name]').forEach((el) => (el.textContent = state.me.full_name || 'Creator'));
    $$('[data-me-email]').forEach((el) => (el.textContent = state.me.email));
    $$('[data-me-initial]').forEach((el) => (el.textContent = initials(state.me.full_name, state.me.email)));

    const ACTIVE = ['accepted', 'submitted', 'changes'];
    const by = (...st) => state.deals.filter((d) => st.includes(d.status));
    const itemsOf = (dealId) => state.items.filter((i) => i.deal_id === dealId);
    const subsOf = (itemId) => state.subs.filter((s) => s.item_id === itemId);
    const msgsOf = (dealId) => state.msgs.filter((m) => m.deal_id === dealId);
    const openOpps = () => state.posts.filter((p) => p.kind === 'opportunity' && p.is_open && !(p.closes_on && daysLeft(p.closes_on) < 0));
    const updates = () => state.posts.filter((p) => p.kind === 'update');
    // Videos waiting on the creator: not sent yet, or changes asked for
    const todo = () => state.items.filter((i) => ['todo', 'changes'].includes(i.status) && ACTIVE.includes((state.deals.find((d) => d.id === i.deal_id) || {}).status));

    function counts() {
      const set = (k, n) => $$(`[data-count="${k}"]`).forEach((el) => {
        el.textContent = n;
        el.hidden = !n;
      });
      set('offers', by('offered').length);
      set('work', todo().length || by('accepted').filter((d) => !itemsOf(d.id).length).length);
      set('opportunities', openOpps().filter((p) => !state.interests.has(p.id)).length);
    }

    /* ---------- pieces ---------- */
    const logo = (name) => `<span class="brand-logo" aria-hidden="true">${esc(initials(name))}</span>`;
    const dueText = (date, prefix = 'Due') => {
      const left = daysLeft(date);
      return left < 0 ? `Was due ${fmtDate(date)}` : left === 0 ? `${prefix} today` : left <= 14 ? `${prefix} in ${left} day${left === 1 ? '' : 's'}` : `${prefix} ${fmtDate(date)}`;
    };
    const dueChip = (d) => (d.due_date ? `<span>${icon('i-calendar')}${esc(dueText(d.due_date))}</span>` : '');
    const track = (status) => {
      const steps = ['Accepted', 'Sent', 'Approved', 'Paid'];
      const at = { accepted: 1, submitted: 2, changes: 2, completed: 3, paid: 4 }[status] || 0;
      return `<div class="track" aria-label="Progress: ${esc((DEAL_STATUS[status] || [status])[0])}">${steps
        .map((s, k) => `<span class="${k < at - 1 || at === 4 ? 'is-done' : k === at - 1 ? 'is-now' : ''}">${s}</span>`)
        .join('')}</div>`;
    };
    const progress = (d) => {
      const list = itemsOf(d.id);
      if (!list.length) return '';
      const ok = list.filter((i) => i.status === 'approved').length;
      return `<div class="vprogress"><div class="vprogress-bar"><i style="width:${Math.round((ok / list.length) * 100)}%"></i></div><small>${ok} of ${list.length} video${list.length === 1 ? '' : 's'} approved</small></div>`;
    };

    function offerCard(d, { compact = false } = {}) {
      const isNew = d.status === 'offered';
      const list = itemsOf(d.id);
      const hasItems = list.length > 0;
      const brief = String(d.brief || '').trim();
      const link = safeUrl(d.submission_url);
      const needs = list.filter((i) => i.status === 'changes').length;
      const open = `#deal/${d.id}`;
      return `<article class="offer${isNew ? ' offer--new' : ''}" data-deal="${esc(d.id)}">
        <div class="offer-top">
          ${logo(d.brand_name)}
          <div class="offer-head"><small>${esc(d.brand_name)} · ${esc(ago(d.created_at))}</small><h3><a href="${open}">${esc(d.title)}</a></h3></div>
          <div class="offer-fee"><b>${Number(d.fee) > 0 ? esc(money(d.fee, d.currency)) : 'Fee to agree'}</b><small>${pill(d.status)}</small></div>
        </div>
        ${d.deliverables || d.due_date || d.respond_by ? `<div class="offer-meta">${d.deliverables ? `<span>${icon('i-video')}${esc(d.deliverables)}</span>` : ''}${dueChip(d)}${isNew && d.respond_by ? `<span>${icon('i-clock')}${esc(dueText(d.respond_by, 'Reply'))}</span>` : ''}</div>` : ''}
        ${!compact && brief && !hasItems ? `<p class="offer-brief${brief.length > 220 ? ' is-clamped' : ''}">${esc(brief)}</p>${brief.length > 220 ? '<button type="button" class="offer-more" data-more>Read the full brief</button>' : ''}` : ''}
        ${!compact && brief && hasItems ? `<p class="offer-brief is-clamped">${esc(brief)}</p>` : ''}
        ${!compact && hasItems && !isNew && !['declined', 'cancelled'].includes(d.status) ? progress(d) : ''}
        ${!compact && !hasItems && ['accepted', 'submitted', 'completed', 'paid'].includes(d.status) ? track(d.status) : ''}
        ${needs ? `<div class="a-msg a-msg--warn">${icon('i-x-circle')}<span>${needs} video${needs === 1 ? ' needs' : 's need'} changes. <a href="${open}">See the feedback</a></span></div>` : ''}
        ${link ? `<p class="offer-note">Your content: <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(link)}</a></p>` : ''}
        ${
          isNew
            ? `<div class="offer-actions"><a class="a-btn a-btn--accent" href="${open}">${hasItems ? 'See the full brief' : 'See the offer'}${icon('i-arrow')}</a><button type="button" class="a-btn a-btn--ghost" data-act="decline">Decline</button></div>`
            : hasItems && ACTIVE.includes(d.status)
              ? `<div class="offer-actions"><a class="a-btn a-btn--dark" href="${open}">${icon('i-play')}${todo().some((i) => i.deal_id === d.id) ? 'Upload your videos' : 'Open'}</a><span class="spacer"></span><span class="offer-note">${d.status === 'submitted' ? `With ${esc(d.brand_name)} for review.` : ''}</span></div>`
              : !hasItems && d.status === 'accepted'
                ? `<div class="offer-actions"><button type="button" class="a-btn a-btn--dark" data-act="submit">${icon('i-link')}Submit your content</button><span class="spacer"></span><span class="offer-note">Post it, then send us the link.</span></div>`
                : !hasItems && d.status === 'submitted'
                  ? `<div class="offer-actions"><span class="offer-note">Thanks! We’re checking it with ${esc(d.brand_name)}. We’ll email you when it’s approved.</span><span class="spacer"></span><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-act="submit">Change link</button></div>`
                  : !compact && hasItems
                    ? `<div class="offer-actions"><a class="a-btn a-btn--ghost a-btn--sm" href="${open}">See details</a></div>`
                    : ''
        }
      </article>`;
    }

    const empty = (ico, title, text, action = '') =>
      `<div class="empty"><span class="empty-ico">${icon(ico)}</span><b>${title}</b><p>${text}</p>${action}</div>`;

    function feed(list, max = 5) {
      if (!list.length) return empty('i-bell', 'No news yet', 'Tips and updates from the Mavan team will show up here.');
      return `<div class="feed">${list
        .slice(0, max)
        .map((p) => {
          const link = safeUrl(p.link_url);
          return `<div class="feed-item"><span class="feed-ico">${icon('i-megaphone')}</span><div><b>${esc(p.title)}</b>${p.body ? `<p>${esc(p.body)}</p>` : ''}${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}<time datetime="${esc(p.created_at)}">${esc(ago(p.created_at))}</time></div></div>`;
        })
        .join('')}</div>`;
    }

    /* ---------- one offer: the full brief, uploads, feedback, messages ---------- */
    function uploadForm(item) {
      const again = subsOf(item.id).length > 0;
      return `<form class="vupload" data-upload="${esc(item.id)}" novalidate>
        <label class="drop">
          <input type="file" name="file" accept="video/*,image/*">
          <span class="drop-ico">${icon('i-play')}</span>
          <span class="drop-text"><b data-file-label>${again ? 'Upload a new version' : 'Choose your video'}</b><small>MP4 or MOV. Or drag it here.</small></span>
        </label>
        <details class="vupload-more"><summary>Or send a link instead</summary>
          <div class="field"><label for="l-${esc(item.id)}">Link to your video</label><input id="l-${esc(item.id)}" name="link" type="url" maxlength="500" placeholder="https:// (Google Drive, Dropbox, WeTransfer…)"></div>
        </details>
        <div class="field"><label for="n-${esc(item.id)}">Note for the brand <span class="opt">(optional)</span></label><textarea id="n-${esc(item.id)}" name="note" maxlength="1000" rows="2" placeholder="${again ? 'What you changed' : 'Anything they should know'}"></textarea></div>
        <div class="uprogress" hidden><div class="uprogress-bar"><i></i></div><small data-pct>0%</small></div>
        <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
        <button class="a-btn a-btn--accent" type="submit">${icon('i-arrow')}Send for review</button>
      </form>`;
    }

    function videoCard(item, d, k, total) {
      const subs = subsOf(item.id);
      const latest = subs[0];
      const canSend = ACTIVE.includes(d.status) && item.status !== 'approved';
      const older = subs.slice(1);
      return `<article class="vbrief vbrief--${esc(item.status)}" id="v-${esc(item.id)}">
        <header class="vbrief-head">
          <span class="vbrief-num">${k + 1}<small>/${total}</small></span>
          <div><h3>${esc(item.title)}</h3><div class="vbrief-meta">${itemMeta(item)}</div></div>
          ${d.status === 'offered' ? '' : ipill(item.status)}
        </header>
        ${latest && latest.status === 'changes' && canSend ? `<div class="vfeedback">${icon('i-x-circle')}<div><b>What to change</b><p>${lines(latest.review_note)}</p></div></div>` : ''}
        <details class="vbrief-body"${d.status === 'offered' || (!latest && canSend) ? ' open' : ''}><summary>The brief for this video</summary>${briefHtml(item)}</details>
        ${latest ? `<div class="vversions"><h4>Your video</h4>${versionHtml(latest)}${older.length ? `<details class="vold"><summary>Earlier versions (${older.length})</summary>${older.map((s) => versionHtml(s)).join('')}</details>` : ''}</div>` : ''}
        ${canSend && (!latest || latest.status !== 'pending') ? uploadForm(item) : ''}
        ${canSend && latest && latest.status === 'pending' ? `<details class="vupload-more"><summary>Send a better version before it’s reviewed</summary>${uploadForm(item)}</details>` : ''}
      </article>`;
    }

    function messages(d) {
      const list = msgsOf(d.id);
      return `<section class="card thread" id="messages">
        <div class="card-head"><h2>Messages</h2></div>
        ${list.length ? `<div class="thread-list">${list
          .map((m) => `<div class="msg ${m.from_team ? 'msg--team' : 'msg--me'}"><div class="msg-bubble">${lines(m.body)}</div><small>${m.from_team ? 'Mavan team' : 'You'} · ${esc(ago(m.created_at))}</small></div>`)
          .join('')}</div>` : '<p class="thread-empty">Questions about the brief, dates or payment? Ask here and a real person replies, usually the same day.</p>'}
        <form class="thread-form" data-message novalidate>
          <label class="sr-only" for="msg-body">Your message</label>
          <textarea id="msg-body" name="body" maxlength="2000" rows="2" placeholder="Write a message…" required></textarea>
          <button class="a-btn a-btn--dark a-btn--sm" type="submit">Send</button>
        </form>
      </section>`;
    }

    function dealView(id) {
      const d = state.deals.find((x) => x.id === id);
      if (!d) return empty('i-inbox', 'Offer not found', 'It may have been cancelled. Check your offers.', '<a class="a-btn a-btn--dark a-btn--sm" href="#offers">See offers</a>');
      const list = itemsOf(d.id);
      const facts = [
        ['Fee', Number(d.fee) > 0 ? money(d.fee, d.currency) : 'To agree'],
        ['Videos', d.deliverables || `${list.length}`],
        d.respond_by && d.status === 'offered' ? ['Reply by', fmtDate(d.respond_by)] : null,
        d.due_date ? ['Final deadline', fmtDate(d.due_date)] : null,
        d.usage_rights ? ['Usage rights', d.usage_rights] : null,
        d.paid_at ? ['Paid', fmtDate(d.paid_at)] : null,
      ].filter(Boolean);
      const canAct = d.status === 'offered';
      return `
        <a class="back-link" href="${d.status === 'offered' ? '#offers' : '#work'}">${icon('i-arrow')}Back</a>
        <section class="deal-hero">
          ${logo(d.brand_name)}
          <div class="deal-hero-main"><small>${esc(d.brand_name)}</small><h2>${esc(d.title)}</h2><div class="deal-hero-pills">${pill(d.status)}${d.respond_by && canAct ? `<span class="a-pill a-pill--plain">${esc(dueText(d.respond_by, 'Reply'))}</span>` : ''}</div></div>
          <div class="deal-hero-fee"><small>You get</small><b>${Number(d.fee) > 0 ? esc(money(d.fee, d.currency)) : 'To agree'}</b></div>
        </section>
        <div class="deal-grid">
          <div class="deal-main">
            ${d.brief ? `<section class="card"><div class="card-head"><h2>About this job</h2></div><div class="prose">${M.linkify(d.brief)}</div></section>` : ''}
            ${list.length ? `<section class="vlist"><div class="vlist-head"><h2>The videos</h2><small>${list.length} video${list.length === 1 ? '' : 's'}${canAct ? ' · read each brief before you accept' : ''}</small></div>${list.map((i, k) => videoCard(i, d, k, list.length)).join('')}</section>` : ''}
            ${!list.length && ['accepted', 'submitted'].includes(d.status) ? `<section class="card">${offerCard(d)}</section>` : ''}
          </div>
          <aside class="deal-side">
            <section class="card deal-facts">
              <dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
              ${list.length && !canAct && !['declined', 'cancelled'].includes(d.status) ? progress(d) : ''}
              ${!list.length && !canAct ? track(d.status) : ''}
              ${
                canAct
                  ? state.me.status === 'approved'
                    ? `<form class="deal-accept" data-accept novalidate>
                        <label class="a-check"><input type="checkbox" name="agree" required><span>I’ve read the brief${list.length > 1 ? ' for every video' : ''} and can deliver${d.due_date ? ` by ${esc(fmtDate(d.due_date))}` : ' on time'}.</span></label>
                        <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
                        <button class="a-btn a-btn--accent a-btn--block" type="submit">${icon('i-check')}Accept offer</button>
                        <button class="a-btn a-btn--ghost a-btn--block" type="button" data-act="decline">Decline</button>
                      </form>`
                    : '<p class="offer-note">You can accept offers once your profile is approved.</p>'
                  : d.status === 'completed'
                    ? `<div class="a-msg a-msg--ok">${icon('i-check')}<span>Everything’s approved. Your payment is on its way.</span></div>`
                    : d.status === 'paid'
                      ? `<div class="a-msg a-msg--ok">${icon('i-wallet')}<span>Paid${d.payout_ref ? ` · ref ${esc(d.payout_ref)}` : ''}. Thank you!</span></div>`
                      : ''
              }
            </section>
            ${['declined', 'cancelled'].includes(d.status) ? '' : messages(d)}
          </aside>
        </div>`;
    }

    /* ---------- views ---------- */
    const views = {
      overview() {
        const me = state.me;
        const hour = new Date().getHours();
        const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const status = {
          pending: ['Profile under review', 'warn', 'Thanks for joining! We’re reviewing your profile, which usually takes 1 to 3 days. We’ll email you as soon as you’re approved.'],
          approved: ['Approved creator', 'ok', 'You’re all set. New offers land here, and we email you the moment one arrives.'],
          paused: ['Account paused', '', 'Your account is paused, so we won’t send new offers for now. Email us to switch it back on.'],
        }[me.status] || ['', '', ''];
        const paid = by('paid');
        const newOffers = by('offered');
        const action = todo()
          .map((i) => ({ i, d: state.deals.find((x) => x.id === i.deal_id) }))
          .sort((a, b) => (a.i.status === 'changes' ? -1 : 0) - (b.i.status === 'changes' ? -1 : 0) || String(a.i.due_date || a.d.due_date || '9').localeCompare(String(b.i.due_date || b.d.due_date || '9')));
        return `
          <section class="hero-card">
            <div>
              <span class="a-pill a-pill--${status[1]}">${esc(status[0])}</span>
              <h2>${hello}, <em>${esc(firstName(me.full_name))}.</em></h2>
              <p>${esc(status[2])}</p>
            </div>
            <div class="hero-money"><small>Paid to you</small><b>${esc(totals(paid))}</b><span>${paid.length} paid deal${paid.length === 1 ? '' : 's'}</span></div>
          </section>

          <section class="a-stats">
            <a class="a-stat" href="#offers"><span class="a-stat-ico">${icon('i-inbox')}</span><span><b>${newOffers.length}</b><small>New offers</small></span></a>
            <a class="a-stat" href="#work"><span class="a-stat-ico">${icon('i-briefcase')}</span><span><b>${by(...ACTIVE).length}</b><small>In progress</small></span></a>
            <a class="a-stat" href="#work"><span class="a-stat-ico">${icon('i-check')}</span><span><b>${by('completed', 'paid').length}</b><small>Completed</small></span></a>
            <a class="a-stat" href="#earnings"><span class="a-stat-ico">${icon('i-wallet')}</span><span><b>${esc(totals(by('completed')))}</b><small>On its way</small></span></a>
          </section>

          ${action.length ? `<section class="card"><div class="card-head"><h2>To do</h2><a href="#work">All work</a></div><div class="todo">${action
            .slice(0, 5)
            .map(({ i, d }) => `<a class="todo-item" href="#deal/${esc(d.id)}"><span class="todo-ico${i.status === 'changes' ? ' is-bad' : ''}">${icon(i.status === 'changes' ? 'i-x-circle' : 'i-play')}</span><span><b>${esc(i.title)}</b><small>${esc(d.brand_name)} · ${i.status === 'changes' ? 'Changes requested' : 'Not sent yet'}${i.due_date || d.due_date ? ` · ${esc(dueText(i.due_date || d.due_date))}` : ''}</small></span>${icon('i-arrow')}</a>`)
            .join('')}</div></section>` : ''}

          <div class="grid-2">
            ${
              me.status === 'pending'
                ? `<section class="card steps-card"><div class="card-head"><h2>Getting started</h2></div>
                    <ol>
                      <li class="is-done"><span class="dot">${icon('i-check')}</span><span><b>Account created</b><small>Welcome to Mavan.</small></span></li>
                      <li class="${me.profile_url && me.niche ? 'is-done' : 'is-now'}"><span class="dot">${me.profile_url && me.niche ? icon('i-check') : '2'}</span><span><b>Profile details</b><small>${me.profile_url && me.niche ? 'Done. You can edit them any time.' : '<a href="#profile">Add your profile link and niche</a> so we can review you.'}</small></span></li>
                      <li class="${me.profile_url && me.niche ? 'is-now' : ''}"><span class="dot">3</span><span><b>Review by Mavan</b><small>Usually 1 to 3 days. We’ll email you.</small></span></li>
                      <li><span class="dot">4</span><span><b>Your first offer</b><small>When a brand fits your audience, it lands here.</small></span></li>
                    </ol></section>`
                : `<section class="card"><div class="card-head"><h2>Latest offers</h2>${newOffers.length ? '<a href="#offers">See all</a>' : ''}</div>
                    ${newOffers.length ? `<div class="offers">${newOffers.slice(0, 2).map((d) => offerCard(d, { compact: true })).join('')}</div>` : empty('i-inbox', 'No new offers right now', 'When a brand wants to work with you, the offer shows up here and we email you straight away.')}
                  </section>`
            }
            <section class="card"><div class="card-head"><h2>From Mavan</h2>${updates().length > 3 ? '<a href="#opportunities">See all</a>' : ''}</div>${feed(updates(), 3)}</section>
          </div>`;
      },

      offers() {
        const fresh = by('offered');
        const past = by('declined', 'cancelled');
        return `
          ${fresh.length ? `<div class="offers">${fresh.map((d) => offerCard(d)).join('')}</div>` : empty('i-inbox', 'No new offers right now', state.me.status === 'approved' ? 'When a brand wants to work with you, the offer shows up here and we email you straight away.' : 'Offers start once your profile is approved. We’ll email you.')}
          ${past.length ? `<section class="card"><div class="card-head"><h2>Past offers</h2></div><div class="table-wrap"><table class="table table--cards"><thead><tr><th>Brand</th><th>Offer</th><th>Status</th><th class="num">Fee</th></tr></thead><tbody>${past
            .map((d) => `<tr><td><b>${esc(d.brand_name)}</b></td><td>${esc(d.title)}<small>${esc(fmtDate(d.created_at))}</small></td><td>${pill(d.status)}</td><td class="num">${esc(money(d.fee, d.currency))}</td></tr>`)
            .join('')}</tbody></table></div></section>` : ''}`;
      },

      work() {
        const active = by(...ACTIVE);
        const done = by('completed', 'paid');
        return `
          ${active.length ? `<div class="offers">${active.map((d) => offerCard(d)).join('')}</div>` : empty('i-briefcase', 'Nothing in progress', 'Offers you accept show up here. You upload each video, the brand approves it, and you get paid.', '<a class="a-btn a-btn--dark a-btn--sm" href="#offers">See offers</a>')}
          ${done.length ? `<section class="card"><div class="card-head"><h2>Completed</h2></div><div class="offers">${done.map((d) => offerCard(d)).join('')}</div></section>` : ''}`;
      },

      opportunities() {
        if (state.me.status !== 'approved') {
          return `${empty('i-sparkle', 'Opportunities unlock after approval', 'Once your profile is approved, open briefs from brands show up here. Say you’re interested with one tap.')}
            <section class="card"><div class="card-head"><h2>From Mavan</h2></div>${feed(updates(), 20)}</section>`;
        }
        const opps = openOpps();
        return `
          ${opps.length ? `<div class="opps">${opps
            .map((p) => {
              const on = state.interests.has(p.id);
              const left = daysLeft(p.closes_on);
              const link = safeUrl(p.link_url);
              return `<article class="opp" data-post="${esc(p.id)}">
                <div class="opp-top">${logo(p.brand_name || 'Mavan')}<div><small class="a-pill a-pill--plain">${esc(p.niche || 'Open to all')}</small></div></div>
                <h3>${esc(p.title)}</h3>
                ${p.brand_name ? `<small style="color:var(--muted)">${esc(p.brand_name)}</small>` : ''}
                ${p.body ? `<p>${esc(p.body)}</p>` : ''}
                ${link ? `<a class="offer-more" href="${esc(link)}" target="_blank" rel="noopener noreferrer">More details ↗</a>` : ''}
                <div class="opp-foot"><small>${p.fee_range ? `<b style="color:var(--ink)">${esc(p.fee_range)}</b> · ` : ''}${left !== null ? (left <= 0 ? 'Closes today' : `Closes in ${left} day${left === 1 ? '' : 's'}`) : 'Open'}</small>
                <button type="button" class="a-btn a-btn--sm ${on ? 'is-on' : 'a-btn--dark'}" data-interest aria-pressed="${on}">${on ? `${icon('i-check')}Interested` : 'I’m interested'}</button></div>
              </article>`;
            })
            .join('')}</div>` : empty('i-sparkle', 'No open opportunities right now', 'New briefs show up here, and we email you when one is posted.')}
          <section class="card"><div class="card-head"><h2>From Mavan</h2></div>${feed(updates(), 20)}</section>`;
      },

      earnings() {
        const me = state.me;
        const paid = by('paid');
        const coming = by('completed');
        const active = by(...ACTIVE);
        const rows = [...by('paid', 'completed', 'changes', 'submitted', 'accepted')];
        return `
          <div class="money-row">
            <div class="money money--dark"><small>Paid to you</small><b>${esc(totals(paid))}</b></div>
            <div class="money"><small>Approved, payment on its way</small><b>${esc(totals(coming))}</b></div>
            <div class="money"><small>In progress</small><b>${esc(totals(active))}</b></div>
          </div>
          <section class="card setting-card">
            <div class="setting"><div><b>How you get paid</b><small>${me.payout_method ? `${esc(me.payout_method)}${me.payout_details ? ` · ${esc(me.payout_details)}` : ''}` : 'Not set yet. Add it so we can pay you as soon as your work is approved.'}</small></div>
              <a class="a-btn a-btn--${me.payout_method ? 'ghost' : 'accent'} a-btn--sm" href="#profile">${me.payout_method ? 'Change' : 'Add payout details'}</a></div>
          </section>
          <section class="card"><div class="card-head"><h2>All deals</h2></div>
            ${rows.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Brand</th><th>Deal</th><th>Status</th><th>Updated</th><th class="num">Amount</th></tr></thead><tbody>${rows
              .map((d) => `<tr><td><b>${esc(d.brand_name)}</b></td><td><a href="#deal/${esc(d.id)}">${esc(d.title)}</a>${d.payout_ref ? `<small>Ref ${esc(d.payout_ref)}</small>` : ''}</td><td>${pill(d.status)}</td><td>${esc(fmtDate(d.paid_at || d.updated_at))}</td><td class="num">${esc(money(d.fee, d.currency))}</td></tr>`)
              .join('')}</tbody></table></div>` : empty('i-wallet', 'No earnings yet', 'When you accept and finish a deal, it shows up here until it’s paid.')}
          </section>`;
      },

      profile() {
        const me = state.me;
        const opt = (list, cur) => list.map((v) => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('');
        return `<section class="card">
          <form id="profile-form" novalidate>
            <div class="form-grid">
              <div class="field"><label for="p-name">Full name</label><input id="p-name" name="full_name" maxlength="120" value="${esc(me.full_name)}" required></div>
              <div class="field"><label for="p-email">Email</label><input id="p-email" value="${esc(me.email)}" disabled><small class="hint">To change your email, contact us.</small></div>
              <div class="field"><label for="p-platform">Main platform</label><select id="p-platform" name="platform"><option value="">Choose one</option>${opt(PLATFORMS, me.platform)}</select><small class="hint">Post on more than one platform? <a href="#platforms">Add your other platforms</a></small></div>
              <div class="field"><label for="p-link">Profile link</label><input id="p-link" name="profile_url" type="url" maxlength="300" value="${esc(me.profile_url)}" placeholder="https://"></div>
              <div class="field"><label for="p-aud">Audience size</label><select id="p-aud" name="audience"><option value="">Choose one</option>${opt(AUDIENCES, me.audience)}</select></div>
              <div class="field"><label for="p-niche">Niche</label><select id="p-niche" name="niche"><option value="">Choose one</option>${opt(NICHES, me.niche)}</select></div>
              <div class="field"><label for="p-city">Where are you based?</label><input id="p-city" name="city" maxlength="80" value="${esc(me.city)}" placeholder="City, country"></div>
              <div class="field"><label for="p-rates">Your usual rates <span class="opt">(optional)</span></label><input id="p-rates" name="rates" maxlength="200" value="${esc(me.rates)}" placeholder="e.g. $250 per Reel, $80 per Story"></div>
              <div class="field full"><label for="p-bio">About you <span class="opt">(optional)</span></label><textarea id="p-bio" name="bio" maxlength="600" placeholder="What you post about, who follows you, brands you’d love to work with.">${esc(me.bio)}</textarea></div>
            </div>
            <h3 class="form-sub">How you get paid</h3>
            <div class="form-grid">
              <div class="field"><label for="p-pm">Payout method</label><select id="p-pm" name="payout_method"><option value="">Choose one</option>${opt(PAYOUTS, me.payout_method)}</select></div>
              <div class="field"><label for="p-pd">Payout details</label><input id="p-pd" name="payout_details" maxlength="300" value="${esc(me.payout_details)}" placeholder="e.g. your e-Transfer or PayPal email"><small class="hint">Only the Mavan team sees this. Never share bank passwords.</small></div>
            </div>
            <div class="a-msg a-msg--bad" data-error role="alert" hidden style="margin-top:16px"></div>
            <div class="form-actions"><button class="a-btn a-btn--accent" type="submit">Save profile</button></div>
          </form></section>
`;
      },

      platforms() {
        const me = state.me;
        const link = safeUrl(me.profile_url);
        return `<section class="card">
            <div class="card-head"><h2>Main platform</h2><a class="a-btn a-btn--ghost a-btn--sm" href="#profile">Change</a></div>
            <p class="platform-main"><b>${esc(me.platform || 'Not set yet')}</b>${me.audience ? ` · ${esc(me.audience)} audience` : ''}${link ? `<br><a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(me.profile_url.replace(/^https?:\/\//, ''))}</a>` : ''}</p>
          </section>
          <section class="card" data-socials-card>
            <div class="card-head"><h2>Your other platforms</h2></div>
            ${state.socialsMissing
              ? `<p class="offer-note">Adding more platforms isn’t switched on yet. Please check back soon, or email your other profiles to <a href="mailto:hello@mavan.app">hello@mavan.app</a> and we’ll add them for you.</p>`
              : `<p class="offer-note">Add every other profile you post on, with its follower count. Brands looking for creators on any of these platforms can then be matched with you.</p>
            <div class="social-saved" data-social-saved>${state.socials.map((x) => socialRow(x, true)).join('')}</div>
            ${state.socials.length ? '' : '<p class="offer-note" data-social-empty>No other platforms yet.</p>'}
            <button type="button" class="social-add" data-social-add>${icon('i-plus')}Add a platform</button>`}
          </section>`;
      },

      settings() {
        const me = state.me;
        return `<section class="card">
            <div class="setting"><div><b>Email alerts</b><small>New offers, video feedback, payments, messages and new opportunities.</small></div>
              <label class="a-switch"><input type="checkbox" data-alerts ${me.email_notifications ? 'checked' : ''} aria-label="Email alerts"><span></span></label></div>
            <div class="setting"><div><b>Password</b><small>Change the password you use to log in.</small></div>
              <button class="a-btn a-btn--ghost a-btn--sm" type="button" data-password>Change</button></div>
            <div class="setting"><div><b>Log out</b><small>Signed in as ${esc(me.email)}.</small></div>
              <button class="a-btn a-btn--ghost a-btn--sm" type="button" data-logout>${icon('i-logout')}Log out</button></div>
            <div class="setting"><div><b>Delete your account</b><small>Email hello@mavan.app and we’ll delete your account and data.</small></div>
              <a class="a-btn a-btn--ghost a-btn--sm" href="mailto:hello@mavan.app?subject=Delete%20my%20creator%20account">Request</a></div>
          </section>`;
      },
    };

    /* ---------- router ---------- */
    let current = '';
    let currentArg = '';
    function render(view, arg = '') {
      if (!views[view] && view !== 'deal') view = 'overview';
      current = view;
      currentArg = arg;
      let title = VIEWS[view][0];
      let sub = VIEWS[view][1];
      if (view === 'deal') {
        const d = state.deals.find((x) => x.id === arg);
        title = d ? d.brand_name : 'Offer';
        sub = d ? (d.status === 'offered' ? 'Read the full brief, then accept or decline.' : 'Your videos, feedback and messages for this offer.') : '';
      }
      const heading = view === 'overview' ? `Overview<small>${esc(fmtDate(new Date().toISOString(), { weekday: 'long', month: 'long', day: 'numeric' }))}</small>` : `${esc(title)}${sub ? `<small>${sub}</small>` : ''}`;
      $('#view-title').innerHTML = heading;
      $('#view-title-m').innerHTML = heading;
      const navKey = view === 'deal' ? ((state.deals.find((x) => x.id === arg) || {}).status === 'offered' ? 'offers' : 'work') : view;
      $$('[data-view]').forEach((a) => (a.dataset.view === navKey ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
      $('#view').innerHTML = view === 'deal' ? dealView(arg) : views[view]();
      counts();
      document.title = `${title} | Mavan creators`;
      hydrateMedia(sb, $('#view')).catch(() => {});
    }
    const route = () => {
      const [view, arg] = location.hash.replace('#', '').split('/');
      render(view || 'overview', arg || '');
    };
    window.addEventListener('hashchange', () => {
      route();
      window.scrollTo({ top: 0 });
    });
    route();

    async function refresh() {
      await load();
      const y = window.scrollY;
      render(current, currentArg);
      window.scrollTo({ top: y });
    }
    let uploading = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !uploading && Date.now() - state.loadedAt > 30000) refresh().catch(() => {});
    });
    window.addEventListener('beforeunload', (e) => {
      if (uploading) e.preventDefault();
    });

    /* ---------- actions ---------- */
    const findDeal = (el) => state.deals.find((d) => d.id === (el.closest('[data-deal]')?.dataset.deal || (current === 'deal' ? currentArg : '')));

    async function respond(d, kind) {
      const conf = {
        decline: {
          title: 'Decline this offer?',
          sub: 'No problem. Declining never counts against you.',
          body: '<div class="field"><label for="m-note">Reason <span class="opt">(optional)</span></label><textarea id="m-note" name="note" maxlength="1000" placeholder="Not a fit, timing, price…"></textarea></div>',
          submit: 'Decline offer',
          tone: 'dark',
          done: 'Offer declined.',
        },
        submit: {
          title: 'Submit your content',
          sub: `Paste the link to your post or video for ${esc(d.brand_name)}.`,
          body: `<div class="field"><label for="m-link">Link to your content</label><input id="m-link" name="link" type="url" required maxlength="500" placeholder="https://" value="${esc(safeUrl(d.submission_url))}"></div>
                 <div class="field"><label for="m-note">Note <span class="opt">(optional)</span></label><textarea id="m-note" name="note" maxlength="1000" placeholder="Anything the brand should know"></textarea></div>`,
          submit: 'Submit',
          done: 'Sent! We’ll let you know when it’s approved.',
        },
      }[kind];
      const ok = await modal({
        ...conf,
        onSubmit: async (_form, data) => {
          const link = String(data.link || '').trim();
          if (kind === 'submit' && !safeUrl(link)) throw new Error('Add a full link to your content, starting with https://');
          const { error } = await sb.rpc('respond_to_deal', { p_deal: d.id, p_action: kind, p_link: link || null, p_note: String(data.note || '').trim() || null });
          if (error) throw error;
        },
      });
      if (ok) {
        toast(conf.done);
        await refresh().catch(() => {});
      }
    }

    async function sendVideo(form) {
      const itemId = form.dataset.upload;
      const item = state.items.find((i) => i.id === itemId);
      const d = item && state.deals.find((x) => x.id === item.deal_id);
      if (!item || !d) return;
      const errBox = $('[data-error]', form);
      showError(errBox, '');
      const file = $('input[type="file"]', form).files[0];
      let link = String(form.elements.link.value || '').trim();
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      const note = String(form.elements.note.value || '').trim();
      if (!file && !link) return showError(errBox, 'Choose your video, or paste a link to it.');
      if (link && !safeUrl(link)) return showError(errBox, 'That link doesn’t look right. It should start with https://');
      if (file && file.size > MAX_UPLOAD) return showError(errBox, `This file is ${fileSize(file.size)}. The limit is 500 MB, so please send a link instead.`);
      if (file && !/^(video|image)\//.test(file.type || '') && !/\.(mp4|mov|m4v|webm|jpe?g|png|heic|webp)$/i.test(file.name)) {
        return showError(errBox, 'Please choose a video file (MP4 or MOV) or an image.');
      }

      const btn = $('button[type="submit"]', form);
      const bar = $('.uprogress', form);
      busy(btn, true);
      uploading += 1;
      let path = '';
      try {
        if (file) {
          const ext = (file.name.match(/\.[a-z0-9]{2,5}$/i) || [''])[0].toLowerCase();
          path = `${user.id}/${d.id}/${item.id}/${Date.now()}${ext}`;
          bar.hidden = false;
          await uploadFile(sb, path, file, (p) => {
            $('i', bar).style.width = `${Math.round(p * 100)}%`;
            $('[data-pct]', bar).textContent = p < 1 ? `${Math.round(p * 100)}% uploaded` : 'Finishing…';
          });
        }
        const { error } = await sb.rpc('submit_video', {
          p_item: item.id,
          p_file_path: path,
          p_file_name: file ? file.name.slice(0, 200) : '',
          p_file_size: file ? file.size : 0,
          p_file_type: file ? file.type || '' : '',
          p_link: link,
          p_note: note,
        });
        if (error) {
          if (path) await sb.storage.from('submissions').remove([path]).catch(() => {});
          throw error;
        }
        toast('Sent for review. We’ll email you when the brand replies.');
        uploading -= 1;
        await refresh().catch(() => {});
        return;
      } catch (err) {
        showError(errBox, friendly(err));
        bar.hidden = true;
      } finally {
        if (form.isConnected) busy(btn, false);
      }
      uploading -= 1;
    }

    $('#view').addEventListener('click', async (e) => {
      if (e.target.closest('[data-social-add]')) {
        const box = $('[data-social-saved]');
        if (!box) return;
        if ($$('[data-social-row]', box).length >= 12) return toast('You can add up to 12 profiles.', true);
        box.insertAdjacentHTML('beforeend', socialRow({}, true));
        const none = $('[data-social-empty]');
        if (none) none.remove();
        $('[data-social-row]:last-child [data-s="platform"]', box).focus();
        return;
      }
      const sSave = e.target.closest('[data-social-save]');
      if (sSave) {
        const row = sSave.closest('[data-social-row]');
        const v = readSocial(row);
        if (!v) return toast('Add the platform and the link first.', true);
        if (v.error) {
          v.el && v.el.focus();
          return toast(v.error, true);
        }
        busy(sSave, true);
        const id = row.dataset.socialId;
        const q = id ? sb.from('creator_socials').update(v).eq('id', id).select().single() : sb.from('creator_socials').insert({ ...v, creator_id: user.id }).select().single();
        const { data, error } = await q;
        busy(sSave, false);
        if (error) return toast(/duplicate|unique/i.test(error.message) ? 'You’ve already added that link.' : friendly(error), true);
        row.dataset.socialId = data.id;
        state.socials = [...state.socials.filter((x) => x.id !== data.id), data];
        toast(id ? 'Profile updated.' : `${data.platform} added.`);
        return;
      }
      const sRm = e.target.closest('[data-social-remove]');
      if (sRm && sRm.closest('[data-social-saved]')) {
        const row = sRm.closest('[data-social-row]');
        const id = row.dataset.socialId;
        if (id) {
          if (!window.confirm('Remove this profile?')) return;
          const { error } = await sb.from('creator_socials').delete().eq('id', id);
          if (error) return toast(friendly(error), true);
          state.socials = state.socials.filter((x) => x.id !== id);
          toast('Profile removed.');
        }
        row.remove();
        return;
      }
      const more = e.target.closest('[data-more]');
      if (more) {
        more.previousElementSibling.classList.remove('is-clamped');
        more.remove();
        return;
      }

      const act = e.target.closest('[data-act]');
      if (act) {
        const d = findDeal(act);
        if (d) await respond(d, act.dataset.act);
        return;
      }

      const interest = e.target.closest('[data-interest]');
      if (interest) {
        const id = interest.closest('[data-post]').dataset.post;
        const on = state.interests.has(id);
        busy(interest, true);
        const { error } = on
          ? await sb.from('interests').delete().eq('post_id', id).eq('creator_id', user.id)
          : await sb.from('interests').insert({ post_id: id, creator_id: user.id });
        busy(interest, false);
        if (error) return toast(friendly(error), true);
        on ? state.interests.delete(id) : state.interests.add(id);
        toast(on ? 'Removed.' : 'Got it! We’ll be in touch if it’s a match.');
        render(current, currentArg);
        return;
      }

      if (e.target.closest('[data-password]')) {
        const ok = await modal({
          title: 'Change your password',
          body: `<div class="field"><label for="m-pass">New password</label><div class="a-pass"><input id="m-pass" name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required><button type="button" data-eye aria-label="Show password">${icon('i-eye')}</button></div><small class="hint">At least 8 characters.</small></div>`,
          submit: 'Save password',
          onSubmit: async (_f, data) => {
            if (String(data.password || '').length < 8) throw new Error('Your password needs at least 8 characters.');
            const { error } = await sb.auth.updateUser({ password: data.password });
            if (error) throw error;
          },
        });
        if (ok) toast('Password changed.');
      }
    });

    // Show the chosen file's name on the drop zone; drag and drop
    $('#view').addEventListener('change', (e) => {
      const input = e.target.closest('.drop input[type="file"]');
      if (!input) return;
      const f = input.files[0];
      const label = $('[data-file-label]', input.closest('.drop'));
      input.closest('.drop').classList.toggle('has-file', !!f);
      if (f) label.textContent = `${f.name} · ${fileSize(f.size)}`;
    });
    $('#view').addEventListener('dragover', (e) => {
      const drop = e.target.closest('.drop');
      if (!drop) return;
      e.preventDefault();
      drop.classList.add('is-over');
    });
    $('#view').addEventListener('dragleave', (e) => {
      const drop = e.target.closest('.drop');
      if (drop) drop.classList.remove('is-over');
    });
    $('#view').addEventListener('drop', (e) => {
      const drop = e.target.closest('.drop');
      if (!drop || !e.dataTransfer.files.length) return;
      e.preventDefault();
      drop.classList.remove('is-over');
      const input = $('input[type="file"]', drop);
      input.files = e.dataTransfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    $('#view').addEventListener('change', async (e) => {
      const sw = e.target.closest('[data-alerts]');
      if (!sw) return;
      const { error } = await sb.from('creators').update({ email_notifications: sw.checked }).eq('id', user.id);
      if (error) {
        sw.checked = !sw.checked;
        return toast(friendly(error), true);
      }
      state.me.email_notifications = sw.checked;
      toast(sw.checked ? 'Email alerts are on.' : 'Email alerts are off.');
    });

    $('#view').addEventListener('submit', async (e) => {
      const form = e.target;
      if (form.matches('[data-upload]')) {
        e.preventDefault();
        return sendVideo(form);
      }
      if (form.matches('[data-accept]')) {
        e.preventDefault();
        const d = state.deals.find((x) => x.id === currentArg);
        const errBox = $('[data-error]', form);
        if (!form.elements.agree.checked) return showError(errBox, 'Please confirm you’ve read the brief and can deliver on time.');
        const btn = $('button[type="submit"]', form);
        busy(btn, true);
        const { error } = await sb.rpc('respond_to_deal', { p_deal: d.id, p_action: 'accept', p_link: null, p_note: null });
        busy(btn, false);
        if (error) return showError(errBox, friendly(error));
        toast('Offer accepted. Upload each video here when it’s ready.');
        await refresh().catch(() => {});
        return;
      }
      if (form.matches('[data-message]')) {
        e.preventDefault();
        const body = String(form.elements.body.value || '').trim();
        if (!body) return;
        const btn = $('button[type="submit"]', form);
        busy(btn, true);
        const { error } = await sb.from('deal_messages').insert({ deal_id: currentArg, author_id: user.id, body });
        busy(btn, false);
        if (error) return toast(friendly(error), true);
        toast('Message sent. We’ll reply by email and here.');
        await refresh().catch(() => {});
        return;
      }
      if (form.id !== 'profile-form') return;
      e.preventDefault();
      const errBox = $('[data-error]', form);
      showError(errBox, '');
      const d = Object.fromEntries(new FormData(form));
      let url = String(d.profile_url || '').trim();
      if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
      if (String(d.full_name || '').trim().length < 2) return showError(errBox, 'Please add your name.');
      if (url && !safeUrl(url)) return showError(errBox, 'That profile link doesn’t look right.');
      const patch = {
        full_name: String(d.full_name).trim(),
        platform: d.platform || '',
        profile_url: url,
        audience: d.audience || '',
        niche: d.niche || '',
        city: String(d.city || '').trim(),
        bio: String(d.bio || '').trim(),
        rates: String(d.rates || '').trim(),
        payout_method: d.payout_method || '',
        payout_details: String(d.payout_details || '').trim(),
      };
      const btn = $('button[type="submit"]', form);
      busy(btn, true);
      const { error } = await sb.from('creators').update(patch).eq('id', user.id);
      busy(btn, false);
      if (error) return showError(errBox, friendly(error));
      Object.assign(state.me, patch);
      $$('[data-me-name]').forEach((el) => (el.textContent = patch.full_name));
      $$('[data-me-initial]').forEach((el) => (el.textContent = initials(patch.full_name, state.me.email)));
      toast('Profile saved.');
    });
  }

  /* ---------- log out (any page) ---------- */
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-logout]')) return;
    const sb = await M.client();
    if (sb) await sb.auth.signOut();
    location.replace(LOGIN);
  });

  const run = { join: joinPage, login: loginPage, dashboard: dashboardPage }[page];
  if (run) run().catch((err) => console.error(err));
})();
