// Edit booking, lane B (3.4.72): measures every sheet state at 375 px, light and dark, in a real browser. Modelled on docs/booking-edit-20261201/mockup/shoot.cjs.
// Not part of `npm test` (it needs a browser). Run once, nothing else in parallel:
//   node tests/BK_measure.js            (PWEXE=<chromium exe> to override the browser; PWLIB=<playwright dir> to override the library)
// Checks per state and scheme: font sizes (only 13, 15, 17, 22 px), touch targets under 44 px, wrapped or clipped buttons, unequal button groups, overlapping siblings.
// Exit code 0 when every state is clean, 1 otherwise. Writes tests/BK_measure.out.json next to this file.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PWLIB = process.env.PWLIB || 'D:/Claude/Projects/Cascade/ad-rel/node_modules/playwright';
const EXE = process.env.PWEXE || 'C:/Users/Lloyd/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe';
const { chromium } = require(PWLIB);
const SIZES = [13, 15, 17, 22];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };

// the page: tokens, styles, the sheet's own css, icons, the lib and the sheet, with a demo host
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/record/R_payments.css"><link rel="stylesheet" href="/record/R_record.css"><link rel="stylesheet" href="/manage/N_manage.css"><link rel="stylesheet" href="/booking/BK_booking.css">
<script src="/theme.js"></script></head><body><div id="app"></div>
<script src="/icons.js"></script><script src="/booking/BK_lib.js"></script><script src="/booking/BK_booking.js"></script></body></html>`;

// the states: [name, role, booking key, steps]; a step is ['click', action, value]
const STATES = [
  ['a-stay', 'owner', 'two', []],
  ['b-stay-preview', 'owner', 'two', [['click', 'night-more']]],
  ['c-saved', 'owner', 'two', [['click', 'night-more'], ['click', 'save']]],
  ['d-guests', 'owner', 'two', [['click', 'tab', 'guests']]],
  ['e-charges', 'owner', 'two', [['click', 'tab', 'charges']]],
  ['f-cancel', 'owner', 'two', [['click', 'cancel-open']]],
  ['g-cancelled', 'owner', 'canc', []],
  ['h-pending', 'owner', 'pend', []],
  ['i-airbnb', 'owner', 'air', []],
  ['j-staff-guests', 'cleaner', 'two', []],
  ['k-charge-sheet', 'owner', 'two', [['click', 'tab', 'charges'], ['click', 'charge-open', 'charge']]],
  ['l-add-companion', 'owner', 'two', [['click', 'tab', 'guests'], ['click', 'comp-add']]]
];

function serve() {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      if (u === '/__bk.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
      const f = path.join(ROOT, u);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
    }).listen(0, '127.0.0.1', () => resolve(s));
  });
}

// runs in the page: returns the findings for the open sheet
function inspect(SIZES) {
  const sheet = document.getElementById('bk-sheet'); const out = { fonts: {}, small: [], wrapped: [], clipped: [], unequal: [], overlap: [], words: 0 };
  if (!sheet) { out.missing = true; return out; }
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('.sr'); };
  const label = (e) => (e.getAttribute('data-bk') || e.getAttribute('class') || e.tagName).toString().slice(0, 40) + ':' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24);
  sheet.querySelectorAll('*').forEach((e) => {
    if (!vis(e)) return;
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const px = Math.round(parseFloat(getComputedStyle(e).fontSize) * 100) / 100; out.fonts[px] = (out.fonts[px] || 0) + 1;
  });
  out.badFonts = Object.keys(out.fonts).map(Number).filter((p) => !SIZES.includes(Math.round(p)));
  sheet.querySelectorAll('button, a[href], [role="tab"], [role="option"], select, input:not([type="hidden"]), textarea, summary').forEach((e) => {
    const holder = e.classList.contains('BK_pick') ? e.parentElement : e.closest('.input, .field > select, label') && !e.matches('button, a') ? (e.closest('.input') || e) : e;
    if (!vis(holder)) return;
    const r = holder.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) out.small.push(label(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  });
  sheet.querySelectorAll('button.btn, a.btn, .N_tab, .chip').forEach((e) => {
    if (!vis(e)) return;
    const cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3, pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const ys = new Set(); const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach((q) => { if (q.width > 1) ys.add(Math.round(q.top / (lh * 0.6))); }); }
    if (ys.size > 1) out.wrapped.push(label(e));
    if (e.scrollWidth > e.clientWidth + 1) out.clipped.push(label(e));
  });
  if (document.documentElement.scrollWidth > window.innerWidth + 1) out.clipped.push('page scrolls sideways ' + document.documentElement.scrollWidth);
  sheet.querySelectorAll('.BK_two, .BK_one, .N_seg, .RB_two').forEach((g) => {
    const kids = [...g.children].filter(vis); if (kids.length < 2) return;
    const hs = kids.map((k) => Math.round(k.getBoundingClientRect().height)), ws = kids.map((k) => Math.round(k.getBoundingClientRect().width));
    if (Math.max(...hs) - Math.min(...hs) > 1) out.unequal.push(g.className + ' heights ' + hs.join('/'));
    if (g.matches('.BK_two, .N_seg') && Math.max(...ws) - Math.min(...ws) > 2) out.unequal.push(g.className + ' widths ' + ws.join('/'));
  });
  sheet.querySelectorAll('*').forEach((p) => {
    if (p.closest('svg')) return;
    const kids = [...p.children].filter((k) => vis(k) && !(k instanceof SVGElement) && !['absolute', 'fixed', 'sticky'].includes(getComputedStyle(k).position));
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 1 && oy > 1) out.overlap.push(label(kids[i]) + ' x ' + label(kids[j]));
    }
  });
  out.words = (document.getElementById('bk-body').innerText || '').trim().split(/\s+/).filter(Boolean).length;
  return out;
}

(async () => {
  const srv = await serve(), port = srv.address().port, base = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch({ executablePath: EXE });
  const results = []; let bad = 0;
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, colorScheme: scheme });
    const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    for (const [name, role, key, steps] of STATES) {
      await page.goto(base + '/__bk.html'); await page.waitForTimeout(120);
      await page.evaluate(([role, key]) => {
        const L = window.BK_lib, B = window.BK_Booking; L.demoReset(); L.demoSetRole(role);
        B.setHost(() => ({ client: null, demo: true, role, propertyId: 'p1', toast() {}, navigate() {}, onChanged() {}, closeSheet() {} }));
        B.open({ bookingId: L.ID[key] });
      }, [role, key]);
      await page.waitForTimeout(250);
      for (const st of steps) {
        await page.evaluate(([a, v]) => window.BK_Booking._on('click', { target: { closest: () => ({ tagName: 'BUTTON', getAttribute: (k) => (k === 'data-bk' ? a : k === 'data-v' ? (v == null ? null : String(v)) : null) }) } }), [st[1], st[2]]);
        await page.waitForTimeout(250);
      }
      await page.waitForTimeout(150);
      const r = await page.evaluate(inspect, SIZES);
      const issues = [].concat(r.missing ? ['sheet missing'] : [], (r.badFonts || []).map((p) => 'font ' + p + 'px'), r.small.map((x) => 'target<44 ' + x), r.wrapped.map((x) => 'wrapped ' + x), r.clipped.map((x) => 'clipped ' + x), r.unequal.map((x) => 'unequal ' + x), r.overlap.map((x) => 'overlap ' + x), errs.splice(0).map((x) => 'pageerror ' + x));
      bad += issues.length; results.push({ scheme, state: name, fonts: r.fonts, words: r.words, issues });
      console.log((issues.length ? 'FAIL ' : 'ok   ') + scheme.padEnd(5) + name.padEnd(18) + 'fonts ' + Object.keys(r.fonts).join('/') + '  words ' + r.words + (issues.length ? '\n       ' + issues.join('\n       ') : ''));
    }
    await page.close();
  }
  await browser.close(); srv.close();
  fs.writeFileSync(path.join(__dirname, 'BK_measure.out.json'), JSON.stringify(results, null, 1));
  console.log(bad ? bad + ' issue(s)' : 'all states clean');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
