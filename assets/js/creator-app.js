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

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showError(errBox, '');
      const d = Object.fromEntries(new FormData(form));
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
            data: { role: 'creator', full_name: v.full_name, platform: v.platform, profile_url: v.profile_url, audience: v.audience, niche: v.niche, city: v.city },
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
  const STATUS = {
    offered: ['New offer', 'accent'],
    accepted: ['In progress', 'info'],
    submitted: ['Submitted', 'warn'],
    completed: ['Approved', 'ok'],
    paid: ['Paid', 'ok'],
    declined: ['Declined', ''],
    cancelled: ['Cancelled', 'bad'],
  };
  const pill = (status) => {
    const [t, tone] = STATUS[status] || [status, ''];
    return `<span class="a-pill${tone ? ` a-pill--${tone}` : ''}">${esc(t)}</span>`;
  };
  const VIEWS = {
    overview: ['Overview', ''],
    offers: ['Offers', 'Brand offers sent to you. Accept the ones you like.'],
    work: ['My work', 'Deals you’ve accepted, from first post to payment.'],
    opportunities: ['Opportunities', 'Open briefs and news from Mavan.'],
    earnings: ['Earnings', 'What you’ve been paid and what’s on its way.'],
    profile: ['Profile', 'This is what we use to match you with brands.'],
    settings: ['Settings', 'Email alerts and your password.'],
  };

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

    const state = { me: null, deals: [], posts: [], interests: new Set(), loadedAt: 0 };

    async function load() {
      const [me, deals, posts, ints] = await Promise.all([
        sb.from('creators').select('*').eq('id', user.id).maybeSingle(),
        sb.from('deals').select('*').order('created_at', { ascending: false }),
        sb.from('posts').select('*').order('created_at', { ascending: false }),
        sb.from('interests').select('post_id'),
      ]);
      if (me.error) throw me.error;
      state.me = me.data;
      state.deals = deals.data || [];
      state.posts = posts.data || [];
      state.interests = new Set((ints.data || []).map((r) => r.post_id));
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

    const by = (...st) => state.deals.filter((d) => st.includes(d.status));
    const openOpps = () => state.posts.filter((p) => p.kind === 'opportunity' && p.is_open && !(p.closes_on && daysLeft(p.closes_on) < 0));
    const updates = () => state.posts.filter((p) => p.kind === 'update');

    function counts() {
      const set = (k, n) => $$(`[data-count="${k}"]`).forEach((el) => {
        el.textContent = n;
        el.hidden = !n;
      });
      set('offers', by('offered').length);
      set('work', by('accepted').length);
      set('opportunities', openOpps().filter((p) => !state.interests.has(p.id)).length);
    }

    /* ---------- pieces ---------- */
    const logo = (name) => `<span class="brand-logo" aria-hidden="true">${esc(initials(name))}</span>`;
    const dueChip = (d) => {
      if (!d.due_date) return '';
      const left = daysLeft(d.due_date);
      const txt = left < 0 ? `Was due ${fmtDate(d.due_date)}` : left === 0 ? 'Due today' : left <= 14 ? `Due in ${left} day${left === 1 ? '' : 's'}` : `Due ${fmtDate(d.due_date)}`;
      return `<span>${icon('i-calendar')}${esc(txt)}</span>`;
    };
    const track = (status) => {
      const steps = ['Accepted', 'Submitted', 'Approved', 'Paid'];
      const at = { accepted: 1, submitted: 2, completed: 3, paid: 4 }[status] || 0;
      return `<div class="track" aria-label="Progress: ${esc((STATUS[status] || [status])[0])}">${steps
        .map((s, k) => `<span class="${k < at - 1 || at === 4 ? 'is-done' : k === at - 1 ? 'is-now' : ''}">${s}</span>`)
        .join('')}</div>`;
    };

    function offerCard(d, { compact = false } = {}) {
      const isNew = d.status === 'offered';
      const brief = String(d.brief || '').trim();
      const link = safeUrl(d.submission_url);
      return `<article class="offer${isNew ? ' offer--new' : ''}" data-deal="${esc(d.id)}">
        <div class="offer-top">
          ${logo(d.brand_name)}
          <div class="offer-head"><small>${esc(d.brand_name)} · ${esc(ago(d.created_at))}</small><h3>${esc(d.title)}</h3></div>
          <div class="offer-fee"><b>${Number(d.fee) > 0 ? esc(money(d.fee, d.currency)) : 'Fee to agree'}</b><small>${pill(d.status)}</small></div>
        </div>
        ${d.deliverables || d.due_date ? `<div class="offer-meta">${d.deliverables ? `<span>${icon('i-video')}${esc(d.deliverables)}</span>` : ''}${dueChip(d)}</div>` : ''}
        ${!compact && brief ? `<p class="offer-brief${brief.length > 220 ? ' is-clamped' : ''}">${esc(brief)}</p>${brief.length > 220 ? '<button type="button" class="offer-more" data-more>Read the full brief</button>' : ''}` : ''}
        ${['accepted', 'submitted', 'completed', 'paid'].includes(d.status) && !compact ? track(d.status) : ''}
        ${link ? `<p class="offer-note">Your content: <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(link)}</a></p>` : ''}
        ${
          isNew
            ? `<div class="offer-actions"><button type="button" class="a-btn a-btn--accent" data-act="accept">${icon('i-check')}Accept offer</button><button type="button" class="a-btn a-btn--ghost" data-act="decline">Decline</button><span class="spacer"></span><span class="offer-note">${compact ? '' : 'Questions first? <a href="mailto:hello@mavan.app">Email us</a>'}</span></div>`
            : d.status === 'accepted'
              ? `<div class="offer-actions"><button type="button" class="a-btn a-btn--dark" data-act="submit">${icon('i-link')}Submit your content</button><span class="spacer"></span><span class="offer-note">Post it, then send us the link.</span></div>`
              : d.status === 'submitted'
                ? `<div class="offer-actions"><span class="offer-note">Thanks! We’re checking it with ${esc(d.brand_name)}. We’ll email you when it’s approved.</span><span class="spacer"></span><button type="button" class="a-btn a-btn--ghost a-btn--sm" data-act="submit">Change link</button></div>`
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
            <a class="a-stat" href="#work"><span class="a-stat-ico">${icon('i-briefcase')}</span><span><b>${by('accepted', 'submitted').length}</b><small>In progress</small></span></a>
            <a class="a-stat" href="#work"><span class="a-stat-ico">${icon('i-check')}</span><span><b>${by('completed', 'paid').length}</b><small>Completed</small></span></a>
            <a class="a-stat" href="#earnings"><span class="a-stat-ico">${icon('i-wallet')}</span><span><b>${esc(totals(by('completed')))}</b><small>On its way</small></span></a>
          </section>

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
        const active = by('accepted', 'submitted');
        const done = by('completed', 'paid');
        return `
          ${active.length ? `<div class="offers">${active.map((d) => offerCard(d)).join('')}</div>` : empty('i-briefcase', 'Nothing in progress', 'Offers you accept show up here, with a simple checklist all the way to payment.', '<a class="a-btn a-btn--dark a-btn--sm" href="#offers">See offers</a>')}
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
        const paid = by('paid');
        const coming = by('completed');
        const active = by('accepted', 'submitted');
        const rows = [...by('paid', 'completed', 'submitted', 'accepted')];
        return `
          <div class="money-row">
            <div class="money money--dark"><small>Paid to you</small><b>${esc(totals(paid))}</b></div>
            <div class="money"><small>Approved, payment on its way</small><b>${esc(totals(coming))}</b></div>
            <div class="money"><small>In progress</small><b>${esc(totals(active))}</b></div>
          </div>
          <section class="card"><div class="card-head"><h2>All deals</h2></div>
            ${rows.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Brand</th><th>Deal</th><th>Status</th><th>Updated</th><th class="num">Amount</th></tr></thead><tbody>${rows
              .map((d) => `<tr><td><b>${esc(d.brand_name)}</b></td><td>${esc(d.title)}</td><td>${pill(d.status)}</td><td>${esc(fmtDate(d.updated_at))}</td><td class="num">${esc(money(d.fee, d.currency))}</td></tr>`)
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
              <div class="field"><label for="p-platform">Main platform</label><select id="p-platform" name="platform"><option value="">Choose one</option>${opt(PLATFORMS, me.platform)}</select></div>
              <div class="field"><label for="p-link">Profile link</label><input id="p-link" name="profile_url" type="url" maxlength="300" value="${esc(me.profile_url)}" placeholder="https://"></div>
              <div class="field"><label for="p-aud">Audience size</label><select id="p-aud" name="audience"><option value="">Choose one</option>${opt(AUDIENCES, me.audience)}</select></div>
              <div class="field"><label for="p-niche">Niche</label><select id="p-niche" name="niche"><option value="">Choose one</option>${opt(NICHES, me.niche)}</select></div>
              <div class="field full"><label for="p-city">Where are you based?</label><input id="p-city" name="city" maxlength="80" value="${esc(me.city)}" placeholder="City, country"></div>
              <div class="field full"><label for="p-bio">About you <span class="opt">(optional)</span></label><textarea id="p-bio" name="bio" maxlength="600" placeholder="What you post about, who follows you, brands you’d love to work with.">${esc(me.bio)}</textarea></div>
            </div>
            <div class="a-msg a-msg--bad" data-error role="alert" hidden style="margin-top:16px"></div>
            <div class="form-actions"><button class="a-btn a-btn--accent" type="submit">Save profile</button></div>
          </form></section>`;
      },

      settings() {
        const me = state.me;
        return `<section class="card">
            <div class="setting"><div><b>Email alerts</b><small>New offers, approvals, payments and new opportunities.</small></div>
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
    function render(view) {
      if (!views[view]) view = 'overview';
      current = view;
      const [title, sub] = VIEWS[view];
      const heading = view === 'overview' ? `Overview<small>${esc(fmtDate(new Date().toISOString(), { weekday: 'long', month: 'long', day: 'numeric' }))}</small>` : `${title}${sub ? `<small>${sub}</small>` : ''}`;
      $('#view-title').innerHTML = heading;
      $('#view-title-m').innerHTML = heading;
      $$('[data-view]').forEach((a) => (a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
      $('#view').innerHTML = views[view]();
      counts();
      document.title = `${title} | Mavan creators`;
    }
    const route = () => render(location.hash.replace('#', '') || 'overview');
    window.addEventListener('hashchange', () => {
      route();
      window.scrollTo({ top: 0 });
    });
    route();

    async function refresh() {
      await load();
      render(current);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - state.loadedAt > 30000) refresh().catch(() => {});
    });

    /* ---------- actions ---------- */
    const findDeal = (el) => state.deals.find((d) => d.id === el.closest('[data-deal]')?.dataset.deal);

    $('#view').addEventListener('click', async (e) => {
      const more = e.target.closest('[data-more]');
      if (more) {
        more.previousElementSibling.classList.remove('is-clamped');
        more.remove();
        return;
      }

      const act = e.target.closest('[data-act]');
      if (act) {
        const d = findDeal(act);
        if (!d) return;
        const kind = act.dataset.act;
        const conf = {
          accept: {
            title: `Accept “${d.title}”?`,
            sub: `${esc(d.brand_name)} · ${Number(d.fee) > 0 ? esc(money(d.fee, d.currency)) : 'fee to agree'}${d.due_date ? ` · due ${esc(fmtDate(d.due_date))}` : ''}`,
            body: '<div class="field"><label for="m-note">Anything we should know? <span class="opt">(optional)</span></label><textarea id="m-note" name="note" maxlength="1000" placeholder="Questions, timing, ideas…"></textarea></div>',
            submit: 'Accept offer',
            done: 'Offer accepted. We’ll be in touch with next steps.',
          },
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
        render(current);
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
      if (e.target.id !== 'profile-form') return;
      e.preventDefault();
      const form = e.target;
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
