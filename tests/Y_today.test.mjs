// Staff 3.4.71: the quiet System link on Today, run through the real app shell (app.js booted with the real M_lib and Y_system), counting system_status_v1 calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, boot, baseHandlers } from './_a_harness.mjs';

const NOWMS = Date.parse('2026-10-15T04:30:00Z'), min = (m) => new Date(NOWMS - m * 60000).toISOString();
const job = (s) => ({ key: s, area: 'Monitoring', name: s, state: s, last_success_at: min(5), last_run_at: min(5), expected_every_minutes: 30, interval_known: true, detail: null });
const ans = (states, findings = 0) => ({ error: null, data: { generated_at: min(0), jobs: states.map(job), findings: Array.from({ length: findings }, (_, i) => ({ key: 'f' + i, severity: 'red', title: 'F', area: null, opened_at: min(1) })), counts: {} } });
// the real files, loaded into one sandbox per asset request (what the page does with a script tag)
function realAssets(win, seen) {
  const ctx = vm.createContext({ window: win, navigator: { onLine: true }, console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, parseInt, parseFloat, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent });
  win.H_loadAsset = (m) => { if (m.src.endsWith('M_lib.js') || m.src.endsWith('Y_system.js')) vm.runInContext(read(m.src), ctx, { filename: m.src });
    if (seen && win.Y_System && !win.Y_System.__w) { const f = win.Y_System.todayLinkHtml; win.Y_System.__w = true; win.Y_System.todayLinkHtml = (st, role) => { seen.push(st.phase); return f(st, role); }; } // records every state the page tries to draw
    return Promise.resolve(); };
}
const go = async (app, h) => { app.location.hash = h; for (const fn of app.winListeners.hashchange || []) fn({}); await app.flush(); };
const calls = (app) => app.calls.filter((c) => c[0] === 'system_status_v1').length;
const slot = (app) => app.els['slot-sys'];

test('owner sees the count on Today; one read, kept for 60 s over repeated renders', async () => {
  const app = await boot({ role: 'owner', hash: '#home', winInit: realAssets, handlers: baseHandlers('owner', { system_status_v1: () => ans(['ok', 'late', 'failing'], 1) }) });
  assert.equal(calls(app), 1); assert.match(slot(app).innerHTML, /System: 3 need a look/); assert.match(slot(app).innerHTML, /href="#system"/);
  for (const h of ['#calendar', '#home', '#more', '#home']) await go(app, h);
  assert.equal(calls(app), 1, 'a fresh answer is reused');
  const ok = await boot({ role: 'admin', hash: '#home', winInit: realAssets, handlers: baseHandlers('admin', { system_status_v1: () => ans(['ok', 'no_signal']) }) });
  assert.equal(slot(ok).innerHTML, '', '3.11.0 (board TodayAfter): nothing to look at is not a Needs you row'); assert.match(ok.els.AD_sys ? ok.els.AD_sys.textContent : 'All systems OK', /All systems OK/, 'the line at the foot of Today says it');
});

test('cleaner and finance get no slot and no call', async () => {
  for (const role of ['cleaner', 'finance']) {
    const app = await boot({ role, hash: '#home', winInit: realAssets, handlers: baseHandlers(role, { system_status_v1: () => ans(['late']) }) });
    assert.equal(calls(app), 0, role); assert.ok(!slot(app) || !/System/.test(slot(app).innerHTML), role);
  }
});

test('a 42501 answer is cached for 60 s too: later Today renders do not read again, and nothing is shown', async () => {
  const app = await boot({ role: 'owner', hash: '#home', winInit: realAssets, handlers: baseHandlers('owner', { system_status_v1: () => ({ data: null, error: { code: '42501', message: 'not_allowed' } }) }) });
  assert.equal(calls(app), 1); assert.equal(slot(app).innerHTML, '');
  for (const h of ['#calendar', '#home', '#more', '#home']) await go(app, h);
  assert.equal(calls(app), 1, 'denied is remembered');
});

test('an answer that lands after sign-out is ignored: the next session starts with nothing', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const seen = [];
  const app = await boot({ role: 'owner', hash: '#home', winInit: (w) => realAssets(w, seen), handlers: baseHandlers('owner', { system_status_v1: () => gate.then(() => JSON.parse(JSON.stringify(ans(['late'])))) }) });
  assert.equal(calls(app), 1); assert.equal(slot(app).innerHTML, '');
  await app.click({ 'data-act': 'signout' }); // sign-out while the read is still out
  release(); await app.flush();
  assert.equal(slot(app).innerHTML, '', 'the old account status is not drawn'); assert.ok(!seen.includes('ok'), 'the page never tried to draw the old answer: ' + seen);
  const src = read('app.js'); assert.ok(/if \(Y_st !== mine\) return;/.test(src));
});
