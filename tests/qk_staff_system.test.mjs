// 3.4.80 (D-463, fix round 1): System page Mark all (same confirm as the Today sheet) and the cross-surface refresh event.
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
  constructor() { this.html = ''; this.l = {}; }
  set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); } querySelector() { return null; }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  async tap(name, key) { const m = new RegExp('<button[^>]*data-sy="' + name + '"[^>]*>').exec(this.html); if (!m || / disabled/.test(m[0])) return false; const t = { getAttribute: (k) => (k === 'data-sy' ? name : k === 'data-key' ? key : null), closest: () => t }; for (const f of this.l.click || []) await f({ target: t }); await settle(); return true; }
}
const min = (m) => new Date(NOW - m * 60000).toISOString();
function boot(findings, o = {}) {
  const wl = {}, events = [], win = { CS, ICON: (n) => '<i class="ic-' + n + '"></i>', addEventListener: (t, f) => { (wl[t] = wl[t] || []).push(f); }, removeEventListener: (t, f) => { wl[t] = (wl[t] || []).filter((x) => x !== f); }, dispatchEvent: (ev) => { events.push(ev.detail); (wl[ev.type] || []).slice().forEach((f) => f(ev)); return true; } };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  const ctx = vm.createContext({ window: win, CustomEvent, navigator: { onLine: true }, console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, parseInt, parseFloat, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('messages/M_lib.js'), ctx); win.M_MSG._setClock(() => NOW); vm.runInContext(read('system/Y_system.js'), ctx);
  const open = findings.slice(), calls = [];
  const rpc = (name, args) => { calls.push([name, JSON.parse(JSON.stringify(args || {}))]);
    if (name === 'system_status_v1') return Promise.resolve({ data: { generated_at: min(0), jobs: [], findings: open.map((f) => ({ key: f.key, severity: 'warn', title: f.title, area: null, opened_at: min(5) })), counts: { ok: 0, late: 0, failing: 0, no_signal: 0, open_findings: open.length } }, error: null });
    if (name === 'staff_verifier_findings_v1') return Promise.resolve({ data: { ok: true, findings: open.map((f) => ({ key: f.key, check_id: 'meter_spike', severity: 'warn', title: f.title, detail: { kind: 'meter_spike' }, first_seen: min(5) })) }, error: null });
    if (name === 'ack_verifier_finding_v1') { const i = open.findIndex((f) => f.key === args.p_key); if (o.failKey === args.p_key) return Promise.resolve({ data: null, error: { message: 'boom' } }); if (i >= 0) open.splice(i, 1); return Promise.resolve({ data: { ok: true }, error: null }); }
    return Promise.resolve({ data: null, error: null }); };
  const Y = win.Y_System; MODS.push(Y); const el = new Root();
  return { Y, el, win, calls, events, wl, open, go: async (role = 'owner') => { await Y.mount(el, { client: { rpc }, demo: false, role }); await settle(); } };
}
const F = (k) => ({ key: k, title: 'Check ' + k });
const acks = (t) => t.calls.filter((c) => c[0] === 'ack_verifier_finding_v1').map((c) => c[1].p_key);

test('Mark all on the System page: asks first, No changes nothing, Yes closes exactly the asked keys and tells Today', async () => {
  const t = boot([F('a'), F('b')]); await t.go();
  assert.match(t.el.html, /aria-label="Mark all 2 handled">Mark all handled</); // 3.11.0 (board SystemAfter): a text link await t.el.tap('all-ask'); assert.match(t.el.text(), /Mark all 2 handled\?/); assert.deepEqual(acks(t), [], 'nothing before the confirm');
  await t.el.tap('all-no'); assert.deepEqual(acks(t), []); assert.ok(!/handled\?/.test(t.el.text()));
  await t.el.tap('all-ask'); t.open.push(F('c')); await t.el.tap('all-yes');
  assert.deepEqual(acks(t).sort(), ['a', 'b'], 'frozen at the question: the later one is not closed'); assert.match(t.el.text(), /All marked handled/);
  assert.ok(t.events.some((d) => d && d.from === 'system'), 'the event says it came from System');
});
test('Mark all is for owner and admin only; one failing key says Some did not save', async () => {
  const t = boot([F('a'), F('b')]); await t.go('cleaner'); assert.ok(!/Mark all|Mark handled/.test(t.el.text()));
  const f = boot([F('a'), F('b')], { failKey: 'b' }); await f.go(); await f.el.tap('all-ask'); await f.el.tap('all-yes'); assert.match(f.el.text(), /Some did not save/);
});
test('cs-checks-changed from the shell reloads System; one from System itself does not loop; unmount removes the listener', async () => {
  const t = boot([F('a')]); await t.go(); const reads = () => t.calls.filter((c) => c[0] === 'system_status_v1').length, before = reads();
  t.win.dispatchEvent({ type: 'cs-checks-changed', detail: { from: 'system' } }); await settle(); assert.equal(reads(), before, 'its own event is ignored');
  t.win.dispatchEvent({ type: 'cs-checks-changed', detail: { from: 'shell' } }); await settle(); assert.equal(reads(), before + 1, 'a shell event reloads');
  t.Y.unmount(); assert.equal((t.wl['cs-checks-changed'] || []).length, 0, 'listener removed');
});

test('R1-07 leaving System while Mark all runs still tells Today', async () => {
  const t = boot([F('a'), F('b')]); await t.go(); await t.el.tap('all-ask');
  const p = t.el.tap('all-yes'); t.Y.unmount(); await p; await settle();
  assert.deepEqual(acks(t).sort(), ['a', 'b']); assert.ok(t.events.some((d) => d && d.from === 'system'), 'the event still went out');
});
