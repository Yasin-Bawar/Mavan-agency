// Live quote builder for the contact forms: website size + features, with a running price.
// Prices match the internal price list (CAD, before tax). Each item:
//   [name, short description, one-time price, monthly, kind, flags]
//   kind 'plan' = sets the monthly hosting & care plan (the highest one counts)
//   kind 'add'  = its monthly is added on top (apps, SMS, shops, SEO)
//   flags: { from: true } price is a starting price; { each: 'town' } price per unit

export const SIZES = [
  ['1 page', 'One sharp page with everything', 99, 19],
  ['3 pages', 'Home, services, contact', 199, 19],
  ['5 pages', 'Room for your full story', 399, 19, 'plan', { pick: true }],
  ['10 pages', 'Detailed services & SEO pages', 699, 29],
  ['15 pages', 'Large site, many services', 899, 39],
];

// Step 2: the one system a business runs on. It includes everything that system does (deposits, reminders,
// profiles, memberships…) plus a simple app for the owner to manage it, so there is nothing else to pick.
// Industry pages swap in their own version from tools/niches.mjs (formFeatures).
export const GENERAL = [
  ['Online booking', 'Customers book 24/7 with reminders and deposits, plus an app to manage your bookings', 100, 29, 'plan'],
  ['Online ordering', 'Pickup & delivery at 0% commission, plus an app to manage your orders', 200, 39, 'plan'],
  ['Online store', 'Up to 100 products with card payments, plus an app to manage your orders', 600, 39, 'plan'],
];

// Step 3: an app your customers download (pick one). Not needed to manage bookings or orders: that app is included above.
export const APPS = [
  ['Simple app', 'Your customers book or order in your own iOS & Android app', 499, 29, 'add'],
  ['Pro app', 'Accounts, payments, loyalty and push alerts', 999, 39, 'add'],
  ['Custom app', 'Built from scratch for your idea', 1999, 49, 'add', { from: true }],
];

// Step 4: one-time extras
export const EXTRAS = [
  ['Logo & branding', 'Logo, colours and fonts', 59, 0],
  ['Google Maps profile', 'Set up and tuned to show on Maps', 79, 0],
  ['SEO setup', 'Titles, keywords and Google set up to rank locally', 99, 0],
  ['3D section', 'An interactive 3D section, per section', 199, 0],
];

const money = (n) => `$${n.toLocaleString('en-US')}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const check = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.4 2.9 2.9 6.1-6.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const priceText = (price, mo, kind, flags = {}) => {
  const top = price ? `${flags.from ? 'from ' : ''}+${money(price)}${flags.each ? ` <i>/ ${flags.each}</i>` : ''}` : `${money(mo)}<i>/mo</i>`;
  let sub = '';
  if (price && mo && kind === 'add') sub = `+ ${money(mo)}/mo`;
  if (price && mo && kind === 'plan') sub = `${money(mo)}/mo plan`;
  return `<span class="q-price"><b>${top}</b>${sub ? `<small>${sub}</small>` : ''}</span>`;
};

const dataAttrs = (price, mo, kind, flags = {}) =>
  `data-price="${price}" data-mo="${mo}" data-kind="${kind || 'plan'}"${flags.from ? ' data-from' : ''}`;

const sizeTile = ([name, desc, price, mo, , flags = {}]) => `<label class="q-size">
                  <input type="radio" name="size" value="${esc(name)}" data-detail="Website size" ${dataAttrs(price, mo, 'plan')} />
                  <span class="q-card">${flags.pick ? '<em class="q-pick">Our pick</em>' : ''}
                    <span class="q-tick">${check}</span>
                    <b>${esc(name)}</b>
                    <small>${esc(desc)}</small>
                    <span class="q-cost">${money(price)}<i>then ${money(mo)}/mo</i></span>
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

// The whole builder. `noun` is e.g. "barbershop"; `features` the industry's own options.
export const quoteBlock = ({ noun = 'business', features = GENERAL } = {}) => `<!-- quote:start -->
            <div class="quote" data-quote>
              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">1</span><span><b>Pick a website size</b><small>Custom design, works on every phone, hosting included.</small></span></legend>
                <div class="q-sizes">
                ${SIZES.map(sizeTile).join('\n                ')}
                <label class="q-size q-size--unsure">
                  <input type="radio" name="size" value="Not sure yet" data-detail="Website size" data-price="0" data-mo="0" data-kind="plan" />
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
                <legend class="q-head"><span class="q-num">3</span><span><b>Want an app your customers download?</b><small>Optional. Pick one.</small></span></legend>
                <div class="q-feats">
                ${APPS.map((f) => featTile(f, 'app', 'App')).join('\n                ')}
                </div>
              </fieldset>

              <fieldset class="q-step">
                <legend class="q-head"><span class="q-num">4</span><span><b>Extras</b><small>Optional. Add any time later too.</small></span></legend>
                <div class="q-feats q-feats--extras">
                ${EXTRAS.map((f) => featTile(f, 'features', 'Extras')).join('\n                ')}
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
