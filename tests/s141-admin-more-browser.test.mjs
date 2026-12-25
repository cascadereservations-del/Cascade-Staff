// 3.8.5: a real Chromium against the real app in ?demo mode (no network, no storage): the admin More starts with every group closed, and opening a second group closes the first.
// Set PW_CORE and PW_CHROME to Playwright and a Chromium/Edge; a missing browser is a red test, not a skip.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const req = createRequire(import.meta.url);
let core = null; for (const p of [process.env.PW_CORE, 'playwright-core']) { if (!p) continue; try { core = req(p); break; } catch { /* next */ } }

test('admin More: all groups start closed; opening a second group closes the first', { timeout: 90000 }, async () => {
  assert.ok(core && process.env.PW_CHROME && existsSync(process.env.PW_CHROME), 'Playwright or a browser was not found: set PW_CORE and PW_CHROME');
  const server = http.createServer((rq, rs) => {
    const f = join(ROOT, decodeURIComponent(rq.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(rq.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !existsSync(f) || f === ROOT) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); rs.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await core.chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
  try {
    const page = await (await b.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' })).newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?demo&role=owner#more');
    await page.waitForSelector('#v-more details.AD_g', { timeout: 30000 });
    const open = () => page.$$eval('#v-more details.AD_g', (d) => d.filter((x) => x.open).map((x) => x.getAttribute('data-g')));
    const ids = await page.$$eval('#v-more details.AD_g', (d) => d.map((x) => x.getAttribute('data-g')));
    assert.ok(ids.length >= 2, 'at least two groups: ' + ids);
    assert.deepEqual(await open(), [], 'every group starts closed');
    await page.click('#v-more details.AD_g[data-g="' + ids[0] + '"] > summary');
    assert.deepEqual(await open(), [ids[0]], 'the first group opens');
    await page.click('#v-more details.AD_g[data-g="' + ids[1] + '"] > summary');
    await page.waitForFunction((g) => !document.querySelector('#v-more details.AD_g[data-g="' + g + '"]').open, ids[0]);
    assert.deepEqual(await open(), [ids[1]], 'opening the second closes the first');
    // 3.8.6: a redraw in the same task as the tap (phone: resize, data load) must not drop the group the person just opened
    await page.evaluate((g) => { document.querySelector('#v-more details.AD_g[data-g="' + g + '"] > summary').click(); window.dispatchEvent(new HashChangeEvent('hashchange')); }, ids[0]);
    await page.waitForTimeout(300);
    assert.deepEqual(await open(), [ids[0]], 'a group tapped together with a redraw stays open');
  } finally { await b.close(); server.close(); }
});

test('admin More and admin Today: a tap on every row opens its own screen (3.8.6, no bounce to Today)', { timeout: 240000 }, async () => {
  assert.ok(core && process.env.PW_CHROME && existsSync(process.env.PW_CHROME), 'Playwright or a browser was not found: set PW_CORE and PW_CHROME');
  const server = http.createServer((rq, rs) => {
    const f = join(ROOT, decodeURIComponent(rq.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(rq.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !existsSync(f) || f === ROOT) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); rs.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await core.chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
  try {
    const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })).newPage();
    const base = 'http://127.0.0.1:' + server.address().port + '/index.html?demo&role=admin';
    // door rows open a frame in the live app and only toast in demo: they are not a screen to assert here
    const tapOne = async (href, scope, back) => {
      await page.evaluate((a) => { const x = [...document.querySelectorAll(a.s + ' a.rowi, ' + a.s + ' a.HG_t')].find((e) => e.getAttribute('href') === a.h && !e.closest('[hidden]')); for (let d = x.parentElement; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true; x.scrollIntoView({ block: 'center' }); }, { s: scope, h: href });
      await page.locator(scope + ' :is(a.rowi, a.HG_t)[href="' + href + '"]:visible').first().tap({ timeout: 8000 });
      await page.waitForTimeout(250);
      const got = await page.evaluate(() => ({ hash: location.hash, on: [...document.querySelectorAll('section.view.on, .view.on')].map((e) => e.id) }));
      const key = href.slice(1).split('/')[0];
      assert.ok(got.hash.startsWith(href), href + ' stays on its own address, got ' + got.hash);
      assert.ok(!got.on.includes('v-home') && !got.on.includes('v-more') || key === 'home', href + ' opened a screen of its own, open views: ' + got.on);
      await page.goto(back); await page.waitForTimeout(150);
    };
    await page.goto(base + '#more'); await page.waitForSelector('#v-more details.AD_g', { timeout: 30000 });
    const rows = [...new Set(await page.$$eval('#v-more a.rowi[href^="#"]', (a) => a.map((x) => x.getAttribute('href'))))].filter((h) => !/^#door\b/.test(h));
    assert.ok(rows.length >= 15, 'the admin More has its rows: ' + rows.length);
    // 3.10.0 (board R6MMoney): Bills sits in the Money page's In Money rows, one tap under More > Money; nothing is lost
    assert.ok(rows.includes('#money'), 'Money is a row of the admin More (Bills is inside it)');
    for (const h of rows) { await page.goto(base + '#more'); await page.waitForSelector('#v-more details.AD_g'); await tapOne(h, '#v-more', base + '#more'); }
    await page.goto(base + '#home'); await page.waitForSelector('#v-home a.rowi', { state: 'attached' }); await page.waitForTimeout(500);
    const today = [...new Set(await page.$$eval('#v-home a.rowi[href^="#"], #v-home a.HG_t[href^="#"]', (a) => a.filter((x) => x.offsetParent !== null).map((x) => x.getAttribute('href'))))].filter((h) => !/^#door\b/.test(h));
    assert.ok(today.includes('#money'), 'the admin Today has its Log money tile (3.11.4)');
    await page.goto(base + '#money');
    await page.waitForSelector('#v-money a[href="#bills"]', { state: 'attached', timeout: 15000 }); // Bills opens from the Money page (In Money rows)
    for (const h of today) { await page.goto(base + '#home'); await page.waitForSelector('#v-home a.rowi', { state: 'attached' }); await page.waitForTimeout(500); await tapOne(h, '#v-home', base + '#home'); }
  } finally { await b.close(); server.close(); }
});

test('cleaner Today (3.10.0 board R6MCleaner): the pay card opens on the earned line, then its one pay button (Ask for, or Open your pay page)', { timeout: 90000 }, async () => {
  assert.ok(core && process.env.PW_CHROME && existsSync(process.env.PW_CHROME), 'Playwright or a browser was not found: set PW_CORE and PW_CHROME');
  const server = http.createServer((rq, rs) => {
    const f = join(ROOT, decodeURIComponent(rq.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(rq.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !existsSync(f) || f === ROOT) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); rs.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await core.chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
  try {
    const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?demo&role=cleaner#home');
    await page.waitForSelector('details.S7_pay', { state: 'attached', timeout: 30000 }); await page.waitForTimeout(800);
    // 3.10.0 (board R6MCleaner): the earned line first, then ONE button to the pay page (Ask for ₱… while something is left, else Open your pay page); no small link, no big amount block
    const out = await page.evaluate(() => { const d = document.querySelector('details.S7_pay'); d.open = true; const k = (s) => { const e = d.querySelector(s); return e ? e.getBoundingClientRect().top : -1; }; const btns = [...d.querySelectorAll('.S7_paybody a.btn')]; return { big: k('.S7_askamt'), link: k('.S7_link'), sum: k('.S7_sub'), btns: btns.length, btn: btns.length ? btns[0].getBoundingClientRect().top : -1, word: btns.length ? btns[0].textContent.trim() : '', earned: /^Total earned in /.test((d.querySelector('.S7_sub') || {}).textContent || '') }; });
    assert.ok(out.big < 0 && out.link < 0 && out.sum > 0 && out.btns === 1 && out.btn > out.sum && /^(Ask for \u20b1|Open your pay page)/.test(out.word), 'earned line, then one pay button: ' + JSON.stringify(out));
    assert.ok(out.earned, 'the first line is the earned line');
  } finally { await b.close(); server.close(); }
});

test('admin Today (3.8.6 item 10): Extra items card has Edit, no Done or Can\u2019t get; tick-and-remove calls the remove RPC; a row opens the edit sheet', { timeout: 90000 }, async () => {
  assert.ok(core && process.env.PW_CHROME && existsSync(process.env.PW_CHROME), 'Playwright or a browser was not found: set PW_CORE and PW_CHROME');
  const server = http.createServer((rq, rs) => {
    const f = join(ROOT, decodeURIComponent(rq.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(rq.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !existsSync(f) || f === ROOT) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); rs.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await core.chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
  try {
    const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true })).newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?demo&role=admin#home');
    await page.waitForSelector('[data-act="al-more"]', { state: 'attached', timeout: 30000 }); await page.evaluate(() => document.querySelector('[data-act="al-more"]').click()); // three levels: the requests are behind Show N more
    await page.waitForSelector('.RC_ireq', { state: 'attached', timeout: 30000 });
    await page.evaluate(() => { document.querySelector('.RC_ireq').closest('details.NY_ca, details.A_card').open = true; document.querySelector('.RC_ireq details').open = true; }); // 3.11.0 (board TodayAfter): the requests are one row that opens
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.RC_ireq [data-act="ireq-done"], .RC_ireq [data-act="ireq-no"]').count(), 0, 'no Done or Can\u2019t get on the card');
    assert.equal(await page.locator('.RC_ireq [data-act="ireq-edit"]').count(), 1, 'one Edit button');
    await page.locator('.RC_ireq [data-act="ireq-edit"]').tap(); await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-act="ireq-rm-sel"]').count(), 0, 'no Remove bar until a row is ticked');
    await page.locator('[data-act="ireq-pick"]').first().tap(); await page.waitForTimeout(300);
    assert.match(await page.locator('[data-act="ireq-rm-sel"]').innerText(), /Remove 1 request/);
    const tap = await page.evaluate(() => [...document.querySelectorAll('.RC_pick, .RC_editbtn, .RC_rowbtn')].map((e) => Math.round(e.getBoundingClientRect().height)));
    assert.ok(tap.every((h) => h >= 44), 'taps are 44 px or more: ' + tap);
    await page.locator('[data-act="ireq-row"]').first().tap(); await page.waitForTimeout(400);
    assert.match(await page.locator('#cs-h').innerText(), /Edit request/);
    assert.ok(await page.locator('[data-act="ireq-edit-save"]').count() && await page.locator('[data-act="ireq-rm-one"]').count(), 'Save and Remove are on the sheet');
  } finally { await b.close(); server.close(); }
});
