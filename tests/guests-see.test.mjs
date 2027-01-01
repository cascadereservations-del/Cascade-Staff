// 3.14.0: "See what guests see" on Today. The booking site and the guest guide open in the app's own frame; the guide opens signed in, from memory only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), app = read('app.js'), css = read('styles.css');
const CS = createRequire(import.meta.url)('../lib.js');
const TOK = 'ab'.repeat(32), tick = () => new Promise((r) => setTimeout(r, 0));

test('every role may open both pages, in the frame, and neither is a row in More', () => {
  for (const r of ['owner', 'admin', 'finance', 'cleaner', 'inspector', 'maintenance', 'supplies', 'laundry']) for (const k of ['booking', 'welcome']) {
    assert.ok(CS.doorAllowed(k, r), r + ' ' + k); assert.ok(CS.doorFramed(k, CS.layoutForRole(r), false), 'also with Trust this device off'); assert.ok(!CS.doorsForRole(r).includes(k)); }
  for (const r of ['guest', '', null]) assert.ok(!CS.doorAllowed('welcome', r));
});
test('the seed: staff only with a good answer, otherwise the guide as a guest finds it; never counted as a visit', () => {
  const s = CS.GV_seed({ ok: true, token: TOK, name: ' Ana ' }, 5);
  assert.deepEqual({ ...s }, { cg_staffdev: '1', ch_v2_token: JSON.stringify(TOK), ch_v2_guestName: '"Ana"', ch_v2_isAdmin: 'true', ch_v2_verified: 'true', ch_v2_firstSeenMs: '5' });
  for (const bad of [null, {}, { ok: false, token: TOK }, { ok: 'true', token: TOK }, { ok: true }, { ok: true, token: 'x' }]) assert.deepEqual({ ...CS.GV_seed(bad, 5) }, { cg_staffdev: '1' });
  assert.equal(CS.GV_seed({ ok: true, token: TOK, name: null }, 5).ch_v2_guestName, '"Staff"');
});
test('the light follows the hour', () => { assert.deepEqual([4, 5, 9, 10, 15, 16, 18, 19, 23].map(CS.GV_time), ['night', 'am', 'am', 'day', 'day', 'pm', 'pm', 'night', 'night']); });

function opener(rpc) { // the real GV_drop and GV_open, with the server and the frame as stand-ins
  const src = app.slice(app.indexOf('  var GV_n = 0;'), app.indexOf('  function U_todayCard(label)')), said = [], urls = [], window = {};
  const c = vm.createContext({ window, CS, state: { user: { user_metadata: { display_name: 'Zoe Demo' } } }, sb: { rpc }, toast: (m) => said.push(m), setFrame: (f, u) => urls.push(u), setTimeout, clearTimeout, Promise, Date, Object });
  vm.runInContext(src + '; this.open = GV_open; this.drop = GV_drop;', c); return { c, window, said, urls };
}
test('a good answer signs in, and Back removes it from memory', async () => {
  const o = opener((n) => { assert.equal(n, 'staff_guide_open_v1'); return Promise.resolve({ data: { ok: true, token: TOK, name: 'Ana' } }); });
  o.c.open({}, 'G'); assert.equal(o.urls.length, 0, 'the guide waits for the answer'); await tick();
  assert.deepEqual(o.urls, ['G']); assert.equal(o.window.__csGuide.ch_v2_isAdmin, 'true'); assert.equal(o.said.length, 0);
  o.c.drop(); assert.equal(o.window.__csGuide, undefined);
});
test('an account with no registered name: the name the app greets with', async () => {
  const o = opener(() => Promise.resolve({ data: { ok: true, token: TOK, name: null } })); o.c.open({}, 'G'); await tick(); assert.equal(o.window.__csGuide.ch_v2_guestName, '"Zoe"');
});
test('refused, failed or offline: the guest view opens and a line says so', async () => {
  for (const rpc of [() => Promise.resolve({ data: { ok: false, reason: 'busy' } }), () => Promise.resolve({ error: { code: '42501' }, data: { ok: true, token: TOK } }), () => Promise.reject(new Error('offline'))]) {
    const o = opener(rpc); o.c.open({}, 'G'); await tick(); assert.deepEqual(o.urls, ['G']); assert.equal(o.window.__csGuide.ch_v2_isAdmin, undefined); assert.match(o.said[0], /Could not sign you in/); }
});
test('Back while the answer is on its way: nothing opens and nothing is kept', async () => {
  let done; const o = opener(() => new Promise((r) => { done = r; })); o.c.open({}, 'G'); o.c.drop(); done({ data: { ok: true, token: TOK } }); await tick();
  assert.deepEqual(o.urls, []); assert.equal(o.window.__csGuide, undefined); assert.equal(o.said.length, 0);
});
test('the session is never saved on the phone, and leaving or changing the page drops it', () => {
  const src = app.slice(app.indexOf('  function GV_card()'), app.indexOf('  function U_todayCard(label)')); assert.doesNotMatch(src, /localStorage|sessionStorage|cookie/);
  assert.match(app, /function leaveDoor\(\) \{[^\n]*GV_drop\(\); f\.removeAttribute\('data-door'\)/); assert.match(app, /!== tag\) \{ GV_drop\(\); f\.setAttribute/);
});
test('the card: right after Backup key for staff, after the House tiles for the office; booking site first; motion can be turned off; small photos', () => {
  const src = app.slice(app.indexOf('  function GV_card()'), app.indexOf('  var GV_io')); assert.ok(src.indexOf("tile('booking'") < src.indexOf("tile('welcome'")); assert.match(src, /esc\(sub\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.GV_bg i \{ animation: none/); assert.match(css, /data-plain="1"\] \.GV_bg i \{ animation: none/); assert.match(css, /\.GV_t:focus-visible \{ outline/);
  for (const k of css.match(/@keyframes GV_[abc] \{[^\n]*/g)) assert.doesNotMatch(k, /left|top|width|opacity/);
  for (const f of ['guest-site', 'guest-guide']) { assert.ok(read('sw.js').includes('./img/' + f + '.webp')); assert.ok(statSync(new URL('../img/' + f + '.webp', import.meta.url)).size < 60000); }
});
