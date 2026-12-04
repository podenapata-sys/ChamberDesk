/* End-to-end check of the demo mode in a real browser (Playwright + Chromium):
 * booking page → dashboard → confirm → visit → follow-ups → settings, plus an XSS probe
 * and a phone-width layout check. Screenshots go to the folder given as the first argument.
 *   node tools/e2e-demo.js /tmp/shots        (needs the playwright package) */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, '.e2e');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { html: 'text/html', js: 'application/javascript', mjs: 'application/javascript', css: 'text/css', woff2: 'font/woff2', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml' };
const BASE = 'https://cd.test/';

let fail = 0;
const ok = (label, cond, extra) => { if (!cond) fail++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (cond || !extra ? '' : '  — ' + extra)); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka' });
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'cd.test') return r.abort();
    let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ path: f, contentType: TYPES[path.extname(f).slice(1)] || 'application/octet-stream' });
  });
  const errors = [], dialogs = [];
  // record what would open in WhatsApp instead of leaving the page
  await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  // 1. dashboard
  await page.goto(BASE + 'app/');
  await page.waitForSelector('.tabs .tab');
  ok('dashboard opens in demo mode', await page.isVisible('.demo-bar'));
  ok('five tabs', (await page.$$('.tabs .tab')).length === 5);
  ok('no sideways scroll at 390px (today)', await noSideScroll());
  await shot('01-today');

  // 2. follow-ups: one of every kind from the sample data
  await page.click('.tab:has-text("ফলো-আপ")');
  const heads = await page.$$eval('main h3', (hs) => hs.map((h) => h.textContent));
  for (const label of ['অ্যাপয়েন্টমেন্ট রিমাইন্ডার', 'চিকিৎসার পর খোঁজ', 'আসেননি', 'বাকি টাকা', 'রিভিউ চাওয়া', 'চেকআপের সময় হয়েছে'])
    ok('follow-up group: ' + label, heads.some((h) => h.indexOf(label) === 0), heads.join(' | '));
  await shot('02-followups');
  const before = (await page.$$('main .item')).length;
  await page.click('main .item >> nth=0 >> button:has-text("WhatsApp-এ পাঠান")');
  await page.waitForTimeout(300);
  const wa = (await page.evaluate(() => window.__opened)).pop() || '';
  ok('send opens WhatsApp with the message, and no made-up number in demo mode', /^https:\/\/wa\.me\/\?text=/.test(wa), wa);
  ok('sent item leaves the list', (await page.$$('main .item')).length === before - 1);
  await page.click('.toast button');
  await page.waitForTimeout(200);
  ok('undo brings it back', (await page.$$('main .item')).length === before);

  // 3. public booking page, including an XSS probe in the name
  await page.goto(BASE + 'app/book.html?c=demo');
  await page.waitForSelector('form.card');
  ok('booking page shows the clinic name', (await page.textContent('h1')).includes('নমুনা ডেন্টাল কেয়ার'));
  ok('no sideways scroll at 390px (booking)', await noSideScroll());
  await shot('03-book');
  await page.fill('#f-name', '<img src=x onerror=alert(1)> রহিম');
  await page.fill('#f-phone', '01812-345678');
  await page.selectOption('#f-svc', { index: 2 });
  await page.click('.dchip >> nth=1');
  await page.click('.tchip >> nth=2');
  await page.click('button[type=submit]');
  await page.waitForSelector('.done-ic');
  ok('booking accepted', (await page.textContent('h2')).includes('বুকিং পাঠানো হয়েছে'));
  ok('success offers WhatsApp to the clinic', /wa\.me\/8801632932249\?text=/.test(await page.getAttribute('a.btn.wa', 'href') || ''));
  await shot('04-book-done');
  await page.click('button:has-text("আরেকটি বুকিং")');
  await page.fill('#f-name', '');
  await page.click('button[type=submit]');
  ok('empty form shows errors', (await page.$$('.err:not([hidden])')).length >= 3);

  // 4. the booking reaches the dashboard; confirm it
  await page.goto(BASE + 'app/#bookings');
  await page.waitForSelector('main .item');
  const newItem = page.locator('main .item', { hasText: 'রহিম' });
  ok('web booking is listed as new', await newItem.count() === 1);
  ok('name is shown as text, not markup', (await newItem.locator('.t').textContent()).includes('<img') && !(await page.$('main img[src="x"]')));
  await newItem.locator('button:has-text("নিশ্চিত করুন")').click();
  await page.click('.modal button:has-text("নিশ্চিত করুন")');
  await page.waitForSelector('.modal textarea');
  const conf = await page.inputValue('.modal textarea');
  ok('confirmation message is ready to send', conf.includes('রহিম') && conf.includes('নিশ্চিত'), conf);
  await shot('05-confirm-msg');
  await page.click('.modal button:has-text("এখন না")');

  // 5. a patient arrives: record the visit with money owed
  await page.click('.tab:has-text("আজ")');
  const todayItem = page.locator('main .item', { hasText: 'নমুনা রোগী ৮' });
  await todayItem.locator('button:has-text("এসেছেন")').click();
  await page.fill('#v-total', '3000');
  await page.fill('#v-paid', '1000');
  await page.click('.modal button:has-text("সেভ করুন")');
  await page.waitForTimeout(200);
  await page.click('.tab:has-text("রোগী")');
  const row = page.locator('main .item', { hasText: 'নমুনা রোগী ৮' });
  ok('visit creates the patient with the amount owed', (await row.textContent()).includes('বাকি ৳২,০০০'));
  await row.click();
  await page.waitForSelector('.modal table');
  await shot('06-patient');
  await page.click('.modal button:has-text("বন্ধ")');

  // 6. settings: new name and colour reach the booking page
  await page.click('.tab:has-text("সেটিংস")');
  await shot('07-settings');
  const name = page.locator('.card', { hasText: 'ক্লিনিকের পরিচয়' }).locator('input').first();
  await name.fill('হাসি ডেন্টাল');
  await page.click('.sw >> nth=4');
  await page.click('.savebar button:has-text("সেভ করুন")');
  await page.waitForTimeout(200);
  await page.goto(BASE + 'app/book.html?c=demo');
  await page.waitForSelector('form.card');
  ok('booking page uses the new name', (await page.textContent('h1')).includes('হাসি ডেন্টাল'));
  ok('…and the new colour', (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim())) === '#7C3AED');

  // 7. desktop view
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(BASE + 'app/#followups');
  await page.waitForSelector('main .item');
  await shot('08-desktop-followups');

  ok('no script errors', !errors.length, errors.join(' | '));
  ok('no alert() ran', !dialogs.some((d) => d === '1'), dialogs.join(' | '));
  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
