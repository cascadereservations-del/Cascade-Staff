// 3.11.17 (owner 27 Dec, mockup approved): Unit status. View only. Made-up readings; the answers have the shape of unit_status_v1.
// Run: node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { boot, baseHandlers, HOMEWITH, stayRow, read, D } from './_a_harness.mjs';

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const SRC = read('unit/UN_unit.js'), sec = (iso) => Math.floor(Date.parse(iso) / 1000);
const NOW = sec('2028-03-09T14:00:00+08:00'), T = (hm, day) => sec('2028-03-' + (day || '09') + 'T' + hm + ':00+08:00');
const load = (win, x) => vm.runInContext(SRC, vm.createContext(Object.assign({ window: win, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp }, x || {})));
const mod = () => { const w = {}; load(w); return w.UN_Unit; };
const Z = (o) => Object.assign({ 1: 'off', 2: 'off', 3: 'off', 4: 'off' }, o || {});
const ANS = (role, o) => Object.assign({ ok: true, role, state: 'empty', stay: false, check: false, test: true, at: NOW - 30, now: NOW, co: null, next: { at: T('14:00', '10'), name: 'Yan' }, net: null }, o || {});
const LIVE = { since: T('12:10'), doors: { main: { s: 'off', at: T('12:31') }, gate: { s: 'off', at: T('12:30') } }, zones: Z(), zone_since: Z({ 1: T('12:00'), 2: T('12:00'), 3: T('13:05'), 4: T('12:00') }) };
const MGR = { room: { t: 26.2, h: 61 }, pm: 9, kwh: 2.4, plugs_n: 4, w: 98, lux: 0, batt: { gate: 14, main: 86, button: 100 }, online: { gateway: true, bed: true, zone: true, purifier: true, vent: false }, cuts: { power: [T('01:00'), T('03:00')], net: [0, 0] },
  taps: { way: false, not_guest: false }, plugs: [{ k: 'fridge', ok: true, kwh: 1.3, w: 92 }, { k: 'tv', ok: true, kwh: 0.4, w: 6 }, { k: 'stove', ok: true, kwh: 0.7, w: 0 }, { k: 'lamp', ok: false, kwh: 0 }] };
const STAY = { state: 'occupied', stay: true, co: T('12:00', '10') };

test('the first day: no check-in seen, then the time of the check-in; later days and an older server as before', async () => {
  const w = mod()._t, d = (o) => ANS('owner', Object.assign({ name: 'Zed' }, STAY, MGR, o));
  assert.equal(w.words(d({ in_at: 0 }), NOW).h, 'No check-in yet'); assert.equal(w.words(d({ in_at: T('13:50') }), NOW).h, 'Occupied'); assert.equal(w.words(d({}), NOW).h, 'Occupied');
  assert.match(text(w.page(d({ in_at: 0 }), NOW, 'unit')), /They show when the room is ready and nobody is inside/); assert.match(text(w.page(d({ in_at: T('13:50') }), NOW, 'unit')), /No zone reading now/);
  assert.doesNotMatch(text(w.page(d({}), NOW, 'dev')), /Check-out button/, 'not installed yet');
});

test('the status card says each state in words, and an interruption never says "Occupied"', () => {
  const w = mod()._t.words, say = (role, o) => { const x = w(ANS(role, o), NOW); return x.h + ' / ' + x.p; };
  assert.equal(say('cleaner', { state: 'team', since: T('12:10') }), 'Team inside / Since 12:10 pm. Yan arrives tomorrow, 2:00 pm.');
  assert.equal(say('cleaner', STAY), 'Occupied / Do not go in. Leaves tomorrow, 12:00 noon.');
  assert.equal(say('owner', Object.assign({ name: 'Zed' }, STAY)), 'Occupied / Zed. Check-out is tomorrow, 12:00 noon.');
  assert.equal(say('cleaner', Object.assign({}, STAY, { check: true, co: T('12:00') })), 'Looks checked out / Check-out is at 12:00 noon. Knock first.');
  assert.equal(say('cleaner', { state: 'somebody', zones: Z({ 3: 'on' }), zone_since: { 3: T('13:05') } }), 'Presence detected / In the kitchen since 1:05 pm.');
  assert.equal(say('cleaner', { state: 'door_open', doors: { main: { s: 'on', at: T('12:31') } } }), 'Main door is open / Open since 12:31 pm. No presence detected.');
  assert.equal(say('owner', { state: 'power_out', net: { since: T('13:10'), until: T('17:00') } }), 'Power is out / Since 1:10 pm. Planned until 5:00 pm.');
  assert.equal(say('owner', { state: 'power_out', stay: true, net: { since: T('13:10'), until: null } }), 'Power is out / Since 1:10 pm. Not planned. Guest stay. Tell the guest.');
  assert.equal(say('cleaner', { state: 'power_out', stay: true, net: { since: T('13:10'), until: null } }), 'Power is out / Since 1:10 pm. Not planned. Guest stay. Knock first.');
  assert.equal(say('cleaner', { state: 'power_out', net: { since: T('13:10') } }), 'Power is out / Since 1:10 pm. Not planned. Knock first.');
  assert.equal(say('cleaner', { state: 'occupied', stay: true, co: null }), 'Occupied / Do not go in.', 'an early guest: no old check-out time');
  assert.equal(say('cleaner', { state: 'offline', stay: true, net: { since: T('13:10') } }), 'The unit is offline / Since 1:10 pm. No internet, or no power. Guest stay. Knock first.');
  assert.equal(say('cleaner', { state: 'cloud', net: { since: T('13:10') } }), 'Sensors have no signal / Since 1:10 pm. Knock first.');
  assert.equal(say('cleaner', { state: 'unsure' }), 'Not sure / The sensors do not agree. Knock first.');
  for (const s of ['power_out', 'offline', 'cloud', 'no_signal']) assert.doesNotMatch(say('cleaner', { state: s, stay: true, net: { since: T('13:10') } }), /Occupied|Empty/);
});
test('an answer that gets old on this phone turns into "No signal" by itself', () => {
  const t = mod()._t; assert.equal(t.words(ANS('cleaner', { at: NOW - 299 }), NOW).state, 'empty');
  const o = t.words(ANS('cleaner', { at: T('09:14') }), NOW); assert.equal(o.h + ' / ' + o.p, 'No signal / Last data at 9:14 am. Knock first.');
  const p = text(t.page(ANS('owner', Object.assign({}, LIVE, MGR, { state: 'somebody', zones: Z({ 3: 'on' }), at: T('09:14') })), NOW, 'unit')); assert.doesNotMatch(p, /98 W|Closed at|Presence detected/, 'no old reading as if it were now');
});
test('staff page: status, doors, zones and nothing else; in a stay no zone, door or number', () => {
  const t = mod()._t, h = t.page(ANS('cleaner', Object.assign({ state: 'team' }, LIVE, { zones: Z({ 3: 'on' }) })), NOW, 'power'), x = text(h);
  assert.doesNotMatch(h, /role="tab"/); assert.match(x, /Main door Closed at 12:31 pm Closed/); assert.match(h, /aria-label="Floor plan\. Bed: no presence\. Sofa: no presence\. Kitchen: presence detected\. Walkway: no presence"/);
  assert.doesNotMatch(x, /kWh| W |°C|Battery|dust/i);
  const s = text(t.page(ANS('cleaner', STAY), NOW, 'unit')); assert.match(s, /Occupied Do not go in\./); assert.match(s, /Zones are off in a stay/); assert.doesNotMatch(s, /Main door|Gate|Since|kWh/);
  assert.match(text(t.page(ANS('cleaner', Object.assign({}, LIVE, { zones: Z({ 2: 'unavailable' }) })), NOW)), /Zone sensor has no signal/, 'one dead zone: no plan that says nobody');
});
test('the floor plan draws a person from the app\u2019s own icons: walking in the walkway, standing in a room', () => {
  const w = {}; vm.runInNewContext(read('icons.js'), { self: w }); load(w); const pl = (z) => w.UN_Unit._t.page(ANS('cleaner', Object.assign({}, LIVE, { state: 'somebody', zones: Z(z) })), NOW);
  const inner = (n) => w.ICON(n).replace(/^<svg[^>]*>|<\/svg>$/g, ''); assert.ok(inner('walk') && inner('stand') && inner('walk') !== inner('stand'));
  const fig = (h) => (h.match(/<g class="UN_fig"[^>]*>(.*?)<\/g>/) || [])[1]; assert.equal(fig(pl({ 4: 'on' })), inner('walk')); assert.equal(fig(pl({ 3: 'on' })), inner('stand')); assert.equal(fig(pl({})), undefined);
});
test('the TV wall sensor: its area glows on presence, a dashed edge without signal, only a dot when off, nothing from an older report', () => {
  const t = mod()._t, h = (tv, o) => t.page(ANS('cleaner', Object.assign({}, LIVE, { zones: Z(tv === undefined ? {} : { tv }) }, o)), NOW);
  const on = h('on'); assert.match(on, /UN_tvon/); assert.equal((on.match(/class="UN_tvw"/g) || []).length, 3); assert.match(text(on), /TV wall sensor/); assert.match(on, /Walkway: no presence\. TV wall sensor: presence detected"/);
  const off = h('off'); assert.match(off, /class="UN_tv"/); assert.doesNotMatch(off, /UN_tvon|UN_tvw|UN_tvx/); assert.match(off, /TV wall sensor: no presence"/);
  for (const v of ['unavailable', 'unknown', null]) { assert.match(h(v), /UN_tvx/); assert.match(h(v), /TV wall sensor: no signal"/); assert.doesNotMatch(h(v), /UN_tvon/); }
  assert.doesNotMatch(h(undefined), /UN_tv|TV wall/); assert.doesNotMatch(h('on', STAY), /UN_tv|TV wall/, 'hidden in a stay');
});
test('zones in a stay: owner and admin see the plan, the cleaner not before the check-out day; no plan from an old report or an older server (D-498)', () => {
  const t = mod()._t, z = { zones: Z({ 1: 'on', tv: 'on' }) }, pg = (role, o) => t.page(ANS(role, Object.assign({}, STAY, role === 'cleaner' ? {} : MGR, z, o)), NOW, 'unit');
  for (const r of ['owner', 'admin']) { assert.match(pg(r), /aria-label="Floor plan\. Bed: presence detected\. Sofa: no presence/); assert.match(text(pg(r)), /Staff see this only on the check-out day\./); assert.doesNotMatch(text(pg(r)), /Zones are off/); }
  assert.match(pg('owner', { state: 'arriving', stay: false }), /Floor plan\. Bed: presence/, 'a guest is arriving');
  assert.doesNotMatch(pg('cleaner'), /Floor plan/); assert.match(text(pg('cleaner')), /Zones are off in a stay/, 'also when a wrong answer has the zones');
  assert.doesNotMatch(pg('owner', { at: T('09:14') }), /Floor plan/); assert.doesNotMatch(pg('owner', { state: 'cloud', net: { since: T('13:10') } }), /Floor plan/); assert.match(text(pg('owner', { zones: undefined })), /No zone reading now/);
});
test('3.11.24 the check-out day: the cleaner sees the plan while the guest is still inside, and only then (D-501)', () => {
  const t = mod()._t, z = { zones: Z({ 1: 'on' }) }, pg = (o) => t.page(ANS('cleaner', Object.assign({}, STAY, z, o)), NOW, 'unit');
  const day = pg({ co: T('14:00') }); assert.match(day, /Floor plan\. Bed: presence detected/); assert.match(text(day), /Occupied/); assert.match(text(day), /The guest is still inside\. Do not go in yet\./); assert.doesNotMatch(text(day), /Main door|Since|kWh/);
  assert.match(text(pg({ co: T('14:00'), check: true })), /The guest can still be inside\. Knock first\./);
  for (const o of [{ co: T('14:00') + 86400 }, { co: null }, { co: T('14:00'), zones: undefined }, { co: T('14:00'), at: T('09:14') }, { co: T('14:00'), state: 'offline', net: { since: T('13:10') } }]) assert.doesNotMatch(pg(o), /Floor plan/, JSON.stringify(o));
});
test('one quiet zone sensor after a restart says so; any other lost sensor is still "no signal"', () => {
  const w = mod()._t.words, D2 = { doors: { main: { s: 'off' }, gate: { s: 'off' } } }, say = (o, role) => w(ANS(role || 'owner', Object.assign({ state: 'cloud', stay: true, net: { since: T('13:10') } }, MGR, D2, o)), NOW);
  assert.equal(say({}).h + ' / ' + say({}).p, 'Zone sensor is waiting / Since 1:10 pm. It sends again when somebody moves. The other sensors work. Guest stay. Knock first.');
  for (const o of [{ online: Object.assign({}, MGR.online, { zone: false }) }, { online: Object.assign({}, MGR.online, { bed: false }) }, { doors: { main: { s: 'unavailable' }, gate: { s: 'off' } } }, { doors: undefined }, { online: undefined }]) assert.equal(say(o).h, 'Sensors have no signal');
});
test('owner page: four tabs; live power also in a stay (owner, 27 Dec); power, air and device words', () => {
  const t = mod()._t, d = ANS('owner', Object.assign({}, LIVE, MGR)), pg = (x, tab) => text(t.page(x, NOW, tab));
  assert.equal((t.page(d, NOW, 'unit').match(/role="tab"/g) || []).length, 4);
  assert.match(pg(d, 'unit'), /26 °C Room 98 W 4 plugs Good Air/);
  assert.match(pg(d, 'power'), /98 W now 2\.4 kWh today 4 of 4 plugs/); assert.match(pg(d, 'power'), /Floor lamp 0 kWh today No signal/); assert.match(pg(d, 'power'), /Last power cut 1:00 am to 3:00 am/); assert.match(pg(d, 'power'), /Last internet cut None yet/);
  assert.match(pg(d, 'air'), /The air is good Fine dust 9 µg\/m³\. The limit is 35\./); assert.match(pg(d, 'air'), /Room light Dark/);
  assert.match(pg(Object.assign({}, d, { pm: 36 }), 'air'), /The air is dusty/); assert.match(pg(Object.assign({}, d, { pm: null }), 'air'), /No air reading/);
  assert.match(pg(d, 'dev'), /2 devices need a look/); assert.match(pg(d, 'dev'), /Test mode Rules write a note\. They switch nothing\./);
  assert.doesNotMatch(text(t.page(Object.assign({}, d, { at: T('09:14') }), NOW, 'power')), /98 W|92 W|Now, and| Off /, 'an old reading is never "now"');
  const { lux, ...m } = MGR, s = ANS('owner', Object.assign({}, STAY, m, { doors: { main: { s: 'off' }, gate: { s: 'off' } } }));
  assert.match(pg(s, 'unit'), /98 W 4 plugs/); assert.match(pg(s, 'power'), /98 W now .*Now, and used today/); assert.match(pg(s, 'unit'), /No zone reading now/); assert.doesNotMatch(pg(s, 'unit') + pg(s, 'power') + pg(s, 'air'), /Closed at|Room light/);
  assert.match(pg(Object.assign({}, s, { w: undefined }), 'unit'), /2\.4 kWh Today/, 'no watts sent: the use of today');
});
test('the server\u2019s words are escaped, and nothing in the module can switch a device', () => {
  assert.doesNotMatch(mod()._t.page(ANS('owner', { next: { at: T('14:00', '10'), name: '<img src=x>' } }), NOW, 'unit'), /<img/);
  assert.deepEqual([...new Set([...SRC.matchAll(/\.rpc\('([^']+)'/g)].map((m) => m[1]))].sort(), ['unit_status_v1', 'unit_tap_v1']); assert.doesNotMatch(SRC, /fetch\(|XMLHttp|WebSocket|localStorage|sessionStorage/);
});

// ---------------------------------------------------------------- in the app
const CUR = { uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: '2026-10-17', nights: 5, guests: 2, source: 'direct' };
const NXT = { uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: '2026-10-17', checkout_date: '2026-10-19', nights: 2, guests: 2, source: 'airbnb' };
const PG = { data: null, error: { code: 'PGRST202' } };
async function app(role, hash, ans, o = {}) {
  let W1;
  const n = () => Math.floor(Date.now() / 1000), un = {}; // the answer's clock is this computer's, as the real server's is
  if (ans !== undefined) { un.unit_status_v1 = () => ans === PG ? PG : ({ data: Object.assign({}, ans, { now: n(), at: n() - 20 }), error: null }); un.unit_tap_v1 = o.tap || (() => ({ data: { ok: true, id: 7 }, error: null })); }
  const h = baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-17', { uid: 'stay-1' }), stayRow('Demo Guest Two', '2026-10-17', '2026-10-19', { uid: 'stay-2' })], { current_guest: o.vacant ? null : CUR, next_guest: NXT }) }, un));
  const a = await boot({ role, hash, handlers: h, winInit: (win) => { W1 = win; load(win); } }); await a.flush(); await settle(); await a.flush(); a.U = W1.UN_Unit; return a;
}
test('the guest card and the calendar on the first day: never "in the house" before a check-in is seen', async () => {
  const say = async (role, over, ci = '2026-10-15') => {
    const n = Math.floor(Date.now() / 1000), un = over === null ? {} : { unit_status_v1: () => ({ data: Object.assign({}, ANS(role, STAY), over, { now: n, at: n - 20 }), error: null }) };
    const a = await boot({ role, hash: '#home', handlers: baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', ci, '2026-10-17', { uid: 'stay-1' })], { current_guest: Object.assign({}, CUR, { checkin_date: ci }), next_guest: null }) }, un)), winInit: (w) => load(w) });
    await a.flush(); await settle(); await a.flush(); return text(a.els['v-home'].innerHTML);
  };
  assert.match(await say('owner', null), /Today’s guest/); assert.match(await say('owner', {}), /Today’s guest/, 'a server that does not say it'); assert.match(await say('owner', { in_at: 0 }), /Arrives today/);
  assert.match(await say('owner', { in_at: T('15:42') }), /Checked in 3:42 pm/); assert.match(await say('cleaner', { in_at: 0 }), /Arrives today/);
  for (const o of [null, {}, { in_at: 0 }]) assert.doesNotMatch(await say('owner', o), /in the house|settled in|guest in\b|staying now/i);
  assert.match(await say('owner', { in_at: 0 }, '2026-10-14'), /Now · in the house/, 'the second day is as before');
});
const asked = (a, f) => a.calls.filter((c) => c[0] === f);

test('Today: staff get one line on the guest card, owner and admin one Unit row', async () => {
  const c = (await app('cleaner', '#home', ANS('cleaner', STAY))).els['v-home'].innerHTML;
  assert.equal((c.match(/class="UN_line/g) || []).length, 1); assert.match(c, /<a class="UN_line UN_due" href="#unit"/); assert.doesNotMatch(c, /UN_row/);
  const v = (await app('cleaner', '#home', ANS('cleaner', Object.assign({ state: 'empty' }, LIVE)), { vacant: true })).els['v-home'].innerHTML; assert.equal((v.match(/class="UN_line/g) || []).length, 1, 'nobody staying: on the free card');
  for (const role of ['owner', 'admin']) { const m = (await app(role, '#home', ANS(role, Object.assign({}, LIVE, MGR)))).els['v-home'].innerHTML; assert.equal((m.match(/UN_row"/g) || []).length, 1, role); assert.match(text(m), /Unit Empty · 26 °C · 98 W/); assert.doesNotMatch(m, /UN_line/); }
});
test('Today without the server function, not linked, or for another role: nothing at all', async () => {
  for (const [role, ans] of [['cleaner', PG], ['owner', PG], ['owner', { ok: true, state: 'not_set_up', role: 'owner' }], ['admin', { ok: false, reason: 'not_authorized' }], ['finance', ANS('finance')], ['supplies', ANS('supplies')]]) {
    const a = await app(role, '#home', ans); assert.doesNotMatch(a.els['v-home'].innerHTML, /UN_|href="#unit"/, role); if (/finance|supplies/.test(role)) assert.equal(asked(a, 'unit_status_v1').length, 0, role + ' asks nothing');
  }
});
test('More: one Unit row in House for the three roles, also when More opens first; none without the server function', async () => {
  for (const role of ['owner', 'admin', 'cleaner']) { const h = (await app(role, '#more', ANS(role, STAY))).els['v-more'].innerHTML, g = h.slice(h.indexOf('data-g="house"')); assert.equal((h.match(/href="#unit"/g) || []).length, 1, role); assert.ok(g.indexOf('href="#unit"') < g.indexOf('data-g="guides"'), role); }
  assert.doesNotMatch((await app('owner', '#more', PG)).els['v-more'].innerHTML, /#unit/);
});
test('More: Home Assistant for owner and admin only, and only with a safe https address in app_settings', async () => {
  const more = async (role, value) => {
    const from = () => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, in: (k, keys) => Promise.resolve({ data: keys.includes('ha_link_secret') && value ? [{ key: 'ha_link_secret', value }] : [], error: null }), then: (ok) => Promise.resolve({ data: [], error: null }).then(ok) }; return q; };
    const a = await boot({ role, hash: '#more', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([], { current_guest: null, next_guest: null }) }), winInit: (win) => { const c = win.supabase.createClient(); c.from = from; } });
    await a.flush(); await settle(); await a.flush(); return a.els['v-more'].innerHTML;
  };
  for (const role of ['owner', 'admin']) assert.match(await more(role, 'https://ha.example.com'), /href="https:\/\/ha\.example\.com"[^>]*>[\s\S]*?Home Assistant/, role);
  for (const role of ['cleaner', 'finance', 'supplies']) assert.doesNotMatch(await more(role, 'https://ha.example.com'), /Home Assistant/, role);
  for (const v of ['', 'javascript:alert(1)', 'http://ha.example.com', 'https://x"onclick=1']) assert.doesNotMatch(await more('owner', v), /Home Assistant/, v);
});
test('Today draws again when the reads fail and the last answer gets old', async () => {
  let t = NOW * 1000, ok = true, n = 0; const w = {}; class Clock extends Date { static now() { return t; } }
  load(w, { Date: Clock }); const U = w.UN_Unit; U.init({ rpc: async () => ok ? { data: ANS('cleaner', LIVE), error: null } : { data: null, error: { code: '500' } }, role: () => 'cleaner', redraw: () => { n++; } });
  await U.ask(); assert.equal(n, 1); assert.match(text(U.line()), /Unit is empty/); ok = false;
  t += 60000; await U.ask(true); assert.equal(n, 1, 'one failed read changes nothing'); t += 300000; await U.ask(true); assert.equal(n, 2); assert.match(text(U.line()), /No signal\. Knock first\./);
  U.reset();
});
test('the open Unit page reads each 15 seconds, Today once a minute, and closing the page leaves Today with a timer', async () => {
  let t = NOW * 1000, n = 0, wait = null; const w = {}; class Clock extends Date { static now() { return t; } }
  load(w, { Date: Clock, setTimeout: (f, ms) => { wait = { f, ms }; return wait; }, clearTimeout: (x) => { if (x === wait) wait = null; } });
  const U = w.UN_Unit, box = { addEventListener() {}, removeEventListener() {}, innerHTML: '' }; let today = true;
  U.init({ rpc: async () => { n++; return { data: ANS('owner', Object.assign({}, LIVE, MGR)), error: null }; }, role: () => 'owner', watching: () => today, redraw: () => {} });
  const fire = async () => { const x = wait; wait = null; t += x.ms; x.f(); await settle(); };
  await U.ask(); assert.equal(n, 1); assert.equal(wait.ms, 60000, 'Today'); t += 5000; await U.ask(); assert.equal(n, 1);
  today = false; await U.mount(box, {}); assert.equal(n, 1, 'a new answer is used again'); assert.equal(wait.ms, 10000, 'the open page: 15 seconds after the answer');
  await fire(); assert.equal(n, 2); assert.equal(wait.ms, 15000);
  U.unmount(); await fire(); assert.equal(n, 2, 'nothing shows it: no read'); assert.equal(wait, null);
  today = true; await U.ask(); assert.equal(n, 2); assert.equal(wait.ms, 45000, 'Today has its timer again, a minute after the answer'); await fire(); assert.equal(n, 3); assert.equal(wait.ms, 60000);
  const f = []; box.querySelector = () => ({ focus: (o) => f.push(o) });
  { const w2 = {}; load(w2, { document: { get activeElement() { return { getAttribute: () => 'unit' }; }, addEventListener() {}, removeEventListener() {} } }); const U2 = w2.UN_Unit; U2.init({ rpc: async () => ({ data: ANS('owner', MGR), error: null }), role: () => 'owner' }); await U2.mount(box, {}); assert.ok(f.length && f.every((o) => o && o.preventScroll === true), 'a refresh never scrolls the page'); U2.unmount(); U2.reset(); }
  U.reset();
});
test('the taps: the right card, one request, a toast with Undo, and Undo sends the id back', async () => {
  const has = async (role, o, vac) => { const h = (await app(role, '#home', ANS(role, o), { vacant: vac })).els['v-home'].innerHTML; return [...h.matchAll(/data-act="un-tap" data-k="(\w+)"/g)].map((m) => m[1]); };
  assert.deepEqual(await has('owner', Object.assign({}, LIVE, MGR, { state: 'ready', taps: { way: true } }), true), ['way']);
  assert.deepEqual(await has('admin', Object.assign({}, STAY, { taps: { not_guest: true } })), ['not_guest']);
  assert.deepEqual(await has('cleaner', Object.assign({}, STAY, { check: true })), ['left']); assert.deepEqual(await has('cleaner', STAY), []);
  for (const role of ['cleaner', 'owner', 'admin']) assert.deepEqual(await has(role, Object.assign({}, STAY, { check: true }), true), ['left'], role + ': the check-out time is over, so Today has no Now card, but the button is there once');
  { const h = (await app('admin', '#home', ANS('admin', Object.assign({}, STAY, { early: true, taps: { not_guest: true } })))).els['v-home'].innerHTML; assert.equal((h.match(/data-k="not_guest"/g) || []).length, 1); assert.ok(h.indexOf('data-k="not_guest"') > h.indexOf('Demo Guest Two'), 'an early guest: Undo is on the Next card'); }
  { const w = {}; load(w); const U = w.UN_Unit, early = (o) => ANS('owner', Object.assign({}, STAY, { early: true, taps: { not_guest: true } }, o)); let d; U.init({ rpc: async () => ({ data: d, error: null }), role: () => 'owner', redraw: () => {} });
    d = early({ next: null, now: Math.floor(Date.now() / 1000), at: Math.floor(Date.now() / 1000) }); await U.ask(true); assert.match(U.act('free'), /data-k="not_guest"/, 'the booking of an early guest is cancelled: Undo is on the free card');
    U.reset(); d = early({ now: d.now, at: d.at }); await U.ask(true); assert.equal(U.act('free'), '', 'with a next guest it is only on the Next card'); U.reset(); }
  const a = await app('cleaner', '#home', ANS('cleaner', Object.assign({}, STAY, { check: true }))), U = a.U;
  await Promise.all([U.tap('left'), U.tap('left')]); await settle();
  const t = asked(a, 'unit_tap_v1'); assert.equal(t.length, 1, 'a double tap is one request'); assert.equal(t[0][1].p_kind, 'left'); assert.equal(t[0][1].p_undo, null);
  assert.doesNotMatch(a.els['v-home'].innerHTML, /un-tap/, 'the button leaves after the tap');
  await U.undo('left:7'); await settle(); assert.equal(asked(a, 'unit_tap_v1')[1][1].p_undo, 7); assert.match(a.els['v-home'].innerHTML, /un-tap/, 'and comes back after Undo');
  await U.undo('left:7; drop'); assert.equal(asked(a, 'unit_tap_v1').length, 2, 'only an id is sent');
});
test('a reload on the page itself: it reads and draws without Today; then Today still works', async () => {
  assert.equal(asked(await app('cleaner', '#unit', ANS('cleaner', STAY)), 'unit_status_v1').length, 1, 'the app opened on the page asks once');
  for (const [r, want] of [[{ data: ANS('cleaner', Object.assign({}, STAY)), error: null }, /Occupied Do not go in\./], [PG, /Not set up yet/], [{ data: null, error: { code: '500' } }, /Could not load/]]) {
    const U = mod(), box = { innerHTML: '', addEventListener() {}, removeEventListener() {} }; await U.mount(box, { client: { rpc: async () => r }, role: 'cleaner' }); assert.match(text(box.innerHTML), want); U.unmount(); U.reset(); }
  const f = await app('finance', '#unit', ANS('finance')); assert.equal(asked(f, 'unit_status_v1').length, 0, 'another role goes to Today');
});
test('a tap that is not saved says so and the button stays', async () => {
  const a = await app('cleaner', '#home', ANS('cleaner', Object.assign({}, STAY, { check: true })), { tap: () => ({ data: null, error: { code: '500' } }) }), U = a.U;
  await U.tap('left'); await settle(); assert.match(a.els['v-home'].innerHTML, /un-tap/);
});
test('wiring: route, roles, shell files, demo states', () => {
  const app0 = read('app.js'), html = read('index.html'), sw = read('sw.js');
  assert.match(app0, /unit: \{ src: 'unit\/UN_unit\.js', css: 'unit\/UN_unit\.css', global: 'UN_Unit', title: 'Unit', roles: \['owner', 'admin', 'cleaner'\]/); assert.match(app0, /'DC_Door', 'UN_Unit',/, 'cleared at sign-out');
  for (const x of ['id="v-unit"', 'href="unit/UN_unit.css"']) assert.ok(html.includes(x), x); assert.ok(html.indexOf('unit/UN_unit.js') < html.indexOf('src="app.js"') && /location\.hash !== '#unit'/.test(app0)); assert.ok(sw.includes("'./unit/UN_unit.js', './unit/UN_unit.css'"));
  assert.ok(D);
});
test('the tab strip of Bookings fills its width with any number of tabs', () => { const c = read('manage/N_manage.css'); assert.match(c, /\.N_seg \{[^}]*grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: minmax\(0, 1fr\)/); });

// ---------------------------------------------------------------- 3.11.23: the staff Today follows the check-in
const ARR = { uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: '2026-10-15', checkout_date: '2026-10-19', nights: 4, guests: 2, source: 'airbnb' };
const OUT = { uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: '2026-10-15', nights: 3, guests: 2, source: 'direct' };
async function dayApp(over, o = {}) {
  const n = Math.floor(Date.now() / 1000), rows = [stayRow('Demo Guest One', '2026-10-12', '2026-10-15', { uid: 'stay-1' }), stayRow('Demo Guest Two', '2026-10-15', '2026-10-19', { uid: 'stay-2' })];
  const a = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', Object.assign({ staff_home_v1: () => HOMEWITH(o.noOut ? rows.slice(1) : rows, { current_guest: o.cur || OUT, next_guest: o.cur === ARR ? null : ARR }),
    unit_status_v1: () => ({ data: Object.assign({}, ANS('cleaner'), over, { now: n, at: n - (o.old || 20) }), error: null }) }, o.more || {})), winInit: (w) => load(w) });
  await a.flush(); await settle(); await a.flush(); a.h = a.els['v-home'].innerHTML; return a;
}
test('the guest is in: To do today and Room ready turn done by themselves, with nothing to mark', async () => {
  for (const o of [{}, { cur: ARR }, { old: 40 * 60 }]) {
    const { h } = await dayApp({ state: 'ready', stay: false, guest_in: true }, o), t = text(h);
    assert.match(t, /checked in/i); assert.match(t, /No cleaning now/); assert.match(t, /Nothing to mark now/);
    assert.doesNotMatch(t, /Arrives today/, 'no card still waits for the guest');
    assert.doesNotMatch(h, /data-act="v7-room"/, 'no Mark and no Undo'); assert.doesNotMatch(t, /Start cleaning/);
  }
});
test('the guest is not in yet, or the server does not say it: the cards are as before', async () => {
  for (const over of [{ guest_in: false }, {}]) { const { h } = await dayApp(over), t = text(h); assert.doesNotMatch(t, /Nothing to mark now|No cleaning now/); assert.match(t, /Start cleaning|Next: a room|Room ready/i); }
});
test('turnover morning: the guest before is inside, so the cleaner is told not to go in', async () => {
  const t = text((await dayApp(Object.assign({}, STAY))).h); assert.match(t, /Do not go in|Occupied/); assert.doesNotMatch(t, /No check-in yet|Knock first/);
});
test('only the door code says it: the cleaner has one Undo check-in, on To do today', async () => {
  const a = await dayApp({ state: 'ready', stay: false, guest_in: true, taps: { not_guest: true } }, { cur: ARR }); assert.equal(a.h.split('data-k="not_guest"').length - 1, 1); assert.match(text(a.h), /Use this when staff opened the door/);
  assert.doesNotMatch((await dayApp({ state: 'ready', stay: false, guest_in: true }, { cur: ARR })).h, /data-k="not_guest"/);
});
test('a Check-in mark of an admin: the cleaner sees that the guest is in, not the time', async () => {
  const { h } = await dayApp({ guest_in: true, state: 'ready', stay: false }, { cur: ARR, more: { staff_stay_marks_v1: () => ({ data: { ok: true, ticks: {}, answers: {}, room_ready: null, checked: { in: { at: '2026-10-15T06:31:00Z', by: 'u' }, out: null } }, error: null }) } }), t = text(h);
  assert.match(t, /checked in/i); assert.doesNotMatch(t, /2:31/);
});
test('the cleaner never gets the check-in time, and a ready room with the guest in says Do not go in', () => {
  const w = mod()._t, d = (o) => ANS('cleaner', Object.assign({ state: 'ready' }, o));
  assert.equal(w.words(d({ guest_in: true }), NOW).h, 'Occupied'); assert.match(w.words(d({ guest_in: true }), NOW).p, /Do not go in/); assert.equal(w.words(d({ guest_in: false }), NOW).h, 'Room is ready');
  assert.equal(w.words(ANS('cleaner', Object.assign({}, STAY, { guest_in: false })), NOW).h, 'No check-in yet');
});
test('zones on the staff Today: only on a check-out day; in the stay a row says when they come back', async () => {
  const Z = { 1: 'off', 2: 'off', 3: 'off', 4: 'off' };
  assert.match((await dayApp({ zones: Z })).h, /class="card UN_z"/, 'the guest has left: the plan');
  assert.match(text((await dayApp(Object.assign({}, STAY))).h), /They show again when the guest has left/);
  assert.match((await dayApp({ state: 'occupied', stay: true, zones: Z, co: Math.floor(Date.now() / 1000) })).h, /class="card UN_z"/, '3.11.24: the guest is still inside on the check-out day: the plan too');
  assert.doesNotMatch((await dayApp({ zones: Z }, { noOut: true, cur: ARR })).h, /aria-label="Zones"/, 'not a check-out day');
  assert.doesNotMatch((await dayApp({ zones: Z }, { old: 40 * 60 })).h, /class="card UN_z"/, 'no signal: never old zones');
  assert.doesNotMatch((await dayApp({ zones: Z, guest_in: true })).h, /aria-label="Zones"/, 'the next guest is in');
});
test('owner and admin open Home Assistant from the Unit page when its address is set; the cleaner never', async () => {
  assert.match(SRC, /mgr && O && O\.ha \? O\.ha\(\)/); assert.match(read('app.js'), /ha: function \(\) \{ if \(!M_mgr\(\)\) return '';/);
});

// 3.11.27: still on after the check-out (unit_off_alert)
const OFF = (o) => Object.assign({ at: T('12:03'), tv: 'off', lamp: 'off', stove: 'off', on: [], unknown: [], air: 'ok', air_at: T('12:15'), bad_at: null }, o || {});
test('still on after check-out: the card names each problem first, for staff and admin', () => {
  const w = { }; load(w); const pg = (o, x, role) => text(w.UN_Unit._t.page(ANS(role || 'cleaner', Object.assign({}, LIVE, role === 'owner' ? MGR : {}, { off: OFF(o) }, x)), NOW, 'unit'));
  for (const role of ['cleaner', 'owner']) assert.match(pg({ on: ['tv'], tv: 'on' }, {}, role), /The TV is still on Please switch it off by hand\. TV Did not switch off at 12:03 pm Still on Floor lamp Off Induction stove Off Aircon The room got warmer Off/);
  assert.match(pg({ on: ['lamp', 'stove'], lamp: 'on', stove: 'on', air: 'bad', air_at: T('12:23') }), /2 things are still on Please switch them off by hand\. Check the aircon too\. Floor lamp .*Induction stove .*Aircon Still cool at 12:23 pm Check TV Off/);
  assert.match(pg({ air: 'bad', air_at: T('12:23') }), /Check the aircon The room is still cool\. Please switch it off by hand\. Aircon Still cool at 12:23 pm Check TV Off/);
  assert.match(pg({ unknown: ['tv'], tv: null }), /Could not check the TV Please look when you are in the room\. TV No signal/);
  assert.match(pg({ on: ['tv'], tv: 'on', air: 'wait', air_at: T('14:20') }), /Aircon The room temperature tells by 2:20 pm Checking/);
  assert.match(pg({ on: ['tv'], tv: 'on', air: null, air_at: null }), /Aircon The aircon sends no answer Not known/);
});
test('still on after check-out: "Everything is off" only when all of it is known', () => {
  const w = mod()._t.words, p = (o) => w(ANS('cleaner', Object.assign({}, LIVE, { off: o })), NOW).p;
  assert.match(p(OFF()), /Everything is off\./);
  for (const o of [undefined, null, OFF({ air: 'wait' }), OFF({ air: null }), OFF({ air: 'bad' }), OFF({ tv: null }), OFF({ tv: 'on' })]) assert.doesNotMatch(p(o), /Everything is off/);
});
test('still on after check-out: no card in a stay, for an arriving guest, without a signal or from an old report; one amber area with an open door', () => {
  const w = {}; load(w); const h = (x) => w.UN_Unit._t.page(ANS('cleaner', Object.assign({}, LIVE, { off: OFF({ on: ['tv'], tv: 'on' }) }, x)), NOW, 'unit');
  assert.match(h({}), /UN_off/); assert.match(h({ state: 'team' }), /UN_off/);
  for (const x of [{ state: 'arriving' }, STAY, { guest_in: true }, { state: 'ready' }, { state: 'offline', net: { since: T('13:00') } }, { at: NOW - 400 }, { off: { on: ['tv'] } }, { off: 'x' }]) assert.doesNotMatch(h(x), /UN_off/, JSON.stringify(x));
  const door = h({ state: 'door_open', doors: { main: { s: 'on', at: T('12:31') } } }); assert.match(door, /UN_off/); assert.equal((door.match(/UN_soon/g) || []).length, 1);
});
test('still on after check-out: Today says it in place of "empty", and goes back when it is solved', async () => {
  for (const role of ['cleaner', 'owner']) {
    let off = OFF({ on: ['tv'], tv: 'on' }); const w = {}; load(w); const U = w.UN_Unit; const t = () => role === 'cleaner' ? U.line() : U.row();
    const a = (x) => ({ rpc: async () => ({ data: Object.assign(ANS(role, Object.assign({}, LIVE, MGR, { off })), x), error: null }), role: () => role, redraw() {} });
    U.init(a()); await U.ask(true); assert.match(text(t()), role === 'cleaner' ? /^The TV is still on$/ : /The TV is still on \u00b7 26 \u00b0C$/); assert.match(t(), /UN_soon/);
    U.init(a({ state: 'door_open' })); await U.ask(true); assert.match(text(t()), /Main door is open/);
    off = OFF(); U.init(a()); await U.ask(true); assert.doesNotMatch(text(t()), /still on/); U.reset();
  }
});
