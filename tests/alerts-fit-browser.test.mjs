// Needs you on a small phone, in a real Chromium in ?demo mode: with a long guest name in every title no title is cut or printed over the line under it, and the line in the header is whole.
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

test('Needs you at 320 and 360: long names wrap, nothing is cut and no line is printed over another', { timeout: 90000 }, async () => {
  assert.ok(core && process.env.PW_CHROME && existsSync(process.env.PW_CHROME), 'Playwright or a browser was not found: set PW_CORE and PW_CHROME');
  const server = http.createServer((rq, rs) => {
    const u = decodeURIComponent(rq.url.split('?')[0]), f = join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT) || !existsSync(f) || f === ROOT) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); rs.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await core.chromium.launch({ executablePath: process.env.PW_CHROME, headless: true });
  try {
    for (const width of [320, 360]) for (const name of ['', 'Maria Alessandra Villanueva-Montecillo Delos Santos ']) {
      const page = await (await b.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'block' })).newPage();
      await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?demo&role=admin&notices=all#home');
      await page.waitForSelector('#NY_card .NA_row .t', { state: 'attached', timeout: 30000 });
      const r = await page.evaluate((long) => {
        const c = document.querySelector('#NY_card'), bad = [], box = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
        c.open = true; c.querySelectorAll('details').forEach((d) => { d.open = true; });
        const seen = [...c.querySelectorAll('.t')].filter((e) => e.getClientRects().length);
        if (long) seen.forEach((e) => { e.textContent = long + e.textContent; });
        for (const e of [...seen, ...[...c.querySelectorAll('.s')].filter((x) => x.getClientRects().length && getComputedStyle(x).display !== 'inline'), document.querySelector('#NY_pre')]) {
          const n = e.nextElementSibling, what = e.textContent.slice(-40);
          if (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + what);
          if (n && n.getClientRects().length && box(e).bottom > box(n).top + 3 && box(n).left < box(e).right) bad.push('printed over: ' + what);
        }
        return { n: seen.length, bad, wide: document.documentElement.scrollWidth - window.innerWidth };
      }, name);
      assert.ok(r.n >= 5, 'the rows are there: ' + r.n);
      assert.deepEqual(r.bad, [], width + ' px' + (name ? ', long names' : ''));
      assert.ok(r.wide <= 0, 'no sideways scroll at ' + width);
      await page.close();
    }
  } finally { await b.close(); server.close(); }
});
