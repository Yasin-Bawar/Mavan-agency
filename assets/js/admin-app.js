/* Mavan — team admin: approve creators, send offers, post opportunities. Needs app-core.js.
   Only people listed in public.admins can read or change anything here; the database
   enforces that, this page only hides what they can't use. */
(() => {
  'use strict';
  const M = window.Mavan;
  if (!M) return;
  const { $, $$, esc, icon, safeUrl, money, fmtDate, ago, initials, friendly, busy, toast, showError, modal } = M;

  const DEAL_STATUS = {
    offered: ['Offered', 'accent'],
    accepted: ['Accepted', 'info'],
    submitted: ['Submitted', 'warn'],
    completed: ['Approved', 'ok'],
    paid: ['Paid', 'ok'],
    declined: ['Declined', ''],
    cancelled: ['Cancelled', 'bad'],
  };
  const CREATOR_STATUS = { pending: ['Pending', 'warn'], approved: ['Approved', 'ok'], paused: ['Paused', ''] };
  const pill = (map, s) => {
    const [t, tone] = map[s] || [s, ''];
    return `<span class="a-pill${tone ? ` a-pill--${tone}` : ''}">${esc(t)}</span>`;
  };
  const VIEWS = {
    creators: ['Creators', 'Approve new sign-ups and send offers.'],
    deals: ['Offers', 'Every offer and where it stands. Changing a status emails the creator when it matters.'],
    posts: ['Opportunities', 'Open briefs and updates every creator sees.'],
  };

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

    let { data: sess } = await sb.auth.getSession();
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
    const state = { creators: [], deals: [], posts: [], interests: [], q: '', filter: 'all' };

    async function load() {
      const [c, d, p, i] = await Promise.all([
        sb.from('creators').select('*').order('created_at', { ascending: false }),
        sb.from('deals').select('*').order('created_at', { ascending: false }),
        sb.from('posts').select('*').order('created_at', { ascending: false }),
        sb.from('interests').select('*'),
      ]);
      const err = c.error || d.error || p.error || i.error;
      if (err) throw err;
      state.creators = c.data;
      state.deals = d.data;
      state.posts = p.data;
      state.interests = i.data;
    }
    try {
      await load();
    } catch (err) {
      return gate('Couldn’t load', esc(friendly(err)));
    }

    boot.hidden = true;
    $('#app').hidden = false;
    $$('[data-me-name]').forEach((el) => (el.textContent = 'Mavan team'));
    $$('[data-me-email]').forEach((el) => (el.textContent = user.email));
    $$('[data-me-initial]').forEach((el) => (el.textContent = initials('', user.email)));

    const creatorById = (id) => state.creators.find((c) => c.id === id) || {};
    const who = (c) => `<div class="who"><span class="app-ava">${esc(initials(c.full_name, c.email))}</span><div><b>${esc(c.full_name || '(no name)')}</b><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></div></div>`;
    const empty = (ico, title, text) => `<div class="empty"><span class="empty-ico">${icon(ico)}</span><b>${title}</b><p>${text}</p></div>`;

    const views = {
      creators() {
        const q = state.q.toLowerCase();
        const list = state.creators.filter(
          (c) => (state.filter === 'all' || c.status === state.filter) && (!q || [c.full_name, c.email, c.niche, c.city, c.platform].join(' ').toLowerCase().includes(q))
        );
        const n = (s) => state.creators.filter((c) => c.status === s).length;
        return `
          <div class="a-stats">
            <div class="a-stat"><span class="a-stat-ico">${icon('i-users')}</span><span><b>${state.creators.length}</b><small>Creators</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-clock')}</span><span><b>${n('pending')}</b><small>Waiting for review</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-check')}</span><span><b>${n('approved')}</b><small>Approved</small></span></div>
            <div class="a-stat"><span class="a-stat-ico">${icon('i-briefcase')}</span><span><b>${state.deals.filter((d) => ['offered', 'accepted', 'submitted'].includes(d.status)).length}</b><small>Open offers</small></span></div>
          </div>
          <section class="card">
            <div class="admin-tools">
              <input type="search" placeholder="Search name, email, niche, city" value="${esc(state.q)}" data-q aria-label="Search creators">
              <select data-filter aria-label="Filter by status">
                ${['all', 'pending', 'approved', 'paused'].map((s) => `<option value="${s}"${s === state.filter ? ' selected' : ''}>${s === 'all' ? 'All statuses' : CREATOR_STATUS[s][0]}</option>`).join('')}
              </select>
            </div>
            ${list.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Platform</th><th>Audience</th><th>Niche · based in</th><th>Joined</th><th>Status</th><th></th></tr></thead><tbody>${list
              .map((c) => {
                const link = safeUrl(c.profile_url);
                return `<tr data-creator="${esc(c.id)}">
                  <td>${who(c)}</td>
                  <td>${esc(c.platform || '-')}${link ? `<small><a href="${esc(link)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-ink)">Profile ↗</a></small>` : ''}</td>
                  <td>${esc(c.audience || '-')}</td>
                  <td>${esc(c.niche || '-')}<small>${esc(c.city)}</small></td>
                  <td>${esc(fmtDate(c.created_at))}</td>
                  <td><select data-creator-status aria-label="Status">${Object.entries(CREATOR_STATUS).map(([v, [t]]) => `<option value="${v}"${v === c.status ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
                  <td><button type="button" class="a-btn a-btn--dark a-btn--sm" data-new-deal="${esc(c.id)}">Send offer</button></td>
                </tr>`;
              })
              .join('')}</tbody></table></div>` : empty('i-users', 'No creators here yet', 'New sign-ups appear here, and you get an email for each one.')}
          </section>`;
      },

      deals() {
        return `
          <div><button type="button" class="a-btn a-btn--accent" data-new-deal="">${icon('i-plus')}New offer</button></div>
          <section class="card">
            ${state.deals.length ? `<div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Offer</th><th>Due</th><th class="num">Fee</th><th>Status</th></tr></thead><tbody>${state.deals
              .map((d) => {
                const c = creatorById(d.creator_id);
                const link = safeUrl(d.submission_url);
                return `<tr data-deal="${esc(d.id)}">
                  <td>${who(c)}</td>
                  <td><b>${esc(d.brand_name)}</b> · ${esc(d.title)}<small>${esc(d.deliverables)}${d.creator_note ? ` · Note: “${esc(d.creator_note)}”` : ''}</small>${link ? `<small><a href="${esc(link)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-ink)">Submitted content ↗</a></small>` : ''}</td>
                  <td>${esc(fmtDate(d.due_date) || '-')}</td>
                  <td class="num">${esc(money(d.fee, d.currency))}</td>
                  <td><select data-deal-status aria-label="Status">${Object.entries(DEAL_STATUS).map(([v, [t]]) => `<option value="${v}"${v === d.status ? ' selected' : ''}>${t}</option>`).join('')}</select><small>${esc(ago(d.updated_at))}</small></td>
                </tr>`;
              })
              .join('')}</tbody></table></div>` : empty('i-briefcase', 'No offers yet', 'Send your first offer to an approved creator. They get an email straight away.')}
          </section>`;
      },

      posts() {
        return `
          <div><button type="button" class="a-btn a-btn--accent" data-new-post>${icon('i-plus')}New post</button></div>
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

    let current = 'creators';
    function render(view) {
      if (!views[view]) view = 'creators';
      current = view;
      const [title, sub] = VIEWS[view];
      $('#view-title').innerHTML = `${title}<small>${sub}</small>`;
      $('#view-title-m').innerHTML = `${title}<small>${sub}</small>`;
      $$('[data-view]').forEach((a) => (a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
      $('#view').innerHTML = views[view]();
      const pending = state.creators.filter((c) => c.status === 'pending').length;
      $$('[data-count="creators"]').forEach((el) => {
        el.textContent = pending;
        el.hidden = !pending;
      });
      document.title = `${title} | Mavan admin`;
    }
    const route = () => render(location.hash.replace('#', '') || 'creators');
    window.addEventListener('hashchange', route);
    route();
    const refresh = async () => {
      await load();
      render(current);
    };

    /* ---------- forms ---------- */
    async function newDeal(creatorId) {
      const approved = state.creators.filter((c) => c.status === 'approved' || c.id === creatorId);
      if (!approved.length) return toast('Approve a creator first.', true);
      const ok = await modal({
        title: 'New offer',
        sub: 'The creator gets an email and sees it in their dashboard.',
        submit: 'Send offer',
        body: `
          <div class="field"><label for="d-c">Creator</label><select id="d-c" name="creator_id" required>${approved
            .map((c) => `<option value="${esc(c.id)}"${c.id === creatorId ? ' selected' : ''}>${esc(c.full_name || c.email)} · ${esc(c.platform)} ${esc(c.audience)}</option>`)
            .join('')}</select></div>
          <div class="form-grid">
            <div class="field"><label for="d-b">Brand</label><input id="d-b" name="brand_name" maxlength="120" required placeholder="Brand name"></div>
            <div class="field"><label for="d-t">Offer title</label><input id="d-t" name="title" maxlength="160" required placeholder="e.g. 2 Reels for the spring menu"></div>
            <div class="field"><label for="d-f">Fee to the creator</label><input id="d-f" name="fee" type="number" min="0" step="1" required placeholder="250"></div>
            <div class="field"><label for="d-cur">Currency</label><select id="d-cur" name="currency"><option>USD</option><option>CAD</option></select></div>
            <div class="field"><label for="d-due">Due date <span class="opt">(optional)</span></label><input id="d-due" name="due_date" type="date"></div>
            <div class="field"><label for="d-del">What to make</label><input id="d-del" name="deliverables" maxlength="1000" placeholder="e.g. 2 Reels + 3 Stories"></div>
          </div>
          <div class="field"><label for="d-brief">Brief</label><textarea id="d-brief" name="brief" maxlength="4000" placeholder="What the brand wants, key messages, dos and don’ts, usage rights."></textarea></div>`,
        onSubmit: async (_f, d) => {
          if (!String(d.brand_name).trim() || !String(d.title).trim()) throw new Error('Add the brand and a title.');
          const fee = Number(d.fee);
          if (!(fee >= 0)) throw new Error('Add the fee (0 if it’s still to agree).');
          const { error } = await sb.from('deals').insert({
            creator_id: d.creator_id,
            brand_name: String(d.brand_name).trim(),
            title: String(d.title).trim(),
            fee,
            currency: d.currency === 'CAD' ? 'CAD' : 'USD',
            due_date: d.due_date || null,
            deliverables: String(d.deliverables || '').trim(),
            brief: String(d.brief || '').trim(),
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

    /* ---------- events ---------- */
    $('#view').addEventListener('click', async (e) => {
      const nd = e.target.closest('[data-new-deal]');
      if (nd) return newDeal(nd.dataset.newDeal);
      if (e.target.closest('[data-new-post]')) return newPost();

      const tp = e.target.closest('[data-toggle-post]');
      if (tp) {
        const p = state.posts.find((x) => x.id === tp.closest('[data-post]').dataset.post);
        busy(tp, true);
        const { error } = await sb.from('posts').update({ is_open: !p.is_open }).eq('id', p.id);
        busy(tp, false);
        if (error) return toast(friendly(error), true);
        return refresh();
      }
      const dp = e.target.closest('[data-delete-post]');
      if (dp) {
        const id = dp.closest('[data-post]').dataset.post;
        if (!window.confirm('Delete this post? Creators will no longer see it.')) return;
        const { error } = await sb.from('posts').delete().eq('id', id);
        if (error) return toast(friendly(error), true);
        toast('Deleted.');
        return refresh();
      }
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
        const { error } = await sb.from('deals').update({ status: ds.value }).eq('id', id);
        if (error) return toast(friendly(error), true);
        toast(['completed', 'paid', 'cancelled'].includes(ds.value) ? 'Updated. The creator has been emailed.' : 'Status updated.');
        return refresh();
      }
      const f = e.target.closest('[data-filter]');
      if (f) {
        state.filter = f.value;
        render(current);
      }
    });
    $('#view').addEventListener('input', (e) => {
      const q = e.target.closest('[data-q]');
      if (!q) return;
      state.q = q.value;
      const pos = q.selectionStart;
      render(current);
      const again = $('[data-q]');
      again.focus();
      again.setSelectionRange(pos, pos);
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
