/* Mavan — brand review page. Brand reviewers (emails the team adds to a brand) log in
   with a one-time email link, watch each creator video next to its brief, and approve
   it or ask for changes. Needs app-core.js. The database decides what a reviewer can
   see (public.brand_portal) and do (public.review_submission); fees and creator
   contact details never reach this page. */
(() => {
  'use strict';
  const M = window.Mavan;
  if (!M) return;
  const { $, $$, esc, icon, fmtDate, friendly, busy, toast, showError, modal, DEAL_STATUS, ITEM_STATUS, briefHtml, itemMeta, versionHtml, hydrateMedia } = M;

  const VIEWS = {
    review: ['To review', 'Watch each video, then approve it or tell the creator what to change.'],
    jobs: ['Your jobs', 'Every creator on your jobs and where each video stands.'],
    approved: ['Approved', 'Videos you or Mavan approved.'],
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
    if (!sb) return gate('Not set up yet', 'This page isn’t ready yet. Please try again later.');

    const { data: sess } = await sb.auth.getSession();
    if (!sess.session) {
      const g = gate('Review your creator videos', 'Enter the email Mavan added as a reviewer. We’ll email you a one-time sign-in link, no password needed.', `
        <form class="auth-form" id="brand-login" novalidate style="text-align:left">
          <div class="field"><label for="b-email">Work email</label><input id="b-email" type="email" autocomplete="email" required placeholder="you@brand.com"></div>
          <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
          <button class="a-btn a-btn--dark a-btn--block" type="submit">Email me a sign-in link</button>
        </form>`);
      $('#brand-login', g).addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = $('[data-error]', e.target);
        const email = $('#b-email').value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showError(errBox, 'Enter a valid email address.');
        const btn = $('button[type="submit"]', e.target);
        busy(btn, true);
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
        busy(btn, false);
        if (error) return showError(errBox, friendly(error));
        gate('Check your email', `We sent a sign-in link to <b>${esc(email)}</b>. Open it on this device to see your videos. It can take a minute to arrive, so check spam too.`,
          '<p><button class="auth-link" type="button" onclick="location.reload()">Use a different email</button></p>');
      });
      return;
    }

    const user = sess.session.user;
    const portal = async () => {
      const { data, error } = await sb.rpc('brand_portal');
      if (error) throw error;
      return data;
    };
    let P;
    try {
      P = await portal();
    } catch (err) {
      return gate('Couldn’t load', esc(friendly(err)));
    }
    if (!P.brands || !P.brands.length) {
      // Reviewers must open this page from an email link. Someone logged in another way
      // (e.g. a creator password) gets the option to send a link to this address.
      const g = gate('Sign in with your email link', `You’re logged in as <b>${esc(user.email)}</b>. To see your brand’s videos, open the one-time link we email you. If this isn’t the address Mavan invited, log out and use that one.`,
        `<button class="a-btn a-btn--dark" type="button" data-relink>Email me a sign-in link</button><div class="a-msg a-msg--bad" data-error role="alert" hidden style="margin-top:14px;text-align:left"></div><p><button class="auth-link" type="button" data-logout>Log out</button></p>`);
      $('[data-relink]', g).addEventListener('click', async (e) => {
        busy(e.currentTarget, true);
        await sb.auth.signOut();
        const { error } = await sb.auth.signInWithOtp({ email: user.email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: false } });
        if (error) {
          busy(e.currentTarget, false);
          return showError($('[data-error]', g), friendly(error));
        }
        gate('Check your email', `If <b>${esc(user.email)}</b> is on a brand’s reviewer list, a sign-in link is on its way. Open it on this device.`,
          '<p><button class="auth-link" type="button" onclick="location.reload()">Use a different email</button></p>');
      });
      return;
    }

    boot.hidden = true;
    $('#app').hidden = false;
    $$('[data-me-name]').forEach((el) => (el.textContent = P.brands.map((b) => b.name).join(', ')));
    $$('[data-me-email]').forEach((el) => (el.textContent = user.email));
    $$('[data-me-initial]').forEach((el) => (el.textContent = M.initials(P.brands[0].name)));

    const brandName = (id) => (P.brands.find((b) => b.id === id) || {}).name || '';
    const deal = (id) => P.deals.find((d) => d.id === id) || {};
    const item = (id) => P.items.find((i) => i.id === id) || {};
    const job = (id) => P.campaigns.find((c) => c.id === id);
    const subsOf = (itemId) => P.submissions.filter((s) => s.item_id === itemId);
    const pending = () => P.submissions.filter((s) => s.status === 'pending').sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const creator = (d) => d.creator || {};
    const who = (d) => {
      const c = creator(d);
      return `<div class="who"><span class="app-ava">${esc(M.initials(c.name))}</span><div><b>${esc(c.name || 'Creator')}</b><small>${esc([c.platform, c.audience, c.city].filter(Boolean).join(' · '))}</small></div></div>`;
    };
    const empty = (ico, title, text) => `<div class="empty"><span class="empty-ico">${icon(ico)}</span><b>${title}</b><p>${text}</p></div>`;

    function card(s) {
      const d = deal(s.deal_id);
      const i = item(s.item_id);
      const j = job(d.campaign_id);
      const older = subsOf(i.id).filter((x) => x.id !== s.id);
      return `<article class="card review">
        <div class="review-head">${who(d)}<div class="review-what"><b>${esc(i.title)}</b><small>${itemMeta(i)}</small></div></div>
        <div class="review-grid">
          <div>${versionHtml(s)}</div>
          <div class="review-side">
            <p class="offer-note">${esc(brandName(d.brand_id))}${j ? ` · ${esc(j.title)}` : ` · ${esc(d.title)}`}</p>
            <details class="vbrief-body" open><summary>Your brief for this video</summary>${briefHtml(i)}</details>
            ${older.length ? `<details class="vold"><summary>Earlier versions (${older.length})</summary>${older.map((x) => versionHtml(x)).join('')}</details>` : ''}
            ${s.status === 'pending' ? `<div class="review-actions">
              <button type="button" class="a-btn a-btn--accent" data-review="approve" data-sub="${esc(s.id)}">${icon('i-check')}Approve</button>
              <button type="button" class="a-btn a-btn--ghost" data-review="changes" data-sub="${esc(s.id)}">Ask for changes</button>
            </div>` : ''}
          </div>
        </div>
      </article>`;
    }

    const views = {
      review() {
        const list = pending();
        if (!list.length) return empty('i-check', 'You’re all caught up', 'No videos are waiting for you. We’ll email you when a creator sends one.');
        return `<div class="review-list">${list.map(card).join('')}</div>`;
      },
      jobs() {
        if (!P.deals.length) return empty('i-briefcase', 'No creators on your jobs yet', 'Once creators accept, you’ll see each one here with their videos.');
        const groups = new Map();
        P.deals.forEach((d) => {
          const k = d.campaign_id || `deal:${d.id}`;
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(d);
        });
        return [...groups.entries()]
          .map(([k, deals]) => {
            const j = job(k);
            const title = j ? j.title : deals[0].title;
            return `<section class="card"><div class="card-head"><h2>${esc(title)}</h2><small class="offer-note">${esc(brandName(deals[0].brand_id))}${j && j.post_by ? ` · posted by ${esc(fmtDate(j.post_by))}` : ''}</small></div>
              <div class="table-wrap"><table class="table table--cards"><thead><tr><th>Creator</th><th>Videos</th><th>Status</th></tr></thead><tbody>${deals
                .map((d) => {
                  const its = P.items.filter((i) => i.deal_id === d.id);
                  return `<tr><td>${who(d)}</td><td>${its.length ? its.map((i) => `<div class="job-video">${esc(i.title)} ${M.pill(ITEM_STATUS, i.status)}</div>`).join('') : '-'}</td><td>${M.pill(DEAL_STATUS, d.status)}</td></tr>`;
                })
                .join('')}</tbody></table></div></section>`;
          })
          .join('');
      },
      approved() {
        const list = P.submissions.filter((s) => s.status === 'approved');
        if (!list.length) return empty('i-play', 'Nothing approved yet', 'Approved videos stay here so you can watch them again.');
        return `<div class="review-list">${list.map(card).join('')}</div>`;
      },
    };

    let view = 'review';
    function render() {
      if (!views[view]) view = 'review';
      const [title, sub] = VIEWS[view];
      const head = `${esc(title)}<small>${esc(sub)}</small>`;
      $('#view-title').innerHTML = head;
      $('#view-title-m').innerHTML = head;
      $$('[data-view]').forEach((a) => (a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
      $$('[data-count="review"]').forEach((el) => {
        el.textContent = pending().length;
        el.hidden = !pending().length;
      });
      $('#view').innerHTML = views[view]();
      document.title = `${title} | Mavan brand review`;
      hydrateMedia(sb, $('#view')).catch(() => {});
    }
    const go = () => {
      view = location.hash.replace('#', '') || 'review';
      render();
    };
    window.addEventListener('hashchange', () => {
      go();
      window.scrollTo({ top: 0 });
    });
    go();

    $('#view').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-review]');
      if (!btn) return;
      const decision = btn.dataset.review;
      const s = P.submissions.find((x) => x.id === btn.dataset.sub);
      const ok = await modal({
        title: decision === 'approve' ? 'Approve this video?' : 'Ask for changes',
        sub: esc(item(s.item_id).title || ''),
        submit: decision === 'approve' ? 'Approve' : 'Send to the creator',
        body: `<div class="field"><label for="r-note">${decision === 'approve' ? 'Note for the creator <span class="opt">(optional)</span>' : 'What should they change?'}</label>
          <textarea id="r-note" name="note" maxlength="2000" rows="4" placeholder="${decision === 'approve' ? 'Love it, thank you!' : 'Be specific: what to change and where in the video.'}"></textarea></div>
          <p class="offer-note">${decision === 'approve' ? 'Once approved, the creator can post it. Mavan is told straight away.' : 'The creator and Mavan get your note by email.'}</p>`,
        onSubmit: async (_f, data) => {
          const note = String(data.note || '').trim();
          if (decision === 'changes' && !note) throw new Error('Tell the creator what to change.');
          const { error } = await sb.rpc('review_submission', { p_submission: s.id, p_decision: decision, p_note: note });
          if (error) throw error;
        },
      });
      if (!ok) return;
      toast(decision === 'approve' ? 'Approved. Thank you!' : 'Sent. The creator will make the changes.');
      try {
        P = await portal();
      } catch (err) {
        return toast(friendly(err), true);
      }
      const y = window.scrollY;
      render();
      window.scrollTo({ top: y });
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
