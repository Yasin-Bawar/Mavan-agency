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
  const cfg = { url: '', anonKey: '' };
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
        M.cfg.url = cfg.url;
        M.cfg.anonKey = cfg.anonKey;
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
    toastTimer = setTimeout(() => el.classList.remove('is-on'), Math.min(12000, Math.max(3200, String(msg).length * 55)));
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


  /* ---------- videos: shared by the creator, team and brand pages ---------- */
  const DEAL_STATUS = {
    offered: ['New offer', 'accent'],
    accepted: ['In progress', 'info'],
    submitted: ['In review', 'warn'],
    changes: ['Changes requested', 'bad'],
    completed: ['Approved', 'ok'],
    paid: ['Paid', 'ok'],
    declined: ['Declined', ''],
    cancelled: ['Cancelled', 'bad'],
  };
  const ITEM_STATUS = {
    todo: ['To do', ''],
    submitted: ['In review', 'warn'],
    changes: ['Changes requested', 'bad'],
    approved: ['Approved', 'ok'],
  };
  const pill = (map, s) => {
    const [t, tone] = map[s] || [s, ''];
    return `<span class="a-pill${tone ? ` a-pill--${tone}` : ''}">${esc(t)}</span>`;
  };
  const fileSize = (n) => {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1)} GB`;
    if (v >= 1e6) return `${Math.round(v / 1e6)} MB`;
    if (v >= 1e3) return `${Math.round(v / 1e3)} KB`;
    return v ? `${v} B` : '';
  };
  const lines = (t) => esc(t).replace(/\n/g, '<br>');
  // Links inside text (reference videos) become clickable
  const linkify = (t) =>
    lines(t).replace(/https?:\/\/[^\s<]+/g, (u) => {
      const clean = u.replace(/[).,]+$/, '');
      return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${u.slice(clean.length)}`;
    });

  const BRIEF_FIELDS = [
    ['hook', 'Hook (first 3 seconds)', 'i-sparkle'],
    ['talking_points', 'What to say', 'i-megaphone'],
    ['shots', 'Shots to film', 'i-video'],
    ['must_include', 'Must include', 'i-check'],
    ['avoid', 'Please avoid', 'i-x-circle'],
    ['caption', 'Caption, tags and links', 'i-file'],
    ['examples', 'Examples we like', 'i-link'],
    ['music', 'Music and sound', 'i-play'],
  ];
  /** The detailed brief for one video. */
  const briefHtml = (item) => {
    const rows = BRIEF_FIELDS.filter(([k]) => String(item[k] || '').trim());
    if (!rows.length) return '<p class="vbrief-empty">No extra notes for this video. Follow the main brief above.</p>';
    return `<dl class="vbrief-list">${rows
      .map(([k, label, ico]) => `<div><dt>${icon(ico)}${esc(label)}</dt><dd>${k === 'examples' ? linkify(item[k]) : lines(item[k])}</dd></div>`)
      .join('')}</dl>`;
  };
  const itemMeta = (item) =>
    [item.format, item.length, item.aspect, item.due_date ? `due ${fmtDate(item.due_date, { month: 'short', day: 'numeric' })}` : '']
      .filter(Boolean)
      .map((t) => `<span>${esc(t)}</span>`)
      .join('');

  /** One version of a video: player or link, note and review result. */
  const versionHtml = (s, { label = true } = {}) => {
    const link = safeUrl(s.link_url);
    const isImg = /^image\//.test(s.file_type || '');
    const media = s.file_path
      ? `<div class="vplayer" data-path="${esc(s.file_path)}" data-kind="${isImg ? 'img' : 'video'}"><span class="vplayer-wait"><span class="a-spin"></span>Loading video…</span></div>`
      : '';
    const review =
      s.status === 'approved'
        ? `<div class="vreview vreview--ok">${icon('i-check')}<div><b>Approved${s.reviewed_by === 'brand' ? ' by the brand' : s.reviewed_by === 'mavan' ? ' by Mavan' : ''}</b>${s.review_note ? `<p>${lines(s.review_note)}</p>` : ''}</div></div>`
        : s.status === 'changes'
          ? `<div class="vreview vreview--bad">${icon('i-x-circle')}<div><b>Changes requested${s.reviewed_by === 'brand' ? ' by the brand' : s.reviewed_by === 'mavan' ? ' by Mavan' : ''}</b><p>${lines(s.review_note)}</p></div></div>`
          : s.status === 'replaced'
            ? '<div class="vreview">A newer version replaced this one.</div>'
            : `<div class="vreview vreview--wait">${icon('i-clock')}<div><b>Waiting for review</b></div></div>`;
    return `<div class="version" data-sub="${esc(s.id)}">
      ${label ? `<div class="version-top"><b>Version ${esc(s.version)}</b><small>${esc(ago(s.created_at))}${s.file_size ? ` · ${esc(fileSize(s.file_size))}` : ''}</small></div>` : ''}
      ${media}
      ${link ? `<a class="version-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon('i-external')}Open the video link</a>` : ''}
      ${s.note ? `<p class="version-note">“${lines(s.note)}”</p>` : ''}
      ${review}
    </div>`;
  };

  // Private files: swap placeholders for short-lived signed links
  const signed = new Map();
  const hydrateMedia = async (sb, root = document) => {
    const boxes = $$('.vplayer[data-path]:not([data-ready])', root);
    await Promise.all(
      boxes.map(async (box) => {
        box.dataset.ready = '1';
        const path = box.dataset.path;
        let url = signed.get(path);
        if (!url) {
          const { data, error } = await sb.storage.from('submissions').createSignedUrl(path, 60 * 60 * 3);
          if (error || !data) {
            box.innerHTML = '<span class="vplayer-wait">This video couldn’t be loaded. Refresh the page to try again.</span>';
            return;
          }
          url = data.signedUrl;
          signed.set(path, url);
        }
        box.innerHTML =
          box.dataset.kind === 'img'
            ? `<img src="${esc(url)}" alt="Uploaded image">`
            : `<video src="${esc(url)}" controls playsinline preload="metadata"></video><a class="vplayer-dl" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('i-external')}Open full size</a>`;
      })
    );
  };

  /**
   * Upload a file to the private 'submissions' bucket with a progress callback.
   * Resolves with the storage path.
   */
  const uploadFile = async (sb, path, file, onProgress) => {
    const { data } = await sb.auth.getSession();
    const token = data.session && data.session.access_token;
    if (!token) throw new Error('Please log in again.');
    const url = `${M.cfg.url}/storage/v1/object/submissions/${path.split('/').map(encodeURIComponent).join('/')}`;
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('apikey', M.cfg.anonKey);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('Cache-Control', 'max-age=3600');
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) return resolve(path);
        let msg = '';
        try {
          msg = JSON.parse(xhr.responseText).message || '';
        } catch {
          msg = '';
        }
        if (xhr.status === 413 || /too large|exceeded the maximum/i.test(msg)) {
          return reject(new Error('This file is too big to upload here. Send a link instead (Google Drive, Dropbox or WeTransfer).'));
        }
        if (/mime type|not supported/i.test(msg)) return reject(new Error('Please upload a video file (MP4 or MOV) or an image.'));
        reject(new Error(msg || `Upload failed (${xhr.status}). Please try again.`));
      };
      xhr.onerror = () => reject(new Error('The upload stopped. Check your connection and try again.'));
      xhr.send(file);
    });
  };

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

  const M = { $, $$, base, esc, icon, safeUrl, money, totals, fmtDate, ago, daysLeft, initials, firstName, client, cfg, friendly, busy, toast, showError, modal,
    DEAL_STATUS, ITEM_STATUS, pill, fileSize, lines, linkify, BRIEF_FIELDS, briefHtml, itemMeta, versionHtml, hydrateMedia, uploadFile };
  window.Mavan = M;
})();
