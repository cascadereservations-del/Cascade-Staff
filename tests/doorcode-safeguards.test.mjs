// 3.11.13 door code safeguards (owner 25 Dec 06:15 Manila, "Build with both picks"; the mock pictures he approved): the confirm card (checked in, last code use,
// the sensor, the information lines, Keep code / Remove code with one confirm), the Needs you rows, the held check-out (pick 1, the owner's 6-hour rule of 25 Dec
// 08:17: kept up to 6 hours, ending by itself, Remove code only), a held change (Apply / Keep),
// and late check-out +1 h / +2 h with the "not on the lock yet" words. Owner and admin only; the cleaner sees nothing new.
// Run: node --test tests/doorcode-safeguards.test.mjs. Fake data only (4821, Guest A, Guest B); answers in the shapes of Stay_At_CascadeGSC migration 20270206000400.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read } from './_a_harness.mjs';

const J = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const NOW = Date.parse('2026-12-26T06:00:00Z');
const EV = (o) => Object.assign({ first: 'Guest A', checkin_date: '2026-12-25', checkout_date: '2026-12-28', source: 'airbnb', stay_uid: 'u1',
  checked_in: { yes: true, how: 'guest_in', guest_in_at: '2026-12-25T06:10:00Z' }, last_used_at: '2026-12-25T13:10:00Z', uses: 3, sensor: { state: 'not_connected' } }, o || {});
const OWN = (o) => Object.assign({ ok: true, code: '4821', kind: 'generated', generated_from: 'phone', lock_name: 'Guest 25-28 Dec', lock_status: 'on_lock', on_lock_at: '2026-12-24T02:04:00Z',
  valid_from: '2026-12-25T06:00:00Z', valid_to: '2026-12-28T04:00:00Z', tested_at: '2026-12-25T03:30:00Z', test: 'tested', sent_at: '2026-12-24T07:00:00Z', sent_by_role: 'admin',
  source: 'airbnb', required: false, lock_writes: true, auto_send_direct: false, missing_since: null, missing: null, checkout: null, hold: null, late: null }, o || {});
const MISS = (o) => OWN({ missing_since: '2026-12-25T04:00:00Z', missing: EV(Object.assign({ missing_since: '2026-12-25T04:00:00Z', hours_missing: 26, cancel_mail: true, cancelled_in_app: false, row_gone: false, kept_at: null, in_house: true, on_lock: true }, o || {})) });

function load() {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' };
  class FD extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
  const ctx = vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date: FD, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('doorcode/DC_door.js'), ctx, { filename: 'DC_door.js' });
  return win.DC_Door;
}
function server(rec, o = {}) {
  const s = { calls: [], rec: J(rec), list: J(o.list || { stays: [], checkouts: [], changes: [] }) };
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]);
    if (n === 'staff_door_code_v1') return Promise.resolve({ data: J(s.rec), error: null });
    if (n === 'staff_door_codes_missing_v1') return Promise.resolve({ data: Object.assign({ ok: true }, J(s.list)), error: null });
    if (n === 'staff_door_code_keep_v1') { const q = s.rec.missing_since ? { ok: true, missing: { kept_at: 'x' }, checkout: s.rec.checkout } : { ok: false, reason: 'not_missing' }; return Promise.resolve({ data: q, error: null }); }
    if (n === 'staff_door_code_remove_v1') return Promise.resolve({ data: { ok: true, on_lock: true, lock_delete: true }, error: null });
    if (n === 'staff_door_code_hold_answer_v1') { s.rec = Object.assign({}, s.rec, { hold: null }); return Promise.resolve({ data: J(s.rec), error: null }); }
    if (n === 'staff_door_code_late_v1') {
      if (o.refuse) return Promise.resolve({ data: { ok: false, reason: o.refuse }, error: null });
      s.rec = Object.assign({}, s.rec, { late: Object.assign({}, s.rec.late, { checkout_at: '2026-12-28T05:00:00Z' }) }); return Promise.resolve({ data: Object.assign(J(s.rec), { saved_to: '13:00' }), error: null });
    }
    return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'no' } });
  };
  return s;
}
function boot(rec, o = {}) {
  const D = load(), s = server(rec, o), h = { draws: 0, toasts: [] };
  D.init({ rpc: s.rpc, role: () => o.role || 'owner', redraw: () => { h.draws++; }, toast: (m) => h.toasts.push(m), today: () => '2026-12-26', house: () => o.house || ({ checkin_time: '14:00', checkout_time: '12:00' }) });
  return { D, s, h };
}
const tap = async (D, act, uid, extra) => { const a = Object.assign({ 'data-dc': act, 'data-dcu': uid }, extra || {}); D._tap({ target: { closest: () => ({ getAttribute: (k) => (k in a ? a[k] : null) }) } }); await settle(); };
const STAY = { first: 'Guest', checkin_date: '2026-12-25', checkout_date: '2026-12-28', source: 'airbnb' };
const card = async (rec, o) => { const b = boot(rec, o); b.D.day('u1', STAY); await settle(); return b; };

test('mock 1: the confirm card for a missing booking reads as drawn (code, two marks, the guest, the information lines, Before you answer, the two answers)', async () => {
  const b = await card(MISS()), t = text(b.D.day('u1', STAY));
  assert.equal(t, 'Door code 4821 Booking missing \u00b7 code kept On the lock Guest A Fri 25 to Mon 28 Dec \u00b7 Airbnb Airbnb sent a cancellation email Missing from the calendar for 26 h ' +
    'Before you answer Checked in: yes Guest in marked Fri 25 Dec, 2:10 pm Last code use: Fri 25 Dec, 9:10 pm Used 3 times since check-in Sensor: not connected Home Assistant is not linked yet ' +
    'Keep code Remove code Nothing is removed until you answer. We ask again every day. A kept code ends at check-out.');
  assert.match(b.D.day('u1', STAY), /class="card glass DC_card DC_needc DC_cf"/);
  assert.doesNotMatch(t, /Copy message|Change the code|Allow check-in now|\+1/);
});

test('mock 1 variants: the sensor sees someone 2 min ago; not checked in, never used, sensor unknown, a direct booking cancelled in the app 4 h ago; not on the lock yet', async () => {
  const a = await card(MISS({ sensor: { state: 'present', seen_at: new Date(NOW - 120000).toISOString() } }));
  assert.match(text(a.D.day('u1', STAY)), /Sensor: someone inside Seen 2 min ago/);
  const b = await card(Object.assign(MISS({ source: 'direct', checked_in: { yes: false }, last_used_at: null, uses: 0, sensor: { state: 'unknown', seen_at: new Date(NOW - 3 * 3600000).toISOString() }, hours_missing: 4, cancel_mail: false, cancelled_in_app: true, on_lock: false }), { lock_status: 'pending' }));
  const t = text(b.D.day('u1', STAY));
  assert.match(t, /Booking missing · code kept Not on the lock yet/);
  assert.match(t, /Cancelled in the app \(direct booking\) Missing from the calendar for 4 h/);
  assert.match(t, /Checked in: no Arrives Fri 25 Dec, 2:00 pm Last code use: never No entry with this code yet Sensor: unknown Last reading 3 h ago/);
  assert.match(text((await card(MISS({ sensor: { state: 'absent', seen_at: new Date(NOW - 300000).toISOString() } }))).D.day('u1', STAY)), /Sensor: nobody inside Seen 5 min ago/);
});

test('review fix: the arrival time reads right whatever form the house check-in time comes in (the app passes its label "2:00 pm"; never 2:00 am)', async () => {
  const notIn = MISS({ checked_in: { yes: false }, last_used_at: null, uses: 0 });
  for (const [ci, want] of [['2:00 pm', '2:00 pm'], ['2:00 PM', '2:00 pm'], ['14:00', '2:00 pm'], ['14:00:00', '2:00 pm'], ['12:00 noon', '12:00 noon'], ['12:00 NN', '12:00 noon'],
    ['9:30 AM', '9:30 am'], ['12:15 am', '12:15 am'], ['3:00 p.m.', '3:00 pm']]) {
    const b = await card(notIn, { house: { checkin_time: ci, checkout_time: '12:00 noon' } });
    assert.match(text(b.D.day('u1', STAY)), new RegExp('Checked in: no Arrives Fri 25 Dec, ' + want.replace('.', '\\.') + ' Last code use'), ci);
  }
});

test('Remove code: one confirm with why the guest may be inside; Keep it closes it; Remove code sends once', async () => {
  const b = await card(MISS({ sensor: { state: 'present', seen_at: new Date(NOW - 120000).toISOString() } }));
  await tap(b.D, 'remove', 'u1');
  const h = b.D.day('u1', STAY);
  assert.match(text(h), /Remove Guest A’s door code\? The guest may still be inside: checked in, code used Fri 25 Dec, 9:10 pm, the sensor sees someone\. The code stops working on the lock\. Remove code Keep it$/);
  assert.match(h, /role="alertdialog"/);
  await tap(b.D, 'remove-no', 'u1'); assert.equal(b.s.calls.filter((c) => c[0] === 'staff_door_code_remove_v1').length, 0);
  await tap(b.D, 'remove', 'u1'); await tap(b.D, 'remove-yes', 'u1');
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_remove_v1'), [['staff_door_code_remove_v1', { p_stay_uid: 'u1' }]]);
  const c = await card(MISS({ checked_in: { yes: false }, last_used_at: null })); await tap(c.D, 'remove', 'u1');
  assert.match(text(c.D.day('u1', STAY)), /Remove Guest A’s door code\? The code stops working on the lock\./, 'no sign of anyone: no "may still be inside"');
});

test('pick 1 (the 6-hour rule): a check-out held for a recent use: its own card and words (kept until the held end, the three endings), Remove code only, no Keep', async () => {
  const rec = OWN({ checkout: EV({ last_used_at: '2026-12-28T03:20:00Z', hold_since: '2026-12-28T03:52:00Z', checkout_was: '2026-12-28T04:00:00Z', held_to: '2026-12-28T06:00:00Z', on_lock: true, lock_behind: false }) });
  const b = await card(rec), html = b.D.day('u1', STAY), t = text(html);
  assert.match(t, /^Door code 4821 Check-out held · code kept On the lock Guest A/);
  assert.match(t, /Used in the hour before check-out\. Check-out was 12:00 noon Code kept until 2:00 pm on Mon 28 Dec · ends when the guest checks out, the room is ready or the next guest arrives/);
  assert.match(t, /Remove code Nothing to answer: it ends by itself\. Remove code ends it now\.$/);
  assert.doesNotMatch(t, /Keep code|We ask again|every hour/);
  assert.doesNotMatch(html, /data-dc="keep"/);
  assert.deepEqual(J(b.D.guest('u1')), { code: '4821', word: 'Used before check-out \u00b7 kept', tone: 'need', ic: 'alert' });
  await tap(b.D, 'remove', 'u1');
  assert.match(text(b.D.day('u1', STAY)), /Remove Guest A’s door code\? The guest may still be inside: checked in, code used Mon 28 Dec, 11:20 am\. The code stops working on the lock\. Remove code Keep it$/);
  await tap(b.D, 'remove-yes', 'u1');
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_remove_v1'), [['staff_door_code_remove_v1', { p_stay_uid: 'u1' }]]);
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_keep_v1'), [], 'no Keep for a held check-out');
  assert.deepEqual(b.h.toasts, ['Door code removed. It comes off the lock within 5 minutes.']);
  const lb = await card(OWN({ lock_status: 'pending', checkout: Object.assign({}, rec.checkout, { lock_behind: true }) }));
  assert.match(text(lb.D.day('u1', STAY)), /The lock still ends the code at 12:00 noon: extend it in the TTLock app if the guest needs longer\./, 'no reminders promised: it ends by itself');
  // the departing guest's card on its check-out day (nobody arriving): only while the question waits
  const d = boot(rec); assert.equal(d.D.dayOut('u1', STAY), null, 'loading'); await settle(); assert.match(text(d.D.dayOut('u1', STAY)), /Check-out held/);
  const e = boot(OWN()); e.D.dayOut('u1', STAY); await settle(); assert.equal(e.D.dayOut('u1', STAY), null, 'no question: no card on the check-out day');
});

test('a held change: Keep code (one tap) or Apply change (one confirm), the server once each', async () => {
  const rec = OWN({ hold: EV({ first: 'Guest B', hold_since: '2026-12-26T04:30:00Z', valid_from: '2026-12-25T06:00:00Z', valid_to: '2026-12-28T04:00:00Z', new_from: null, new_to: '2026-12-27T04:00:00Z', kept_at: null }) });
  const b = await card(rec), t = text(b.D.day('u1', STAY));
  assert.match(t, /Booking changed · code kept On the lock Guest B .*Check-out moved earlier, to Sun 27 Dec, 12:00 noon The code still works until Mon 28 Dec, 12:00 noon/);
  assert.match(t, /Keep code Apply change Nothing changes until you answer\./);
  await tap(b.D, 'apply', 'u1');
  assert.match(text(b.D.day('u1', STAY)), /Apply the change to Guest B’s door code\? The guest may still be inside: checked in, code used Fri 25 Dec, 9:10 pm\. The code then works only for the new times\. Apply change Keep it$/);
  await tap(b.D, 'apply-yes', 'u1');
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_hold_answer_v1'), [['staff_door_code_hold_answer_v1', { p_stay_uid: 'u1', p_apply: true }]]);
  const c = await card(rec); await tap(c.D, 'hold-keep', 'u1');
  assert.deepEqual(c.s.calls.filter((x) => x[0] === 'staff_door_code_hold_answer_v1'), [['staff_door_code_hold_answer_v1', { p_stay_uid: 'u1', p_apply: false }]]);
  assert.deepEqual(c.h.toasts, ['Door code kept as it was.']);
});

test('mock 2 b: Needs you rows: a missing booking and a held check-out answer in the row (See ... opens the evidence), a held change opens its day', async () => {
  const list = { stays: [EV({ missing_since: 'x', hours_missing: 26, cancel_mail: true, in_house: true, kept_at: null })], checkouts: [EV({ stay_uid: 'u3', first: 'Guest C', held_to: '2026-12-26T08:00:00Z', checkout_was: '2026-12-26T04:00:00Z', kept_at: null })],
    changes: [EV({ stay_uid: 'u2', first: 'Guest B', new_to: '2026-12-27T04:00:00Z', valid_to: '2026-12-28T04:00:00Z', kept_at: null }), EV({ stay_uid: 'u4', first: 'Kept', kept_at: 'x' })] };
  const b = boot(OWN(), { list }); assert.deepEqual(J(b.D.missing()), []); await settle();
  const rows = b.D.missing();
  assert.deepEqual(J(rows.map((r) => [r.uid, r.kind, r.title, text(r.sub)])), [
    ['u1', 'missing', 'Guest A\u2019s booking is missing or cancelled', 'Door code kept · Staying now · Checked in · Asked again tomorrow'],
    ['u3', 'checkout', 'Guest C used the door code before check-out', 'Code kept until 4:00 pm · ends when the guest checks out, the room is ready or the next guest arrives'],
    ['u2', 'change', 'Guest B\u2019s check-out moved earlier', 'During the stay · code unchanged · Apply or keep?']], 'an answered one is not listed');
  const tile = (tone, g) => '<span class="lead B_t-' + tone + '">' + g + '</span>';
  const r0 = b.D.rowHtml(rows[0], tile);
  assert.equal(text(r0), 'lock Guest A’s booking is missing or cancelled Door code kept · Staying now · Checked in · Asked again tomorrow Keep code Remove code See checked in, last code use and sensor');
  assert.match(r0, /data-bkey="doormiss:u1"/); assert.doesNotMatch(r0, /btn-primary/, 'in the row both answers are grey, as drawn');
  await tap(b.D, 'see', 'u1');
  assert.match(text(b.D.rowHtml(rows[0], tile)), /Airbnb sent a cancellation email .*Before you answer Checked in: yes .* Hide checked in, last code use and sensor$/);
  const r2 = b.D.rowHtml(rows[2], tile);
  assert.match(r2, /data-act="notice-cal" data-date="2026-12-26"/); assert.match(text(r2), /^calendar Guest B’s check-out moved earlier During the stay · code unchanged · Apply or keep\?$/);
  await tap(b.D, 'remove', 'u1'); assert.match(text(b.D.rowHtml(rows[0], tile)), /Remove Guest A’s door code\?/);
});

test('mock 2 c: late check-out +1 h / +2 h on the Door code card; the next guest turns +2 h off; one tap saves; after it, the lock not updated yet is said', async () => {
  const L = { checkout_at: '2026-12-28T04:00:00Z', options: [{ hours: 1, to: '13:00', ok: true, why: null }, { hours: 2, to: '14:00', ok: false, why: 'next_guest' }], next_at: '2026-12-28T05:30:00Z', ended: false, lock_behind: false, lock_end_was: null };
  const b = await card(OWN({ late: L })), h = b.D.day('u1', STAY), t = text(h);
  assert.match(t, /Door code 4821 On the lock Tested Sent Check-out Mon 28 Dec, 12:00 noon 1 h 2 h Late check-out: one tap moves the check-out and the door code together\. Also up to 12 hours after check-out\. \+2 h is off when the next guest arrives before it\./);
  assert.match(h, /data-dch-h="2" disabled/); assert.doesNotMatch(h, /data-dch-h="1" disabled/);
  await tap(b.D, 'late', 'u1', { 'data-dch-h': '1' });
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_late_v1'), [['staff_door_code_late_v1', { p_stay_uid: 'u1', p_hours: 1 }]]);
  assert.deepEqual(b.h.toasts, ['Check-out moved to 1:00 pm. The door code follows.']);
  assert.match(text(b.D.day('u1', STAY)), /1 h more 2 h more/, 'after a late check-out the buttons say more');
  const behind = await card(OWN({ lock_status: 'pending', lock_writes: false, valid_to: '2026-12-28T05:00:00Z', late: Object.assign({}, L, { checkout_at: '2026-12-28T05:00:00Z', lock_behind: true, lock_end_was: '2026-12-28T04:00:00Z' }) }));
  const tb = text(behind.D.day('u1', STAY));
  assert.match(tb, /^Door code 4821 On the lock Tested Sent Check-out Mon 28 Dec, 1:00 pm Late check-out saved\. The lock still ends the code at 12:00 noon: extend it in the TTLock app\. We remind you every hour until the lock has it\. 1 h more 2 h more/);
  assert.match(tb, /More about this code Works 25 Dec, 2:00 pm to 28 Dec, 1:00 pm \(the lock: 12:00 noon\)/);
  const r = await card(OWN({ late: L }), { refuse: 'next_guest' }); await tap(r.D, 'late', 'u1', { 'data-dch-h': '1' });
  assert.match(text(r.D.day('u1', STAY)), /The next guest arrives before that\./);
  const ns = await card(OWN({ late: Object.assign({}, L, { options: [{ hours: 1, ok: false, why: 'not_started' }, { hours: 2, ok: false, why: 'not_started' }] }) }));
  assert.doesNotMatch(text(ns.D.day('u1', STAY)), /Check-out/, 'a code that has not started: no late check-out buttons');
});

test('the cleaner sees nothing new: no card, no Needs you rows, no list read, no answers', async () => {
  const b = boot(MISS(), { role: 'cleaner' });
  assert.equal(b.D.day('u1', STAY), null); assert.equal(b.D.dayOut('u1', STAY), null); assert.deepEqual(J(b.D.missing()), []); await settle();
  assert.equal(b.s.calls.filter((c) => c[0] === 'staff_door_codes_missing_v1').length, 0);
  await tap(b.D, 'keep', 'u1'); await tap(b.D, 'remove-yes', 'u1'); await tap(b.D, 'apply-yes', 'u1'); await tap(b.D, 'late', 'u1', { 'data-dch-h': '1' });
  assert.deepEqual(b.s.calls.map((c) => c[0]).filter((n) => /keep|remove|hold|late/.test(n)), []);
});

test('review fix: Keep code on a missing booking whose code is also held at check-out: the toast names the held end, not check-out', async () => {
  const held = EV({ last_used_at: '2026-12-28T03:45:00Z', hold_since: '2026-12-28T03:52:00Z', checkout_was: '2026-12-28T04:00:00Z', held_to: '2026-12-28T10:00:00Z', on_lock: true, lock_behind: false });
  const b = await card(Object.assign(MISS(), { checkout: held }));
  await tap(b.D, 'keep', 'u1');
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_keep_v1'), [['staff_door_code_keep_v1', { p_stay_uid: 'u1' }]]);
  assert.equal(b.h.toasts.length, 1);
  assert.match(b.h.toasts[0], /^Door code kept until 6:00 pm on Mon 28 Dec\.$/);
  const c = await card(MISS());
  await tap(c.D, 'keep', 'u1');
  assert.deepEqual(c.h.toasts, ['Door code kept. It ends at check-out.']);
});

test('history words for the held check-out', () => {
  const D = load(), ev = (kind, detail, by_role) => D.lib.evWord({ kind, detail: detail || {}, by_role: by_role || 'system' }, null);
  assert.equal(ev('checkout_held', { until: '2026-12-28T06:00:00Z' }), 'Used in the hour before check-out: kept until 28 Dec, 2:00 pm, admin told');
  assert.equal(ev('removed', { reason: 'ended', held: 'checkout', ended_by: 'checked_out', how: 'mark' }), 'Ended after check-out: guest checked out');
  assert.equal(ev('removed', { reason: 'ended', held: 'checkout', ended_by: 'room_ready', how: 'ready' }), 'Ended after check-out: room marked ready');
  assert.equal(ev('removed', { reason: 'ended', held: 'checkout', ended_by: 'room_ready', how: 'report' }), 'Ended after check-out: cleaning report sent');
  assert.equal(ev('removed', { reason: 'ended', held: 'checkout', ended_by: 'next_guest', how: 'guest_in' }), 'Ended after check-out: next guest arrived');
  assert.equal(ev('removed', { reason: 'ended', confirmed_by: 'tap', held: 'checkout' }, 'admin'), 'Removed by Admin after check-out');
});

test('3.11.13 on shell v159, What\u2019s new for owner and admin, the demo states, the app wiring; no real-looking phone numbers', () => {
  const app = read('app.js'), demo = read('demo.js'), lib = read('lib.js');
  // 3.11.14 (pay words, shell v160) and 3.11.15 (smart door codes, shell v161) follow: tests/doorcode-lock.test.mjs keeps the newest
  assert.match(app, /version: '3\.(11\.(1[3456789]|2[0-9]|3[0-9])|1[2-9]\.\d+)'/); assert.match(app, /PC_SHELL = 'cs-shell-v1(59|6[0123456789]|[78][0-9])'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v1(59|6[0123456789]|[78][0-9])'/); assert.match(read('package.json'), /"version": "3\.(11\.(1[3456789]|2[0-9]|3[0-9])|1[2-9]\.\d+)"/);
  assert.match(lib, /mgr \? \['Door code safeguards \(3\.11\.13\)'/);
  for (const st of ['missing', 'missing-inside', 'missing-unknown', 'checkout-hold', 'change', 'late', 'late-behind', 'needs']) assert.ok(demo.includes("'" + st + "'"), st);
  assert.match(app, /DC\(\)\.dayOut\(dcO, DC_stay\(ds\.out\), dcLo\)/);
  assert.doesNotMatch(read('doorcode/DC_door.js') + demo, /\b09\d{9}\b|\+639/);
});
