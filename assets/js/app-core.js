/* Mavan — shared helpers for the creator pages (sign up, log in, dashboard, admin).
   Connects to Supabase with the public settings from /api/config. What each person
   can read or change is enforced by the database rules in supabase/creators.sql. */
(() => {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const base = document.documentElement.dataset.base || '/';

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#${id}"/></svg>`;

  // Only allow real web links in href attributes
  const safeUrl = (u) => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

  const money = (n, cur = 'USD') => {
    const v = Number(n) || 0;
    const c = cur === 'CAD' ? 'CAD' : 'USD';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', maximumFractionDigits: v % 1 ? 2 : 0 }).format(v) + (c === 'CAD' ? ' CAD' : '');
  };
  // Totals per currency, e.g. "$450 + $120 CAD"
  const totals = (rows) => {
    const by = {};
    rows.forEach((r) => (by[r.currency || 'USD'] = (by[r.currency || 'USD'] || 0) + Number(r.fee || 0)));
    const parts = Object.entries(by).filter(([, v]) => v > 0).map(([c, v]) => money(v, c));
    return parts.length ? parts.join(' + ') : money(0);
  };
  const fmtDate = (d, opts = { month: 'short', day: 'numeric', year: 'numeric' }) => {
    if (!d) return '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', opts);
  };
  const ago = (ts) => {
    const s = (Date.now() - new Date(ts).getTime()) / 1000;
    if (!(s >= 0)) return '';
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
    return fmtDate(ts);
  };
  const daysLeft = (d) => {
    if (!d) return null;
    const end = new Date(`${d}T23:59:59`);
    return Math.ceil((end - Date.now()) / 86400000);
  };
  const initials = (name, email) => {
    const n = String(name || '').trim();
    if (n) return n.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
    return String(email || 'M')[0].toUpperCase();
  };
  const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';

  /* ---------- Supabase client ---------- */
  let clientPromise;
  const client = () => {
    if (!clientPromise) {
      clientPromise = (async () => {
        let cfg = null;
        try {
          const res = await fetch(`${base}api/config`, { headers: { Accept: 'application/json' } });
          if (res.ok) cfg = await res.json();
        } catch {
          cfg = null;
        }
        if (!cfg || !cfg.configured || !window.supabase || !window.supabase.createClient) return null;
        return window.supabase.createClient(cfg.url, cfg.anonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        });
      })();
    }
    return clientPromise;
  };

  /* ---------- friendly errors ---------- */
  const friendly = (err) => {
    const m = String((err && (err.message || err.error_description || err)) || '');
    if (/invalid login credentials/i.test(m)) return 'That email and password don’t match. Try again, or reset your password.';
    if (/email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for the link we sent.';
    if (/already registered|already been registered|user already exists/i.test(m)) return 'There’s already an account with this email. Log in instead.';
    if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries in a short time. Please wait a minute and try again.';
    if (/password should be|weak password|at least/i.test(m)) return 'Please choose a stronger password, at least 8 characters.';
    if (/same password|different from the old/i.test(m)) return 'Your new password must be different from the old one.';
    if (/failed to fetch|network|load failed/i.test(m)) return 'We can’t reach the server. Check your connection and try again.';
    if (/expired|invalid.*(link|token)|otp/i.test(m)) return 'That link has expired. Please request a new one.';
    if (m && m.length < 160 && !/[{}<>]/.test(m)) return m;
    return 'Something went wrong. Please try again.';
  };

  /* ---------- UI helpers ---------- */
  const busy = (btn, on) => {
    if (!btn) return;
    btn.classList.toggle('is-busy', on);
    btn.disabled = on;
  };

  let toastTimer;
  const toast = (msg, bad = false) => {
    const el = $('#toast');
    if (!el) return;
    el.innerHTML = `${icon(bad ? 'i-x-circle' : 'i-check')}<span>${esc(msg)}</span>`;
    el.classList.toggle('is-bad', bad);
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 3200);
  };

  const showError = (box, msg) => {
    if (!box) return;
    box.innerHTML = msg ? `${icon('i-x-circle')}<span>${esc(msg)}</span>` : '';
    box.hidden = !msg;
  };

  /**
   * A small form in a dialog. onSubmit(form, data) may throw to show an error.
   * Resolves true when submitted, false when closed.
   */
  const modal = ({ title, sub = '', body = '', submit = 'Save', tone = 'accent', onSubmit }) =>
    new Promise((resolve) => {
      const dlg = $('#modal');
      dlg.innerHTML = `<form class="modal-body" novalidate>
        <div class="modal-head">
          <div><h2 id="modal-title">${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
          <button type="button" class="modal-x" data-close aria-label="Close">${icon('i-x-circle')}</button>
        </div>
        ${body}
        <div class="a-msg a-msg--bad" data-error role="alert" hidden></div>
        <div class="modal-foot">
          <button type="button" class="a-btn a-btn--ghost" data-close>Cancel</button>
          <button type="submit" class="a-btn a-btn--${tone}">${esc(submit)}</button>
        </div>
      </form>`;
      const form = $('form', dlg);
      let done = false;
      const close = (ok) => {
        if (done) return;
        done = true;
        dlg.close();
        resolve(ok);
      };
      $$('[data-close]', dlg).forEach((b) => b.addEventListener('click', () => close(false)));
      dlg.addEventListener('cancel', () => close(false), { once: true });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('button[type="submit"]', form);
        showError($('[data-error]', form), '');
        busy(btn, true);
        try {
          await onSubmit(form, Object.fromEntries(new FormData(form)));
          close(true);
        } catch (err) {
          showError($('[data-error]', form), friendly(err));
        } finally {
          busy(btn, false);
        }
      });
      dlg.showModal();
      const first = $('input, textarea, select', form);
      if (first) first.focus();
    });

  // Show / hide password buttons
  document.addEventListener('click', (e) => {
    const eye = e.target.closest('[data-eye]');
    if (!eye) return;
    const input = eye.parentElement.querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });

  $$('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));

  window.Mavan = { $, $$, base, esc, icon, safeUrl, money, totals, fmtDate, ago, daysLeft, initials, firstName, client, friendly, busy, toast, showError, modal };
})();
