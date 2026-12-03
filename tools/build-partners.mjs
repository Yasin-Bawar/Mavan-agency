/* Mavan — builds the service gateway (/) and the Creator Partnerships pages.

     /                     choose a service: Websites & Software or Creator Partnerships
     /partners/            Creator Partnerships hub
     /partners/brands/     for companies and brands (enquiry form)
     /partners/creators/   for content creators (application form)

   The icon sprite and logo come from websites/index.html so every page stays in sync.
   Run:  node tools/build-partners.mjs        (then node tools/build-industries.mjs for the sitemap)

   Honesty rules: no invented creators, brands, follower counts or results. Interface
   mock-ups are marked "Example". The commission is described, never given as a number. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://mavan.app';
const HOME = fs.readFileSync(path.join(ROOT, 'websites/index.html'), 'utf8');

/* ---------- helpers ---------- */
const slice = (s, start, end) => {
  const i = s.indexOf(start);
  if (i < 0) throw new Error(`Not found in websites/index.html: ${start}`);
  return s.slice(i, s.indexOf(end, i) + end.length);
};
const attr = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#${id}"/></svg>`;
const arrowBtn = `<span class="btn-icon">${icon('i-arrow')}</span>`;
const img = (base, name, w, h, cls = '', eager = false) =>
  `<img${cls ? ` class="${cls}"` : ''} src="${base}assets/img/photos/${name}.jpg" alt="" width="${w}" height="${h}"${eager ? '' : ' loading="lazy"'} decoding="async">`;

// Icons the partnership pages need on top of the site's sprite
const EXTRA_ICONS = `
      <symbol id="i-play" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.6-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></symbol>
      <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></symbol>
      <symbol id="i-target" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></symbol>
      <symbol id="i-file" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></symbol>
      <symbol id="i-hand" viewBox="0 0 24 24"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8"/></symbol>
      <symbol id="i-wallet" viewBox="0 0 24 24"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></symbol>
      <symbol id="i-layers" viewBox="0 0 24 24"><path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/></symbol>
      <symbol id="i-youtube" viewBox="0 0 24 24"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/></symbol>
      <symbol id="i-tiktok" viewBox="0 0 24 24"><path d="M16 3a5 5 0 0 0 5 5M16 3v11.5a4.5 4.5 0 1 1-4.5-4.5"/></symbol>`;
const SPRITE = slice(HOME, '<svg width="0" height="0"', '</svg>').replace('</defs>', `${EXTRA_ICONS}\n    </defs>`);
const BRAND_SVG = slice(HOME, '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9.5" fill="#0d0d0d"/>', '</svg>');
const BRAND_SVG_LIGHT = slice(HOME, '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9.5" fill="#fff"/>', '</svg>');

const ORG = {
  '@type': 'Organization',
  '@id': `${SITE}/#organization`,
  name: 'Mavan',
  url: `${SITE}/`,
  logo: `${SITE}/assets/img/favicon.svg`,
  email: 'hello@mavan.app',
  telephone: '+93 79 881 9664',
};

/* ---------- page shell ---------- */
const head = ({ title, description, url, base, jsonld, before = '' }) => `<!doctype html>
<html lang="en" data-base="${base}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />${before}
  <title>${attr(title)}</title>
  <meta name="description" content="${attr(description)}" />
  <meta name="theme-color" content="#fff4ec" />
  <meta name="color-scheme" content="light" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="icon" href="${base}assets/img/favicon.svg" type="image/svg+xml" />
  <link rel="canonical" href="${url}" />

  <meta property="og:type" content="website" />
  <meta property="og:url" content="${url}" />
  <meta property="og:site_name" content="Mavan" />
  <meta property="og:title" content="${attr(title)}" />
  <meta property="og:description" content="${attr(description)}" />
  <meta property="og:image" content="${SITE}/assets/img/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${attr(title)}" />
  <meta name="twitter:description" content="${attr(description)}" />
  <meta name="twitter:image" content="${SITE}/assets/img/og-image.png" />

  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&amp;family=Inter+Tight:wght@400;500;600;700;800&amp;family=Instrument+Serif:ital@0;1&amp;display=swap" rel="stylesheet" />
  <!-- Only the three letters of «دری» for the language switch -->
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@500&amp;text=%D8%AF%D8%B1%DB%8C&amp;display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${base}assets/css/styles.css" />
  <link rel="stylesheet" href="${base}assets/css/partners.css" />

  <script>document.documentElement.classList.add('js');</script>
  <script src="${base}assets/js/main.js" defer></script>
  <script defer src="https://cdn.vercel-insights.com/v1/script.js"></script>
  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': jsonld })}</script>
</head>`;

// "Websites | Creators" switch, shown in every header so visitors can move between the two services
const services = (base, current) => `<nav class="service-switch" aria-label="Services">
          <a href="${base}websites/"${current === 'web' ? ' aria-current="page"' : ''}>${icon('i-globe')}<span>Websites</span></a>
          <a href="${base}partners/"${current === 'cp' ? ' aria-current="page"' : ''}>${icon('i-video')}<span>Creators</span></a>
        </nav>`;

const nav = ({ base, home, links, cta, ctaHref, current, lang = false }) => `
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="scroll-progress" aria-hidden="true"></div>

  <header class="nav" id="nav">
    <div class="nav-inner">
      <a href="${home}" class="brand" aria-label="Mavan home">
        <span class="brand-mark">
          ${BRAND_SVG}
        </span>
        <span class="brand-name">mavan</span>
      </a>

      <nav class="nav-links" aria-label="Primary">
        ${links.map(([href, label]) => `<a href="${href}">${label}</a>`).join('\n        ')}
      </nav>

      <div class="nav-right">
        ${current ? services(base, current) : ''}${lang ? `<div class="lang-switch" role="group" aria-label="Language" dir="ltr"><span aria-current="true" lang="en">EN</span><a href="${base}afg/" hreflang="fa-AF" lang="fa-AF" data-lang="fa" title="Mavan in Dari">دری</a></div>` : ''}
        <a href="${ctaHref}" class="btn btn-dark btn-sm nav-cta">${cta}${arrowBtn}</a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="mobile-menu" aria-label="Open menu"><span></span><span></span></button>
      </div>
    </div>
  </header>

  <div class="mobile-menu" id="mobile-menu" aria-hidden="true">
    <nav aria-label="Mobile">
      ${links.map(([href, label], k) => `<a class="mm-link" href="${href}" style="--i:${k}">${label}${icon('i-arrow-ur')}</a>`).join('\n      ')}
      ${current === 'cp' ? `<a class="mm-link" href="${base}websites/" style="--i:${links.length}">Websites &amp; Software${icon('i-arrow-ur')}</a>` : ''}
    </nav>
    <div class="mm-foot">
      <span class="nav-status"><span class="pulse-dot" aria-hidden="true"></span><span>Creator Partnerships is open</span></span>
      <a href="${ctaHref}" class="btn btn-accent btn-block mm-cta">${cta}${arrowBtn}</a>
    </div>
  </div>`;

const footer = (base) => `
  <footer class="footer">
    <div class="footer-card">
      <div class="footer-top">
        <div class="footer-brand">
          <a href="${base}" class="brand brand--light" aria-label="Mavan home">
            <span class="brand-mark">
              ${BRAND_SVG_LIGHT}
            </span>
            <span class="brand-name">mavan</span>
          </a>
          <p>Two ways to grow: websites and apps for local businesses, and creator partnerships that connect brands with content creators.</p>
          <div class="footer-contact"><a href="tel:+93798819664">${icon('i-call')}<span dir="ltr">+93 79 881 9664</span></a><a href="mailto:hello@mavan.app">${icon('i-mail')}<span dir="ltr">hello@mavan.app</span></a></div>
          <a href="${base}partners/#start" class="btn btn-light btn-sm">Get started${arrowBtn}</a>
        </div>

        <div class="footer-col">
          <h4>Creator Partnerships</h4>
          <a href="${base}partners/">Overview</a>
          <a href="${base}partners/#how">How it works</a>
          <a href="${base}partners/brands/">For brands</a>
          <a href="${base}partners/creators/">For creators</a>
          <a href="${base}partners/creators/#apply">Apply as a creator</a>
        </div>
        <div class="footer-col">
          <h4>Websites &amp; Software</h4>
          <a href="${base}websites/">Overview</a>
          <a href="${base}websites/#services">Services</a>
          <a href="${base}industries/">Industries</a>
          <a href="${base}websites/#pricing">Pricing</a>
          <a href="${base}websites/#contact">Start a project</a>
        </div>
        <div class="footer-col">
          <h4>Mavan</h4>
          <a href="${base}">Choose a service</a>
          <a href="mailto:hello@mavan.app">Email us</a>
          <a href="${base}afg/" hreflang="fa-AF" lang="fa-AF" dir="rtl" data-lang="fa">دری</a>
        </div>
      </div>

      <div class="footer-bottom">
        <span>© <span data-year>2026</span> Mavan. All rights reserved.</span>
        <div class="socials">
          <a href="#" aria-label="Instagram">${icon('i-instagram')}</a>
          <a href="#" aria-label="X (Twitter)">${icon('i-x')}</a>
          <a href="#" aria-label="LinkedIn">${icon('i-linkedin')}</a>
        </div>
        <a href="#top" class="to-top">Back to top${icon('i-arrow-up')}</a>
      </div>

      <div class="footer-word" aria-hidden="true">mavan<i></i></div>
    </div>
  </footer>`;

const page = ({ headHtml, navHtml, main, base, bodyClass }) => `${headHtml}
<body class="${bodyClass}">
  <!-- Icon sprite -->
  ${SPRITE}
${navHtml}

  <main id="main">
${main}
  </main>
${footer(base)}
</body>
</html>
`;

/* ---------- shared blocks ---------- */
const label = (n, text, dark = false) => `<span class="section-label${dark ? ' section-label--dark' : ''} reveal"><b>${n}</b>${text}</span>`;

const faq = (id, items) => `
          <div class="faq-list reveal">
${items
  .map(
    ([q, a], k) => `            <div class="faq-item">
              <h3><button class="faq-q" type="button" aria-expanded="false" aria-controls="${id}-a${k}" id="${id}-q${k}">${q}<span class="faq-icon" aria-hidden="true"></span></button></h3>
              <div class="faq-a" id="${id}-a${k}" role="region" aria-labelledby="${id}-q${k}"><div><p>${a}</p></div></div>
            </div>`
  )
  .join('\n')}
          </div>`;

const faqSection = ({ id, n, title, sub, items, askHref }) => `
    <section class="section faq" id="faq">
      <div class="container faq-wrap">
        <div class="faq-side">
          ${label(n, 'FAQ')}
          <h2 class="h2 reveal">${title}</h2>
          <p class="section-sub reveal">${sub}</p>
          <div class="faq-help reveal">
            <span class="faq-help-ico">${icon('i-chat')}</span>
            <div>
              <b>Still have questions?</b>
              <small>Email hello@mavan.app and a real person will reply.</small>
            </div>
            <a href="${askHref}" class="btn btn-dark btn-sm">Ask us${arrowBtn}</a>
          </div>
        </div>
${faq(id, items)}
      </div>
    </section>`;

// Short content clips (photos already on the site) used as "creator content" in the visuals
const CLIPS = [
  ['ff-burger', 'Food', 'i-utensils'],
  ['gym-hiit', 'Fitness', 'i-dumbbell'],
  ['salon-facial-hero', 'Beauty', 'i-sparkle'],
  ['florist-bouquet', 'Lifestyle', 'i-flower'],
  ['pizza-rucola', 'Food', 'i-utensils'],
  ['salon-nails', 'Beauty', 'i-sparkle'],
  ['gym-yoga', 'Wellness', 'i-heart'],
  ['barber-fade', 'Grooming', 'i-scissors'],
  ['tiramisu', 'Food', 'i-coffee'],
  ['florist-shop', 'Local', 'i-store'],
];
const clip = (base, [photo, tag, ico], k) => `<span class="clip" style="--k:${k}">
                ${img(base, photo, 300, 420)}
                <span class="clip-tag">${icon(ico)}${tag}</span>
                <span class="clip-play">${icon('i-play')}</span>
                <span class="clip-bar"><i></i></span>
              </span>`;

// Abstract avatar: a coloured circle with an initial, never a real person's photo
const AVATAR_HUES = [['#ff5a1f', '#ffb48a'], ['#7c5cff', '#c4b5fd'], ['#0ea5a4', '#99f6e4'], ['#e11d74', '#fbcfe8'], ['#2563eb', '#bfdbfe']];
const avatar = (letter, k, size = 36) =>
  `<span class="ava" style="--a:${AVATAR_HUES[k % 5][0]};--b:${AVATAR_HUES[k % 5][1]};--s:${size}px" aria-hidden="true">${letter}</span>`;

/* =====================================================================
   1. Gateway  (/)
   ===================================================================== */
const gateway = () => {
  const base = '';
  const url = `${SITE}/`;
  // Old links such as mavan.app/#pricing (from emails and bookmarks) belong to the websites page
  const forward = `
  <!-- Old links like mavan.app/#pricing now live on the websites page -->
  <script>(function () { var h = location.hash; if (/^#(work|services|industries|process|pricing|faq|contact|about|why)$/.test(h)) location.replace('websites/' + h); })();</script>`;

  const headHtml = head({
    title: 'Mavan: Websites & Software, and Creator Partnerships',
    description:
      'Choose how Mavan helps you grow: websites, booking and apps for local businesses, or creator partnerships that connect brands with content creators.',
    url,
    base,
    before: forward,
    jsonld: [ORG, { '@type': 'WebSite', '@id': `${SITE}/#website`, url, name: 'Mavan', publisher: { '@id': `${SITE}/#organization` } }],
  });

  const navHtml = nav({
    base,
    home: './',
    links: [
      ['websites/', 'Websites &amp; Software'],
      ['partners/', 'Creator Partnerships'],
      ['industries/', 'Industries'],
    ],
    cta: 'Get in touch',
    ctaHref: '#talk',
    lang: true,
  });

  const main = `
    <section class="gw" id="top">
      <div class="gw-glow" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="container">
        <div class="gw-head">
          <span class="p-eyebrow reveal"><span class="pulse-dot" aria-hidden="true"></span>Two services · one team</span>
          <h1 class="gw-title reveal">How can we help you <em>grow?</em></h1>
          <p class="gw-sub reveal">Pick the one that fits. Build the website and software your business runs on, or partner with creators who bring your brand to their audience.</p>
        </div>

        <div class="doors" data-stagger>
          <a class="door door--web reveal" href="websites/">
            <span class="door-stage" aria-hidden="true">
              <span class="dw-laptop">
                <span class="dw-screen">
                  <span class="dw-bar"><i></i><i></i><i></i><span class="dw-url">${icon('i-lock')}bellanapoli.com</span></span>
                  <span class="dw-site">
                    <span class="dw-nav"><b>${icon('i-utensils')}Bella Napoli</b><span>Menu</span><span>About</span><span class="dw-pill">Reserve</span></span>
                    ${img(base, 'napoli-pizza', 600, 600, 'dw-photo', true)}
                    <span class="dw-copy"><small>Concept</small><b>Wood-fired pizza,<br>booked in seconds.</b></span>
                  </span>
                </span>
                <span class="dw-base"></span>
              </span>
              <span class="dw-phone">
                <span class="dw-notch"></span>
                <span class="dw-leaf">${icon('i-utensils')}</span>
                <b>Book a table</b>
                <span class="dw-row">${icon('i-calendar')}Fri, 7:00 PM<i>${icon('i-chev-d')}</i></span>
                <span class="dw-row">${icon('i-users')}2 guests<i>${icon('i-chev-d')}</i></span>
                <span class="dw-btn">Reserve</span>
              </span>
              <span class="door-chip door-chip--a">${icon('i-check')}Booking confirmed</span>
            </span>
            <div class="door-body">
              <span class="door-meta"><span class="door-num">01</span>For local businesses</span>
              <h2 class="door-title">Websites &amp; Software</h2>
              <p class="door-text">Websites, online booking, ordering systems and apps for restaurants, salons, clinics and local businesses.</p>
              <ul class="door-list">
                <li>${icon('i-check')}Custom websites that bring in customers</li>
                <li>${icon('i-check')}Online booking and ordering</li>
                <li>${icon('i-check')}Apps and custom software</li>
              </ul>
            </div>
            <span class="door-foot">
              <span class="door-note"><b>From $250</b>Fixed price, no surprises</span>
              <span class="door-cta">Explore websites<span class="door-cta-ico">${icon('i-arrow')}</span></span>
            </span>
          </a>

          <a class="door door--cp reveal" href="partners/">
            <span class="door-stage" aria-hidden="true">
              <span class="dc-orbit"></span>
              <span class="dc-fan">
                ${[CLIPS[0], CLIPS[2], CLIPS[3]].map((c, k) => clip(base, c, k)).join('\n                ')}
              </span>
              <span class="door-chip door-chip--b">${icon('i-megaphone')}Brand brief</span>
              <span class="door-chip door-chip--c"><span class="dc-pair"><span class="dc-sq">${icon('i-store')}</span>${avatar('C', 0, 22)}</span>Matched</span>
            </span>
            <div class="door-body">
              <span class="door-meta"><span class="door-num">02</span>For brands &amp; creators<span class="door-new">New</span></span>
              <h2 class="door-title">Creator Partnerships</h2>
              <p class="door-text">We connect brands with content creators, and creators with paid brand deals. We handle the match and the details.</p>
              <ul class="door-list">
                <li>${icon('i-check')}Brands: creators who fit your audience</li>
                <li>${icon('i-check')}Creators: paid deals from brands you like</li>
                <li>${icon('i-check')}We handle the brief and the follow-up</li>
              </ul>
            </div>
            <span class="door-foot">
              <span class="door-note"><b>No sign-up fees</b>We earn only when a deal goes ahead</span>
              <span class="door-cta">Explore partnerships<span class="door-cta-ico">${icon('i-arrow')}</span></span>
            </span>
          </a>
        </div>
      </div>
    </section>

    <section class="gw-talk" id="talk">
      <div class="container">
        <div class="gw-talk-card reveal">
          <div>
            <h2>Not sure which one you need?</h2>
            <p>Tell us what you're working on and we'll point you the right way. A real person replies.</p>
          </div>
          <div class="gw-talk-actions">
            <a class="btn btn-accent" href="mailto:hello@mavan.app">hello@mavan.app${arrowBtn}</a>
            <a class="btn btn-ghost btn-ghost--solid" href="tel:+93798819664">${icon('i-call')}<span dir="ltr">+93 79 881 9664</span></a>
          </div>
        </div>
      </div>
    </section>`;

  return page({ headHtml, navHtml, main, base, bodyClass: 'pt pt--gate' });
};

/* =====================================================================
   2. Creator Partnerships hub  (/partners/)
   ===================================================================== */
const STEPS = {
  brands: [
    ['i-file', 'Tell us what you need', 'Your product, who you want to reach, your budget and your timeline. A short form or a quick call is enough.'],
    ['i-search', 'Pick from creators who fit', 'We shortlist creators whose audience matches yours. You see who they are and approve every one.'],
    ['i-video', 'Content goes live', 'We handle the brief, the agreement and the follow-up until the content is posted, on time.'],
  ],
  creators: [
    ['i-user', 'Apply once', 'A two-minute form: your platform, your niche and a link to your profile. Free, with no sign-up fee.'],
    ['i-hand', 'Get offers that fit', 'We bring you paid deals from brands that suit your audience. You say yes only to the ones you like.'],
    ['i-wallet', 'Create and get paid', 'Clear brief, agreed terms, agreed price. You make the content; we keep everything moving.'],
  ],
};
const steps = (list) =>
  `<ol class="p-steps">${list
    .map(
      ([ico, t, d], k) => `
                <li class="p-step">
                  <span class="p-step-n">0${k + 1}</span>
                  <span class="p-step-ico">${icon(ico)}</span>
                  <h3>${t}</h3>
                  <p>${d}</p>
                </li>`
    )
    .join('')}
              </ol>`;

const NICHES = [
  ['i-utensils', 'Food &amp; drink'],
  ['i-sparkle', 'Beauty &amp; skincare'],
  ['i-dumbbell', 'Fitness &amp; health'],
  ['i-bag', 'Fashion'],
  ['i-home', 'Home &amp; living'],
  ['i-map', 'Travel'],
  ['i-code', 'Tech &amp; gaming'],
  ['i-heart', 'Family &amp; parenting'],
  ['i-store', 'Local businesses'],
  ['i-camera', 'Lifestyle'],
];
const nicheRow = () =>
  `<div class="p-marquee" aria-hidden="true"><div class="p-marquee-track">${[...NICHES, ...NICHES]
    .map(([ico, t]) => `<span>${icon(ico)}${t}</span>`)
    .join('')}</div></div>
        <p class="sr-only">Niches we work with: ${NICHES.map(([, t]) => t).join(', ')}.</p>`;

// Photo-led choice cards: "I'm a Company or Brand" / "I'm a Content Creator"
const choiceCards = (base, prefix) => `
        <div class="choices" data-stagger>
          <a class="choice choice--brand reveal" href="${prefix}brands/" data-spot>
            <span class="choice-stage" aria-hidden="true">
              <span class="still">
                <span class="still-light"></span>
                <span class="still-plinth"></span>
                <span class="still-pump"><i></i></span>
                <span class="still-tube"><i></i></span>
                <span class="still-jar"></span>
              </span>
              <span class="brief-card">
                <span class="brief-top"><span class="brief-ico">${icon('i-megaphone')}</span><b>Campaign brief</b><em>Example</em></span>
                <span class="brief-line"><small>Goal</small>Launch a new product</span>
                <span class="brief-line"><small>Creators</small><span class="ava-stack">${avatar('A', 1, 22)}${avatar('M', 2, 22)}${avatar('S', 3, 22)}</span>3 matched</span>
              </span>
            </span>
            <div class="choice-foot">
              <div>
                <h3 class="choice-title">I'm a Company or Brand</h3>
                <p class="choice-text">Find creators who already talk to your customers.</p>
              </div>
              <span class="choice-go">${icon('i-arrow')}</span>
            </div>
          </a>

          <a class="choice choice--creator reveal" href="${prefix}creators/" data-spot>
            <span class="choice-stage" aria-hidden="true">
              <span class="room">
                <span class="room-window"></span>
                <span class="room-plant"><i></i><i></i><i></i></span>
                <span class="room-lamp"></span>
                <span class="room-desk"></span>
                <span class="room-mug"></span>
              </span>
              <span class="tripod">
                <span class="tp-phone">
                  ${img(base, 'gym-hiit', 480, 480, 'tp-photo')}
                  <span class="tp-rec"><i></i>REC 00:42</span>
                </span>
                <span class="tp-head"></span>
                <span class="tp-legs"><i></i><i></i><i></i></span>
              </span>
              <span class="offer-chip">${icon('i-wallet')}<span><b>New paid offer</b><small>Example</small></span></span>
            </span>
            <div class="choice-foot">
              <div>
                <h3 class="choice-title">I'm a Content Creator</h3>
                <p class="choice-text">Get paid brand deals that fit your audience.</p>
              </div>
              <span class="choice-go">${icon('i-arrow')}</span>
            </div>
          </a>
        </div>`;

const hub = () => {
  const base = '../';
  const url = `${SITE}/partners/`;
  const headHtml = head({
    title: 'Creator Partnerships: we connect brands with creators | Mavan',
    description:
      'Mavan connects brands with content creators, and creators with paid brand deals. We find the right match, handle the brief and the agreement, and keep everything moving.',
    url,
    base,
    jsonld: [
      ORG,
      {
        '@type': 'Service',
        '@id': `${url}#service`,
        name: 'Creator Partnerships',
        serviceType: 'Influencer and creator marketing',
        provider: { '@id': `${SITE}/#organization` },
        url,
        description: 'We connect brands with content creators, and creators with brands, and manage the partnership in between.',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Mavan', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Creator Partnerships', item: url },
        ],
      },
    ],
  });
  const navHtml = nav({
    base,
    home: base,
    links: [
      ['#how', 'How it works'],
      ['brands/', 'For brands'],
      ['creators/', 'For creators'],
      ['#faq', 'FAQ'],
    ],
    cta: 'Get started',
    ctaHref: '#start',
    current: 'cp',
  });

  const main = `
    <section class="p-hero" id="top">
      <div class="p-hero-glow" aria-hidden="true"><i></i><i></i></div>
      <div class="container p-hero-grid">
        <div class="p-hero-copy">
          <span class="p-eyebrow reveal"><span class="pulse-dot" aria-hidden="true"></span>Creator Partnerships by Mavan</span>
          <h1 class="p-title reveal">We connect brands <em>with creators.</em></h1>
          <p class="p-lead reveal">Brands get content and reach from creators their customers already follow. Creators get paid work with brands that fit. We find the match, handle the details and keep it moving.</p>
          <div class="p-actions reveal">
            <a href="brands/" class="btn btn-dark">I'm a brand${arrowBtn}</a>
            <a href="creators/" class="btn btn-ghost btn-ghost--solid">I'm a creator${icon('i-arrow')}</a>
          </div>
          <ul class="p-points reveal">
            <li>${icon('i-check')}Free for creators to apply</li>
            <li>${icon('i-check')}No retainers for brands</li>
            <li>${icon('i-check')}One team in the middle</li>
          </ul>
        </div>

        <div class="wall reveal" aria-hidden="true">
${[CLIPS.slice(0, 4), CLIPS.slice(4, 7), CLIPS.slice(7)]
  .map(
    (col, c) => `          <div class="wall-col${c === 1 ? ' wall-col--down' : ''}">
            <div class="wall-track">${[...col, ...col].map((x, k) => clip(base, x, k + c)).join('')}</div>
          </div>`
  )
  .join('\n')}
          <div class="match-card">
            <span class="mc-side"><span class="mc-sq">${icon('i-store')}</span><span><b>Brand</b><small>Has a product</small></span></span>
            <span class="mc-link"><span class="mc-dot"></span><span class="mc-mark">${BRAND_SVG}</span></span>
            <span class="mc-side mc-side--r"><span><b>Creator</b><small>Has an audience</small></span>${avatar('C', 0, 38)}</span>
            <span class="mc-foot">${icon('i-check')}Matched, briefed and agreed · Example</span>
          </div>
        </div>
      </div>
    </section>

    <section class="section p-start" id="start">
      <div class="container">
        <div class="section-head section-head--center">
          ${label('01', 'Get started')}
          <h2 class="h2 reveal">Which side <em>are you on?</em></h2>
          <p class="section-sub reveal">Each side has its own page with everything you need, and a simple way to get in touch.</p>
        </div>
${choiceCards(base, '')}
      </div>
    </section>

    <section class="section p-how" id="how">
      <div class="container">
        <div class="section-head section-head--center">
          ${label('02', 'How it works')}
          <h2 class="h2 reveal">Three steps, <em>either way.</em></h2>
        </div>
        <div class="p-switch reveal" data-switch>
          <div class="p-switch-tabs" role="tablist" aria-label="Show steps for">
            <button type="button" role="tab" id="tab-brands" aria-controls="panel-brands" aria-selected="true">${icon('i-store')}For brands</button>
            <button type="button" role="tab" id="tab-creators" aria-controls="panel-creators" aria-selected="false" tabindex="-1">${icon('i-video')}For creators</button>
            <span class="p-switch-pill" aria-hidden="true"></span>
          </div>
          <div role="tabpanel" id="panel-brands" aria-labelledby="tab-brands" tabindex="0">
              ${steps(STEPS.brands)}
            <a class="link-arrow" href="brands/">More for brands${icon('i-arrow')}</a>
          </div>
          <div role="tabpanel" id="panel-creators" aria-labelledby="tab-creators" tabindex="0" hidden>
              ${steps(STEPS.creators)}
            <a class="link-arrow" href="creators/">More for creators${icon('i-arrow')}</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section p-dark">
      <div class="p-dark-glow" aria-hidden="true"></div>
      <div class="container">
        <div class="section-head">
          <div>
            ${label('03', 'What we handle', true)}
            <h2 class="h2 reveal">We do the middle. <em>You do what you're good at.</em></h2>
          </div>
          <p class="section-sub reveal">Brands shouldn't have to chase creators, and creators shouldn't have to chase payments. That's our job.</p>
        </div>
        <div class="p-grid" data-stagger>
${[
  ['i-target', 'The right match', 'Creators whose audience is the customer you want, not just the biggest numbers.'],
  ['i-file', 'A clear brief', 'What to make, key messages, dos and don’ts, and deadlines, all written down.'],
  ['i-shield', 'A written agreement', 'Deliverables, dates, usage and price agreed by both sides before work starts.'],
  ['i-clock', 'Deadlines kept', 'We follow up, so content arrives on time and goes live when it should.'],
  ['i-card', 'Payment sorted', 'Terms are agreed upfront, so everyone knows when and how payment happens.'],
  ['i-chat', 'One point of contact', 'One person who knows your deal, answers quickly and solves problems.'],
]
  .map(
    ([ico, t, d]) => `          <div class="p-feature reveal">
            <span class="p-feature-ico">${icon(ico)}</span>
            <h3>${t}</h3>
            <p>${d}</p>
          </div>`
  )
  .join('\n')}
        </div>
      </div>
    </section>

    <section class="section p-deal-wrap">
      <div class="container">
        <div class="p-deal reveal">
          <div class="p-deal-copy">
            ${label('04', 'The deal')}
            <h2 class="h2">Simple terms. <em>No surprises.</em></h2>
            <p class="section-sub">No sign-up fees for creators. No retainers for brands. We earn a commission only when a deal goes ahead, and we explain it before anything is agreed.</p>
          </div>
          <div class="flow" aria-label="How a deal flows: the brand agrees a budget, Mavan matches and manages, the creator is paid for the work.">
            <div class="flow-node"><span class="flow-ico">${icon('i-store')}</span><b>Brand</b><small>Agrees the budget</small></div>
            <div class="flow-pipe" aria-hidden="true"><i></i></div>
            <div class="flow-node flow-node--mavan"><span class="flow-ico">${BRAND_SVG_LIGHT}</span><b>Mavan</b><small>Matches &amp; manages</small></div>
            <div class="flow-pipe" aria-hidden="true"><i></i></div>
            <div class="flow-node"><span class="flow-ico">${icon('i-video')}</span><b>Creator</b><small>Gets paid for the work</small></div>
          </div>
        </div>
      </div>
      ${nicheRow()}
    </section>
${faqSection({
  id: 'pfaq',
  n: '05',
  title: 'Good questions. <em>Straight answers.</em>',
  sub: 'The things brands and creators usually ask first.',
  askHref: 'mailto:hello@mavan.app',
  items: [
    ['Is Creator Partnerships new?', 'Yes. It’s a new service from Mavan, the team behind our websites and apps. We’d rather say that upfront than pretend to have a long client list.'],
    ['How does Mavan make money?', 'We earn a commission on each deal we arrange, only when the deal goes ahead. There are no sign-up fees, memberships or retainers, and we explain the terms before anything is agreed.'],
    ['Is it free for creators?', 'Yes. Applying is free and you never pay to be matched with a brand.'],
    ['Do creators need a big following?', 'No. Many brands want smaller creators with engaged, local audiences. Good content and real engagement matter more than follower counts.'],
    ['Which platforms do you work with?', 'Instagram, TikTok, YouTube and Facebook, plus others when a deal calls for it.'],
    ['Do brands choose the creators?', 'Always. We shortlist creators who fit and you approve each one before anything is agreed.'],
  ],
})}

    <section class="big-cta p-cta">
      <div class="container">
        <div class="p-cta-card reveal">
          <div class="p-cta-glow" aria-hidden="true"></div>
          <h2>Ready when <em>you are.</em></h2>
          <p>Brands, tell us what you’re launching. Creators, apply in two minutes.</p>
          <div class="p-actions">
            <a href="brands/#contact" class="btn btn-accent">Find creators${arrowBtn}</a>
            <a href="creators/#apply" class="btn btn-light">Apply as a creator${arrowBtn}</a>
          </div>
        </div>
      </div>
    </section>`;

  return page({ headHtml, navHtml, main, base, bodyClass: 'pt' });
};

/* =====================================================================
   3 + 4. Brands and creators pages
   ===================================================================== */
const sidePage = (kind) => {
  const isBrand = kind === 'brands';
  const base = '../../';
  const url = `${SITE}/partners/${kind}/`;
  const T = isBrand
    ? {
        title: 'For brands: find creators who reach your customers | Mavan Creator Partnerships',
        description:
          'Mavan connects your brand with content creators whose audience is your customer. You approve every creator; we handle the brief, the agreement and the follow-up. No retainers.',
        crumb: 'For brands',
      }
    : {
        title: 'For creators: get paid brand deals that fit you | Mavan Creator Partnerships',
        description:
          'Apply once and Mavan brings you paid brand deals that fit your audience. Free to apply, small creators welcome, and you choose every deal.',
        crumb: 'For creators',
      };

  const headHtml = head({
    title: T.title,
    description: T.description,
    url,
    base,
    jsonld: [
      ORG,
      { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: T.title, description: T.description, isPartOf: { '@id': `${SITE}/#website` } },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Mavan', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Creator Partnerships', item: `${SITE}/partners/` },
          { '@type': 'ListItem', position: 3, name: T.crumb, item: url },
        ],
      },
    ],
  });

  const formId = isBrand ? '#contact' : '#apply';
  const navHtml = nav({
    base,
    home: base,
    links: isBrand
      ? [['#benefits', 'Why us'], ['#campaigns', 'Campaigns'], ['#how', 'How it works'], ['#faq', 'FAQ'], ['../creators/', 'For creators']]
      : [['#benefits', 'Why us'], ['#who', 'Who we look for'], ['#how', 'How it works'], ['#faq', 'FAQ'], ['../brands/', 'For brands']],
    cta: isBrand ? 'Find creators' : 'Apply now',
    ctaHref: formId,
    current: 'cp',
  });

  const crumbs = `<nav class="p-crumbs reveal" aria-label="Breadcrumb"><a href="${base}partners/">Creator Partnerships</a>${icon('i-chev-r')}<span aria-current="page">${T.crumb}</span></nav>`;

  const heroVisual = isBrand
    ? `
        <div class="bv reveal" aria-hidden="true">
          <div class="bv-brief">
            <span class="brief-top"><span class="brief-ico">${icon('i-megaphone')}</span><b>Campaign brief</b><em>Example</em></span>
            <span class="brief-line"><small>Goal</small>Launch our new menu</span>
            <span class="brief-line"><small>Platforms</small><span class="mini-chips"><span>${icon('i-instagram')}Instagram</span><span>${icon('i-tiktok')}TikTok</span></span></span>
            <span class="brief-line"><small>Creators</small>3–5 local food creators</span>
            <span class="brief-line"><small>Timeline</small>3 weeks</span>
          </div>
          <div class="bv-short">
            <span class="bv-short-head"><b>Your shortlist</b><em>Example</em></span>
${[
  ['A', 'Food creator', 'Local audience', 'Approved'],
  ['M', 'Lifestyle creator', 'Same city', 'Approved'],
  ['S', 'Food creator', 'Weekend eats', 'Reviewing'],
]
  .map(
    ([l, role, note, state], k) => `            <span class="bv-row">${avatar(l, k + 1, 34)}<span><b>${role}</b><small>${note}</small></span><span class="bv-state${state === 'Approved' ? ' is-ok' : ''}">${state === 'Approved' ? icon('i-check') : ''}${state}</span></span>`
  )
  .join('\n')}
          </div>
          <div class="bv-clip">${clip(base, CLIPS[0], 0)}</div>
        </div>`
    : `
        <div class="cv reveal" aria-hidden="true">
          <div class="cv-stage">
            <span class="room">
              <span class="room-window"></span>
              <span class="room-plant"><i></i><i></i><i></i></span>
              <span class="room-lamp"></span>
              <span class="room-desk"></span>
              <span class="room-mug"></span>
            </span>
            <span class="tripod tripod--lg">
              <span class="tp-phone">
                ${img(base, 'gym-hiit', 480, 480, 'tp-photo', true)}
                <span class="tp-rec"><i></i>REC 00:42</span>
              </span>
              <span class="tp-head"></span>
              <span class="tp-legs"><i></i><i></i><i></i></span>
            </span>
          </div>
          <div class="cv-offer">
            <span class="brief-top"><span class="brief-ico">${icon('i-hand')}</span><b>New brand offer</b><em>Example</em></span>
            <span class="cv-offer-brand"><span class="mc-sq">${icon('i-dumbbell')}</span><span><b>Local fitness studio</b><small>1 Reel + 3 Stories</small></span></span>
            <span class="cv-offer-actions"><span class="cv-yes">${icon('i-check')}Accept</span><span class="cv-no">Pass</span></span>
          </div>
          <div class="cv-paid">${icon('i-wallet')}<span><b>Terms agreed</b><small>Before you start</small></span></div>
        </div>`;

  const hero = `
    <section class="p-hero p-hero--side" id="top">
      <div class="p-hero-glow" aria-hidden="true"><i></i><i></i></div>
      <div class="container p-hero-grid">
        <div class="p-hero-copy">
          ${crumbs}
          <span class="p-eyebrow reveal"><span class="pulse-dot" aria-hidden="true"></span>${isBrand ? 'For companies &amp; brands' : 'For content creators'}</span>
          <h1 class="p-title reveal">${isBrand ? 'Find creators who already talk to <em>your customers.</em>' : 'Get paid to work with brands <em>you’d actually use.</em>'}</h1>
          <p class="p-lead reveal">${
            isBrand
              ? 'Tell us what you’re promoting and who you want to reach. We bring you creators whose audience fits, you approve every one, and we handle everything in between.'
              : 'Apply once. We bring you paid brand deals that fit your audience, handle the back-and-forth, and make sure the terms are clear before you start.'
          }</p>
          <div class="p-actions reveal">
            <a href="${formId}" class="btn btn-dark">${isBrand ? 'Find creators' : 'Apply in 2 minutes'}${arrowBtn}</a>
            <a href="#how" class="btn btn-ghost btn-ghost--solid">How it works</a>
          </div>
          <ul class="p-points reveal">
            ${(isBrand
              ? ['You approve every creator', 'No retainer or sign-up fee', 'One team handles the details']
              : ['Free to apply', 'Small creators welcome', 'You choose every deal']
            )
              .map((t) => `<li>${icon('i-check')}${t}</li>`)
              .join('\n            ')}
          </ul>
        </div>
${heroVisual}
      </div>
    </section>`;

  const benefits = isBrand
    ? [
        ['i-target', 'Creators who fit', 'Matched on audience, location and style, not just follower numbers.'],
        ['i-users', 'You stay in control', 'See every creator before anything is agreed. Say no to anyone.'],
        ['i-file', 'Briefs that work', 'We turn your goals into a clear brief creators can follow.'],
        ['i-video', 'Content you can use', 'Posts, videos and stories, with usage agreed upfront, including for ads.'],
        ['i-shield', 'Agreed in writing', 'Deliverables, dates and price confirmed before work starts.'],
        ['i-wallet', 'No retainer', 'Pay for the campaigns you run. No monthly fee to stay on our books.'],
      ]
    : [
        ['i-gift', 'Free to apply', 'No sign-up fee, ever. We only earn when a deal goes ahead.'],
        ['i-hand', 'We bring the deals', 'Stop cold-pitching brands. We bring offers to you.'],
        ['i-heart-o', 'Only brands you like', 'Every offer is yours to accept or pass on. No pressure.'],
        ['i-file', 'Clear briefs', 'Know exactly what to make, by when, and what you’ll be paid.'],
        ['i-users', 'Small creators welcome', 'Engaged audiences of every size are valuable to the right brand.'],
        ['i-chat', 'Someone in your corner', 'One contact who handles the back-and-forth with the brand.'],
      ];

  const benefitsSection = `
    <section class="section p-benefits" id="benefits">
      <div class="container">
        <div class="section-head">
          <div>
            ${label('01', isBrand ? 'Why brands use us' : 'Why creators join')}
            <h2 class="h2 reveal">${isBrand ? 'Creator marketing, <em>without the chasing.</em>' : 'More deals. <em>Less admin.</em>'}</h2>
          </div>
          <p class="section-sub reveal">${
            isBrand
              ? 'Finding creators, agreeing terms and following up takes time. We do that part so you can focus on your product.'
              : 'You focus on making great content. We focus on finding brands that want it and making the deal simple.'
          }</p>
        </div>
        <div class="p-cards" data-stagger>
${benefits
  .map(
    ([ico, t, d]) => `          <div class="p-card reveal" data-spot>
            <span class="p-card-ico">${icon(ico)}</span>
            <h3>${t}</h3>
            <p>${d}</p>
          </div>`
  )
  .join('\n')}
        </div>
      </div>
    </section>`;

  const middle = isBrand
    ? `
    <section class="section p-dark" id="campaigns">
      <div class="p-dark-glow" aria-hidden="true"></div>
      <div class="container">
        <div class="section-head">
          <div>
            ${label('02', 'Campaigns', true)}
            <h2 class="h2 reveal">What creators <em>can make for you.</em></h2>
          </div>
          <p class="section-sub reveal">Start small with one creator, or run a launch with several. We’ll suggest what fits your goal and budget.</p>
        </div>
        <div class="p-grid" data-stagger>
${[
  ['i-star', 'Product reviews', 'Honest first impressions from creators your customers trust.'],
  ['i-video', 'Short videos for ads', 'Creator-style videos you can run as ads, with usage agreed upfront.'],
  ['i-rocket', 'Launches &amp; news', 'A wave of posts when you open, launch or announce something new.'],
  ['i-pin', 'Store &amp; event visits', 'Local creators visit, film and send their followers your way.'],
  ['i-gift', 'Giveaways', 'Grow your following with a giveaway run with the right creator.'],
  ['i-repeat', 'Ongoing ambassadors', 'The same creators month after month, so their audience gets to know you.'],
]
  .map(
    ([ico, t, d]) => `          <div class="p-feature reveal">
            <span class="p-feature-ico">${icon(ico)}</span>
            <h3>${t}</h3>
            <p>${d}</p>
          </div>`
  )
  .join('\n')}
        </div>
      </div>
    </section>`
    : `
    <section class="section p-who" id="who">
      <div class="container p-who-grid">
        <div>
          ${label('02', 'Who we look for')}
          <h2 class="h2 reveal">Any platform. <em>Any size.</em></h2>
          <p class="section-sub reveal">Brands care about who your audience is and how much they trust you. Here’s what we look for:</p>
          <ul class="p-checks reveal">
            <li>${icon('i-check')}<span><b>Original content</b>Your own photos and videos, in your own style.</span></li>
            <li>${icon('i-check')}<span><b>Real engagement</b>People who comment, share and come back.</span></li>
            <li>${icon('i-check')}<span><b>Reliability</b>You deliver what you agree, when you agree it.</span></li>
          </ul>
        </div>
        <div class="p-who-side reveal">
          <div class="p-platforms">
            <span>${icon('i-instagram')}Instagram</span>
            <span>${icon('i-tiktok')}TikTok</span>
            <span>${icon('i-youtube')}YouTube</span>
            <span>${icon('i-users')}Facebook</span>
          </div>
          <div class="p-niche-cloud">
            ${NICHES.map(([ico, t]) => `<span>${icon(ico)}${t}</span>`).join('\n            ')}
          </div>
        </div>
      </div>
    </section>`;

  const how = `
    <section class="section p-how" id="how">
      <div class="container">
        <div class="section-head section-head--center">
          ${label('03', 'How it works')}
          <h2 class="h2 reveal">${isBrand ? 'From brief <em>to live content.</em>' : 'From application <em>to paid deal.</em>'}</h2>
        </div>
        <div class="p-steps-wrap reveal">
          ${steps(isBrand ? STEPS.brands : STEPS.creators)}
        </div>
        <div class="p-terms reveal">
          <span class="p-terms-ico">${icon('i-shield')}</span>
          <p><b>${isBrand ? 'No retainers. No sign-up fees.' : 'Free to apply. No sign-up fees.'}</b> ${
            isBrand
              ? 'We earn a commission only when a deal goes ahead, and we explain it upfront on your first call.'
              : 'We earn a commission only when a paid deal goes ahead, and the terms are clear before you agree to anything.'
          }</p>
        </div>
      </div>
    </section>`;

  const brandForm = `
          <form class="contact-form" id="contact-form" novalidate data-email="hello@mavan.app" data-endpoint="/api/contact" data-page="partners-brands" data-sent="Thanks! We’ll reply within 24 hours with next steps and the kind of creators we’d suggest.">
            <div class="hp" aria-hidden="true"><label for="f-website">Website</label><input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off" /></div>
            <fieldset class="chips">
              <legend>What would you like?</legend>
              <div class="chip-list">
${['Product reviews', 'Short videos for ads', 'Launch posts', 'Store or event visits', 'Ongoing ambassadors', 'Not sure yet']
  .map((v) => `                <label class="chip"><input type="checkbox" value="${v}" data-detail="Campaign goal" /><span>${v}</span></label>`)
  .join('\n')}
              </div>
            </fieldset>

            <div class="field-row">
              <div class="field">
                <label for="f-name">Your name</label>
                <input id="f-name" name="name" type="text" autocomplete="name" placeholder="Jane Cooper" required />
              </div>
              <div class="field">
                <label for="f-email">Work email</label>
                <input id="f-email" name="email" type="email" autocomplete="email" placeholder="jane@brand.com" required />
              </div>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="f-business">Brand or company</label>
                <input id="f-business" name="business" type="text" autocomplete="organization" placeholder="Your brand" />
              </div>
              <div class="field">
                <label for="f-site">Website or main profile</label>
                <input id="f-site" type="text" inputmode="url" autocomplete="url" placeholder="yourbrand.com" data-detail="Website" />
              </div>
            </div>

            <fieldset class="chips">
              <legend>Platforms</legend>
              <div class="chip-list">
${['Instagram', 'TikTok', 'YouTube', 'Facebook']
  .map((v) => `                <label class="chip"><input type="checkbox" value="${v}" data-detail="Platforms" /><span>${v}</span></label>`)
  .join('\n')}
              </div>
            </fieldset>

            <fieldset class="chips">
              <legend>Budget for a first campaign</legend>
              <div class="chip-list">
${['Under $500', '$500–$2,000', '$2,000–$5,000', '$5,000+', 'Not sure yet']
  .map((v) => `                <label class="chip"><input type="radio" name="budget" value="${v}" /><span>${v}</span></label>`)
  .join('\n')}
              </div>
            </fieldset>

            <div class="field">
              <label for="f-message">What are you promoting, and to whom?</label>
              <textarea id="f-message" name="message" rows="4" placeholder="We're opening a second café in Toronto and want local food creators to cover the opening week…"></textarea>
            </div>

            <button type="submit" class="btn btn-accent btn-block">Send enquiry${arrowBtn}</button>
            <p class="form-note" data-form-note>We reply within 24 hours. No spam, ever.</p>
          </form>`;

  const creatorForm = `
          <form class="contact-form" id="contact-form" novalidate data-email="hello@mavan.app" data-endpoint="/api/contact" data-page="partners-creators" data-sent="Thanks for applying! We’ll look at your profile and get in touch when we have a brand that fits.">
            <div class="hp" aria-hidden="true"><label for="f-website">Website</label><input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off" /></div>
            <fieldset class="chips">
              <legend>Main platform</legend>
              <div class="chip-list">
${['Instagram', 'TikTok', 'YouTube', 'Facebook', 'Other']
  .map((v, k) => `                <label class="chip"><input type="radio" name="platform" value="${v}" data-detail="Main platform"${k ? '' : ' checked'} /><span>${v}</span></label>`)
  .join('\n')}
              </div>
            </fieldset>

            <div class="field-row">
              <div class="field">
                <label for="f-name">Your name</label>
                <input id="f-name" name="name" type="text" autocomplete="name" placeholder="Your name" required />
              </div>
              <div class="field">
                <label for="f-email">Email</label>
                <input id="f-email" name="email" type="email" autocomplete="email" placeholder="you@email.com" required />
              </div>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="f-profile">Profile link or @handle</label>
                <input id="f-profile" type="text" autocomplete="url" placeholder="@yourhandle" data-detail="Profile link" />
              </div>
              <div class="field">
                <label for="f-niche">Your niche</label>
                <select id="f-niche" data-detail="Niche">
                  <option value="">Select one</option>
${[...NICHES.map(([, t]) => t.replace('&amp;', '&')), 'Other'].map((t) => `                  <option>${t.replace('&', '&amp;')}</option>`).join('\n')}
                </select>
              </div>
            </div>

            <fieldset class="chips">
              <legend>Audience size (main platform)</legend>
              <div class="chip-list">
${['Under 5K', '5K–20K', '20K–100K', '100K+']
  .map((v) => `                <label class="chip"><input type="radio" name="audience" value="${v}" data-detail="Audience size" /><span>${v}</span></label>`)
  .join('\n')}
              </div>
            </fieldset>

            <div class="field">
              <label for="f-place">Where are you based?</label>
              <input id="f-place" type="text" autocomplete="address-level2" placeholder="City, country" data-detail="Based in" />
            </div>

            <div class="field">
              <label for="f-message">Anything brands should know? <span class="opt">(optional)</span></label>
              <textarea id="f-message" name="message" rows="3" placeholder="What you post about, brands you've worked with, the kind of deals you'd love…"></textarea>
            </div>

            <button type="submit" class="btn btn-accent btn-block">Send application${arrowBtn}</button>
            <p class="form-note" data-form-note>Free to apply. We'll reply by email.</p>
          </form>`;

  const formSection = `
    <section class="section contact p-form" id="${isBrand ? 'contact' : 'apply'}">
      <div class="container contact-grid">
        <div class="contact-info">
          ${label('04', isBrand ? 'Get started' : 'Apply')}
          <h2 class="h2 reveal">${isBrand ? 'Tell us about <em>your brand.</em>' : 'Apply in <em>two minutes.</em>'}</h2>
          <p class="section-sub reveal">${
            isBrand
              ? 'Share a few details and we’ll come back with the kind of creators we’d suggest and how a first campaign could look. No obligation.'
              : 'Tell us where you post and what you’re about. When a brand fits your audience, we’ll contact you with the offer.'
          }</p>

          <ul class="contact-points" data-stagger>
${(isBrand
  ? [
      ['i-calendar', 'Free first call', 'We’ll talk through your goal, audience and budget.'],
      ['i-users', 'You approve every creator', 'Nothing is agreed without your yes.'],
      ['i-shield', 'Clear terms', 'Our commission is explained before anything starts.'],
    ]
  : [
      ['i-gift', 'Free to apply', 'No fees to join, ever.'],
      ['i-mail', 'We contact you', 'When a brand fits, we email you the offer.'],
      ['i-heart-o', 'Your choice', 'Accept the deals you like, pass on the rest.'],
    ]
)
  .map(([ico, b, s]) => `            <li class="reveal"><span class="cp-ico">${icon(ico)}</span><span><b>${b}</b><small>${s}</small></span></li>`)
  .join('\n')}
          </ul>

          <div class="contact-links reveal">
            <a class="contact-mail" href="mailto:hello@mavan.app" data-contact-email>${icon('i-mail')}<span>hello@mavan.app</span></a>
          </div>
        </div>

        <div class="form-card reveal">
          <!-- Sends through api/contact.js (Resend); extra answers travel as "details". -->
${isBrand ? brandForm : creatorForm}

          <div class="form-success" hidden tabindex="-1">
            <span class="fs-check">${icon('i-check')}</span>
            <h3>${isBrand ? 'Thanks, we’ve got it!' : 'Application received!'}</h3>
            <p data-success-text>We'll be in touch soon.</p>
            <button type="button" class="btn btn-ghost btn-sm" data-form-reset>${isBrand ? 'Send another message' : 'Send another application'}</button>
          </div>
        </div>
      </div>
    </section>`;

  const faqItems = isBrand
    ? [
        ['How much does it cost?', 'You set the budget for each campaign. There’s no retainer or sign-up fee; we earn a commission only when a deal goes ahead, and we explain it on your first call before anything is agreed.'],
        ['Do I choose the creators?', 'Yes. We shortlist creators who fit your audience and you approve each one. If none feel right, we keep looking.'],
        ['Can we use the content in our ads?', 'Often, yes. Usage rights (where, how long, paid ads or not) are agreed with each creator upfront and written into the agreement.'],
        ['How fast can a campaign start?', 'Small campaigns can often start within a couple of weeks of the brief. Bigger launches need more lead time; we’ll give you a realistic date.'],
        ['What kinds of businesses do you work with?', 'Local businesses and growing brands: restaurants and cafés, beauty, fitness, retail, and more. If you sell to people who follow creators, we can help.'],
        ['Is this a new service?', 'Yes. Creator Partnerships is new at Mavan. We’ll be straightforward about what we can do and keep you updated at every step.'],
      ]
    : [
        ['Does it cost anything to join?', 'No. Applying is free and you never pay to be matched. We earn a commission only when a paid deal goes ahead, and the terms are clear before you agree to anything.'],
        ['How many followers do I need?', 'There’s no minimum. Brands often want smaller creators with engaged, local audiences. What matters is original content and real engagement.'],
        ['Do I have to accept every offer?', 'No. Every offer is your choice. Accept the ones that fit you and pass on the rest, with no penalty.'],
        ['What happens after I apply?', 'We review your profile. When a brand fits your audience, we email you with the brief and the offer.'],
        ['Who owns the content I make?', 'You do, unless the agreement says otherwise. Any usage rights the brand gets are written into the deal before you start.'],
        ['Is this a new service?', 'Yes. Creator Partnerships is new at Mavan. We’ll be straightforward about what we can offer and when.'],
      ];

  const main = `${hero}
${benefitsSection}
${middle}
${how}
${formSection}
${faqSection({
  id: isBrand ? 'bfaq' : 'cfaq',
  n: '05',
  title: isBrand ? 'Questions from <em>brands.</em>' : 'Questions from <em>creators.</em>',
  sub: isBrand ? 'What companies usually ask before a first campaign.' : 'What creators usually ask before applying.',
  askHref: formId,
  items: faqItems,
})}

    <section class="big-cta p-cta">
      <div class="container">
        <div class="p-cta-card reveal">
          <div class="p-cta-glow" aria-hidden="true"></div>
          <h2>${isBrand ? 'Let’s find your <em>creators.</em>' : 'Your next deal <em>starts here.</em>'}</h2>
          <p>${isBrand ? 'Tell us what you’re promoting. We’ll come back with ideas and the kind of creators who fit.' : 'Apply once. We’ll be in touch when a brand fits your audience.'}</p>
          <div class="p-actions">
            <a href="${formId}" class="btn btn-accent">${isBrand ? 'Find creators' : 'Apply now'}${arrowBtn}</a>
            <a href="${isBrand ? '../creators/' : '../brands/'}" class="btn btn-light">${isBrand ? 'I’m a creator' : 'I’m a brand'}${arrowBtn}</a>
          </div>
        </div>
      </div>
    </section>`;

  return page({ headHtml, navHtml, main, base, bodyClass: `pt pt--${kind}` });
};

/* ---------- write ---------- */
const write = (rel, html) => {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  console.log('wrote', rel);
};

write('index.html', gateway());
write('partners/index.html', hub());
write('partners/brands/index.html', sidePage('brands'));
write('partners/creators/index.html', sidePage('creators'));
