// Opens every screen of one role in ?demo in a real browser, taps every button once (not the buttons inside the sheet it opens), and writes down what is broken.
//   node tests/walk.mjs <role> <out folder> [app folder]     PW_CORE = playwright-core folder, PW_CHROME = Chrome or Edge
// The checks are the ones the laptop release walk used by hand for 3.11.0 (sweep.js). tests/walk-compare.mjs then reports only the faults that main does not have.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [role, outArg, rootArg] = process.argv.slice(2);
if (!role || !outArg) { console.error('usage: node tests/walk.mjs <role> <out folder> [app folder]'); process.exit(2); }
const ROOT = resolve(rootArg || fileURLToPath(new URL('../', import.meta.url))), OUT = resolve(outArg), TABS = Number(process.env.WALK_TABS || 4);
const { chromium } = createRequire(import.meta.url)(process.env.PW_CORE || 'playwright-core');
mkdirSync(OUT, { recursive: true });

// The main screens. One that no longer opens fails the check, so take a screen off this list when it is removed on purpose.
const START = ['#home', '#calendar', '#calendar/notices', '#stock', '#more', '#tasks', '#money', '#money/review', '#money/ops', '#payex', '#kpis', '#manage/kpis', '#bookings', '#bookings/all', '#guests', '#inbox', '#reply',
  '#reply/templates', '#reports', '#bills', '#expenses', '#payrates', '#system', '#analytics', '#weather', '#supply', '#help', '#search', '#messages', '#ask', '#staffqr', '#pricing', '#pricing/rates', '#pricing/advisor'];
const MAX_SCREENS = 100;
const NOW = process.env.WALK_NOW || new Date().toISOString().slice(0, 11) + '02:00:00Z';   // one fixed moment (10 AM Manila), so the same code always draws the same picture

/* runs in the page: every fault on the screen as it stands */
function check() {
  const out = [], w = document.documentElement.clientWidth, text = document.body.innerText;
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const name = (e) => e.tagName + '.' + String(typeof e.className === 'string' ? e.className : '').split(' ').slice(0, 2).join('.') + ' "' + (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 45) + '"';
  for (const m of text.match(/.{0,30}(\bundefined\b|\bNaN\b|\bnull\b|Invalid Date|\[object Object\]).{0,30}/g) || []) out.push('BROKEN TEXT ' + m);
  if (document.documentElement.scrollWidth > w + 1) out.push('TOO WIDE ' + location.hash.replace(/\d+/g, '#') + ' is ' + document.documentElement.scrollWidth + ' on ' + w);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const p = n.parentElement; if (!p || !n.textContent.trim() || !vis(p)) continue;
    const r = p.getBoundingClientRect(); if (r.right < 0 || r.left > w) continue;
    const size = parseFloat(getComputedStyle(p).fontSize); if (size < 12.95 && !p.closest('.sr,.sr-only,.vh')) out.push('SMALL TEXT ' + size + ' px ' + name(p));
    for (const m of n.textContent.matchAll(/[A-Za-z]{2,}/g)) {
      const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length);
      if (new Set([...g.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1) out.push('BROKEN WORD ' + m[0] + ' in ' + name(p));
    }
  }
  for (const e of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=switch]')) {
    if (!vis(e) || e.disabled) continue;
    const t = /^(checkbox|radio|file)$/.test(e.type) && e.closest('label') || e, r = t.getBoundingClientRect();
    if (r.right < 0 || r.left > w || (r.height >= 43.5 && r.width >= 43.5)) continue;
    t.scrollIntoView({ block: 'center', inline: 'nearest' });   // a pseudo-element may make the tap area larger: try 21 px each way
    const b = t.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    const hit = (px, py) => { const h = document.elementFromPoint(px, py); return !!h && (h === t || t.contains(h) || !!(h.closest('label') && h.closest('label').contains(t))); };
    if (!(hit(x, y - 21) && hit(x, y + 21) && hit(Math.max(1, x - 21), y) && hit(Math.min(w - 1, x + 21), y))) out.push('SMALL TAP ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + name(e));
  }
  for (const e of document.querySelectorAll('body *')) {
    if (!vis(e)) continue;
    if (e.tagName === 'IMG' && e.complete && !e.naturalWidth) out.push('BROKEN PICTURE ' + e.className);
    if (e.childElementCount || !e.textContent.trim()) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (/hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && r.width > 2) out.push('CUT OFF ' + name(e));
    if (r.right > w + 1 && r.left < w) { let p = e.parentElement; while (p && p !== document.body && !/auto|scroll/.test(getComputedStyle(p).overflowX)) p = p.parentElement; if (!p || p === document.body) out.push('OFF SCREEN ' + name(e)); }
  }
  // the admin/owner Today quick actions ("Message <name>" ran past its button at 360/390 in 3.11.11): nothing inside spills out of the button
  for (const e of document.querySelectorAll('.AD_qa')) if (vis(e) && e.scrollWidth > e.clientWidth + 1) out.push('SPILLS OUT ' + e.scrollWidth + ' in ' + e.clientWidth + ' ' + name(e));
  // two pieces of text in one calendar day must never sit on each other (3.11.0 put the guest's name on the date)
  for (const day of document.querySelectorAll('.cal .d')) {
    if (!vis(day)) continue;
    const words = [], tw = document.createTreeWalker(day, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) { if (!n.textContent.trim() || !vis(n.parentElement) || n.parentElement.closest('.sr')) continue; const g = document.createRange(); g.selectNodeContents(n); words.push([n.textContent.trim(), g.getBoundingClientRect()]); }
    for (const [i, [a, p]] of words.entries()) for (const [b, q] of words.slice(i + 1)) if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3) out.push('TEXT ON TEXT in the calendar: ' + a.replace(/\d+/, '#') + ' and ' + b);
  }
  return out;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => {
  let f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); r.end(); return; }
  try { r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); } catch { r.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME });

const faults = {}, pictures = {}, screens = [], errors = [];
const add = (fault, where) => { (faults[fault] ||= []).includes(where) || faults[fault].push(where); };
const queue = START.map((hash) => ({ hash })), known = new Set(START), tapped = new Set();   // tapped: a button is tapped once per role, on the first screen that shows it
let busy = 0, taps = 0;

async function tab() {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, reducedMotion: 'reduce', timezoneId: 'Asia/Manila', locale: 'en-PH' });
  await ctx.route('**/*', (r) => (/^(data|blob):/.test(r.request().url()) || r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await ctx.clock.setFixedTime(new Date(NOW));
  let p = null, at = '';
  const fresh = async () => {   // a new page for every look, so nothing one tap started can leak into the next
    if (p) await p.close(); p = await ctx.newPage(); const here = at;
    p.on('pageerror', (e) => add('SCRIPT ERROR ' + e.message.slice(0, 160), here));
    p.on('response', (r) => { if (r.status() >= 400) add('MISSING FILE ' + new URL(r.url()).pathname, here); });
  };
  /* drawn and still: the page has words, its fonts, and has not changed for 150 ms (3 s at most) */
  const still = () => p.waitForFunction(() => document.body && document.body.innerText.trim()).then(() => p.evaluate(async () => {
    await document.fonts.ready; let last = '', same = 0; const end = performance.now() + 3000;
    while (performance.now() < end && same < 3) { const now = document.body.innerHTML; same = now === last ? same + 1 : 0; last = now; await new Promise((r) => setTimeout(r, 50)); }
  }));
  const open = async (hash) => { await fresh(); await p.goto(BASE + '/index.html?demo&role=' + role + hash); await still(); await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); return Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })); }); };
  const look = async (where) => { for (const f of await p.evaluate(check)) add(f, where); };
  while (queue.length || busy) {
    const job = queue.shift(); if (!job) { await new Promise((r) => setTimeout(r, 50)); continue; }
    busy++; at = job.hash + (job.key ? ' > ' + job.key : '');
    try {
      await open(job.hash);
      if (job.key) {
        taps++;
        const done = await p.evaluate((i) => { const e = document.querySelectorAll('button,[data-a]')[i]; if (e) e.click(); return !!e; }, job.index);
        if (!done) throw new Error('the button was gone when the screen opened again');
        for (let i = 0; ; i++) try { await still(); await look(at); break; } catch (e) { if (i === 3) throw e; await p.waitForTimeout(300); }   // again when the tap opened another page
      } else {
        const landed = await p.evaluate(() => location.hash);
        for (const h of await p.$$eval('a[href^="#"]', (a) => a.map((x) => x.getAttribute('href')))) if (h.length > 1 && !/^#(door|v-|main)/.test(h) && !known.has(h)) { known.add(h); if (known.size > MAX_SCREENS) errors.push('more than ' + MAX_SCREENS + ' screens: raise MAX_SCREENS'); else queue.push({ hash: h }); }
        if (landed === job.hash || !known.has(landed)) {
          screens.push(job.hash);
          const file = (job.hash.slice(1).replace(/[^\w-]/g, '_') || 'home') + '.png', shot = await p.screenshot({ path: join(OUT, file), fullPage: true, animations: 'disabled' });
          pictures[job.hash] = { file, sha: createHash('sha256').update(shot).digest('hex') };
          await look(at);
          const keys = await p.evaluate(() => { const k = new Map(); [...document.querySelectorAll('button,[data-a]')].forEach((e, i) => { if (!e.checkVisibility() || e.disabled || e.closest('a')) return; const key = ((e.closest('section.view,dialog') || {}).id || 'frame') + ' ' + (e.getAttribute('data-a') || e.getAttribute('data-act') || (String(e.className).split(' ')[0] + ' ' + e.innerText.trim().slice(0, 20))).replace(/\d+/g, '#'); if (!k.has(key)) k.set(key, i); }); return [...k]; });
          for (const [key, index] of keys) if (!tapped.has(key)) { tapped.add(key); queue.push({ hash: job.hash, key, index }); }
        }
      }
    } catch (e) { if ((job.tries = (job.tries || 0) + 1) < 3) queue.push(job); else errors.push(at + ': ' + e.message.split('\n')[0]); } finally { busy--; }
  }
  await ctx.close();
}
// Door codes (draft): states that show only on a day sheet or with ?demo&door=<state> (and ?demo&lock=<state> for the lock card on top of the history), pictured once each for a person to look at.
// Their faults count like any other. [name, query, hash, the element to scroll to, the fold to open, a button to tap first (or a list of steps, 'pick:<file box>' picks a made-up receipt)]. Folds stay as the app leaves them unless named.
const DAY0 = new Date(Date.parse(NOW) + 8 * 3600000).toISOString().slice(0, 10), DOOR_DAY = '#calendar/' + DAY0;
const DOOR_DAY1 = '#calendar/' + new Date(Date.parse(NOW) + 32 * 3600000).toISOString().slice(0, 10); // the next day: a stay arriving tomorrow (?door=waiting-ready)
const EXTRA = {
  owner: [['door-set', '&door=set', DOOR_DAY, '#DC_card'], ['door-send', '&door=send', DOOR_DAY, '#DC_card'], ['door-wait', '&door=wait', DOOR_DAY, '#DC_card'], ['door-offline', '&door=offline', DOOR_DAY, '#DC_card'], ['door-clash', '&door=clash', DOOR_DAY, '#DC_card'], ['door-off', '&door=off', DOOR_DAY, '#DC_card'],
    ['door-done', '&door=done', DOOR_DAY, '#DC_card'], ['door-done-more', '&door=done', DOOR_DAY, '#DC_card', '#DC_card details[data-tc="dcmore"]'], ['door-change', '&door=send', DOOR_DAY, '#DC_card', '#DC_card details[data-tc="dcmore"]', '[data-dc="change"]'],
    ['door-history', '&door=done', '#doorcode/demo-stay-2', '#v-doorcode .DC_hist'], ['door-history-low', '&door=send&lock=low', '#doorcode/demo-stay-2', '#v-doorcode .DC_hist'], ['door-history-down', '&door=offline&lock=down', '#doorcode/demo-stay-2', '#v-doorcode .DC_hist'],
    ['door-needs', '&door=set&alerts=calm', '#home', '[data-bkey^="door:"]'], ['do-now', '&door=set', '#home', '#NY_card .NA_act'], ['door-off', '&door=off', DOOR_DAY, ''],
    ['door-started-ready', '&door=started-ready', DOOR_DAY, '#DC_card'], ['door-allow-now', '&door=allow-now', DOOR_DAY, '#DC_card', null, '[data-dc="allow"]'], ['door-waiting-ready', '&door=waiting-ready', DOOR_DAY1, '#DC_card'],
    // 3.11.12: the Door code row on the guest cards (Calendar Now and Next, admin Today)
    ['door-guest-next', '&door=wait', '#calendar', '#next'], ['door-guest-set', '&door=set', '#calendar', '#next'], ['door-guest-now-nocode', '&door=now-nocode', '#calendar', '#house'],
    ['door-guest-now-removed', '&door=now-removed', '#calendar', '#house'], ['door-guest-today', '&door=wait', '#home', '.AD_next'],
    // receipts to stock (demo.js, ?demo&rcpt=)
    ['receipt-check', '&rcpt=nodate', '#supply', '.S_head', null, 'pick:[data-sfile="receipt"]'], ['receipt-auto', '&rcpt=auto', '#supply', '.S_head', null, 'pick:[data-sfile="receipt"]'], ['receipt-again', '&rcpt=again', '#supply', '[data-s-twice]', null, 'pick:[data-sfile="receipt"]'],
    ['expense-year', '&rcpt=year', '#expenses/add', '', null, ['[data-e="chooser"]', 'pick:input.E_file']], ['scan-again', '&rcpt=again', '#expenses', '.RC_amber', null, ['[data-e="scan"]', 'pick:input.E_file']]],
  admin: [['door-send', '&door=send', DOOR_DAY, '#DC_card'], ['door-auto', '&door=auto', DOOR_DAY, '#DC_card'], ['door-guest-today-now', '&door=done', '#home', '.AD_now'], ['door-guest-offline', '&door=offline', '#calendar', '#next']],
  cleaner: [['door-ready', '&door=ready', '#home', '.DC_s7', '.S7_ready'], ['door-waiting', '&door=waiting', '#home', '.DC_s7', '.S7_ready'], ['door-tested', '&door=tested', '#home', '.DC_s7', '.S7_ready'], ['door-failed', '&door=failed', '#home', '.DC_s7', '.S7_ready'], ['door-opening', '&door=opening', '#home', '.DC_s7', '.S7_ready'],
    // 3.11.12 (owner 24 Dec, "staff should also see the door code"): the cleaner's view-only Door code row on the Calendar Now and Next cards
    ['door-guest-cleaner-now', '&door=wait', '#calendar', '#house'], ['door-guest-cleaner-next', '&door=wait', '#calendar', '#next'], ['door-guest-cleaner-send', '&door=send', '#calendar', '#next'], ['door-guest-cleaner-set', '&door=set', '#calendar', '#next']] };
async function extras() {
  const list = EXTRA[role] || []; if (!list.length) return;
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, reducedMotion: 'reduce', timezoneId: 'Asia/Manila', locale: 'en-PH' });
  await ctx.route('**/*', (r) => (/^(data|blob):/.test(r.request().url()) || r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await ctx.clock.setFixedTime(new Date(NOW));
  for (const [name, q, hash, sel, fold, tapSel] of list) {
    const p = await ctx.newPage(), at = 'extra ' + name;
    p.on('pageerror', (e) => add('SCRIPT ERROR ' + e.message.slice(0, 160), at));
    try {
      await p.goto(BASE + '/index.html?demo&role=' + role + q + hash); await p.waitForFunction(() => document.body && document.body.innerText.trim()); await p.waitForTimeout(1200);
      if (fold) { await p.evaluate((f) => { document.querySelectorAll(f).forEach((d) => { d.open = true; }); }, fold); await p.waitForTimeout(300); }
      for (const step of [].concat(tapSel || [])) {
        const pick = step.startsWith('pick:'), b = pick ? p.locator(step.slice(5)).last() : p.locator(step).first();
        if (!(await b.count())) { add('MISSING ' + step, at); continue; }
        if (!pick) { await b.click(); await p.waitForTimeout(500); continue; }
        const png = await p.evaluate(() => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 300; c.height = 400; x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 400); x.fillStyle = '#222'; x.font = '20px monospace'; ['SAMPLE MART', '', 'HAND SOAP    1', 'TISSUE 12S   2', '', 'THANK YOU'].forEach((t, i) => x.fillText(t, 40, 60 + i * 40)); return c.toDataURL('image/png').split(',')[1]; });
        await b.setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await p.waitForTimeout(1500);
      }
      await p.evaluate((s) => { const t = s && document.querySelector(s); if (t) t.scrollIntoView({ block: 'start' }); }, sel); await p.waitForTimeout(300);
      if (sel && !(await p.evaluate((s) => !!document.querySelector(s), sel))) add('MISSING ' + sel, at);
      if (hash.startsWith('#doorcode/') && (await p.evaluate(() => location.hash)) !== hash) add('DEEP LINK ' + hash + ' landed on ' + (await p.evaluate(() => location.hash)), at); // a cold open of the address shows the history itself
      await p.screenshot({ path: join(OUT, name + '.png'), animations: 'disabled' });
      for (const f of await p.evaluate(check)) add(f, at);
    } catch (e) { errors.push(at + ': ' + e.message.split('\n')[0]); }
    await p.close();
  }
  await ctx.close();
}
const t0 = Date.now();
await Promise.all(Array.from({ length: TABS }, tab));
await extras();
await browser.close(); server.close();
writeFileSync(join(OUT, 'walk.json'), JSON.stringify({ role, start: START, screens: screens.sort(), taps, faults, pictures, errors }, null, 1));
console.log(`${role}: ${screens.length} screens, ${taps} taps, ${Object.keys(faults).length} faults, ${Math.round((Date.now() - t0) / 1000)} s`);
if (errors.length || screens.length < 5) { console.error('The walk did not finish:\n' + (errors.slice(0, 10).join('\n') || 'fewer than 5 screens opened')); process.exit(1); }
