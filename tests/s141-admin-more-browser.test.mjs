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
    await page.evaluate((g) => { document.querySelector('#v-more details.AD_g[data-g="' + g + '"] > summary').click(); window.dispatchEvent(new Event('resize')); }, ids[0]);
    await page.waitForTimeout(300);
    assert.deepEqual(await open(), [ids[0]], 'a group tapped together with a redraw stays open');
  } finally { await b.close(); server.close(); }
});
