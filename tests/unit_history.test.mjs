// 3.12.0: the history on the Unit tab (owner and admin), unit/UH_history.js. Chart maths, Manila time, escaping, and what staff see.
// Run: node --test tests/unit_history.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read } from './_a_harness.mjs';

const sec = (iso) => Math.floor(Date.parse(iso) / 1000), T = (hm, day) => sec('2028-03-' + (day || '09') + 'T' + hm + ':00+08:00'), NOW = T('14:00'), H = 3600;
const plain = (v) => JSON.parse(JSON.stringify(v));
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const ctx = (w, x) => vm.createContext(Object.assign({ window: w, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp }, x || {}));
const hist = (w = {}) => { vm.runInContext(read('unit/UH_history.js'), ctx(w)); return w.UH_History; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const X = { esc, icon: () => '<svg></svg>', when: (t) => 'at ' + t, draw() {}, rpc: async () => ({ data: null, error: {} }) };
const LIVE = { zones: { 1: 'off', 2: 'off', 3: 'off', 4: 'off' }, main: { s: 'off' } };
const O = (o) => Object.assign({ live: LIVE, inStay: false, words: { h: 'Empty' }, tri: '', stat: (w, x) => '<section>' + esc(w.h) + ' ' + esc(w.p || '') + x + '</section>', off: '', plan: '<i>PLAN</i>', now: NOW, width: 375 }, o || {});
const DATA = (o) => Object.assign({ ok: true, role: 'owner', at: NOW - 60, now: NOW, rate: 12, bed: [[NOW - 5 * H, 26, 55], [NOW - H, 27.4, 56]], k10: [[NOW - 900, 28], [NOW - 300, 28.2]],
  hours: [[T('10:00'), 26.5, 55, 28, 30, 9, 90, 229]], fc: [[NOW + H, 31]], days: [{ t: T('00:00', '07'), p: { fridge: 1.3 }, ac: [1, 2, 4], run: 3 }, { t: T('00:00'), p: { tv: 0.2 }, ac: [0, 0, 0], run: 0 }],
  ac: [], kit: [], tv: [], doors: [], lock: [], rules: [], restart: [], health: [] }, o || {});
const OUT = [[T('11:00') - 20, 'main', 'open'], [T('11:00'), 'main', 'close'], [T('11:00') + 40, 'gate', 'open']];
const AWAY = (o) => DATA(Object.assign({ doors: OUT, kit: [[T('10:00'), T('10:50')]] }, o || {}));
const STAY = (o) => O(Object.assign({ inStay: true, words: { h: 'Checked in' } }, o || {}));
// the live card as it is: no "Guest is out" and nothing added to it
const LIVE_CARD = /^<section>Checked in <\/section>/;

test('the live state wins: a zone on, a door that moved, an unknown sensor: the card stays as it is', () => {
  const t = hist()._t, zone = (k, v) => ({ zones: Object.assign({}, LIVE.zones, { [k]: v }), main: { s: 'off' } });
  assert.match(t.render(X, AWAY(), STAY()), /Guest is probably out/, 'all live data agrees');
  assert.match(t.render(X, AWAY(), STAY({ live: { zones: LIVE.zones, main: { s: 'off', at: T('11:00') } } })), /Guest is probably out/);
  for (const live of [{ zones: zone(1, 'on').zones, main: { s: 'off', at: NOW - 60 } }, { zones: LIVE.zones, main: { s: 'off', at: NOW - 60 } }, { zones: LIVE.zones, main: { s: 'on' } },
    zone(1, 'on'), zone(3, 'on'), zone(2, 'unavailable'), { main: { s: 'off' } }, { zones: LIVE.zones }, undefined]) assert.match(t.render(X, AWAY(), STAY({ live })), LIVE_CARD, JSON.stringify(live));
});
test('one of two leaves and the other cooks, or no kitchen reading: no "Guest is out"', () => {
  const t = hist()._t;
  assert.match(t.render(X, AWAY({ kit: [[T('10:50'), T('11:05')]] }), STAY()), /Guest is probably out.*Kitchen: no movement.*3 of 3/s, 'the kitchen sensor has 5 minutes to go quiet');
  assert.match(t.render(X, AWAY({ kit: [[T('10:50'), T('11:05') + 1]] }), STAY()), LIVE_CARD, 'and not more');
  assert.match(t.render(X, AWAY({ kit: [[T('11:30'), T('11:40')]] }), STAY()), LIVE_CARD);
  assert.match(t.render(X, AWAY({ kit: [] }), STAY()), LIVE_CARD);
});
test('old history, or a failed re-read: no "Guest is out"', async () => {
  assert.match(hist()._t.render(X, AWAY({ at: NOW - 3 * H }), STAY()), LIVE_CARD);
  let fail = false; const m = hist(), x = Object.assign({}, X, { rpc: async () => (fail ? { error: { code: '500' } } : { data: AWAY(), error: null }) }), next = () => new Promise((r) => setImmediate(r));
  m.page(x, STAY()); await next(); assert.match(m.page(x, STAY()), /Guest is probably out/);
  fail = true; m._t.state().got = 1; m.page(x, STAY()); await next(); assert.match(m.page(x, STAY()), LIVE_CARD);
});
test('while the card says "Guest is out" the history is read again after 1 minute, not 5', async () => {
  let n = 0; const m = hist(), x = Object.assign({}, X, { rpc: async () => { n++; return { data: AWAY(), error: null }; } }), next = () => new Promise((r) => setImmediate(r));
  m.page(x, STAY()); await next(); m.page(x, STAY()); m._t.state().got = Date.now() - 61000; m.page(x, STAY()); await next(); assert.equal(n, 2);
});
test('the app gives the history the live zones and the live main door', async () => {
  let got; const w = { UH_History: { page: (x, o) => { got = o; return ''; }, reset() {}, close() {} } }, now = Math.floor(Date.now() / 1000);
  vm.runInContext(read('unit/UN_unit.js'), ctx(w, { document: { hidden: false, addEventListener() {}, removeEventListener() {} } }));
  const st = { ok: true, role: 'owner', state: 'occupied', stay: true, at: now - 10, now, zones: LIVE.zones, doors: { main: { s: 'off' } } };
  w.UN_Unit.init({ role: () => 'owner', rpc: async () => ({ data: st }), toast() {}, haptic() {}, watching: () => true });
  await w.UN_Unit.ask(true); await w.UN_Unit.mount({ innerHTML: '', clientWidth: 375, addEventListener() {}, removeEventListener() {}, querySelector: () => null }, {});
  assert.deepEqual(plain(got.live), { zones: LIVE.zones, main: { s: 'off' } }); w.UN_Unit.reset();
});
test('a day with no estimate says "No estimate", never 0', () => {
  const t = hist()._t;
  assert.deepEqual(plain(t.energy({ p: { a: 1 }, ac: null, run: null })), { plugs: 1, lo: null, mid: null, hi: null, run: null });
  assert.equal(t.energy({ p: {}, ac: [null, null, null] }).mid, null);
  const h = t.render(X, DATA({ days: [{ t: T('00:00', '08'), p: { fridge: 0.7 }, ac: null, run: null }, { t: T('00:00'), p: {}, ac: [0, 0, 0], run: 0 }] }), O()), x = text(h);
  assert.match(x, /Yesterday: No estimate for the aircon\. Plugs 0\.7 kWh\./); assert.doesNotMatch(x, /about 0\.7|aircon ran/); assert.doesNotMatch(h, /NaN|undefined/);
});
test('a dead sensor shows how old its value is; the restart line does not cross "No entry"', () => {
  const t = hist()._t, h = t.render(X, DATA({ hours: [[NOW - 20 * H, 26, 55, 28, 30, 339, 90, 229]], restart: [NOW - 20 * H] }), O());
  assert.match(text(h), /Fine dust[^A-Z]*339[^A-Z]*at \d+/); assert.doesNotMatch(text(h), /hourly value/);
  assert.match(h, /No entry in this time/); assert.doesNotMatch(h, /class="UH_scrub"[^>]*y1="18" y2="202"/); assert.match(h, /class="UH_scrub"[^>]*y2="112"/);
});

test('a day starts at midnight in Manila, not in UTC', () => {
  const t = hist()._t;
  assert.equal(t.mn(T('00:30')).date, 9); assert.equal(t.mn(T('23:59', '08')).date, 8); assert.equal(t.dayStart(t.mn(T('17:00')).k), T('00:00'));
});
test('electricity: a day with no row stays empty, today is the last slot, at most 14 days', () => {
  const t = hist()._t, s = t.daySlots(DATA().days, NOW);
  assert.deepEqual(plain(s.map((x) => [t.mn(x.t).date, !!x.row])), [[7, true], [8, false], [9, true]]); assert.equal(s.at(-1).today, true);
  assert.equal(t.daySlots([{ t: NOW - 40 * 86400 }], NOW).length, 14); assert.equal(t.daySlots([], NOW).length, 1);
  assert.deepEqual(plain((t.energy({ p: { a: 1, b: null }, ac: [null, 2, 1], run: null }))), { plugs: 1, lo: 0, mid: 2, hi: 2, run: null });
});
test('a line has a gap where readings are missing; one value alone is a dot', () => {
  const t = hist()._t;
  assert.deepEqual(plain(t.segments([[0, 1], [600, 2], [9000, 3], [9600, null], [10200, 4]], 1800).map((s) => s.length)), [2, 1, 1]);
  const h = t.render(X, DATA({ k10: [[NOW - 900, 28]] }), O()); assert.match(h, /circle class="UH_dot UH_lkit"/); assert.doesNotMatch(h, /NaN|Infinity|undefined/);
  assert.doesNotMatch(t.render(X, DATA({ bed: [], k10: [], hours: [], fc: [], days: [] }), O()), /NaN|Infinity|undefined/);
  assert.doesNotMatch(t.sheet(X, DATA({ bed: [[NOW - 60, 27, 50]] }), 0, 343), /NaN|Infinity|undefined/);
});
test('guest out: the main door closes, the gate moves, until the next main door opening', () => {
  const t = hist()._t;
  const o = t.outings(OUT, NOW); assert.equal(o.length, 1); assert.equal(o[0][0], T('11:00')); assert.equal(o[0].open, true);
  assert.equal(t.outings(OUT.concat([[T('12:00'), 'main', 'open']]), NOW)[0].open, false);
  assert.equal(t.outings(OUT.concat([[T('11:05'), 'main', 'open']]), NOW).length, 0, 'under 10 minutes');
  assert.equal(t.outings([[T('11:00'), 'main', 'close'], [T('11:05'), 'gate', 'open']], NOW).length, 0, 'gate after 3 minutes');
  assert.equal(t.outings([[T('11:00'), 'main', 'close'], [T('11:00') + 95, 'gate', 'open']], NOW).length, 1, 'gate after 95 s (2 Jan 22:28)');
  assert.equal(t.outings([[T('10:10'), 'gate', 'open'], [T('11:00'), 'main', 'close'], [T('11:00') + 15, 'gate', 'close']], NOW).length, 1, 'an open gate closes after the door (29 Dec 13:38)');
  assert.equal(t.outings([[T('11:00') - 36, 'gate', 'open'], [T('11:00') - 2, 'main', 'open'], [T('11:00'), 'main', 'close'], [T('11:00') + 13, 'gate', 'close']], NOW).length, 0, 'the gate opened just before: came in and shut the gate last (2 Jan 08:41)');
  assert.deepEqual([180, 181].map((s) => t.outings([[T('11:00'), 'main', 'close'], [T('11:00') + s, 'gate', 'open']], NOW).length), [1, 0], '3 minutes, not more');
  assert.deepEqual([300, 301].map((s) => t.outings([[T('11:00') - s, 'gate', 'open'], [T('11:00'), 'main', 'close'], [T('11:00') + 9, 'gate', 'close']], NOW).length), [0, 1], '5 minutes open, not less');
  assert.equal(t.outings([[T('10:59'), 'gate', 'open'], [T('11:00') - 9, 'gate', 'close'], [T('11:00'), 'main', 'close']], NOW).length, 0, 'the gate closed before the door: came in');
  const twice = t.outings([[T('06:00'), 'main', 'close'], [T('06:00') + 30, 'gate', 'open'], [T('11:00'), 'main', 'close'], [T('11:00') + 40, 'gate', 'open']], NOW);
  assert.deepEqual(plain(twice.map((x) => [x[0], x[1]])), [[T('06:00'), T('11:00')], [T('11:00'), NOW]], 'a missed opening: never two outings at the same time');
  assert.deepEqual(plain((t.openings([[50, 'main', 'close'], [60, 'main', 'close'], [80, 'main', 'open']], 'main', 0, 100))), [[0, 50], [80, 100]]);
});
test('in a stay with an outing the card says the guest is probably out; the TV sensor is a weak sign and is not counted', () => {
  const t = hist()._t, d = DATA({ doors: OUT, tv: [[NOW - H, NOW - H + 40]], kit: [[T('10:00'), T('10:50')]], lock: [[T('08:00'), 'open', 'passcode']] });
  const x = text(t.render(X, d, O({ inStay: true })));
  assert.match(x, /Guest is probably out/); assert.match(x, /3 of 3 Signs/); assert.match(x, /TV sensor: 1 signal, up to 40 s\. Weak sign, not counted\./);
  assert.doesNotMatch(text(t.render(X, d, O())), /Guest is probably out/, 'not in a stay');
});
test('a command with no measure says "No proof"; an aircon command of the last 25 minutes says "No proof yet"', () => {
  const t = hist()._t, say = (r) => text(t.render(X, DATA({ rules: [r] }), O())).match(/What the rules did.*?Device health/s)[0];
  assert.match(say([NOW - H, 'purifier_on', 'it was off', null]), /No proof(?! yet)/);
  assert.match(say([NOW - 1400, 'cool_25', 'guest is back', null]), /No proof yet/); assert.match(say([NOW - H, 'cool_25', 'guest is back', null]), /No proof(?! yet)/);
  assert.doesNotMatch(say([NOW - H, 'cool_25', 'guest is back', -1.2]), /No proof/);
});
test('every text from the data is escaped', () => {
  const bad = '<img src=x onerror=1>', h = hist()._t.render(X, DATA({ rules: [[NOW, bad, bad, null]], health: [[bad, NOW, null]], lock: [[NOW - 60, 'open', bad]] }), O());
  assert.doesNotMatch(h, /<img/);
});
test('money only with a rate; the floor plan stays behind a button; old history says so; empty and no answer', () => {
  const t = hist()._t;
  assert.match(text(t.render(X, DATA(), O())), /Pesos/); assert.doesNotMatch(text(t.render(X, DATA({ rate: null }), O())), /Pesos|\u20b1/);
  const h = t.render(X, DATA(), O()); assert.match(h, /Open the floor plan/); assert.doesNotMatch(h, /PLAN/);
  assert.match(text(t.render(X, DATA({ at: NOW - 3 * H }), O())), /History is old\. Last reading/);
  assert.match(text(t.render(X, { ok: true, empty: true }, O())), /No history yet/); assert.match(t.render(X, null, O()), /PLAN[\s\S]*Loading history/);
});
test('the answer of the server: a missing function or a refusal leaves the tab as it was', async () => {
  for (const ans of [{ data: null, error: { code: 'PGRST202' } }, { data: { ok: false, reason: 'not_authorized' }, error: null }]) {
    const m = hist(), base = O(), x = Object.assign({}, X, { rpc: async () => ans }); m.page(x, base); await new Promise((r) => setImmediate(r));
    assert.equal(m.page(x, base), '<section>Empty </section><i>PLAN</i>');
  }
});
test('staff and cleaner see no change, and the history file is never asked for', () => {
  const asked = [], doc = { head: { appendChild: (e) => asked.push(e) }, createElement: (n) => ({ n }) }, w = {};
  vm.runInContext(read('unit/UN_unit.js'), ctx(w, { document: doc }));
  const d = { ok: true, role: 'cleaner', state: 'empty', at: NOW - 30, now: NOW };
  assert.doesNotMatch(w.UN_Unit._t.page(d, NOW, 'unit'), /UH_|Electricity/); assert.equal(asked.length, 0);
  assert.match(read('sw.js'), /unit\/UH_history\.js', '\.\/unit\/UH_history\.css'/);
});

test('an outing is a probability: no "proof", and nothing says "is out" or "guest out" as a fact', () => {
  const t = hist()._t, d = AWAY({ tv: [[NOW - H, NOW - H + 40]], rules: [[NOW - 60, 'aircon_off', 'guest is out', null]] }), h = t.render(X, d, STAY()), x = text(h);
  assert.match(x, /Guest is probably out/); assert.match(x, new RegExp('Main door and gate closed at ' + T('11:00') + '\\. A sleeping guest does not show here\\.'));
  assert.match(x, /3 of 3 Signs/);
  for (const y of [h, t.render(X, d, O()), t.sheet(X, d, 0, 343)]) assert.doesNotMatch(y.replace(/<section(?:(?!<section)[\s\S])*?What the rules did[\s\S]*?<\/section>/, '').replace(/class="[^"]*"/g, ''), /proof|is out|guest out|out since|>Out</i);
});
