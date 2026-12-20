// Staff 3.6.0: the Front door screen (unlock/U_unlock.js, route #unlock and #unlock/settings) and its wiring in app.js.
// Run: node --test tests/U_unlock.test.mjs. A recording client stands in for the server function; nothing here calls a server or opens a door.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle } from './X_harness.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const MODS = [];
afterEach(() => { for (const m of MODS.splice(0)) { try { m.unmount(); } catch (e) { /* gone */ } } });

class Root {
  constructor() { this.html = ''; this.l = {}; this.pass = null; }
  set innerHTML(v) { this.html = String(v); }
  get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); }
  removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector(q) { return q === '[data-u-pass]' && this.pass != null ? { value: this.pass } : null; }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); }
  async tapAttr(attr, val) {
    const re = new RegExp('<button[^>]*' + attr + '="' + val + '"[^>]*>'); const m = re.exec(this.html); if (!m || / disabled/.test(m[0])) return false;
    const t = { getAttribute: (k) => { if (k === attr) return val; const a = new RegExp(k + '="([^"]*)"').exec(m[0]); return a ? a[1] : null; }, closest: () => t };
    for (const f of this.l.click || []) await f({ target: t }); await settle(); return true;
  }
  tap(act) { return this.tapAttr('data-u', act); }
  async pin(digits) { for (const d of digits) assert.ok(await this.tapAttr('data-u-key', d), 'key ' + d); }
}
function sandbox() {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>', crypto: { randomUUID: () => '11111111-2222-4333-8444-' + String(++sandbox.n).padStart(12, '0') } };
  const ctx = vm.createContext({ window: win, console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, Intl });
  vm.runInContext(read('unlock/U_unlock.js'), ctx, { filename: 'U_unlock.js' });
  return win;
}
sandbox.n = 0;
const MINE = { ok: true, buttons: [{ entry_key: 'front_door', label: 'Front door' }], owner: false, paused: false, owner_name: 'Zz Owner' };
function recorder(answers = {}) {
  const calls = [];
  const invoke = (name, opts) => {
    const body = JSON.parse(JSON.stringify(opts.body)); calls.push([name, body]);
    const a = answers[body.action];
    if (a === 'hang') return new Promise(() => {});
    if (a instanceof Error) return Promise.reject(a);
    const v = typeof a === 'function' ? a(body) : a;
    if (v && v.httpStatus) return Promise.resolve({ data: null, error: { message: 'x', context: { status: v.httpStatus } } });
    return Promise.resolve({ data: v === undefined ? (body.action === 'mine' ? MINE : { ok: false, error: 'bad_action' }) : v, error: null });
  };
  return { functions: { invoke }, calls };
}
async function mount(o = {}) {
  const win = sandbox(), U = win.U_Unlock; MODS.push(U);
  const rec = o.rec || recorder(o.answers || {}), el = new Root();
  await U.mount(el, Object.assign({ client: o.demo ? null : rec, demo: !!o.demo, role: 'role' in o ? o.role : 'cleaner', sub: o.sub || '', pinAccount: o.pinAccount !== false }, o.opts || {}));
  await settle();
  return { U, el, rec, win };
}
const actions = (rec) => rec.calls.map((c) => c[1].action);

test('the door screen: one call to read the button, then the round button and who is told; nothing opens before a PIN', async () => {
  const t = await mount();
  assert.deepEqual(t.rec.calls.map((c) => c[0]), ['entry-unlock']); assert.deepEqual(actions(t.rec), ['mine']);
  assert.match(t.el.text(), /Cascade front door/); assert.match(t.el.text(), /Zz Owner gets a heads-up each time/); assert.match(t.el.text(), /Tap to let yourself in/);
  assert.ok(await t.el.tap('go')); assert.match(t.el.text(), /Enter your PIN to unlock/);
  assert.deepEqual(actions(t.rec), ['mine'], 'opening the PIN pad calls nothing');
  assert.ok(!/Door settings/.test(t.el.text()), 'no settings link for staff');
});

test('the 4th digit sends one unlock with the entry key, a fresh request id and the PIN; Opened turns the button green', async () => {
  const t = await mount({ answers: { unlock: { ok: true, opened: true, code: 'ok' } } });
  await t.el.tap('go'); await t.el.pin('123'); assert.deepEqual(actions(t.rec), ['mine'], 'three digits send nothing');
  await t.el.pin('4');
  const u = t.rec.calls[1][1]; assert.equal(u.action, 'unlock'); assert.equal(u.entry_key, 'front_door'); assert.equal(u.pin, '1234');
  assert.match(u.request_id, /^[0-9a-f-]{36}$/); assert.deepEqual(Object.keys(u).sort(), ['action', 'entry_key', 'pin', 'request_id']);
  assert.match(t.el.html, /class="U_btn U_open"/); assert.match(t.el.text(), /Welcome in · it locks again by itself/);
  await t.el.tap('go'); await t.el.pin('1234');
  assert.notEqual(t.rec.calls[2][1].request_id, u.request_id, 'every press has its own request id');
});

test('every refusal has its own plain words, and none of them says the door opened', async () => {
  const cases = [
    [{ ok: true, opened: false, code: 'not_opened' }, /Not opened this time\. The keypad code or spare key will get you in\./],
    [{ ok: true, opened: false, code: 'link_page', open_url: 'http://e.example.test/plain' }, /Could not reach the door just now/],
    [{ ok: true, opened: false, code: 'link_page' }, /Could not reach the door just now/],
    [{ ok: false, error: 'wrong_pin', tries_left: 2 }, /That PIN is not right\. 2 tries left\./],
    [{ ok: false, error: 'wrong_pin', tries_left: 1 }, /1 try left\./],
    [{ ok: false, error: 'locked' }, /Too many wrong PINs\. Try again in 15 minutes\./],
    [{ ok: false, error: 'too_soon' }, /Wait a few seconds/],
    [{ ok: false, error: 'too_many' }, /Too many unlocks just now/],
    [{ ok: false, error: 'no_key' }, /app key is still being set up/],
    [{ ok: false, error: 'no_grant' }, /Your account cannot unlock this door/],
    [{ ok: false, error: 'something_new' }, /Could not reach the door just now/],
    [{ httpStatus: 403 }, /Your account cannot unlock this door/],
    [{ httpStatus: 503 }, /Could not reach the door just now/],
    [new Error('failed to fetch'), /Could not reach the door just now/]
  ];
  for (const [ans, words] of cases) {
    const t = await mount({ answers: { unlock: ans } }); await t.el.tap('go'); await t.el.pin('1234');
    assert.match(t.el.text(), words, JSON.stringify(ans)); assert.ok(!/Welcome in/.test(t.el.text()));
  }
  const p = await mount({ answers: { unlock: { ok: false, error: 'paused' } } }); await p.el.tap('go'); await p.el.pin('1234');
  assert.match(p.el.text(), /Door unlocks are on hold for now/); assert.ok(!/data-u="go"/.test(p.el.html), 'paused hides the button');
});

test('no answer in time says it could not tell, never Opened or Not opened', async () => {
  const U = sandbox().U_Unlock;
  assert.deepEqual({ ...U.readUnlock({ timeout: true }) }, { kind: 'unknown' });
  assert.match(U.WORDS.unknown, /could not tell if it opened\. Check the door/);
  assert.deepEqual({ ...U.readUnlock({ data: { ok: true, opened: 'yes' } }) }, { kind: 'not_opened' }, 'only opened === true is opened');
});

test('a paused door, an account with no button, a failed read and laundry', async () => {
  const p = await mount({ answers: { mine: { ...MINE, paused: true } } }); assert.match(p.el.text(), /on hold for now/); assert.ok(!/data-u="go"/.test(p.el.html));
  const n = await mount({ answers: { mine: { ok: true, buttons: [], owner: false, paused: false } } }); assert.match(n.el.text(), /Your account has no door button yet/); assert.ok(!/Door settings/.test(n.el.text()));
  const on = await mount({ role: 'owner', answers: { mine: { ok: true, buttons: [], owner: true, paused: false } } }); assert.match(on.el.text(), /Nobody has a door key yet/); assert.match(on.el.html, /href="#unlock\/settings"/);
  const f = await mount({ answers: { mine: { httpStatus: 503 } } }); assert.match(f.el.text(), /Could not load/); assert.ok(await f.el.tap('reload'));
  const l = await mount({ role: 'laundry' }); assert.equal(l.rec.calls.length, 0, 'laundry makes no call'); assert.match(l.el.text(), /no door button/);
});

test('a password account types its password; the PIN pad is not shown', async () => {
  const t = await mount({ pinAccount: false, answers: { unlock: { ok: true, opened: true, code: 'ok' } } });
  await t.el.tap('go'); assert.match(t.el.html, /type="password"/); assert.ok(!/data-u-key=/.test(t.el.html));
  t.el.pass = ''; await t.el.tap('pass-go'); assert.equal(t.rec.calls.length, 1, 'an empty password sends nothing');
  t.el.pass = 'secret-pass'; await t.el.tap('pass-go');
  const u = t.rec.calls[1][1]; assert.equal(u.password, 'secret-pass'); assert.ok(!('pin' in u)); assert.match(t.el.text(), /Welcome in/);
});

test('Cancel goes back with nothing sent; a press while checking is ignored', async () => {
  const t = await mount({ answers: { unlock: 'hang' } });
  await t.el.tap('go'); await t.el.pin('12'); await t.el.tap('cancel'); assert.match(t.el.text(), /Tap to let yourself in/); assert.deepEqual(actions(t.rec), ['mine']);
  await t.el.tap('go'); await t.el.pin('1234'); assert.match(t.el.text(), /Checking/);
  assert.equal(await t.el.tapAttr('data-u-key', '5'), false); assert.equal(t.rec.calls.length, 2, 'one unlock only');
});

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const STAFF = [{ user_id: A, name: 'Zz Owner', role: 'owner', owner: true, key_name: 'key_a' }, { user_id: B, name: 'Zz Admin', role: 'admin', owner: false, key_name: 'key_a' },
  { user_id: C, name: 'Zz Cleaner', role: 'cleaner', owner: false, key_name: null }];
const LINKS = { links: [{ key: 'key_a', set: true, host: 'e.linkekey.com' }, { key: 'key_b', set: false, host: null }], api: { set: false } };

test("the owner's page: the registered staff with their keys, the keys as Set and host only, the log, Pause all; the owner link shows on the door", async () => {
  const ov = { ok: true, paused: false, door: { entry_key: 'front_door', label: 'Front door' }, staff: STAFF,
    log: [{ name: 'Zz Cleaner', at: '2026-12-18T07:42:00Z', result: 'opened' }, { name: 'Zz Admin', at: '2026-12-18T05:00:00Z', result: 'wrong_pin' }], keys: LINKS };
  const d = await mount({ role: 'owner', answers: { mine: { ...MINE, owner: true } } }); assert.match(d.el.html, /href="#unlock\/settings"/); assert.match(d.el.text(), /You get a heads-up each time/);
  let titled = '';
  const t = await mount({ role: 'owner', sub: 'settings', answers: { overview: ov, pause: { ok: true, paused: true } }, opts: { setTitle: (x) => { titled = x; } } });
  assert.equal(titled, 'Door settings'); assert.deepEqual(actions(t.rec), ['overview']);
  const x = t.el.text();
  assert.match(x, /Who can unlock Zz Owner Owner Key a key Change Zz Admin Admin Key a key Change Zz Cleaner Cleaner No key Change/);
  assert.match(x, /comes from the registered staff accounts/);
  assert.match(x, /Key a key Set e\.linkekey\.com/); assert.match(x, /Key b key Not set/); assert.match(x, /The key itself is never shown/);
  assert.match(x, /Unlocks from this app Zz Cleaner Opened Dec 18, 3:42/); assert.match(x, /Zz Admin Wrong PIN/);
  assert.ok(await t.el.tap('pause')); assert.deepEqual(actions(t.rec), ['overview', 'pause', 'overview']); assert.equal(Object.keys(t.rec.calls[1][1]).length, 1, 'pause sends no PIN');
});

test("giving a key: pick the account, pick the key, then the PIN; one grant call with that account and key; No key takes it back", async () => {
  let staff = STAFF.map((p) => ({ ...p }));
  const t = await mount({ role: 'owner', sub: 'settings', answers: {
    overview: () => ({ ok: true, paused: false, door: { entry_key: 'front_door' }, staff, log: [], keys: LINKS }),
    grant: (b) => (b.pin !== '2468' ? { ok: false, error: 'wrong_pin' } : (staff = staff.map((p) => (p.user_id === b.user_id ? { ...p, key_name: b.key } : p)), { ok: true, user_id: b.user_id, key: b.key })) } });
  assert.ok(await t.el.tapAttr('data-user', C)); assert.match(t.el.text(), /Door key for Zz Cleaner/); assert.match(t.el.text(), /Key b key \(not set yet\)/);
  assert.deepEqual(actions(t.rec), ['overview'], 'choosing calls nothing');
  assert.ok(await t.el.tapAttr('data-key', 'key_a')); assert.match(t.el.text(), /Enter your PIN to give Zz Cleaner the Key a key/);
  await t.el.pin('1111'); assert.match(t.el.text(), /That PIN is not right/);
  await t.el.pin('2468');
  const g = t.rec.calls.filter((c) => c[1].action === 'grant').map((c) => c[1]);
  assert.deepEqual(g[1], { action: 'grant', user_id: C, key: 'key_a', pin: '2468' }); assert.equal(g.length, 2);
  assert.match(t.el.text(), /Key a key given to Zz Cleaner/); assert.match(t.el.text(), /Zz Cleaner Cleaner Key a key/);
  assert.ok(await t.el.tapAttr('data-user', B)); assert.ok(await t.el.tapAttr('data-key', 'none')); assert.match(t.el.text(), /take back Zz Admin's door key/);
  await t.el.pin('2468'); assert.deepEqual(t.rec.calls.at(-2)[1], { action: 'grant', user_id: B, key: null, pin: '2468' }); assert.match(t.el.text(), /Door key taken back from Zz Admin/);
  const n = t.rec.calls.length; assert.ok(await t.el.tapAttr('data-user', A)); assert.ok(await t.el.tapAttr('data-key', 'key_a')); assert.equal(t.rec.calls.length, n, 'the same key again calls nothing');
  assert.ok(await t.el.tapAttr('data-user', A)); assert.ok(await t.el.tap('cancel')); assert.match(t.el.text(), /Who can unlock/);
});

test("Resume and Check the link page ask for the PIN first; a wrong PIN says so and keeps the page", async () => {
  const ov = (p) => ({ ok: true, paused: p, staff: [], log: [], keys: { links: [{ key: 'key_a', set: true, host: 'e.linkekey.com' }, { key: 'key_b', set: true, host: 'e.linkekey.com' }] } });
  let paused = true;
  const t = await mount({ role: 'owner', sub: 'settings', answers: { overview: () => ov(paused), resume: (b) => (b.pin === '2468' ? (paused = false, { ok: true, paused: false }) : { ok: false, error: 'wrong_pin' }),
    inspect: (b) => (b.pin === '2468' ? { ok: true, page: { host: 'e.linkekey.com', status: 200, title: 'eKey', scripts: ['/js/app.js'], hints: ['button: Click to unlock'] } } : { ok: false, error: 'wrong_pin' }) } });
  assert.match(t.el.text(), /Unlocks are paused/); assert.match(t.el.text(), /No staff accounts yet/); await t.el.tap('resume'); assert.match(t.el.text(), /Enter your PIN to resume unlocks/);
  await t.el.pin('1111'); assert.match(t.el.text(), /That PIN is not right/); assert.equal(t.rec.calls[1][1].pin, '1111');
  await t.el.pin('2468'); assert.match(t.el.text(), /Pause all unlocks/); assert.match(t.el.text(), /Unlocks are on again/);
  await t.el.tapAttr('data-u', 'inspect'); assert.match(t.el.text(), /Enter your PIN to check the link page/); await t.el.pin('2468');
  const ins = t.rec.calls.find((c) => c[1].action === 'inspect')[1]; assert.equal(ins.key, 'key_a');
  assert.match(t.el.text(), /e\.linkekey\.com · 200 · eKey/); assert.match(t.el.text(), /button: Click to unlock/); assert.match(t.el.text(), /The door was not opened/);
});

test("a staff account on the owner's page sees only that it is the owner's; server text is escaped", async () => {
  const t = await mount({ sub: 'settings', answers: { overview: { ok: false, error: 'not_owner' } } }); assert.match(t.el.text(), /Only the owner can open this page/); assert.ok(!/Pause/.test(t.el.text()));
  const e = await mount({ role: 'owner', sub: 'settings', answers: { overview: { ok: true, paused: false, staff: [{ user_id: A, name: '<img src=x onerror=1>', role: '<b>', key_name: '"><i>' }], log: [],
    keys: { links: [{ key: 'key_a', set: true, host: '"><b>x' }, { key: '"><u>', set: true, host: 'h' }] } } } });
  assert.ok(!/<img|<b>x|<u>|<i>/.test(e.el.html)); assert.match(e.el.html, /&lt;img/);
  const m = await mount({ answers: { mine: { ...MINE, owner_name: '<s>Zz</s>' } } }); assert.ok(!/<s>/.test(m.el.html));
});

test('the demo opens with PIN 1234 and calls no server', async () => {
  const t = await mount({ demo: true }); assert.match(t.el.text(), /Tap to let yourself in/);
  await t.el.tap('go'); await t.el.pin('9999'); assert.match(t.el.text(), /That PIN is not right/);
  await t.el.tap('go'); await t.el.pin('1234'); assert.match(t.el.text(), /Welcome in/);
});

test('the source keeps door keys off the phone: no link, no secret names, one server function', () => {
  const src = read('unlock/U_unlock.js');
  assert.ok(!/TTLOCK_|linkekey\.com\/|https?:\/\//.test(src), 'no key names or links (the demo host name only)');
  assert.ok(!/\.rpc\(|fetch\(|localStorage|sessionStorage|console\.log/.test(src));
  assert.ok(!/lloyd|honey|marifel|saning/i.test(src), 'no person is named: names, roles and keys come from the server');
  assert.equal((src.match(/functions\.invoke\(/g) || []).length, 1); assert.match(src, /var FN = 'entry-unlock'/);
});

test('wiring: route, module table, More row only for a server-given button, sign-out drops it, the service worker ships it, version 3.8.1', () => {
  const app = read('app.js'), flat = app.replace(/\s+/g, ' ');
  assert.match(app, /'search', 'unlock', 'kpis'/); assert.ok(read('index.html').includes('id="v-unlock"'));
  assert.ok(flat.includes("unlock: { src: 'unlock/U_unlock.js', css: 'unlock/U_unlock.css', global: 'U_Unlock', title: 'Front door', roles: null, demoClient: true }"));
  assert.match(app, /\['U_Unlock', 'G_Guests'/); assert.match(app, /notices\|search\|unlock\|kpis/); assert.match(app, /key === 'money' \|\| key === 'unlock' \? '#home'/);
  assert.ok(flat.includes("if (state.U_door && state.U_door.has && !CS.isLaundry(role())) g.push({ w: 2, id: 'door'"), 'the row needs the server answer');
  assert.ok(flat.includes("has: d.buttons.length > 0 || d.owner === true"), 'the owner keeps the row with no keys given yet');
  assert.ok(!/Lloyd gets a message/.test(app), 'no person is named on the row');
  assert.ok(flat.includes("sb.functions.invoke('entry-unlock', { body: { action: 'mine' } })") && /PC_auto\(\); U_probe\(\);/.test(app), 'asked once after sign-in');
  assert.match(app, /function U_probe\(\) \{\s*var gen = H_histGen; state\.U_door = null; if \(CS\.isLaundry\(role\(\)\)\) return;/);
  assert.match(app, /pinAccount: U_pinAccount\(\)/); assert.ok(/H_MORE_ORDERS = \[\['search', 'door', 'how'/.test(app));
  const sw = read('sw.js'); for (const f of ['U_unlock.js', 'U_unlock.css']) assert.ok(sw.includes("'./unlock/" + f + "'"), f);
  assert.match(sw, /const CACHE_NAME = 'cs-shell-v139'/); assert.ok(app.includes("PC_SHELL = 'cs-shell-v139'") && app.includes("version: '3.9.0'") && JSON.parse(read('package.json')).version === '3.9.0');
});

test('calm by design: a refusal or a hold is a navy note, only a real fault is red', async () => {
  for (const ans of [{ ok: true, opened: false }, { ok: false, error: 'no_key' }, { ok: false, error: 'no_grant' }]) {
    const t = await mount({ answers: { unlock: ans } }); await t.el.tap('go'); await t.el.pin('1234');
    assert.match(t.el.html, /class="note info U_note"/, JSON.stringify(ans)); assert.ok(!/errbox/.test(t.el.html), JSON.stringify(ans));
  }
  const p = await mount({ answers: { mine: { ...MINE, paused: true } } }); assert.match(p.el.html, /class="note info U_note"/); assert.ok(!/errbox/.test(p.el.html));
  const w = await mount({ answers: { unlock: { ok: false, error: 'wrong_pin', tries_left: 2 } } }); await w.el.tap('go'); await w.el.pin('1234'); assert.match(w.el.html, /class="U_warn"/);
  const f = await mount({ answers: { unlock: { httpStatus: 503 } } }); await f.el.tap('go'); await f.el.pin('1234'); assert.match(f.el.html, /class="errbox"/);
  const d = await mount({}); assert.match(d.el.html, /class="card glass U_card U_door"/);
});

// 3.8.1 (Lloyd, Dec 19): keys come by role default on the server, and owner or admin can turn door unlocks off for staff at any time.
test('staff switch: only for owner and admin; Off sends at once with no PIN, On asks for the PIN first', async () => {
  const t0 = await mount(); assert.ok(!/Staff door access/.test(t0.el.text()), 'a staff account sees no switch');
  const st = { on: true };
  const rec = recorder({ mine: () => Object.assign({}, MINE, { can_switch: true, staff_on: st.on }), staff: (b) => { st.on = b.on; return { ok: true, staff_on: b.on }; } });
  const t = await mount({ rec, role: 'admin' });
  assert.match(t.el.text(), /Staff door access On\./); assert.match(t.el.text(), /Tap to let yourself in/, 'the admin keeps the door');
  assert.ok(await t.el.tap('staff-off'));
  const off = rec.calls.find((c) => c[1].action === 'staff'); assert.deepEqual(off[1], { action: 'staff', on: false }, 'no PIN to turn off');
  assert.ok(await t.el.tap('staff-on')); assert.match(t.el.text(), /Enter your PIN to turn door unlocks on for staff/);
  assert.equal(rec.calls.filter((c) => c[1].action === 'staff').length, 1, 'nothing sent before the PIN');
  await t.el.pin('1234');
  assert.deepEqual(rec.calls.filter((c) => c[1].action === 'staff')[1][1], { action: 'staff', on: true, pin: '1234' });
  assert.match(t.el.text(), /Door unlocks are on for staff\./);
});

test('staff switch off: a staff press refused with staff_off reads as a calm note, never opened', async () => {
  const t = await mount({ answers: { unlock: { ok: false, error: 'staff_off' } } });
  assert.ok(await t.el.tap('go')); await t.el.pin('1234');
  assert.match(t.el.text(), /turned off for staff/); assert.ok(!/Welcome in/.test(t.el.text())); assert.match(t.el.html, /note info U_note/);
});

test('an admin with no button still reaches the switch, and the demo switch works with PIN 1234', async () => {
  const rec = recorder({ mine: { ok: true, buttons: [], owner: false, paused: false, owner_name: 'Zz Owner', can_switch: true, staff_on: false } });
  const t = await mount({ rec, role: 'admin' });
  assert.match(t.el.text(), /Staff door access Off\./); assert.ok(/data-u="staff-on"/.test(t.el.html));
  const d = await mount({ demo: true, role: 'owner' }); assert.match(d.el.text(), /Staff door access On\./);
  assert.ok(await d.el.tap('staff-off')); assert.match(d.el.text(), /Door unlocks are off for staff\./);
});

test('Today: the navy door card shows only with a server-given button, never for laundry, and the More row stays for a manager with the switch', () => {
  const app = read('app.js'), flat = app.replace(/\s+/g, ' ');
  assert.ok(flat.includes("function U_todayCard(label) { var u = state.U_door; if (!u || !u.n || CS.isLaundry(role())) return '';"));
  assert.ok(flat.includes("S7_supplies() + (laundry ? S7_payRow() : S7_payRow() + U_todayCard()) + (laundry") && flat.includes("AD_shortcuts() + AD_sys() + AD_pill()") && (flat.match(/U_todayCard\(\)/g) || []).length === 1 && flat.includes("TC_house() + U_todayCard('Unlock') + AD_shortcuts()") && !flat.includes("S7_todo() + U_todayCard()"), 'staff Today: the slim Backup key row sits at the bottom; admin Today has the slim Unlock row under the house list (3.8.6)');
  assert.ok(flat.includes("d.can_switch === true"), 'owner and admin keep the More row for the switch');
  assert.ok(!/Honey|Lloyd|Marifel/.test(app.slice(app.indexOf('function U_todayCard'), app.indexOf('function H_moreGroups'))), 'no person named');
  assert.match(read('styles.css'), /\.U_today \{[^}]*flex-direction: row;[^}]*min-height: 98px/, 'the board door row: three lines, 98 px');
  assert.ok(app.slice(app.indexOf('function U_todayCard'), app.indexOf('function H_moreGroups')).includes('Backup key') && !app.includes('U_tbtn'), 'mockup wording, no big button');
});

test('3.8.1 link page: after the PIN the key page opens on this phone once; the address is not kept or shown', async () => {
  const opened = [], PAGE = 'https://e.example.test/ekey/web/FAKEPAGE9876?k=zz';
  const t = await mount({ answers: { unlock: { ok: true, opened: false, code: 'link_page', open_url: PAGE } }, opts: { openPage: (u) => opened.push(u) } });
  await t.el.tap('go'); assert.deepEqual(opened, [], 'nothing opens before the PIN');
  await t.el.pin('1234');
  assert.deepEqual(opened, [PAGE]);
  assert.deepEqual(actions(t.rec), ['mine', 'unlock']);
  assert.match(t.el.text(), /Door page opening · tap Unlock there/);
  assert.ok(!t.el.html.includes('FAKEPAGE') && !JSON.stringify(t.U._state()).includes('FAKEPAGE'), 'the address is never kept or drawn');
  const w = await mount({ answers: { unlock: { ok: false, error: 'wrong_pin', tries_left: 2 } }, opts: { openPage: (u) => opened.push(u) } });
  await w.el.tap('go'); await w.el.pin('1111'); assert.equal(opened.length, 1, 'a wrong PIN opens nothing');
  const off = await mount({ answers: { unlock: { ok: false, error: 'staff_off' } }, opts: { openPage: (u) => opened.push(u) } });
  await off.el.tap('go'); await off.el.pin('1234'); assert.equal(opened.length, 1); assert.match(off.el.text(), /turned off for staff/);
});

test('3.8.1 in the app: when the server says in_app the page opens in a full-screen sheet; Close drops it; Open in browser hands it over once', async () => {
  const opened = [], PAGE = 'https://e.example.test/ekey/web/FAKEPAGE9876?k=zz';
  const t = await mount({ answers: { unlock: { ok: true, opened: false, code: 'link_page', open_url: PAGE, in_app: true } }, opts: { openPage: (u) => opened.push(u) } });
  await t.el.tap('go'); await t.el.pin('1234');
  assert.deepEqual(opened, [], 'no browser when the app can show it');
  assert.match(t.el.html, /<div class="U_sheet" role="dialog" aria-modal="true"/);
  assert.match(t.el.html, /<iframe class="U_frame" title="Front door page" src="https:\/\/e\.example\.test\/ekey\/web\/FAKEPAGE9876\?k=zz" referrerpolicy="no-referrer"/);
  assert.ok(!JSON.stringify({ ...t.U._state(), el: null }).includes('FAKEPAGE'), 'not kept in the screen state');
  assert.ok(await t.el.tap('sheet-close')); assert.ok(!t.el.html.includes('FAKEPAGE') && !/U_sheet/.test(t.el.html), 'Close drops the page');
  await t.el.tap('go'); await t.el.pin('1234'); assert.ok(await t.el.tap('sheet-browser'));
  assert.deepEqual(opened, [PAGE]); assert.ok(!t.el.html.includes('FAKEPAGE'));
  const css = read('unlock/U_unlock.css'); assert.match(css, /\.U_sheet \{ position: fixed; inset: 0;/); assert.match(css, /\.U_frame \{ flex: 1;/);
});
