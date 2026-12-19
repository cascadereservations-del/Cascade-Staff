// Staff 3.4.98 (verifier R1): Snooze 3 days for a red finding, Mark handled for a yellow one, Accept with a reason (owner and admin only), and the reopen_cause line.
// Run: node --test tests/Y_r1_accept.test.mjs. A recording client carries the exact function names; nothing calls a server.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { settle } from './X_harness.mjs';

const require = createRequire(import.meta.url), CS = require('../lib.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-01T01:00:00Z'), MODS = [];
afterEach(() => { for (const m of MODS.splice(0)) { try { m.unmount(); } catch (e) { /* gone */ } } });
class Root {
  constructor() { this.html = ''; this.l = {}; this.save = null; }
  set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector(sel) { const m = /data-sy="acc-save"/.test(sel) ? / disabled/.test((/<button[^>]*data-sy="acc-save"[^>]*>/.exec(this.html) || [''])[0]) : null; return m === null ? null : (this.save = { get disabled() { return m; }, set disabled(v) { this.v = v; } }); }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  async tap(name, key) { const m = new RegExp('<button[^>]*data-sy="' + name + '"[^>]*>').exec(this.html); if (!m || / disabled/.test(m[0])) return false; const t = { getAttribute: (k) => (k === 'data-sy' ? name : k === 'data-key' ? key : null), closest: () => t }; for (const f of this.l.click || []) await f({ target: t }); await settle(); return true; }
  async type(v) { const t = { value: v, hasAttribute: (k) => k === 'data-sy-text' }; for (const f of this.l.input || []) await f({ target: t }); this.html = this.html.replace(/(<textarea[^>]*>)[^<]*(<\/textarea>)/, '$1' + v + '$2'); }
}
const min = (m) => new Date(NOW - m * 60000).toISOString();
const FINDS = [
  { key: 'r1', severity: 'red', title: 'Red one', opened_at: min(5), reopen_cause: 'snooze_ended' },
  { key: 'y1', severity: 'yellow', title: 'Yellow one', opened_at: min(5), reopen_cause: 'came_back' },
  { key: 'y2', severity: 'yellow', title: 'Yellow two', opened_at: min(5), reopen_cause: 'changed' },
  { key: 'r2', severity: 'red', title: 'Red two', opened_at: min(5) }];
function boot(o = {}) {
  const wl = {}, win = { CS, ICON: (n) => '<i class="ic-' + n + '"></i>', addEventListener: (t, f) => { (wl[t] = wl[t] || []).push(f); }, removeEventListener() {}, dispatchEvent() { return true; } };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const ctx = vm.createContext({ window: win, CustomEvent, navigator: { onLine: true }, console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, parseInt, parseFloat, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('messages/M_lib.js'), ctx); win.M_MSG._setClock(() => NOW); vm.runInContext(read('system/Y_system.js'), ctx);
  const calls = [], open = FINDS.slice();
  const rpc = (name, args) => { calls.push([name, JSON.parse(JSON.stringify(args || {}))]);
    if (name === 'system_status_v1') return Promise.resolve({ data: { generated_at: min(0), jobs: [], findings: open.map(({ reopen_cause, ...f }) => f), counts: { ok: 0, late: 0, failing: 0, no_signal: 0, open_findings: open.length } }, error: null });
    if (name === 'staff_verifier_findings_v1') return Promise.resolve({ data: { ok: true, findings: open.map((f) => ({ key: f.key, check_id: 'meter_spike', severity: f.severity, title: f.title, detail: { kind: 'meter_spike' }, reopen_cause: f.reopen_cause })) }, error: null });
    if (name === 'accept_verifier_finding_v1' && o.acceptFails) return Promise.resolve({ data: null, error: { code: o.acceptFails === true ? '22023' : o.acceptFails, message: 'x' } });
    if (name === 'accept_verifier_finding_v1' && o.acceptNotFound) return Promise.resolve({ data: { ok: true, outcome: 'not_found' }, error: null });
    if (name === 'accept_verifier_finding_v1' && o.hold) return o.hold.then(() => ({ data: { ok: true, outcome: 'accepted' }, error: null }));
    return Promise.resolve({ data: { ok: true }, error: null }); };
  const Y = win.Y_System; MODS.push(Y); const el = new Root();
  return { Y, el, calls, go: async (role = 'owner') => { await Y.mount(el, { client: { rpc }, demo: false, role }); await settle(); } };
}
const block = (h, key) => h.split('Y_find').slice(1).find((p) => p.includes('data-key="' + key + '"')) || '';

test('R1 buttons by severity: red = Snooze 3 days + Accept, yellow = Mark handled + Accept, in an equal pair', async () => {
  const t = boot(); await t.go(); const h = t.el.html;
  const red = block(h, 'r1'), yel = block(h, 'y1');
  assert.match(red, /class="Y_two"><button[^>]*data-sy="ack"[^>]*aria-label="Snooze 3 days: High use at checkout">(<i[^>]*><\/i>)Snooze 3 days<\/button><button[^>]*data-sy="acc-open"[^>]*aria-label="Accept with a reason: High use at checkout">(<i[^>]*><\/i>)Accept<\/button><\/span>/);
  assert.match(yel, /data-sy="ack"[^>]*aria-label="Mark handled: High use at checkout">(<i[^>]*><\/i>)Mark handled<\/button><button[^>]*data-sy="acc-open"[^>]*>(<i[^>]*><\/i>)Accept<\/button>/);
  assert.ok(!/Snooze 3 days/.test(yel) && !/Mark handled/.test(red));
  assert.match(t.el.text(), /Snooze a finding, or accept it with a reason\./);
});

test('R1 Accept is for owner and admin only: other roles are denied and make no call', async () => {
  const t = boot(); await t.go('admin'); assert.match(t.el.html, /data-sy="acc-open"/);
  for (const role of ['cleaner', 'finance', 'laundry', 'inspector']) { const u = boot(); await u.go(role); assert.ok(!/acc-open|data-sy="ack"/.test(u.el.html), role); assert.equal(u.calls.length, 0, role); }
});

test('R1 reopen_cause: one quiet line for each cause, none when the finding never closed', async () => {
  const t = boot(); await t.go(); const h = t.el.html;
  assert.match(block(h, 'r1'), /Back: the 3-day snooze ended and it is still wrong\./);
  assert.match(block(h, 'y1'), /Back: it was fixed, then came back\./);
  assert.match(block(h, 'y2'), /Back: the figures behind it changed\./);
  assert.ok(!/Back:/.test(block(h, 'r2')));
  assert.equal(t.Y.clean({ jobs: [], findings: [{ key: 'k', severity: 'red', title: 'T', reopen_cause: 'reopened' }] }).findings[0].reopen_cause, 'reopened');
});

test('R1 Accept box: asks "Why is this correct?", Save reason is off under 3 characters, then calls accept_verifier_finding_v1 once with the trimmed reason', async () => {
  const t = boot(); await t.go(); await t.el.tap('acc-open', 'r1');
  assert.match(t.el.text(), /Why is this correct\? .*It stays closed until the figures behind it change\./);
  assert.match(t.el.html, /<textarea[^>]*rows="2"/); assert.match(t.el.html, /data-sy="acc-save"[^>]*disabled/); assert.match(t.el.html, />Keep open<\/button>/);
  assert.equal(await t.el.tap('acc-save', 'r1'), false, 'disabled'); await t.el.type('  ab '); assert.equal(await t.el.tap('acc-save', 'r1'), false);
  assert.ok(!t.calls.some((c) => c[0] === 'accept_verifier_finding_v1'));
  await t.el.type('  meter was replaced '); t.el.html = t.el.html.replace(/(<button[^>]*data-sy="acc-save"[^>]*?) disabled/, '$1'); // the page enables the button on input
  assert.equal(await t.el.tap('acc-save', 'r1'), true);
  assert.deepEqual(t.calls.filter((c) => c[0] === 'accept_verifier_finding_v1'), [['accept_verifier_finding_v1', { p_key: 'r1', p_reason: 'meter was replaced' }]]);
  assert.match(t.el.text(), /Accepted\. It stays closed until the figures change\./); assert.ok(!/Why is this correct/.test(t.el.text()));
});

test('R1 Keep open closes the box with no call; a refused save keeps the box and the typed reason', async () => {
  const t = boot(); await t.go(); await t.el.tap('acc-open', 'y1'); await t.el.tap('acc-no'); assert.ok(!/Why is this correct/.test(t.el.text())); assert.ok(!t.calls.some((c) => c[0] === 'accept_verifier_finding_v1'));
  const u = boot({ acceptFails: true }); await u.go(); await u.el.tap('acc-open', 'y1'); await u.el.type('good reason'); u.el.html = u.el.html.replace(/(<button[^>]*data-sy="acc-save"[^>]*?) disabled/, '$1');
  await u.el.tap('acc-save', 'y1'); assert.match(u.el.text(), /Give a reason of 3 or more letters\./); assert.match(u.el.html, /<textarea[^>]*>good reason<\/textarea>/);
});

test('R1 Snooze and Mark handled both call ack_verifier_finding_v1; Mark all asks with the 3-day line', async () => {
  const t = boot(); await t.go(); await t.el.tap('ack', 'r1'); assert.deepEqual(t.calls.filter((c) => c[0] === 'ack_verifier_finding_v1'), [['ack_verifier_finding_v1', { p_key: 'r1' }]]);
  await t.el.tap('ack', 'y1'); assert.deepEqual(t.calls.filter((c) => c[0] === 'ack_verifier_finding_v1').map((c) => c[1].p_key), ['r1', 'y1']);
  await t.el.tap('all-ask'); assert.match(t.el.text(), /Mark all 4 handled\? Red ones come back in 3 days if still wrong\./);
});

test('R1 Today board: a single red system check says Snooze 3 days, a yellow one keeps Mark handled; R2 kinds have titles', () => {
  for (const sev of ['red', 'yellow']) {
    const b = CS.A_board(CS.E_attention({ role: 'owner', today: '2026-12-01', ready: { payload: true, tasks: true, bookings: true, notices: true }, vf: [{ key: 'k1', severity: sev, title: 'One check', sub: 'why' }] }));
    const row = b.rows.find((r) => r.group === 'find'); assert.equal(!!row.red, sev === 'red', sev);
  }
  const app = read('app.js'); assert.match(app, /B_ask\(r\.key, 'Snooze 3 days\?', 'Snooze'\)/); assert.match(app, /r\.red \? 'Snooze 3 days: ' : 'Mark handled: '/);
  assert.equal(CS.V_reason({ check_id: 'meter_span_twice', title: 'x' }).title, 'Two readings cover the same days'); assert.equal(CS.V_reason({ check_id: 'meter_gap_by_flag', title: 'x' }).title, 'The gap matches a flagged reading');
});

const typedAndSave = async (o, key = 'y1') => { const t = boot(o); await t.go(); await t.el.tap('acc-open', key); await t.el.type('good reason'); t.el.html = t.el.html.replace(/(<button[^>]*data-sy="acc-save"[^>]*?) disabled/, '$1'); await t.el.tap('acc-save', key); return t; };

test('R1 cleanup 1: unmount removes the input listener, so a remount does not stack another', async () => {
  const t = boot(); await t.go(); assert.equal(t.el.l.input.length, 1); t.Y.unmount(); assert.equal(t.el.l.input.length, 0); assert.equal(t.el.l.click.length, 0);
});

test('R1 cleanup 2: a finding that closed before the tap says "already closed", not "Accepted", and the page reloads', async () => {
  const t = await typedAndSave({ acceptNotFound: true }); assert.match(t.el.text(), /This finding is already closed\./); assert.ok(!/Accepted/.test(t.el.text()));
  assert.ok(t.calls.filter((c) => c[0] === 'system_status_v1').length >= 2, 'refreshed'); assert.ok(!/Why is this correct/.test(t.el.text()));
});

test('R1 cleanup 3: accept errors have clear words and keep the typed text; a missing function or other error says it did not save', async () => {
  for (const [code, re] of [['42501', /Only the owner or an admin can accept this\./], ['22023', /Give a reason of 3 or more letters\./], ['PGRST202', /That did not save\. Try again\./], ['XX000', /That did not save\. Try again\./]]) {
    const t = await typedAndSave({ acceptFails: code }); assert.match(t.el.text(), re, code); assert.match(t.el.html, /<textarea[^>]*>good reason<\/textarea>/, code); assert.ok(!/Accepted/.test(t.el.text()), code);
  }
});

test('R1 cleanup 4: the textarea name is its visible label (label in name, WCAG 2.5.3)', async () => {
  const t = boot(); await t.go(); await t.el.tap('acc-open', 'y1');
  assert.match(t.el.html, /<label[^>]*id="sy-why-l"[^>]*for="sy-why">Why is this correct\?<\/label>/); assert.match(t.el.html, /<textarea[^>]*aria-labelledby="sy-why-l"/); assert.ok(!/<textarea[^>]*aria-label=/.test(t.el.html));
});

test('R1 cleanup 5: Save reason stays off while a save runs, even when the person types', async () => {
  let go; const t = boot({ hold: new Promise((r) => { go = r; }) }); await t.go(); await t.el.tap('acc-open', 'y1'); await t.el.type('good reason'); t.el.html = t.el.html.replace(/(<button[^>]*data-sy="acc-save"[^>]*?) disabled/, '$1');
  const run = t.el.tap('acc-save', 'y1'); await settle(); assert.match(t.el.html, /data-sy="acc-save"[^>]*disabled/);
  await t.el.type('good reason, more words'); assert.equal(t.el.save.v, true); go(); await run;
});

test('R1 cleanup 6: the other ack sites say Snooze 3 days for a red finding and keep Mark handled for a yellow one', () => {
  const app = read('app.js');
  assert.match(app, /function V_word\(key\) \{ return V_red\(key\) \? \{ label: 'Snooze 3 days', icon: 'clock', note: 'Snoozed for 3 days\.' \} : \{ label: 'Mark handled', icon: 'check', note: 'Marked handled\.' \}/);
  for (const site of [/V_word\(f\.key\)\.label \+ ': ' \+ f\.title/, /\(S\.busy \? 'Saving…' : V_word\(key\)\.label\)/, /sheetCall\('ack_verifier_finding_v1', \{ p_key: key \}, V_word\(key\)\.note\)/, /toast\(V_word\(k\)\.note\.replace/, /ver \? V_word\(t\.id\)\.label : 'Done'/, /V_word\(t\.id\)\.label \+ '<\/button>'; \/\/ owner/, /V_word\(r\.id\.slice\(18\)\)\.label/, /V_word\(wk\)\.label/, /V_word\(h\.id\)\.label/, /V_red\(t\.getAttribute\('data-id'\)\)\) toast\('Snoozed for 3 days'\)/, /V_red\(t\.id\) \? 'Snoozed for 3 days'/, /one \|\| 'Marked handled\.'/]) assert.match(app, site, String(site));
  assert.match(app, /esc\('Mark all ' \+ \(S\.askKeys \|\| \[\]\)\.length \+ ' handled\? Red ones come back in 3 days if still wrong\.'\)/);
  assert.ok(!/'Mark handled: ' \+ f\.title/.test(app) && !/\+ 'Mark handled<\/button>'; \/\/ owner/.test(app));
});

test('R1 release: Staff 3.4.98 and cs-shell-v134 agree', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.8.2-1'); assert.match(read('app.js'), /version: '3.8.2-1'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v134'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v134'/);
});
