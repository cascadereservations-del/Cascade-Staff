// Staff 3.4.71: the System screen (system/Y_system.js, route #system) and its wiring in app.js (More menu, Today link, module table, service worker).
// Run: node --test tests/Y_system.test.mjs. Frozen clock: Tue 1 Dec 2026, 09:00 in Manila. A recording client carries the exact function name; nothing here calls a server.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle } from './X_harness.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-01T01:00:00Z');
const MODS = [];
afterEach(() => { for (const m of MODS.splice(0)) { try { m.unmount(); } catch (e) { /* gone */ } } });

class Root {
  constructor() { this.html = ''; this.l = {}; }
  set innerHTML(v) { this.html = String(v); }
  get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); }
  removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector() { return null; }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  async tap(name) {
    const m = new RegExp('<button[^>]*data-' + name + '="([^"]*)"[^>]*>').exec(this.html); if (!m) return false; if (/ disabled/.test(m[0])) return false;
    const t = { getAttribute: (k) => (k === 'data-' + name ? m[1] : null), closest: () => t };
    for (const f of this.l.click || []) await f({ target: t }); await settle(); return true;
  }
}
function sandbox() {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' };
  const ctx = vm.createContext({ window: win, navigator: { onLine: true }, console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, parseInt, parseFloat, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('messages/M_lib.js'), ctx, { filename: 'M_lib.js' });
  win.M_MSG._setClock(() => NOW);
  vm.runInContext(read('system/Y_system.js'), ctx, { filename: 'Y_system.js' });
  return win;
}
const min = (m) => new Date(NOW - m * 60000).toISOString();
const job = (x) => Object.assign({ key: 'k', area: 'Monitoring', name: 'Check', state: 'ok', last_success_at: min(12), last_run_at: min(12), expected_every_minutes: 30, interval_known: true, detail: null }, x);
const status = (x) => Object.assign({ generated_at: min(0), jobs: [job({})], findings: [], counts: { ok: 1, late: 0, failing: 0, no_signal: 0, open_findings: 0 } }, x);
function recorder(o = {}) {
  const calls = [];
  const rpc = (name, args) => {
    calls.push([name, JSON.parse(JSON.stringify(args || {}))]);
    if (o.reject) return Promise.reject(new Error('failed to fetch'));
    if (o.error) return Promise.resolve({ data: null, error: o.error });
    return Promise.resolve({ data: o.data === undefined ? status() : o.data, error: null });
  };
  return { rpc, calls };
}
async function mount(o = {}) {
  const win = sandbox(), Y = win.Y_System; MODS.push(Y);
  const rec = o.rec || recorder(o.client || {}), el = new Root();
  await Y.mount(el, { client: o.demo ? null : rec, demo: !!o.demo, role: 'role' in o ? o.role : 'owner' });
  await settle();
  return { Y, el, rec, win };
}

test('role gating: owner and admin make exactly one call; cleaner, finance and others make none and see Not available for your role', async () => {
  for (const role of ['owner', 'admin']) { const t = await mount({ role }); assert.deepEqual(t.rec.calls.map((c) => c[0]), ['system_status_v1'], role); assert.ok(!/Not available/.test(t.el.text())); }
  for (const role of ['cleaner', 'finance', 'laundry', 'inspector', '', undefined]) {
    const t = await mount({ role }); assert.equal(t.rec.calls.length, 0, 'no call for ' + role); assert.match(t.el.text(), /Not available for your role/);
    assert.ok(!/Refresh/.test(t.el.text()));
  }
});

test('each state has its own word and tone (3.11.0, board SystemAfter: a word on the right, no pill); an unknown state is Unknown, never OK', async () => {
  const jobs = [job({ key: 'a', name: 'A', state: 'ok' }), job({ key: 'b', name: 'B', state: 'late', last_success_at: min(190) }), job({ key: 'c', name: 'C', state: 'failing' }),
    job({ key: 'd', name: 'D', state: 'no_signal', last_success_at: null, last_run_at: null, interval_known: false }), job({ key: 'e', name: 'E', state: 'surprise' })];
  const t = await mount({ client: { data: status({ jobs, counts: { ok: 1, late: 1, failing: 1, no_signal: 1, open_findings: 0 } }) } });
  const h = t.el.html;
  for (const [tone, word] of [['ok', 'OK'], ['warn', 'Late'], ['danger', 'Failing'], ['neutral', 'No signal'], ['neutral', 'Unknown']]) assert.ok(new RegExp('class="Y_w Y_w-' + tone + '">' + word + '</b>').test(h), word);
  assert.equal((h.match(/class="Y_w Y_w-/g) || []).length, 5); assert.doesNotMatch(h, /class="pill/);
  assert.deepEqual([...h.matchAll(/class="Y_w Y_w-\w+">([^<]+)</g)].map((m) => m[1]), ['Failing', 'Unknown', 'Late', 'No signal', 'OK'], 'worst first');
  assert.match(t.el.text(), /D .*Has not reported yet/);
});

test('the screen is read only: no switch, no run-now, no acknowledge; it says to use Telegram', async () => {
  const t = await mount({ client: { data: status({ findings: [{ key: 'f7', severity: 'warn', title: 'A monitor is quiet', area: null, opened_at: min(90) }], counts: { ok: 1, late: 0, failing: 0, no_signal: 0, open_findings: 1 } }) } });
  assert.match(t.el.text(), /To acknowledge a finding, use Telegram\./);
  assert.ok(!/role="switch"|Run now|Acknowledge<|data-act=/i.test(t.el.html));
  const btns = [...t.el.html.matchAll(/<button[^>]*>/g)].map((m) => /data-sy="(\w+)"/.exec(m[0])[1]); assert.deepEqual(btns, ['refresh']);
  assert.match(t.el.text(), /1 finding needs a look/); assert.match(t.el.text(), /A monitor is quiet/);
});

test('the findings are one card and the jobs one card (3.11.0, board SystemAfter); the area of a job is in its sub line', async () => {
  const jobs = [job({ key: 'a', name: 'Calendar sync', area: 'Bookings and calendar' }), job({ key: 'b', name: 'Nightly check', area: 'Monitoring' })];
  const findings = [{ key: 'f1', severity: 'warn', title: 'In bookings', area: 'Bookings and calendar', opened_at: min(5) }, { key: 'f2', severity: 'warn', title: 'Nowhere', area: null, opened_at: min(5) }, { key: 'f3', severity: 'warn', title: 'Strange', area: 'Elsewhere', opened_at: min(5) }];
  const t = await mount({ client: { data: status({ jobs, findings, counts: { ok: 2, late: 0, failing: 0, no_signal: 0, open_findings: 3 } }) } });
  const secs = [...t.el.html.matchAll(/<section[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]); assert.deepEqual(secs, ['To look at', 'Jobs']);
  const look = t.el.html.split('aria-label="To look at"')[1].split('</section>')[0]; for (const w of ['In bookings', 'Nowhere', 'Strange']) assert.ok(look.includes(w), w);
  const jb = t.el.html.split('aria-label="Jobs"')[1].split('</section>')[0]; assert.match(jb, /Calendar sync<\/span><span class="s">Bookings and calendar\. Last worked/); assert.match(jb, /Nightly check<\/span><span class="s">Monitoring\. /);
});

test('a failed read says Could not load. Try again and is never an all-fine screen; a bad shape counts as failed', async () => {
  for (const client of [{ error: { message: 'failed to fetch' } }, { reject: true }, { error: { code: '500', message: 'boom' } }, { data: null }, { data: { jobs: [] } }, { data: [] }]) {
    const t = await mount({ client }); const x = t.el.text();
    assert.match(x, /Could not load\. Try again/, JSON.stringify(client)); assert.ok(!/All OK|Refresh|need a look/.test(x), 'no all-fine text');
    assert.match(t.el.html, /role="alert"/);
  }
});

test('Try again reads once more; Refresh reads once more; nothing polls', async () => {
  let n = 0; const rec = recorder(); const rpc = rec.rpc; rec.rpc = (a, b) => (++n === 1 ? (rec.calls.push([a, {}]), Promise.resolve({ data: null, error: { message: 'failed to fetch' } })) : rpc(a, b));
  const t = await mount({ rec }); assert.match(t.el.text(), /Try again/); assert.equal(rec.calls.length, 1);
  await t.el.tap('sy'); assert.equal(rec.calls.length, 2); assert.match(t.el.text(), /All OK/); assert.match(t.el.text(), /Refresh/);
  await t.el.tap('sy'); assert.equal(rec.calls.length, 3);
  await settle(20); assert.equal(rec.calls.length, 3, 'no timer asks again');
  assert.ok(!/setInterval|setTimeout\(\s*load|setTimeout\(\s*refresh/.test(read('system/Y_system.js').replace(/RPC_MS\)/g, '')), 'no polling in the source');
});

test('42501 says Not available for your role (not a failure to load) and the screen offers no retry', async () => {
  for (const error of [{ code: '42501', message: 'not_allowed' }, { message: 'permission denied for function' }]) {
    const t = await mount({ client: { error } }); assert.match(t.el.text(), /Not available for your role/); assert.ok(!/Could not load|Try again|Refresh/.test(t.el.text()));
  }
});

test('Manila times: relative inside the day, the Manila day and hour beyond it', async () => {
  const { Y } = await mount({});
  assert.equal(Y.rel(min(0)), 'just now'); assert.equal(Y.rel(min(12)), '12 min ago'); assert.equal(Y.rel(min(59)), '59 min ago'); assert.equal(Y.rel(min(120)), '2 h ago');
  // now is 09:00 Manila. 16:30 UTC yesterday = 00:30 Manila today: a different phone zone must not change it
  assert.equal(Y.rel('2026-11-30T16:30:00Z'), '8 h ago');
  // 12 h before now is 21:00 Manila on 30 Nov: yesterday, said in Manila hours
  assert.equal(Y.rel('2026-11-30T13:00:00Z'), 'yesterday 9 pm');
  assert.equal(Y.rel('2026-11-28T01:00:00Z'), '28 Nov, 9 am');
  assert.equal(Y.rel(null), ''); assert.equal(Y.rel('not a date'), '');
  const t = await mount({ client: { data: status({ jobs: [job({ name: 'Old', last_success_at: '2026-11-30T13:00:00Z' })] }) } }); assert.match(t.el.text(), /Last worked yesterday 9 pm/);
});

test('a job that never worked shows its last run or says it has not reported, never a made-up time', async () => {
  const jobs = [job({ key: 'a', name: 'Ran only', state: 'failing', last_success_at: null, last_run_at: min(30) }), job({ key: 'b', name: 'Silent', state: 'no_signal', last_success_at: null, last_run_at: null })];
  const t = await mount({ client: { data: status({ jobs, counts: { ok: 0, late: 0, failing: 1, no_signal: 1, open_findings: 0 } }) } });
  assert.match(t.el.text(), /Ran only .*Last ran 30 min ago/); assert.match(t.el.text(), /Silent .*Has not reported yet/); assert.ok(!/last worked/i.test(t.el.text()));
});

test('Today link text: all OK, N need a look (late + failing + open findings), could not check on failure; managers only', async () => {
  const { Y } = await mount({});
  const c = (o) => ({ phase: 'ok', data: { counts: Object.assign({ ok: 3, late: 0, failing: 0, no_signal: 0, open_findings: 0 }, o) } });
  assert.equal(Y.todayLinkText(c({})), 'System: all OK');
  assert.equal(Y.todayLinkText(c({ no_signal: 2 })), 'System: all OK');
  assert.equal(Y.todayLinkText(c({ late: 1, failing: 1 })), 'System: 2 need a look');
  assert.equal(Y.todayLinkText(c({ open_findings: 1 })), 'System: 1 needs a look');
  assert.equal(Y.todayLinkText({ phase: 'fail' }), 'System: could not check');
  assert.equal(Y.todayLinkText({ phase: 'loading' }), ''); assert.equal(Y.todayLinkText({ phase: 'denied' }), '');
  assert.match(Y.todayLinkHtml(c({ late: 2 }), 'admin'), /href="#system"[^>]*>.*System: 2 need a look/);
  for (const role of ['cleaner', 'finance', 'laundry', '']) assert.equal(Y.todayLinkHtml(c({}), role), '', role);
});

test('demo data matches the contract shape and carries one job of each state', async () => {
  const t = await mount({ demo: true }); const x = t.el.text();
  for (const w of ['OK', 'Late', 'Failing', 'No signal']) assert.ok(x.includes(w), w);
  const d = await t.Y.api({ demo: true }).status(); assert.ok(d.ok);
  assert.deepEqual([...new Set(d.data.jobs.map((j) => j.state))].sort(), ['failing', 'late', 'no_signal', 'ok']);
  for (const j of d.data.jobs) assert.deepEqual(Object.keys(j).sort(), ['area', 'detail', 'expected_every_minutes', 'interval_known', 'key', 'last_run_at', 'last_success_at', 'name', 'state']);
  assert.deepEqual(Object.keys(d.data.counts).sort(), ['failing', 'late', 'no_signal', 'ok', 'open_findings', 'unknown']);
  assert.equal(d.data.findings.length, 4); assert.deepEqual(Object.keys(d.data.findings[0]).sort(), ['area', 'key', 'opened_at', 'reopen_cause', 'severity', 'title']);
});

test('text from the server is escaped', async () => {
  const t = await mount({ client: { data: status({ jobs: [job({ name: '<img src=x onerror=1>', detail: '"><b>x</b>' })] }) } });
  assert.ok(!/<img|<b>x/.test(t.el.html)); assert.match(t.el.html, /&lt;img/);
});

test('wiring: route, module table, More menu and Today link are owner/admin only, sign-out drops it, the service worker ships it', () => {
  const app = read('app.js'), flat = app.replace(/\s+/g, ' ');
  assert.ok(/'messages', 'system', 'analytics', 'stay', 'reports'(, 'payex')?(, 'help', 'bookings', 'mreview', 'mops')?\];/.test(app)); /* 3.10.0 set B views */ assert.ok(read('index.html').includes('id="v-system"'));
  assert.ok(/system: \{ src: 'system\/Y_system\.js', css: 'system\/Y_system\.css', global: 'Y_System', title: 'System', roles: null, demoClient: true, deps: \[\{ src: 'messages\/M_lib\.js'/.test(flat), 'deep link reaches the screen, which gates itself with no call');
  assert.ok(flat.includes("(M_mgr() ? row({ icon: 'checks', title: 'System', sub: 'Which jobs and checks are working', href: '#system' }) : '')"), 'More entry for managers only');
  assert.equal((app.match(/href: '#system'/g) || []).length, 3); // 3.4.77: the Today strip link and the system-check rows of Needs action (F3); 3.8.0: the staff More row and the admin More row (House and stock)
  assert.ok(flat.includes("function Y_slot() { return M_mgr() ?") && /'<\/div>' \+ Y_slot\(\) \+ LC_foot\(\);/.test(flat) /* 3.11.0: the requests and the Airbnb nights are rows of the list above it */ && /if \(!M_mgr\(\) \|\| !state\.payload \|\| !\$\('slot-sys'\)\) return;/.test(flat), 'one quiet link, managers only, after the page is drawn');
  assert.ok(/'MN_Money', 'Y_System', 'BK_Booking', 'AN_Analytics'\]/.test(app) && /Y_st = \{ phase: 'idle'/.test(app));
  assert.ok(/messages\|system\|analytics(\|stay\|reports)?(\|payex)?(\|help\|bookings)?\)/.test(app), 'the hash survives a reload');
  const sw = read('sw.js'); for (const f of ['Y_system.js', 'Y_system.css']) assert.ok(sw.includes("'./system/" + f + "'"), f);
  assert.match(sw, /cs-shell-v145/); assert.ok(app.includes("PC_SHELL = 'cs-shell-v145'") && app.includes("version: '3.11.0'") && JSON.parse(read('package.json')).version === '3.11.0');
  const src = read('system/Y_system.js'), pat = ['phone', 'tel:', 'secret', 'apikey'].filter((w) => new RegExp(w, 'i').test(src)); assert.deepEqual(pat, []);
});

test('findings are keyed by key (no numeric id); area null is listed too; interval_known false renders as the state says, never Late', async () => {
  const t = await mount({ client: { data: status({ jobs: [job({ key: 'a', name: 'No interval', state: 'ok', interval_known: false, expected_every_minutes: null })], findings: [{ key: 'only-key', severity: 'warn', title: 'Keyed', area: null, opened_at: min(5) }, { id: 9, title: 'No key' }], counts: { ok: 1, late: 0, failing: 0, no_signal: 0, open_findings: 1 } }) } });
  assert.match(t.el.text(), /To look at 1 .*Keyed/); assert.ok(!/No key/.test(t.el.text()), 'a row without a key is not drawn'); assert.ok(!/Late/.test(t.el.text())); assert.match(t.el.text(), /No interval .*OK/);
});

test('counts come from the rows, never from a missing or wrong counts object; an unknown-state job needs a look and the screen cannot say All OK over it', async () => {
  for (const counts of [undefined, {}, { ok: 5, late: 0, failing: 0, no_signal: 0, open_findings: 0 }, 'x']) {
    const t = await mount({ client: { data: { generated_at: min(0), jobs: [job({ key: 'a', state: 'late' }), job({ key: 'b', state: 'surprise' }), job({ key: 'c', state: 'ok' })], findings: [{ key: 'f', title: 'F', severity: 'red', area: null, opened_at: min(3) }], counts } } });
    assert.match(t.el.text(), /2 jobs and 1 finding need a look/, JSON.stringify(counts)); assert.ok(!/All OK/.test(t.el.text()));
  }
  const one = await mount({ client: { data: status({ jobs: [job({ state: 'weird' })], counts: { ok: 1, late: 0, failing: 0, no_signal: 0, open_findings: 0 } }) } });
  assert.match(one.el.text(), /1 job needs a look/); assert.ok(!/All OK/.test(one.el.text()));
  const f = await mount({ client: { data: status({ findings: [{ key: 'f', title: 'F', area: null }] }) } }); assert.match(f.el.text(), /1 finding needs a look/); assert.ok(!/1 job/.test(f.el.text()));
  const ok = await mount({ client: { data: status() } }); assert.match(ok.el.text(), /All OK/);
  const D = await mount({}); const d = D.Y.clean({ jobs: [job({ state: 'weird' }), job({ key: 'z', state: 'late' })], findings: [{ key: 'q', title: 'Q' }] });
  assert.equal(D.Y.needCount(d), 3); assert.equal(D.Y.todayLinkText({ phase: 'ok', data: d }), 'System: 3 need a look');
});

test('SS-6 System links use their own icon, not the Admin hub one; SS-7 what closes a finding follows the severity (3.11.0: red is snoozed, yellow is marked handled; no pill); demo shows red and yellow', async () => {
  const t = await mount({ client: { data: status({ findings: [{ key: 'r', severity: 'red', title: 'Red one', area: null }, { key: 'y', severity: 'yellow', title: 'Yellow one', area: null }] }) } });
  assert.match(t.el.text(), /Red one/); assert.match(t.el.text(), /Yellow one/); assert.doesNotMatch(t.el.html, /class="pill/);
  assert.match(t.Y.todayLinkHtml({ phase: 'ok', data: t.Y.clean(status({ jobs: [job({ state: 'late' })] })) }, 'owner'), /ic-checks/);
  assert.doesNotMatch(t.Y.todayLinkHtml({ phase: 'ok', data: t.Y.clean(status()) }, 'owner'), /ic-dash/);
  const d = await mount({ demo: true }); assert.match(d.el.html.split('data-find=')[1], />Snooze 3 days</); assert.match(d.el.html.split('data-find=').find((p) => p.includes('A monitor has not reported')), />Mark handled</);
  assert.ok(!/icon: 'dash', title: 'System'/.test(read('app.js')));
});

test('SS-R2-2 a total of exactly one reads "needs a look", more reads "need"; SS-R2-3 a state named like an Object member is unknown, not known', async () => {
  const one = await mount({ client: { data: status({ jobs: [job({ state: 'failing' })] }) } }); assert.match(one.el.text(), /1 job needs a look/);
  const two = await mount({ client: { data: status({ jobs: [job({ state: 'failing' }), job({ key: 'b', state: 'late' })] }) } }); assert.match(two.el.text(), /2 jobs need a look/);
  const mix = await mount({ client: { data: status({ jobs: [job({ state: 'late' })], findings: [{ key: 'f', title: 'F', area: null }] }) } }); assert.match(mix.el.text(), /1 job and 1 finding need a look/);
  assert.equal(one.Y.todayLinkText({ phase: 'ok', data: one.Y.clean(status({ findings: [{ key: 'f', title: 'F' }] })) }), 'System: 1 needs a look');
  for (const s of ['constructor', 'toString', 'hasOwnProperty']) {
    const c = one.Y.clean(status({ jobs: [job({ state: s })] })); assert.equal(c.counts.unknown, 1, s); assert.equal(one.Y.stateOf(s).word, 'Unknown', s);
    const t = await mount({ client: { data: status({ jobs: [job({ state: s })] }) } }); assert.match(t.el.text(), /1 job needs a look/); assert.ok(!/All OK/.test(t.el.text()));
  }
});
