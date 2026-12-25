// Staff 3.11.16 (owner 25 Dec 2026 14:40 Manila, "Yes, draft it"): a later check-out on a day another guest checks in warns before it saves and names that guest.
// The rule (CS.LW_check): same-day turnover only (another live stay checks in on the new check-out's date); it warns when the new check-out is at or after
// the arrival minus 60 minutes (within 1 hour of it, at it, or after it). One confirm: Save anyway, Cancel. A warning, never a block (the server's own refusal stays).
// Entry points: the Door code card (+1 h, +2 h), the guest request sheet (Leaves at), Edit booking's Stay tab (Check-out time). Fake data only (Guest A, Guest B, 4821).
// Run: node --test tests/late_checkout_warn_31116.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { CS, read, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const J = (x) => JSON.parse(JSON.stringify(x));
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const HOUSE = { inMin: 840, outMin: 720 };
const ME = { uid: 'u1', guest_name: 'Guest A', checkin_date: '2026-12-23', checkout_date: '2026-12-26', status: 'confirmed' };
const NEXT = (o) => Object.assign({ uid: 'u2', guest_name: 'Bea Guest B', checkin_date: '2026-12-26', checkout_date: '2026-12-28', checkin_time: '14:00:00', status: 'confirmed' }, o || {});

// ------------------------------------------------------------------------------------------------ the rule
test('LW rule: same-day arrival only; warns at or after (arrival - 60 min); the words name the guest and both times', () => {
  const at = (m, next) => CS.LW_check(ME, '2026-12-26', m, [ME, next || NEXT()], HOUSE);
  assert.equal(at(780 - 1), null, '12:59 pm: more than an hour before a 2:00 pm arrival, no warning');
  assert.equal(CS.LW_check(ME, '2026-12-26', 720, [ME, NEXT()], HOUSE), null, 'the house check-out, two hours before: no warning');
  const w60 = at(780); assert.equal(w60.text, 'Bea checks in at 2:00 pm that day. A 1:00 pm check-out leaves only 1 hour to clean.'); assert.equal(w60.gap, 60);
  assert.equal(at(810).text, 'Bea checks in at 2:00 pm that day. A 1:30 pm check-out leaves only 30 minutes to clean.');
  const w0 = at(840); assert.equal(w0.head, 'Bea checks in at 2:00 pm that day.'); assert.equal(w0.why, 'A 2:00 pm check-out leaves no time to clean.'); assert.equal(w0.first, 'Bea');
  assert.equal(at(900).why, 'A 3:00 pm check-out is after they arrive.');
  assert.equal(at(840, NEXT({ checkin_time: '15:00' })).text, 'Bea checks in at 3:00 pm that day. A 2:00 pm check-out leaves only 1 hour to clean.', 'the arriving stay\u2019s own time');
  assert.equal(at(840, NEXT({ checkin_time: null })).head, 'Bea checks in at 2:00 pm that day.', 'no time of its own: the house check-in time');
  assert.equal(at(840, NEXT({ checkin_time: '12:00' })).why, 'A 2:00 pm check-out is after they arrive.');
});

test('LW rule: no warning for another day, a cancelled or blocked row, a row with no guest, or the stay itself; the first name comes from the booking', () => {
  const one = (next, self = ME) => CS.LW_check(self, '2026-12-26', 840, [self, next], HOUSE);
  assert.equal(one(NEXT({ checkin_date: '2026-12-27' })), null, 'arrives the next day: not a same-day turnover');
  assert.equal(one(NEXT({ status: 'cancelled' })), null); assert.equal(one(NEXT({ status: 'blocked' })), null); assert.equal(one(NEXT({ guest_name: '' })), null);
  assert.equal(one(NEXT({ uid: 'direct:u1' }), { uid: 'cascade-direct-u1', checkin_date: '2026-12-20', checkout_date: '2026-12-26' }), null, 'the same stay under its other uid');
  assert.equal(CS.LW_check(ME, '2026-12-26', 840, [ME], HOUSE), null, 'nobody else');
  assert.equal(one(NEXT({ guest_name: 'Mama Ana Demo' })).first, 'Mama Ana', 'a title stays with its name (R5_first)');
  assert.equal(CS.LW_check(null, '2026-12-26', 840, [NEXT()], HOUSE).first, 'Bea', 'no stay to compare: still warns for the arrival');
  assert.equal(CS.LW_GAP, 60);
  assert.deepEqual([720, 750, 780, 840, 1005].map(CS.LW_word), ['12:00 noon', '12:30 pm', '1:00 pm', '2:00 pm', '4:45 pm']);
});

test('LW_html: one confirm, the two lines, Save anyway and Cancel, each with the screen\u2019s own attribute; names escaped', () => {
  const w = CS.LW_check(ME, '2026-12-26', 840, [ME, NEXT({ guest_name: '<b>x</b> Guest' })], HOUSE);
  const h = CS.LW_html(w, (k) => 'data-act="t" data-v="' + k + '"');
  assert.match(h, /^<div class="LW_box" role="alertdialog"/); assert.doesNotMatch(h, /<b>x<\/b>/); assert.match(h, /&lt;b&gt;x&lt;\/b&gt; checks in at 2:00 pm that day\./);
  assert.match(h, /<button class="btn btn-primary" type="button" data-act="t" data-v="yes">Save anyway<\/button><button class="btn btn-ghost LW_no" type="button" data-act="t" data-v="no">Cancel<\/button>/);
  assert.match(CS.LW_html(w, () => 'x', true), /disabled>Saving\u2026</); assert.equal(CS.LW_html(null, () => ''), '');
  const css = read('styles.css'), lw = css.slice(css.indexOf('/* 3.11.16'));
  assert.match(lw, /\.LW_btns \.btn \{ min-height: 48px;/, '44 px taps or more'); assert.doesNotMatch(lw, /#[0-9a-f]{3,8}\b|font-size:\s*\d|px\)? *\/|nowrap/i, 'tokens only, no px font sizes');
});

// ------------------------------------------------------------------------------------------------ entry point 1: the Door code card (+1 h, +2 h)
const NOW = Date.parse('2026-12-26T02:00:00Z');
const LATE = { checkout_at: '2026-12-26T04:00:00Z', options: [{ hours: 1, to: '13:00', ok: true, why: null }, { hours: 2, to: '14:00', ok: true, why: null }], next_at: '2026-12-26T06:00:00Z', ended: false, lock_behind: false, lock_end_was: null };
const OWN = (o) => Object.assign({ ok: true, code: '4821', kind: 'generated', generated_from: 'phone', lock_name: 'Guest 23-26 Dec', lock_status: 'on_lock', on_lock_at: '2026-12-22T02:04:00Z',
  valid_from: '2026-12-23T06:00:00Z', valid_to: '2026-12-26T04:00:00Z', tested_at: '2026-12-23T03:30:00Z', test: 'tested', sent_at: '2026-12-22T07:00:00Z', sent_by_role: 'admin',
  source: 'airbnb', required: false, lock_writes: true, auto_send_direct: false, missing_since: null, missing: null, checkout: null, hold: null, late: LATE }, o || {});
function door(o = {}) {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' };
  class FD extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
  const ctx = vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date: FD, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('doorcode/DC_door.js'), ctx, { filename: 'DC_door.js' });
  const D = win.DC_Door, s = { calls: [], rec: J(OWN(o.rec)) }, h = { toasts: [], asked: [] };
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]);
    if (n === 'staff_door_code_v1') return Promise.resolve({ data: J(s.rec), error: null });
    if (n === 'staff_door_codes_missing_v1') return Promise.resolve({ data: { ok: true, stays: [], checkouts: [], changes: [] }, error: null });
    if (n === 'staff_door_code_late_v1') {
      if (o.refuse) return Promise.resolve({ data: { ok: false, reason: o.refuse }, error: null });
      s.rec = Object.assign({}, s.rec, { late: Object.assign({}, s.rec.late, { checkout_at: '2026-12-26T06:00:00Z' }) }); return Promise.resolve({ data: Object.assign(J(s.rec), { saved_to: '14:00' }), error: null });
    }
    return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'no' } });
  };
  const hooks = { rpc: s.rpc, role: () => 'owner', redraw: () => {}, toast: (m) => h.toasts.push(m), today: () => '2026-12-26', house: () => ({ checkin_time: '14:00', checkout_time: '12:00' }) };
  // the app's hook: the new check-out as a Manila time stamp -> CS.LW_check on the calendar (here Guest B, 2:00 pm)
  if (!o.noHook) hooks.lateWarn = (uid, iso) => { h.asked.push([uid, iso]); const m = new Date(Date.parse(iso) + 8 * 3600000); return CS.LW_check(ME, m.toISOString().slice(0, 10), m.getUTCHours() * 60 + m.getUTCMinutes(), [ME, NEXT(o.next)], HOUSE); };
  D.init(hooks);
  const STAY = { first: 'Guest', checkin_date: '2026-12-23', checkout_date: '2026-12-26', source: 'airbnb' };
  return { D, s, h, html: () => D.day('u1', STAY) };
}
const tap = async (D, act, extra) => { const a = Object.assign({ 'data-dc': act, 'data-dcu': 'u1' }, extra || {}); D._tap({ target: { closest: () => ({ getAttribute: (k) => (k in a ? a[k] : null) }) } }); await settle(); };
const lateCalls = (b) => b.s.calls.filter((c) => c[0] === 'staff_door_code_late_v1');

test('Door code card: +2 h with Guest B arriving at 2:00 pm asks once (Save anyway, Cancel) before anything is saved; Cancel puts the buttons back', async () => {
  const b = door(); b.html(); await settle();
  await tap(b.D, 'late', { 'data-dch-h': '2' });
  assert.deepEqual(b.h.asked, [['u1', '2026-12-26T06:00:00.000Z']], 'the hook gets the new check-out: 12 noon + 2 h');
  assert.equal(lateCalls(b).length, 0, 'nothing saved before the answer');
  const h = b.html(), t = text(h);
  assert.match(t, /Check-out Sat 26 Dec, 12:00 noon Bea checks in at 2:00 pm that day\. A 2:00 pm check-out leaves no time to clean\. Save anyway Cancel/);
  assert.match(h, /class="DC_cfm" role="alertdialog"/); assert.doesNotMatch(h, /data-dch-h="2"/, 'the +1 h / +2 h buttons give way to the one confirm');
  assert.match(h, /data-dc="late-yes"[^>]*>Save anyway</); assert.match(h, /class="btn btn-ghost DC_keepit" type="button" data-dc="late-no"[^>]*>Cancel</);
  await tap(b.D, 'late-no');
  assert.match(b.html(), /data-dch-h="1"/); assert.match(b.html(), /data-dch-h="2"/); assert.equal(lateCalls(b).length, 0, 'Cancel saves nothing');
});

test('Door code card: Save anyway saves once, with the hours tapped; the toast as before', async () => {
  const b = door(); b.html(); await settle();
  await tap(b.D, 'late', { 'data-dch-h': '2' }); await tap(b.D, 'late-yes');
  assert.deepEqual(lateCalls(b), [['staff_door_code_late_v1', { p_stay_uid: 'u1', p_hours: 2 }]]);
  assert.deepEqual(b.h.toasts, ['Check-out moved to 2:00 pm. The door code follows.']);
  assert.doesNotMatch(b.html(), /Save anyway/, 'the confirm is gone after the save');
  await tap(b.D, 'late-yes'); assert.equal(lateCalls(b).length, 1, 'a second Save anyway with nothing waiting does nothing');
});

test('Door code card: +1 h warns too (1:00 pm leaves only 1 hour); nobody that day or an arrival at 4:00 pm saves on the first tap; no hook = as before', async () => {
  const a = door(); a.html(); await settle(); await tap(a.D, 'late', { 'data-dch-h': '1' });
  assert.match(text(a.html()), /Bea checks in at 2:00 pm that day\. A 1:00 pm check-out leaves only 1 hour to clean\./); assert.equal(lateCalls(a).length, 0);
  const b = door({ next: { checkin_date: '2026-12-27' } }); b.html(); await settle(); await tap(b.D, 'late', { 'data-dch-h': '2' });
  assert.deepEqual(lateCalls(b), [['staff_door_code_late_v1', { p_stay_uid: 'u1', p_hours: 2 }]], 'the next guest arrives the next day: saves at once');
  const c = door({ next: { checkin_time: '16:00' } }); c.html(); await settle(); await tap(c.D, 'late', { 'data-dch-h': '2' });
  assert.equal(lateCalls(c).length, 1, '2:00 pm out, 4:00 pm in: two hours to clean, no warning');
  const d = door({ noHook: true }); d.html(); await settle(); await tap(d.D, 'late', { 'data-dch-h': '2' });
  assert.equal(lateCalls(d).length, 1, 'an app without the hook keeps one tap');
});

test('Door code card: the server still refuses an arrival before the new time, in plain words that name the guest', async () => {
  const b = door({ refuse: 'next_guest', next: { checkin_time: '13:30' } }); b.html(); await settle();
  await tap(b.D, 'late', { 'data-dch-h': '1' }); await tap(b.D, 'late-yes');
  assert.equal(lateCalls(b).length, 1);
  assert.match(text(b.html()), /Bea checks in at 1:30 pm that day\. The check-out must end before they arrive\. Not saved\./);
  const n = door({ refuse: 'next_guest', noHook: true }); n.html(); await settle(); await tap(n.D, 'late', { 'data-dch-h': '1' });
  assert.match(text(n.html()), /The next guest arrives before that\. Not saved\./);
});

// ------------------------------------------------------------------------------------------------ entry point 2: the guest request sheet (Leaves at)
const UID = 'cascade-direct-de000000-0000-4000-8000-000000000002';
const FNEXT = { uid: UID, source: 'direct', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: null, notes: null, id_photo_path: null, guest_id: null };
const PROBE = (a) => (a.p_idempotency_key == null ? { error: null, data: { ok: false, outcome: 'invalid_input', field: 'idempotency_key' } } : null);
const SAVED = (a) => PROBE(a) || { error: null, data: { ok: true, outcome: 'saved', kind: 'direct', uid: a.p_uid, checkin_time: a.p_checkin_time, checkout_time: a.p_checkout_time, early_hours: 0, late_hours: 1, clash: false, clash_late: false, clash_early: false } };
const FOLIO = () => ({ error: null, data: { ok: true, outcome: 'folio', kind: 'direct', money: true, fees: { early_per_hour: 100, late_per_hour: 200, free_hours: 0 } } });
const greq = (cal) => boot({ role: 'owner', hash: '#home', winInit: (w) => { w.BK_Booking = { mount() {}, setHost() {}, open() { return true; } }; },
  handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH(cal, { next_guest: FNEXT }), item_request_guest_v1: () => ({ error: null, data: { ok: true } }), booking_times_set_v1: SAVED, staff_booking_folio_v1: FOLIO }) });
const saves = (app) => app.calls.filter((c) => c[0] === 'booking_times_set_v1' && c[1].p_idempotency_key);

test('guest request sheet: Leaves at 1:00 pm with Bea arriving that day asks once in place of the save buttons; Cancel keeps the pick and saves nothing', async () => {
  const app = await greq([stayRow('Demo Guest Two', TODAY, '2026-10-18'), stayRow('Bea Guest B', '2026-10-18', '2026-10-20', { checkin_time: '14:00' })]);
  await app.click({ 'data-act': 'greq-open', 'data-stay': UID }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' }); await app.click({ 'data-act': 'ft-time', 'data-k': 'late', 'data-v': '13:00' });
  await app.click({ 'data-act': 'ft-save', 'data-v': 'fee' }); await app.flush();
  let s = app.els['ft-sec'].innerHTML;
  assert.match(s, /<div class="LW_box" role="alertdialog" aria-label="Bea checks in at 2:00 pm that day\. A 1:00 pm check-out leaves only 1 hour to clean\."><p class="LW_t"><b>Bea checks in at 2:00 pm that day\.<\/b><span>A 1:00 pm check-out leaves only 1 hour to clean\.<\/span><\/p>/);
  assert.doesNotMatch(s, /data-act="ft-save"/, 'one confirm: the save buttons wait'); assert.equal(saves(app).length, 0);
  await app.click({ 'data-act': 'ft-lw', 'data-v': 'no' });
  s = app.els['ft-sec'].innerHTML; assert.match(s, /data-act="ft-save" data-v="fee"/); assert.match(s, /data-v="13:00" aria-pressed="true"/); assert.equal(saves(app).length, 0);
  await app.click({ 'data-act': 'ft-save', 'data-v': 'time' }); await app.click({ 'data-act': 'ft-lw', 'data-v': 'yes' }); await app.flush();
  assert.equal(saves(app).length, 1); assert.equal(saves(app)[0][1].p_checkout_time, '13:00');
});

test('guest request sheet: nobody checking in that day saves on the first tap, as before', async () => {
  const app = await greq([stayRow('Demo Guest Two', TODAY, '2026-10-18')]);
  await app.click({ 'data-act': 'greq-open', 'data-stay': UID }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' }); await app.click({ 'data-act': 'ft-time', 'data-k': 'late', 'data-v': '14:00' });
  await app.click({ 'data-act': 'ft-save', 'data-v': 'time' }); await app.flush();
  assert.equal(saves(app).length, 1); assert.doesNotMatch(app.els['cs-body'].innerHTML, /LW_box/);
});

// ------------------------------------------------------------------------------------------------ entry point 3: Edit booking, Stay tab, Check-out time
const BKNOW = Date.parse('2026-12-01T02:00:00Z'), PID = '0b9c0e0e-0000-4000-8000-000000000001';
function bk(role, warn) {
  const mk = () => { const e = { children: [], attrs: {}, innerHTML: '', id: '', style: {}, _on: new Set() }; e.classList = { add: (c) => e._on.add(c), remove: (c) => e._on.delete(c), contains: (c) => e._on.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); }; e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null); e.removeAttribute = (k) => { delete e.attrs[k]; }; e.appendChild = (c) => { e.children.push(c); return c; }; e.querySelector = () => null; e.focus = () => {}; return e; };
  const body = mk(); const find = (n, id) => (n.id === id ? n : n.children.reduce((a, c) => a || find(c, id), null));
  const win = {}, calls = [], asked = [];
  const sandbox = { window: win, document: { body, createElement: mk, getElementById: (id) => find(body, id), addEventListener() {}, activeElement: null }, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, console, navigator: {} };
  win.ICON = (n) => '<i class="i ' + n + '"></i>';
  for (const f of ['booking/BK_lib.js', 'booking/BK_booking.js']) vm.runInNewContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sandbox, { filename: f });
  const L = win.BK_lib, B = win.BK_Booking; L._setClock(() => BKNOW); L.demoReset(); L.demoSetRole(role);
  const client = { rpc(name, args) { calls.push([name, J(args)]); return Promise.resolve({ data: J(L.demoRpc(name, args)), error: null }); } };
  const times = () => ({ ci: 840, co: 720, inMin: 840, outMin: 720, arrives: { first: 'Bea', at: 840 }, leaves: null });
  const host = { client, role, propertyId: PID, toast() {}, navigate() {}, onChanged() {}, closeSheet() {}, stayTimes: times };
  if (warn) host.lateWarn = (uid, date, min) => { asked.push([uid, date, min]); return CS.LW_check({ uid }, date, min, [NEXT({ checkin_date: date })], HOUSE); };
  B.setHost(() => host);
  const click = (a, v) => B._on('click', { target: { closest: () => ({ tagName: 'BUTTON', getAttribute: (k) => (k === 'data-bk' ? a : k === 'data-v' ? (v == null ? null : String(v)) : null) }) } });
  const input = (n, value) => B._on('change', { type: 'change', target: { value, getAttribute: (k) => (k === 'data-bkf' ? n : null) } });
  return { L, B, calls, asked, click, input, html: () => (find(body, 'bk-body') || { innerHTML: '' }).innerHTML };
}
const tset = (t) => t.calls.filter((c) => c[0] === 'booking_times_set_v1');

for (const role of ['owner', 'admin']) {
  test('Edit booking Stay tab (' + role + '): Check-out time 2:00 pm with Bea arriving that day asks once in place of Save times; Cancel, Save anyway', async () => {
    const t = bk(role, true); t.B.open({ bookingId: t.L.ID.air }); await settle(8);
    t.input('tco', '840'); t.click('tm-save'); await settle(8);
    assert.equal(tset(t).length, 0, 'nothing saved before the answer'); assert.equal(t.asked.length, 1); assert.equal(t.asked[0][2], 840);
    let h = t.html();
    assert.match(h, /class="BK_bad BK_ask BK_lw" role="alertdialog" aria-label="Bea checks in at 2:00 pm that day\. A 2:00 pm check-out leaves no time to clean\."/);
    assert.match(h, /<b>Bea checks in at 2:00 pm that day\.<\/b><span>A 2:00 pm check-out leaves no time to clean\.<\/span>/);
    assert.match(h, /data-bk="tm-lw-no"[^>]*>.*Cancel<\/button>.*data-bk="tm-lw-yes"[^>]*>.*Save anyway<\/button>/s); assert.doesNotMatch(h, /data-bk="tm-save"/);
    assert.doesNotMatch(h, /Bea checks in that day at/, 'the plain same-day line gives way to the warning, said once');
    t.click('tm-lw-no'); await settle(8); h = t.html(); assert.match(h, /data-bk="tm-save"/); assert.doesNotMatch(h, /BK_lw/); assert.equal(tset(t).length, 0);
    t.click('tm-save'); await settle(8); t.click('tm-lw-yes'); await settle(8);
    assert.equal(tset(t).length, 1); assert.equal(tset(t)[0][1].p_checkout_time, '14:00'); assert.match(t.html(), /Times saved/);
  });
}

test('Edit booking Stay tab: a new pick clears the waiting warning; only the check-in changed, or a check-out more than an hour before the arrival, saves at once', async () => {
  const t = bk('owner', true); t.B.open({ bookingId: t.L.ID.air }); await settle(8);
  t.input('tco', '840'); t.click('tm-save'); await settle(8); assert.match(t.html(), /BK_lw/);
  t.input('tco', '750'); assert.doesNotMatch(t.html(), /BK_lw/, 'picking again takes the warning away');
  t.click('tm-save'); await settle(8);
  assert.equal(tset(t).length, 1, '12:30 pm out, 2:00 pm in: 90 minutes, no warning'); assert.equal(tset(t)[0][1].p_checkout_time, '12:30');
  const n = bk('owner', false); n.B.open({ bookingId: n.L.ID.air }); await settle(8); n.input('tco', '840'); n.click('tm-save'); await settle(8);
  assert.equal(tset(n).length, 1, 'a host without lateWarn saves as before');
});

// ------------------------------------------------------------------------------------------------ the app wiring, version and words
test('3.11.16 on shell v162: the app hands the rule to the Door code card and Edit booking; What\u2019s new for owner and admin', () => {
  const app = read('app.js'), lib = read('lib.js');
  assert.match(app, /version: '3\.11\.16'/); assert.match(app, /PC_SHELL = 'cs-shell-v162'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v162'/); assert.match(read('package.json'), /"version": "3\.11\.16"/);
  assert.match(app, /house: DC_house, lateWarn: function \(u, iso\) \{ return LW_atIso\(u, iso\); \}, fold: LC_dayFold/); assert.match(app, /o\.lateWarn = function \(uid, date, min\) \{ return LW_for\(uid, date, min\); \}/);
  assert.match(app, /return CS\.LW_check\(self \|\| LW_stay\(uid\) \|\| \{ uid: uid \}, date, min, staysOf\(\), A_houseT\(\)\)/, 'the calendar the app already holds; no new server call');
  assert.match(lib, /mgr \? \['Late check-out warns when a guest arrives the same day \(3\.11\.16\)'/);
  const wn = CS.A_whatsNew('owner').map((x) => x.title); assert.ok(wn.some((x) => /Late check-out warns when a guest arrives the same day/.test(x)));
  assert.ok(!CS.A_whatsNew('cleaner').some((x) => /Late check-out warns/.test(x.title)), 'the cleaner moves no check-out');
  for (const f of ['lib.js', 'doorcode/DC_door.js', 'booking/BK_booking.js']) assert.doesNotMatch(read(f).match(/3\.11\.16[\s\S]{0,4000}/)[0], /swipe|touchstart/i, f + ': no swipes');
});
