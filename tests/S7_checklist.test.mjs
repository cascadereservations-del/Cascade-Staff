// S7 (2026-12-18): the checklist's fun progress bar (rabbit, ☂️ / 👒 gear, 🐢 when the report runs late) and the owner rule
// that names come from roles and registered accounts, never typed into the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8');

const cut = (from, to) => {
  const i = html.indexOf(from), j = html.indexOf(to, i);
  if (i < 0 || j < 0) throw new Error('page text not found: ' + from);
  return html.slice(i, j);
};
// The pure RB_ functions, run on their own (no page globals needed).
const RB = new Function(cut('const RB_LATE_AFTER_HOURS', 'let RB_stay = null;')
  + '\nreturn { RB_LATE_AFTER_HOURS, RB_RAIN_PCT, RB_HOT_C, RB_WX_TTL_MS, RB_GSC, RB_total, RB_isRainCode, RB_gear, RB_pickDay, RB_departAt, RB_isLate, RB_view };')();
const S7_CSS = cut('S7 FUN PROGRESS BAR (owner-approved', '/* ═══', );
const css = cut(':root { --rb-h: 46px; }', 'FEATURE GUIDE');

const at = iso => Date.parse(iso);
const stay = (o = {}) => Object.assign({ kind: 'checkout', checkout_date: '2026-12-19', checkout_time: '12:00:00' }, o);

test('S7 markup: one overall bar with role="progressbar", above the bottom nav bar, nothing tappable', () => {
  const m = /<div id="rb-wrap">([\s\S]*?)<\/div>\s*<\/div>\s*<div id="nav-cue"/.exec(html);
  assert.ok(m, 'the fun bar sits right before the nav cue and the bottom bar');
  const bar = m[1];
  assert.match(bar, /class="runbar" id="rb-bar" role="progressbar" aria-label="Cleaning steps done" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="0 of 0 steps done"/);
  assert.match(bar, /<span class="drops" aria-hidden="true">(<i><\/i>){6}<\/span>/);
  assert.match(bar, /<i class="rfill" id="rb-fill" style="width:0%"><i class="sheen"><\/i><\/i>/);
  assert.match(bar, /<span class="flag" aria-hidden="true">🏁<\/span>/);
  assert.match(bar, /<span class="runner" id="rb-runner" style="left:0%" aria-hidden="true"><span class="dust" aria-hidden="true">(<i><\/i>){3}<\/span><span class="rb" id="rb-who">🐇<\/span><span class="gear" id="rb-gear"><\/span><\/span>/);
  assert.doesNotMatch(bar, /<button|<a |<input|tabindex/, 'nothing tappable added');
  assert.ok(html.indexOf('id="rb-wrap"') < html.indexOf('<nav id="bottom-bar"'));
  assert.equal((html.match(/role="progressbar"/g) || []).length, 1, 'one fun bar; the phase bars stay as they were');
  for (let p = 0; p < 7; p++) assert.match(html, new RegExp(`<div class="phase-progress-bar" id="p${p}-progress"></div>`));
});

test('S7 CSS: the bar takes its own room (container, cue and toasts move up), pointer-events none, text 13px+, page tokens, reduced motion off', () => {
  assert.ok(S7_CSS.length > 0);
  assert.match(css, /#phase-container \{ bottom: calc\(var\(--bottom-bar-height\) \+ var\(--rb-h\)\); \}/);
  assert.match(css, /#nav-cue \{ bottom: calc\(var\(--bottom-bar-height\) \+ var\(--rb-h\)\); \}/);
  assert.match(css, /#toast-area \{ bottom: calc\(var\(--bottom-bar-height\) \+ var\(--rb-h\) \+ var\(--space-4\)\); \}/);
  assert.match(css, /#rb-wrap \{[^}]*bottom: var\(--bottom-bar-height\)[^}]*pointer-events: none;/);
  for (const [, px] of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(px) >= 13, 'font-size ' + px + 'px');
  assert.match(css, /var\(--earthen-gold\)/); assert.match(css, /var\(--warning-bg\)/); assert.match(css, /var\(--info\)/);
  for (const k of ['rb-hop', 'rb-sheen', 'rb-puff', 'rb-drop', 'rb-glow', 'rb-crawl']) assert.match(css, new RegExp(`@keyframes ${k} `));
  const rm = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(rm, 'a reduced-motion block');
  assert.match(rm[1], /#rb-wrap \.sheen, #rb-wrap \.dust, #rb-wrap \.drops, #rb-wrap \.runbar\.rain \.drops \{ display: none; \}/);
  assert.match(rm[1], /#rb-wrap \.rb, #rb-wrap \.gear, #rb-wrap \.runbar\.late \.rb, #rb-wrap \.runbar\.sun \.gear \{ animation: none; \}/);
  assert.match(rm[1], /#rb-wrap \.rfill, #rb-wrap \.runner \{ transition: none; \}/);
});

test('S7 steps: the fun bar sums the same counts as the phase bars, clamped', () => {
  assert.match(html, /function calcProgress\(phase\) \{\n  const c = calcCounts\(phase\);/);
  assert.match(html, /const counts = RB_total\(Array\.from\(\{ length: PHASE_COUNT \}, \(_, i\) => calcCounts\(i\)\)\);/);
  assert.match(html, /bar\.style\.width = pct \+ '%';\n  \}\);\n  try \{ RB_render\(\); \}/, 'every progress update redraws the fun bar');
  assert.deepEqual(RB.RB_total([{ done: 2, total: 5 }, { done: 4, total: 4 }, { done: 0, total: 0 }]), { done: 6, total: 9, pct: 67 });
  assert.deepEqual(RB.RB_total([{ done: 9, total: 3 }, { done: -1, total: 2 }]), { done: 3, total: 5, pct: 60 });
  assert.deepEqual(RB.RB_total([]), { done: 0, total: 0, pct: 0 });
});

test('S7 gear: ☂️ at 50% rain chance or a rain code; 👒 at 33 °C+ with no rain; nothing without a forecast', () => {
  const { RB_gear: g } = RB;
  assert.equal(RB.RB_RAIN_PCT, 50); assert.equal(RB.RB_HOT_C, 33);
  assert.equal(g({ pop: 50, tmax: 30, code: 2 }), 'rain');
  assert.equal(g({ pop: 49, tmax: 30, code: 3 }), '');
  for (const code of [51, 61, 65, 80, 82, 95, 99]) assert.equal(g({ pop: 10, tmax: 30, code }), 'rain', 'code ' + code);
  for (const code of [0, 1, 2, 3, 45, 48, 70, 83, 94]) assert.equal(g({ pop: 10, tmax: 30, code }), '', 'code ' + code);
  assert.equal(g({ pop: 10, tmax: 33, code: 1 }), 'sun');
  assert.equal(g({ pop: 10, tmax: 32.9, code: 1 }), '');
  assert.equal(g({ pop: 70, tmax: 35, code: 1 }), 'rain', 'rain wins over heat');
  assert.equal(g({ pop: 10, tmax: 35, code: 63 }), 'rain');
  assert.equal(g({ pop: null, tmax: null, code: null }), '');
  assert.equal(g(null), '');
});

test('S7 weather: Open-Meteo for General Santos, today only, cached 30 minutes, silent on failure', () => {
  assert.deepEqual(RB.RB_GSC, { lat: 6.1164, lon: 125.1716 });
  assert.equal(RB.RB_WX_TTL_MS, 30 * 60000);
  assert.match(html, /https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=\$\{RB_GSC\.lat\}&longitude=\$\{RB_GSC\.lon\}`\n\s*\+ '&daily=precipitation_probability_max,temperature_2m_max,weathercode&timezone=Asia%2FManila&forecast_days=1'/);
  assert.match(html, /sessionStorage\.getItem\(RB_WX_KEY\)/);
  assert.match(html, /catch \{ \/\* offline or blocked: no gear \*\/ \}/);
  const json = { daily: { time: ['2026-12-18', '2026-12-19'], precipitation_probability_max: [20, 80], temperature_2m_max: [34, 30], weathercode: [1, 61] } };
  assert.deepEqual(RB.RB_pickDay(json, '2026-12-19'), { pop: 80, tmax: 30, code: 61 });
  assert.deepEqual(RB.RB_pickDay(json, '2026-12-18'), { pop: 20, tmax: 34, code: 1 });
  assert.equal(RB.RB_pickDay(json, '2026-12-20'), null, 'another day never stands in for today');
  assert.deepEqual(RB.RB_pickDay({ daily: { time: ['2026-12-18'], weather_code: [95] } }, '2026-12-18'), { pop: null, tmax: null, code: 95 });
  assert.equal(RB.RB_pickDay({}, '2026-12-18'), null);
  assert.equal(RB.RB_gear(RB.RB_pickDay(json, '2026-12-18')), 'sun');
});

test('S7 late: 🐢 only past the real departure time + 3 hours, not sent; an approved late check-out moves it; no time, no turtle', () => {
  const { RB_isLate: late } = RB;
  assert.equal(RB.RB_LATE_AFTER_HOURS, 3);
  assert.equal(late(stay(), at('2026-12-19T15:00:00+08:00'), false), false, 'exactly 3 hours is not late');
  assert.equal(late(stay(), at('2026-12-19T15:00:01+08:00'), false), true);
  assert.equal(late(stay(), at('2026-12-20T09:00:00+08:00'), true), false, 'a sent report is never late');
  const lateOut = stay({ checkout_time: '14:00' });   // the guest's approved late check-out never counts against the cleaner
  assert.equal(late(lateOut, at('2026-12-19T16:30:00+08:00'), false), false);
  assert.equal(late(lateOut, at('2026-12-19T17:00:01+08:00'), false), true);
  assert.equal(late(stay({ checkout_time: null }), at('2026-12-25T00:00:00+08:00'), false), false, 'no departure time: never the turtle');
  assert.equal(late(stay({ checkout_time: undefined }), at('2026-12-25T00:00:00+08:00'), false), false);
  assert.equal(late(stay({ kind: 'mid_stay' }), at('2026-12-25T00:00:00+08:00'), false), false);
  assert.equal(late(stay({ kind: 'block' }), at('2026-12-25T00:00:00+08:00'), false), false);
  assert.equal(late(null, at('2026-12-25T00:00:00+08:00'), false), false);
  assert.equal(late(stay({ checkout_date: 'soon' }), at('2026-12-25T00:00:00+08:00'), false), false);
  assert.equal(RB.RB_departAt(stay({ checkout_time: '9:30' })), at('2026-12-19T09:30:00+08:00'), 'Manila time whatever the phone zone');
  // The page feeds it the picked stay's own departure time, and resets it for a new report.
  assert.match(html, /RB_stay = b \? \{ kind: b\.kind, checkout_date: b\.checkout_date, checkout_time: b\.checkout_time \|\| null \} : null;/);
  assert.match(html, /function resetApp\(\) \{\n  RB_stay = null;/);
  assert.match(html, /const submitted = !!el\('success-screen'\)\?\.classList\.contains\('visible'\);/);
});

test('S7 view: rabbit by default, turtle when late, gear glyph and classes, a spoken count', () => {
  const { RB_view: v } = RB;
  assert.deepEqual(v({ done: 3, total: 12 }, '', false),
    { pct: 25, who: '🐇', glyph: '', cls: 'runbar', count: '3 of 12', valuetext: '3 of 12 steps done' });
  assert.deepEqual(v({ done: 3, total: 12 }, 'rain', false), { pct: 25, who: '🐇', glyph: '☂️', cls: 'runbar rain', count: '3 of 12', valuetext: '3 of 12 steps done' });
  assert.equal(v({ done: 3, total: 12 }, 'sun', false).glyph, '👒');
  assert.equal(v({ done: 3, total: 12 }, 'sun', false).cls, 'runbar sun');
  const t = v({ done: 12, total: 12 }, 'rain', true);
  assert.equal(t.who, '🐢'); assert.equal(t.cls, 'runbar late rain'); assert.equal(t.pct, 100);
  assert.equal(t.valuetext, '12 of 12 steps done, the report is running late');
  assert.equal(v({ done: 0, total: 0 }, '', false).pct, 0);
});

test('S7 names: no typed staff names in what the checklist shows (role words or registered accounts instead)', () => {
  // Visible text = the page with HTML, CSS and JS comments taken out.
  const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  const hits = visible.split('\n').filter(l => /Honey|Saning|Marifel/.test(l)).map(l => l.trim());
  // Allowed leftover: the tenured fast path's hire date is keyed by the sign-in name; the page has no account id or hire
  // date to key it by (employees.hire_date is not readable with a cleaner's token). It is a data key, never shown.
  assert.deepEqual(hits, ["const STAFF_HIRE_DATES = { 'Honey': '2026-05-07' };"]);
  assert.doesNotMatch(html, /<option value="Honey">/, 'the sign-in fallback is the accounts known on this phone');
  assert.match(html, /function N_addKnownLoginOptions\(\) \{/);
  assert.match(html, /wireAuthNameSelect\(\);\n  N_addKnownLoginOptions\(\);\n  restoreLastLogin\(\);/);
  assert.match(html, /'e\.g\. admin \/ property owner'/);
  assert.equal(html.split('An admin will check it.').length - 1, 12);
  // The follow-up answer value is a stored server answer, so it keeps its old words; only the button text changed.
  assert.match(html, /data-mf-answer="I sent the photo to Lloyd">I sent the photo to an admin<\/button>/);
});

test('S7 render: RB_render draws counts, rabbit or turtle and gear into the bar and asks for the weather', () => {
  const mk = () => { const a = {}; return { className: '', textContent: '', style: {}, classList: { contains: () => false }, setAttribute: (k, v) => { a[k] = v; }, attr: a }; };
  const els = { 'rb-bar': mk(), 'rb-fill': mk(), 'rb-runner': mk(), 'rb-who': mk(), 'rb-gear': mk(), 'rb-count': mk(), 'success-screen': mk() };
  const counts = [{ done: 5, total: 5 }, { done: 2, total: 4 }, { done: 3, total: 11 }, { done: 0, total: 0 }, { done: 0, total: 0 }, { done: 0, total: 0 }, { done: 0, total: 0 }];
  let asked = 0, timers = 0;
  const run = new Function('el', 'calcCounts', 'PHASE_COUNT', 'setInterval', 'RB_ask',
    cut('const RB_LATE_AFTER_HOURS', 'async function RB_loadWeather()').replace(/RB_loadWeather\(\);/, 'RB_ask();')
    + '\nreturn { render: RB_render, set: (s, w) => { RB_stay = s; RB_wx = w; } };');
  const api = run(id => els[id], i => counts[i], 7, () => { timers++; return 1; }, () => { asked++; });
  api.render();
  assert.equal(els['rb-count'].textContent, '10 of 20');
  assert.equal(els['rb-fill'].style.width, '50%'); assert.equal(els['rb-runner'].style.left, '50%');
  assert.equal(els['rb-bar'].attr['aria-valuenow'], '50'); assert.equal(els['rb-bar'].attr['aria-valuetext'], '10 of 20 steps done');
  assert.equal(els['rb-who'].textContent, '🐇'); assert.equal(els['rb-gear'].textContent, ''); assert.equal(els['rb-bar'].className, 'runbar');
  api.set(stay({ checkout_date: '2020-01-01' }), { pop: 90, tmax: 30, code: 61 });
  api.render();
  assert.equal(els['rb-who'].textContent, '🐢'); assert.equal(els['rb-gear'].textContent, '☂️'); assert.equal(els['rb-bar'].className, 'runbar late rain');
  els['success-screen'].classList.contains = () => true;
  api.render();
  assert.equal(els['rb-who'].textContent, '🐇', 'sent: the rabbit is back');
  assert.equal(timers, 1, 'one clock for the late check');
  assert.ok(asked >= 1);
});
