// Live quote builder for the contact forms: website size, system, care plan, app and extras, with a running price.
// Prices match the price list in tools/prices.mjs (CAD, before tax). Each item:
//   [name, short description, one-time price, monthly, kind, flags]
//   kind 'care' = the monthly care plan (pick one; counts only once a website size is picked)
//   kind 'add'  = its monthly is added on top (apps, marketing)
//   flags: { from: true } price is a starting price; { each: 'town' } price per unit

export const SIZES = [
  ['1 page', 'One sharp page with everything', 100, 0],
  ['3 pages', 'Home, services, contact, gallery', 200, 0],
  ['5 pages', 'Gallery, reviews, Google profile', 400, 0, 'add', { pick: true }],
  ['10 pages', 'Service & city pages for Google', 699, 0],
  ['15 pages', 'Custom animations, advanced SEO', 899, 0],
];

// Step 2: the one system a business runs on. It includes everything that system does (deposits, reminders,
// profiles, memberships…) plus a simple app for the owner to manage it, so there is nothing else to pick.
// Industry pages swap in their own version from tools/niches.mjs (formFeatures).
export const GENERAL = [
  ['Online booking', 'Customers book 24/7 with reminders and deposits, plus an app to manage your bookings', 100, 0, 'add'],
  ['Booking + ordering', 'Pickup & delivery at 0% commission, plus an app to manage it all', 200, 0, 'add'],
  ['Online store', 'Up to 100 products with card payments, plus an app to manage your orders', 800, 0, 'add'],
];

// Step 3: the monthly care plan that comes with every website (pick one)
export const CARE = [
  ['Basic', 'Hosting, SSL, daily backups, uptime monitoring, 1 small edit a month', 0, 30, 'care'],
  ['Standard', 'Basic + 3 edits a month, booking help, Google updates, monthly speed & security check', 0, 50, 'care', { pick: true }],
  ['Premium', 'Standard + unlimited small edits, same-day support, monthly SEO, a new section every 3 months', 0, 100, 'care'],
];

// Step 4: an app your customers download (pick one). Not needed to manage bookings or orders: that app is included above.
export const APPS = [
  ['Simple app', 'Your customers book or order in your own iOS & Android app', 499, 29, 'add', { from: true }],
  ['Pro app', 'Accounts, payments, loyalty and push alerts', 999, 39, 'add', { from: true }],
  ['Custom app', 'Built from scratch for your idea', 1999, 49, 'add', { from: true }],
];

// Step 5: extras (one-time) and marketing (monthly)
export const EXTRAS = [
  ['Logo & brand kit', 'Logo, colours and fonts', 59, 0],
  ['Website text', 'We write all the words for your site', 99, 0],
  ['Extra page', 'One more page, per page', 49, 0],
  ['Google profile setup', 'Google Business Profile set up to show on Maps', 79, 0],
  ['SEO setup', 'Titles, keywords and Google set up to rank locally', 99, 0],
  ['3D section', 'An interactive 3D section, per section', 199, 0],
];
export const MARKETING = [
  ['Google profile care', 'Posts, photos and review replies on Google', 0, 99, 'add'],
  ['Social media', '12 posts a month on your accounts', 0, 249, 'add'],
  ['Google / Meta ads', 'We run and tune your ads (ad budget paid to Google/Meta)', 0, 199, 'add'],
];

const money = (n) => `$${n.toLocaleString('en-US')}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const check = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.4 2.9 2.9 6.1-6.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const priceText = (price, mo, kind, flags = {}) => {
  const top = price ? `${flags.from ? 'from ' : ''}+${money(price)}${flags.each ? ` <i>/ ${flags.each}</i>` : ''}` : `${money(mo)}<i>/mo</i>`;
  let sub = '';
  if (price && mo && kind === 'add') sub = `+ ${money(mo)}/mo`;
  return `<span class="q-price"><b>${top}</b>${sub ? `<small>${sub}</small>` : ''}</span>`;
};

const dataAttrs = (price, mo, kind, flags = {}) =>
  `data-price="${price}" data-mo="${mo}" data-kind="${kind || 'add'}"${flags.from ? ' data-from' : ''}`;

const sizeTile = ([name, desc, price, mo, , flags = {}]) => `<label class="q-size">
                  <input type="radio" name="size" value="${esc(name)}" data-detail="Website size" data-size ${dataAttrs(price, mo, 'add')} />
                  <span class="q-card">${flags.pick ? '<em class="q-pick">Our pick</em>' : ''}
                    <span class="q-tick">${check}</span>
                    <b>${esc(name)}</b>
                    <small>${esc(desc)}</small>
                    <span class="q-cost">${money(price)}<i>+ care plan</i></span>
                  </span>
                </label>`;

const featTile = ([name, desc, price, mo, kind, flags = {}], group = 'features', label = 'Features') => `<label class="q-feat">
                  <input type="checkbox" name="${group}" value="${esc(name)}" data-detail="${label}"${group === 'app' ? ' data-one' : ''} ${dataAttrs(price, mo, kind || 'add', flags)} />
                  <span class="q-card">
                    <span class="q-tick">${check}</span>
                    <span class="q-txt"><b>${esc(name)}</b><small>${esc(desc)}</small></span>
                    ${priceText(price, mo, kind, flags)}
                  </span>
                </label>`;

const careTile = ([name, desc, , mo, , flags = {}]) => `<label class="q-feat q-care">
                  <input type="radio" name="care" value="${esc(name)} care plan" data-detail="Care plan" data-price="0" data-mo="${mo}" data-kind="care"${flags.pick ? ' checked' : ''} />
                  <span class="q-card">${flags.pick ? '<em class="q-pick">Most popular</em>' : ''}
                    <span class="q-tick">${check}</span>
                    <span class="q-txt"><b>${esc(name)}</b><small>${esc(desc)}</small></span>
                    <span class="q-price"><b>${money(mo)}<i>/mo</i></b></span>
                  </span>
                </label>`;

// The whole builder. `noun` is e.g. "barbershop"; `features` the industry's own options.
export const quoteBlock = ({ noun = 'business', features = GENERAL } = {}) => `<!-- quote:start -->
            <div class="quote" data-quote>
              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">1</span><span><b>Pick a website size</b><small>Custom design that works on every phone.</small></span></legend>
                <div class="q-sizes">
                ${SIZES.map(sizeTile).join('\n                ')}
                <label class="q-size q-size--unsure">
                  <input type="radio" name="size" value="Not sure yet" data-detail="Website size" data-price="0" data-mo="0" data-kind="add" />
                  <span class="q-card">
                    <span class="q-tick">${check}</span>
                    <b>Not sure yet</b>
                    <small>We'll recommend the right size</small>
                    <span class="q-cost">Free advice</span>
                  </span>
                </label>
                </div>
              </fieldset>

              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">2</span><span><b>Add the system your ${esc(noun)} runs on</b><small>Everything it does is included, plus a simple app to manage it.</small></span></legend>
                <div class="q-feats${features.length === 1 ? ' q-feats--one' : ''}">
                ${features.map((f) => featTile(f, 'features', 'System')).join('\n                ')}
                </div>
              </fieldset>

              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">3</span><span><b>Pick a care plan</b><small>One comes with every website: hosting, security, backups and edits. No contract.</small></span></legend>
                <div class="q-feats">
                ${CARE.map(careTile).join('\n                ')}
                </div>
              </fieldset>

              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">4</span><span><b>Want an app your customers download?</b><small>Optional. Pick one.</small></span></legend>
                <div class="q-feats">
                ${APPS.map((f) => featTile(f, 'app', 'App')).join('\n                ')}
                </div>
              </fieldset>

              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">5</span><span><b>Extras &amp; marketing</b><small>Optional. Add any time later too.</small></span></legend>
                <div class="q-feats q-feats--extras">
                ${EXTRAS.map((f) => featTile(f, 'features', 'Extras')).join('\n                ')}
                ${MARKETING.map((f) => featTile(f, 'features', 'Marketing')).join('\n                ')}
                </div>
              </fieldset>

              <div class="q-total" data-q-total aria-live="polite">
                <div class="q-sum">
                  <span class="q-label">Your estimate · CAD + tax</span>
                  <span class="q-amount"><span class="q-from" data-q-from hidden>from </span><span data-q-amount>$0</span></span>
                </div>
                <div class="q-side">
                  <span class="q-monthly" data-q-monthly>Pick a size or a feature to see your price</span>
                  <p class="q-pay" data-q-pay>Fixed price, confirmed on a free call. No obligation.</p>
                </div>
                <ul class="q-lines" data-q-lines></ul>
                <input type="hidden" name="estimate" data-detail="Estimate" data-q-out value="" />
              </div>
            </div>
            <!-- quote:end -->`;
