/* Mavan — live support chat bubble for the public pages (no dependencies).
   Loaded by main.js when the browser is idle. Talks to Supabase through three database
   functions (chat_start, chat_send, chat_poll) with the public anon key from /api/config.
   The chat's id and secret token are kept in this browser, so the chat follows the visitor
   across pages. Replies are written in the admin (partners/admin/#chat). */
(() => {
  'use strict';
  if (window.__mavanChat) return;
  window.__mavanChat = true;

  const root = document.documentElement;
  const fa = root.lang.startsWith('fa');
  const KEY = 'mavan-chat';
  const OPEN_MS = 3000;
  const IDLE_MS = 20000;
  const STOP_AFTER = 30 * 60 * 1000;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const T = fa
    ? {
        open: 'گپ با ماوان', close: 'بستن گپ', title: 'گپ با ماوان', status: 'معمولاً در چند دقیقه جواب می‌دیم',
        hello: 'سلام! هر سوالی دربارهٔ ویب‌سایت، برنامه یا همکاری با برندها و کریتورها دارین، بپرسین.',
        name: 'نام تان', email: 'ایمیل تان', emailHint: 'تا اگر از صفحه رفتین، جواب ره به ایمیل تان بفرستیم.',
        topic: 'دربارهٔ چی؟', topics: [['websites', 'ویب‌سایت و برنامه'], ['brand', 'برند هستم'], ['creator', 'کریتور هستم']],
        message: 'پیام تان', placeholder: 'پیام تان ره بنویسین…', start: 'شروع گپ', send: 'فرستادن',
        you: 'شما', team: 'ماوان', sending: 'در حال فرستادن…', failed: 'فرستاده نشد. دوباره کوشش کنین.',
        closed: 'این گپ بسته شده. اگر پیام بفرستین دوباره باز می‌شه.', newChat: 'گپ نو', unread: 'پیام نو',
        off: 'گپ همین حالا در دسترس نیس. به hello@mavan.app ایمیل بفرستین.',
        need: 'لطفاً نام، ایمیل و پیام تان ره بنویسین.',
      }
    : {
        open: 'Chat with Mavan', close: 'Close chat', title: 'Chat with Mavan', status: 'We usually reply in a few minutes',
        hello: 'Hi! Ask us anything about websites, apps, or brand & creator partnerships.',
        name: 'Your name', email: 'Your email', emailHint: 'So we can email the reply if you leave the page.',
        topic: 'What is it about?', topics: [['websites', 'Websites & software'], ['brand', "I'm a brand"], ['creator', "I'm a creator"]],
        message: 'Message', placeholder: 'Type your message…', start: 'Start chat', send: 'Send',
        you: 'You', team: 'Mavan', sending: 'Sending…', failed: 'Not sent. Please try again.',
        closed: 'This chat was closed. Send a message to open it again.', newChat: 'New chat', unread: 'New message',
        off: 'Chat isn’t available right now. Please email hello@mavan.app.',
        need: 'Please add your name, email and a message.',
      };

  // Guess the topic from the page
  const path = location.pathname;
  const guess = /\/partners\/brands/.test(path) ? 'brand' : /\/partners\/creators/.test(path) ? 'creator' : /\/partners\//.test(path) ? '' : /\/(websites|afg|industries)\//.test(path) ? 'websites' : '';

  /* ---------- storage ---------- */
  const load = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && v.id && v.token ? v : null;
    } catch {
      return null;
    }
  };
  const save = (v) => {
    try {
      if (v) localStorage.setItem(KEY, JSON.stringify(v));
      else localStorage.removeItem(KEY);
    } catch {
      /* storage blocked: the chat still works on this page */
    }
  };

  /* ---------- Supabase (database functions only) ---------- */
  let cfg = null;
  const config = async () => {
    if (cfg) return cfg;
    const res = await fetch('/api/config', { headers: { Accept: 'application/json' } });
    const json = res.ok ? await res.json() : {};
    if (!json.configured) throw new Error('off');
    cfg = json;
    return cfg;
  };
  const rpc = async (fn, args) => {
    const c = await config();
    const headers = { apikey: c.anonKey, 'Content-Type': 'application/json' };
    if (/^eyJ/.test(c.anonKey)) headers.Authorization = `Bearer ${c.anonKey}`;
    const res = await fetch(`${c.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((json && json.message) || 'failed');
      err.status = res.status;
      throw err;
    }
    return json;
  };

  /* ---------- markup ---------- */
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.filter(Boolean));
    return n;
  };
  const svg = (d, cls = 'mc-i') => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = d;
    return s;
  };
  const ICON_CHAT = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>';
  const ICON_X = '<path d="M18 6 6 18M6 6l12 12"/>';
  const ICON_SEND = '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>';

  const wrap = el('div', { class: 'mc', dir: fa ? 'rtl' : 'ltr', lang: fa ? 'fa-AF' : 'en' });
  const dot = el('span', { class: 'mc-dot', hidden: true });
  const bubble = el('button', { type: 'button', class: 'mc-bubble', 'aria-label': T.open, 'aria-expanded': 'false', 'aria-controls': 'mc-panel' }, svg(ICON_CHAT), svg(ICON_X, 'mc-i mc-i--x'), dot);
  const closeBtn = el('button', { type: 'button', class: 'mc-close', 'aria-label': T.close }, svg(ICON_X));
  const head = el('div', { class: 'mc-head' },
    el('span', { class: 'mc-logo', text: 'm' }),
    el('div', { class: 'mc-head-txt' }, el('b', { text: T.title }), el('small', {}, el('span', { class: 'mc-online' }), T.status)),
    closeBtn);
  const body = el('div', { class: 'mc-body' });
  const list = el('ol', { class: 'mc-list', 'aria-live': 'polite', 'aria-relevant': 'additions' });
  const note = el('p', { class: 'mc-note', hidden: true });
  body.append(list, note);
  const foot = el('div', { class: 'mc-foot' });
  const panel = el('div', { class: 'mc-panel', id: 'mc-panel', role: 'dialog', 'aria-label': T.title, hidden: true }, head, body, foot);
  wrap.append(panel, bubble);

  /* start form */
  const uid = (s) => `mc-${s}`;
  const field = (id, label, input, hint) => el('div', { class: 'mc-field' }, el('label', { for: uid(id), text: label }), input, hint ? el('small', { text: hint }) : null);
  const inName = el('input', { id: uid('name'), dir: 'auto', name: 'name', autocomplete: 'name', maxlength: '80', required: true });
  const inEmail = el('input', { id: uid('email'), name: 'email', type: 'email', autocomplete: 'email', maxlength: '200', required: true, dir: 'ltr' });
  const inMsg = el('textarea', { id: uid('msg'), dir: 'auto', name: 'message', rows: '3', maxlength: '2000', required: true, placeholder: T.placeholder });
  const honey = el('input', { name: 'website', tabindex: '-1', autocomplete: 'off', class: 'mc-hp', 'aria-hidden': 'true' });
  const topics = el('div', { class: 'mc-topics', role: 'radiogroup', 'aria-label': T.topic },
    ...T.topics.map(([v, label]) => el('label', { class: 'mc-topic' }, el('input', { type: 'radio', name: 'mc-topic', value: v, checked: v === guess }), el('span', { text: label }))));
  const startErr = el('p', { class: 'mc-err', role: 'alert', hidden: true });
  const startBtn = el('button', { type: 'submit', class: 'mc-btn', text: T.start });
  const form = el('form', { class: 'mc-start', novalidate: true },
    field('name', T.name, inName),
    field('email', T.email, inEmail, T.emailHint),
    el('fieldset', { class: 'mc-field' }, el('legend', { text: T.topic }), topics),
    field('msg', T.message, inMsg),
    honey, startErr, startBtn);

  /* composer */
  const box = el('textarea', { class: 'mc-box', dir: 'auto', rows: '1', maxlength: '2000', placeholder: T.placeholder, 'aria-label': T.message });
  const sendBtn = el('button', { type: 'submit', class: 'mc-send', 'aria-label': T.send }, svg(ICON_SEND));
  const composer = el('form', { class: 'mc-compose', novalidate: true }, box, sendBtn);
  const newBtn = el('button', { type: 'button', class: 'mc-new', text: T.newChat });

  /* ---------- state ---------- */
  let chat = load();
  let isOpen = false;
  let lastId = 0;
  let timer = 0;
  let active = Date.now();
  let busy = false;
  const seen = new Set();

  const time = (iso) => {
    const d = iso ? new Date(iso) : new Date();
    return d.toLocaleTimeString(fa ? 'fa-AF' : 'en-US', { hour: 'numeric', minute: '2-digit' });
  };
  const addMsg = (m, pending = false) => {
    if (m.id && seen.has(m.id)) return null;
    if (m.id) seen.add(m.id);
    const li = el('li', { class: `mc-msg ${m.from_team ? 'mc-msg--team' : 'mc-msg--me'}${pending ? ' is-pending' : ''}` },
      el('span', { class: 'mc-who', text: `${m.from_team ? T.team : T.you} · ${time(m.at)}` }),
      el('p', { text: m.body, dir: 'auto' }));
    list.append(li);
    body.scrollTop = body.scrollHeight;
    return li;
  };
  const greet = () => addMsg({ from_team: true, body: T.hello, at: null });

  const showForm = () => {
    list.replaceChildren();
    seen.clear();
    lastId = 0;
    greet();
    note.hidden = true;
    foot.replaceChildren(form);
  };
  const showThread = () => {
    foot.replaceChildren(composer, newBtn);
  };
  const setNote = (text) => {
    note.textContent = text || '';
    note.hidden = !text;
  };
  const setUnread = (on) => {
    dot.hidden = !on;
    bubble.setAttribute('aria-label', on ? `${T.open} (${T.unread})` : T.open);
    if (chat) {
      chat.unread = on;
      save(chat);
    }
  };

  /* ---------- polling ---------- */
  const schedule = () => {
    clearTimeout(timer);
    if (!chat) return;
    if (Date.now() - active > STOP_AFTER && !isOpen) return; // resumes when the panel opens
    timer = setTimeout(poll, isOpen && !document.hidden ? OPEN_MS : IDLE_MS);
  };
  const poll = async () => {
    if (!chat || busy) return schedule();
    try {
      const res = await rpc('chat_poll', { p_id: chat.id, p_token: chat.token, p_after: lastId });
      const before = chat.last || 0;
      let reply = false;
      for (const m of res.messages || []) {
        lastId = Math.max(lastId, m.id);
        if (addMsg(m) && m.from_team && m.id > before) reply = true;
      }
      if (reply) {
        active = Date.now();
        if (!isOpen) setUnread(true);
      }
      chat.last = lastId;
      save(chat);
      setNote(res.status === 'closed' ? T.closed : '');
    } catch (err) {
      if (/not found/i.test(err.message)) {
        chat = null;
        save(null);
        showForm();
        return;
      }
    }
    schedule();
  };

  /* ---------- open / close ---------- */
  let loaded = false;
  const open = () => {
    if (!loaded) {
      loaded = true;
      showForm();
    }
    isOpen = true;
    active = Date.now();
    panel.hidden = false;
    wrap.classList.add('is-open');
    bubble.setAttribute('aria-expanded', 'true');
    setUnread(false);
    requestAnimationFrame(() => (chat ? box : inName).focus({ preventScroll: true }));
    if (chat) poll();
  };
  const close = () => {
    isOpen = false;
    panel.hidden = true;
    wrap.classList.remove('is-open');
    bubble.setAttribute('aria-expanded', 'false');
    schedule();
  };
  bubble.addEventListener('click', () => (isOpen ? close() : open()));
  closeBtn.addEventListener('click', () => {
    close();
    bubble.focus();
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
      bubble.focus();
    }
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-open-chat], a[href$="#chat"]');
    if (t) {
      e.preventDefault();
      open();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && chat) {
      active = Date.now();
      poll();
    }
  });

  /* ---------- start a chat ---------- */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (honey.value) return; // bots fill every field
    const name = inName.value.trim();
    const email = inEmail.value.trim();
    const msg = inMsg.value.trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !msg) {
      startErr.textContent = T.need;
      startErr.hidden = false;
      return;
    }
    const topic = (form.querySelector('input[name="mc-topic"]:checked') || {}).value || 'other';
    startBtn.disabled = true;
    startBtn.textContent = T.sending;
    startErr.hidden = true;
    try {
      const res = await rpc('chat_start', { p_name: name, p_email: email, p_topic: topic, p_page: location.pathname, p_lang: fa ? 'fa' : 'en', p_body: msg });
      chat = { id: res.id, token: res.token, last: 0 };
      save(chat);
      form.reset();
      showThread();
      active = Date.now();
      await poll();
      box.focus();
    } catch (err) {
      startErr.textContent = err.message === 'off' ? T.off : err.status === 400 && err.message !== 'failed' ? err.message : T.failed;
      startErr.hidden = false;
    } finally {
      startBtn.disabled = false;
      startBtn.textContent = T.start;
    }
  });

  /* ---------- send ---------- */
  const send = async () => {
    const text = box.value.trim();
    if (!text || !chat || busy) return;
    busy = true;
    box.value = '';
    grow();
    const li = addMsg({ from_team: false, body: text, at: null }, true);
    try {
      const id = await rpc('chat_send', { p_id: chat.id, p_token: chat.token, p_body: text });
      seen.add(id);
      if (li) li.classList.remove('is-pending');
      active = Date.now();
    } catch (err) {
      if (li) li.remove();
      box.value = text;
      setNote(err.status === 400 && err.message !== 'failed' ? err.message : T.failed);
    } finally {
      busy = false;
      schedule();
    }
  };
  composer.addEventListener('submit', (e) => {
    e.preventDefault();
    send();
  });
  const grow = () => {
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 120)}px`;
  };
  box.addEventListener('input', grow);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  });
  newBtn.addEventListener('click', () => {
    chat = null;
    save(null);
    clearTimeout(timer);
    showForm();
    inName.focus();
  });

  /* ---------- keep clear of the sticky quote total ---------- */
  const total = document.querySelector('[data-q-total]');
  if (total) {
    let raf = 0;
    const lift = () => {
      raf = 0;
      const r = total.getBoundingClientRect();
      const over = r.top < innerHeight && r.bottom > innerHeight - 90;
      wrap.style.setProperty('--mc-lift', over ? `${Math.max(0, innerHeight - r.top + 8 - 20)}px` : '0px');
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(lift);
    };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    lift();
  }

  /* ---------- go ---------- */
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('is-ready', reduce.matches ? 'is-still' : 'is-moving'));
  if (chat) {
    // An earlier chat from this browser: load it now, so a reply can light the dot
    loaded = true;
    greet();
    showThread();
    if (chat.unread) setUnread(true);
    poll();
  }
  if (location.hash === '#chat' || window.__mavanChatOpen) open();
})();
