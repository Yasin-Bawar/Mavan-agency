/* The price list (Mavan-Pricing_6, final). CAD, before 13% HST.
   One source for the pricing section on the English and Dari pages, the industry pages and the quote
   builder. Edit here, then run:  node tools/build-industries.mjs
   Not shown publicly: the Ontario comparison column and the team rules from the internal PDF. */

const fa = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace(/,/g, '٬');
const money = (n) => `$${n.toLocaleString('en-US')}`;
const faMoney = (n) => `${fa(n.toLocaleString('en-US'))} دالر`;

/* ---------- the list itself ---------- */
export const WEBSITES = [
  // [en name, en desc, fa name, fa desc, price]
  ['One-page website', 'Services, hours, map and contact form', 'ویب‌سایت یک صفحه‌ای', 'خدمات، ساعات کار، نقشه و فورم تماس', 100],
  ['3-page website', 'Home, services, contact and gallery', 'ویب‌سایت ۳ صفحه‌ای', 'خانه، خدمات، تماس و گالری', 200],
  ['5-page website', 'Gallery, reviews and Google profile setup', 'ویب‌سایت ۵ صفحه‌ای', 'گالری، نظر مشتری‌ها و ثبت در گوگل', 400],
  ['5-page website + bookings', 'Reminders, deposits and an app to manage bookings', 'ویب‌سایت ۵ صفحه‌ای + نوبت‌گیری', 'یادآوری، پیش‌پرداخت و برنامه برای مدیریت نوبت‌ها', 500],
  ['5-page website + bookings + ordering', '0% commission, plus an app to manage it all', 'ویب‌سایت ۵ صفحه‌ای + نوبت‌گیری و فرمایش', 'بدون کمیشن، با برنامه برای مدیریت همه‌چیز', 600],
  ['10-page website', 'Service and city pages for Google', 'ویب‌سایت ۱۰ صفحه‌ای', 'صفحه‌های خدمات و شهرها برای گوگل', 699],
  ['15-page website', 'Custom animations and advanced SEO', 'ویب‌سایت ۱۵ صفحه‌ای', 'انیمیشن‌های خاص و SEO پیشرفته', 899],
  ['Online store', '100 products, payments and an app to manage orders', 'فروشگاه آنلاین', '۱۰۰ محصول، پرداخت آنلاین و برنامه برای مدیریت فرمایش‌ها', 1200],
];

export const THREE_D = [
  ['3D website', 'Price depends on pages and 3D scenes', 'ویب‌سایت سه‌بعدی', 'قیمت به تعداد صفحه‌ها و صحنه‌های سه‌بعدی بستگی داره', '$1,499–$1,999', '۱٬۴۹۹ تا ۱٬۹۹۹ دالر'],
  ['3D section', 'Add a 3D section to any website', 'بخش سه‌بعدی', 'به هر ویب‌سایت اضافه می‌شه', '$199 each', 'هر کدام ۱۹۹ دالر'],
];

export const APPS = [
  ['Simple app', 'Customers book or order in your own iOS & Android app', 'برنامهٔ ساده', 'مشتری‌ها در برنامهٔ iOS و Android خود تان نوبت می‌گیرن یا فرمایش می‌دن', 499, 29],
  ['Pro app', 'Accounts, payments, loyalty and push notifications', 'برنامهٔ حرفه‌ای', 'حساب کاربری، پرداخت، امتیاز وفاداری و نوتیفیکیشن', 999, 39],
  ['Fully custom app', 'Built from scratch for your idea, mobile or web', 'برنامهٔ کاملاً سفارشی', 'از صفر برای ایدهٔ شما، موبایل یا ویب', 1999, 49],
];

export const CARE = [
  {
    key: 'basic', price: 30,
    en: ['Basic', 'Everything a website needs to run', ['Hosting & SSL security', 'Daily backups & updates', 'Uptime monitoring', '1 small edit a month']],
    fa: ['پایه', 'هر چیزی که یک ویب‌سایت برای کار کردن لازم داره', ['هاستینگ و امنیت SSL', 'بکاپ و آپدیت روزانه', 'نظارت بر آنلاین بودن سایت', 'ماهانه ۱ تغییر کوچک']],
  },
  {
    key: 'standard', price: 50, featured: true,
    en: ['Standard', 'Everything in Basic, plus', ['3 small edits a month', 'Booking & ordering help', 'Google profile updates', 'Speed & security check every month']],
    fa: ['استندرد', 'همه‌چیز پلان پایه، به‌علاوهٔ', ['ماهانه ۳ تغییر کوچک', 'کمک در نوبت‌گیری و فرمایش', 'آپدیت پروفایل گوگل', 'بررسی ماهانهٔ سرعت و امنیت']],
  },
  {
    key: 'premium', price: 100,
    en: ['Premium', 'Everything in Standard, plus', ['Unlimited small edits (up to 3 hrs)', 'Priority, same-day support', 'Monthly SEO tune-up & report', 'A new section or page every 3 months']],
    fa: ['پریمیوم', 'همه‌چیز پلان استندرد، به‌علاوهٔ', ['تغییرات کوچک نامحدود (تا ۳ ساعت)', 'پشتیبانی ویژه در همان روز', 'بهبود ماهانهٔ SEO با گزارش', 'هر ۳ ماه یک بخش یا صفحهٔ نو']],
  },
];

export const MARKETING = [
  // [en, fa, price, monthly?]
  ['Google Business Profile setup', 'ساختن پروفایل گوگل (Google Business)', 79, false],
  ['Google Business Profile care', 'نگهداری پروفایل گوگل', 99, true],
  ['SEO setup', 'تنظیم SEO', 99, false],
  ['Social media, 12 posts', 'شبکه‌های اجتماعی، ۱۲ پست', 249, true],
  ['Google / Meta ads', 'اعلانات گوگل و میتا', 199, true],
];

export const EXTRAS = [
  ['Logo & brand kit', 'لوگو و هویت برند', '$59', '۵۹ دالر'],
  ['Website text writing', 'نوشتن متن ویب‌سایت', '$99', '۹۹ دالر'],
  ['Extra page', 'صفحهٔ اضافی', '$49', '۴۹ دالر'],
  ['3D section', 'بخش سه‌بعدی', '$199 each', 'هر کدام ۱۹۹ دالر'],
  ['Extra work', 'کار اضافی', '$45/hr', '۴۵ دالر فی ساعت'],
];

export const PAYMENT = [
  ['Under $300', 'Paid upfront.', 'کمتر از ۳۰۰ دالر', 'پیش از شروع پرداخت می‌شه.'],
  ['$300 and up', '50% to start, 50% at launch.', '۳۰۰ دالر و بیشتر', '۵۰٪ در شروع، ۵۰٪ وقت راه‌اندازی.'],
  ['$0 down', 'Websites from $500 can be split over 12 months.', 'بدون پیش‌پرداخت', 'ویب‌سایت‌های ۵۰۰ دالر به بالا ره می‌تانین در ۱۲ ماه قسط‌وار بپردازین.'],
  ['Care plans', 'No contract. Cancel with 30 days’ notice.', 'پلان‌های نگهداری', 'بدون قرارداد. با ۳۰ روز خبر قبلی لغو می‌شه.'],
];

/* ---------- by business: website size, the one system it runs on, and extras ---------- */
export const BUSINESS = {
  restaurants: {
    en: 'Restaurants & cafés', fa: 'رستورانت و کافه',
    sizes: [['One-page website + menu', 100], ['5-page website + QR menu', 400], ['10-page website', 699], ['15-page website', 899]],
    system: ['Online bookings + ordering', 200],
    systemFa: 'نوبت‌گیری و فرمایش آنلاین (بدون کمیشن)',
    features: ['Pickup & delivery', '0% commission', 'Pay online or at pickup', 'QR table ordering', 'Table reservations', 'Gift cards', 'Catering orders', 'An app to manage orders'],
    bundle: ['5 pages + bookings + ordering', 600], pages: 5,
  },
  barbershops: {
    en: 'Barbershops', fa: 'آرایشگاه مردانه',
    sizes: [['One-page website', 100], ['3-page website', 200], ['5-page website', 400], ['10-page website', 699]],
    system: ['Online bookings', 100],
    systemFa: 'نوبت‌گیری آنلاین',
    features: ['24/7 booking', 'Text & email reminders', 'Deposits & prepay', 'Rebooking nudges', 'Walk-in queue', 'Barber profiles', 'Memberships', 'An app to manage bookings'],
    bundle: ['5 pages + bookings', 500], pages: 5,
  },
  'salons-spas': {
    en: 'Salons & spas', fa: 'سالون زیبایی و سپا',
    sizes: [['One-page website', 100], ['3-page website', 200], ['5-page website', 400], ['10-page website', 699]],
    system: ['Online bookings', 100],
    systemFa: 'نوبت‌گیری آنلاین',
    features: ['24/7 booking', 'Deposits & cancel fees', 'Reminders & rebooking', 'Client notes & history', 'Portfolio gallery', 'Gift cards & packages', 'Card payments', 'An app to manage bookings'],
    bundle: ['5 pages + bookings', 500], pages: 5,
  },
  'dental-clinics': {
    en: 'Dental clinics', fa: 'کلینیک دندان',
    sizes: [['5-page website', 400], ['10-page website', 699], ['15-page website', 899]],
    system: ['Online appointments', 600],
    systemFa: 'وقت‌گیری آنلاین',
    features: ['24/7 online booking', 'New-patient requests', 'Digital intake forms', 'Reminders & recalls', 'Review requests', 'Before/after gallery', 'Email confirmations', 'An app for the front desk'],
    bundle: ['10 pages + appointments', 1299], pages: 10,
    also: [['Extra location', '$99'], ['Extra language', '$199']],
  },
  contractors: {
    en: 'Contractors & trades', fa: 'قراردادی‌ها و کارهای ساختمانی',
    sizes: [['3-page website', 200], ['5-page website', 400], ['10-page website', 699], ['15-page website', 899]],
    system: ['Quote & job system', 500],
    systemFa: 'سیستم قیمت‌دهی و پیگیری کارها',
    features: ['Quote form with photos', 'Instant estimate range', 'Project gallery', 'Before/after slider', 'Site-visit booking', 'Estimates & invoices', 'Leads to phone & email', 'An app to track leads & jobs'],
    bundle: ['5 pages + quote & job system', 900], pages: 5,
    also: [['Service-area pages', '$49 each'], ['Client portal', '$799 + $49/mo']],
  },
  'fitness-studios': {
    en: 'Fitness studios & gyms', fa: 'باشگاه ورزشی',
    sizes: [['5-page website', 400], ['10-page website', 699]],
    system: ['Class booking', 600],
    systemFa: 'ثبت‌نام و نوبت صنف‌ها',
    features: ['Class schedule & booking', 'Memberships & passes', 'Auto renewals', 'Waitlists & drop-ins', 'Trainer & PT booking', 'QR check-in', 'Free-trial sign-up', 'An app to manage classes'],
    bundle: ['5 pages + class booking', 1000], pages: 5,
    also: [['Online shop for merch', '$299 + $10/mo']],
  },
  'retail-shops': {
    en: 'Retail shops', fa: 'دوکان‌ها',
    sizes: [['One-page website', 100], ['5-page website + product showcase', 400], ['10-page website', 699]],
    system: ['Online store', 800],
    systemFa: 'فروشگاه آنلاین',
    features: ['Up to 100 products', 'Card payments', 'Click & collect', 'Local delivery zones', 'Gift cards & loyalty', 'Discount codes', 'Order alerts', 'An app to manage orders'],
    bundle: ['5 pages + online store', 1200], pages: 5,
    also: [['POS / inventory sync', 'from $299'], ['Product upload, per 50 items', '$99'], ['3D product section', '$199']],
  },
  dealerships: {
    en: 'Car dealerships', fa: 'نمایشگاه موتر',
    sizes: [['5-page website', 400], ['15-page website', 899]],
    system: ['Dealer inventory system', 1000],
    systemFa: 'سیستم موترهای موجود',
    features: ['Inventory, photos & filters', 'Test-drive booking', 'Financing pre-approval', 'Trade-in requests', 'A Google page per car', 'Service booking', 'Price-drop emails', 'A staff app for leads'],
    bundle: ['5 pages + inventory system', 1400], pages: 5, noPage: true,
    also: [['Inventory sync from your system', 'from $299'], ['3D car viewer section', '$199']],
  },
};

/* ---------- the pricing section (English /websites/ and Dari /afg/) ---------- */
const check = '<svg class="i"><use href="#i-check"/></svg>';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export const pricingSection = (lang = 'en', num = '7') => {
  const F = lang === 'fa';
  const m = F ? faMoney : money;
  const mo = (n) => (F ? `${faMoney(n)} در ماه` : `${money(n)}/mo`);
  const T = F
    ? {
        label: 'قیمت‌ها', h2: 'قیمت روشن. <em>بدون تعجب.</em>',
        sub: 'هر ویب‌سایت با یک پلان نگهداری میایه تا همیشه تیز، امن و تازه بمانه. قیمت‌ها به دالر است و پیش از شروع، قیمت ثابت ره کتبی برای تان می‌فرستیم.',
        sites: 'ویب‌سایت‌ها', threeD: 'ویب‌سایت سه‌بعدی', apps: 'برنامه برای مشتری‌های تان', appsSub: 'برنامه‌ها هزینهٔ ماهانهٔ خود ره دارن.',
        care: 'پلان‌های نگهداری ماهانه', careSub: 'یکی از این‌ها با هر ویب‌سایت میایه.', month: 'در ماه',
        biz: 'برای تجارت شما', bizSub: 'یک ویب‌سایت به‌علاوهٔ سیستمی که تجارت تان روی آن می‌چرخه. همه‌چیز سیستم شامل است، با یک برنامهٔ ساده برای مدیریت.',
        mkt: 'بازاریابی', extras: 'اضافه‌ها', pay: 'روش پرداخت', from: 'از ',
        cta: 'قیمت دقیق بگیرین', note: 'قیمت‌ها به دالر است.',
      }
    : {
        label: 'Pricing', h2: 'Clear prices. <em>No surprises.</em>',
        sub: 'Every website comes with a care plan, so it stays fast, safe and up to date. You get the fixed price in writing before any work starts.',
        sites: 'Websites', threeD: '3D websites', apps: 'Apps your customers download', appsSub: 'Apps keep their own monthly fee.',
        care: 'Monthly care plans', careSub: 'One comes with every website.', month: '/month',
        biz: 'By business', bizSub: 'A website plus the one system your business runs on. Everything in it is included, plus a simple app to manage it.',
        mkt: 'Marketing', extras: 'Extras', pay: 'How paying works', from: 'from ',
        cta: 'Get your exact price', note: 'All prices in CAD, plus 13% HST.',
      };
  const row = (name, desc, price, sub = '') => `<li><span class="pl-name"><b>${esc(name)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span><span class="pl-price"><b>${price}</b>${sub ? `<small>${sub}</small>` : ''}</span></li>`;
  const list = (title, rows, sub = '') => `<div class="pl-card reveal"><h3>${title}</h3>${sub ? `<p class="pl-sub">${sub}</p>` : ''}<ul class="pl-list">
            ${rows.join('\n            ')}
          </ul></div>`;
  const tick = (f) => `<li><span>${check}</span>${esc(f)}</li>`;

  const sites = WEBSITES.map(([en, ed, fn, fd, p]) => row(F ? fn : en, F ? fd : ed, m(p)));
  const three = THREE_D.map(([en, ed, fn, fd, p, fp]) => row(F ? fn : en, F ? fd : ed, F ? fp : p));
  const apps = APPS.map(([en, ed, fn, fd, p, mo2]) => row(F ? fn : en, F ? fd : ed, `${T.from}${m(p)}`, `+ ${mo(mo2)}`));
  const biz = Object.entries(BUSINESS).map(([slug, b]) => {
    const name = F ? b.fa : b.noPage ? b.en : `<a href="../industries/${slug}/">${esc(b.en)}</a>`;
    const desc = F ? `${fa(b.pages)} صفحه + ${b.systemFa}` : b.bundle[0];
    return `<li><span class="pl-name"><b>${name}</b><small>${esc(desc)}</small></span><span class="pl-price"><b>${m(b.bundle[1])}</b><small>${F ? '+ پلان نگهداری' : '+ care plan'}</small></span></li>`;
  });
  const mkt = MARKETING.map(([en, f, p, monthly]) => row(F ? f : en, '', monthly ? mo(p) : m(p)));
  const extras = EXTRAS.map(([en, f, p, fp]) => row(F ? f : en, '', F ? fp : p));
  const care = CARE.map((c) => {
    const [name, desc, feats] = c[lang] || c.en;
    return `<div class="plan${c.featured ? ' plan--featured' : ''} reveal">
            <div class="plan-name"><span>${name}</span>${c.featured ? `<span class="plan-badge">${F ? 'پیشنهاد ما' : 'Most popular'}</span>` : ''}</div>
            <p class="plan-price">${F ? fa(c.price) : `$${c.price}`}<small>${F ? 'دالر در ماه' : '/month'}</small></p>
            <p class="plan-desc">${esc(desc)}</p>
            <ul class="plan-features">
              ${feats.map(tick).join('\n              ')}
            </ul>
          </div>`;
  });
  const pay = PAYMENT.map(([en, ed, f, fd]) => `<li><b>${F ? f : en}</b><span>${F ? fd : ed}</span></li>`);

  return `<!-- pricing:start -->
    <!-- ============ PRICING (generated from tools/prices.mjs) ============ -->
    <section class="section pricing pricing--full" id="pricing">
      <div class="container">
        <div class="section-head section-head--center">
          <span class="section-label reveal"><b>${num}</b>${T.label}</span>
          <h2 class="h2 reveal">${T.h2}</h2>
          <p class="section-sub reveal">${T.sub}</p>
        </div>
        <div class="pl-grid">
          ${list(T.sites, sites)}
          ${list(T.biz, biz, T.bizSub)}
        </div>
        <h3 class="pl-heading reveal">${T.care}<small>${T.careSub}</small></h3>
        <div class="pricing-grid" data-stagger>
          ${care.join('\n          ')}
        </div>
        <div class="pl-grid pl-grid--3">
          ${list(T.apps, apps, T.appsSub)}
          ${list(T.threeD, three)}
          ${list(T.mkt, mkt)}
          ${list(T.extras, extras)}
        </div>
        <div class="pl-pay reveal">
          <h3>${T.pay}</h3>
          <ul>
            ${pay.join('\n            ')}
          </ul>
        </div>
        <p class="pl-note reveal">${T.note} <a href="#contact" class="link-arrow">${T.cta}<svg class="i"><use href="#i-arrow"/></svg></a></p>
      </div>
    </section>
    <!-- pricing:end -->`;
};

export { fa, money };
