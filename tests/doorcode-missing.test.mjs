// door_code_missing_guard (draft, Stay_At_CascadeGSC migration 20270206000400): a booking that drops off the calendar keeps its door code; the Door code
// card says so with Remove (owner, admin), and Needs you lists each kept code with its own Remove, because the stay is no longer on the calendar the app draws.
// Run: node --test tests/doorcode-missing.test.mjs. Fake data only (4821, Guest A); answers in the shapes of staff_door_code_v1, staff_door_codes_missing_v1 and
// staff_door_code_remove_v1. Nothing here reaches a lock.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read } from './_a_harness.mjs';

const J = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const OWN = (o) => Object.assign({ ok: true, code: '4821', kind: 'generated', generated_from: 'phone', lock_name: 'Guest 28-31 Dec', lock_status: 'on_lock', lock_error: null, on_lock_at: '2026-12-26T02:04:00Z',
  valid_from: '2026-12-27T16:00:00Z', valid_to: '2026-12-31T04:00:00Z', test_started_at: null, tested_at: null, test: 'ready', sent_at: null, sent_by_role: null, proposed: null, proposed_from: null,
  source: 'airbnb', required: false, lock_writes: true, auto_send_direct: false, missing_since: null }, o || {});
const MISSING = [
  { stay_uid: 'u1', first: 'Guest', checkin_date: '2026-12-25', checkout_date: '2026-12-28', missing_since: '2026-12-26T01:00:00Z', in_house: true, auto_remove_at: null },
  { stay_uid: 'u2', first: 'Other', checkin_date: '2026-12-29', checkout_date: '2026-12-31', missing_since: '2026-12-26T01:00:00Z', in_house: false, auto_remove_at: '2026-12-27T01:00:00Z' }];

function load() {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' };
  const ctx = vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('doorcode/DC_door.js'), ctx, { filename: 'DC_door.js' });
  return win.DC_Door;
}
function server(rec, o = {}) {
  const s = { calls: [], rec: J(rec), list: J(o.list || MISSING) };
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]);
    if (o.absent) return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n } });
    if (n === 'staff_door_code_v1') return Promise.resolve({ data: J(s.rec), error: null });
    if (n === 'staff_door_codes_missing_v1') return Promise.resolve({ data: { ok: true, stays: J(s.list) }, error: null });
    if (n === 'staff_door_code_remove_v1') {
      if (o.refuse) return Promise.resolve({ data: { ok: false, reason: o.refuse }, error: null });
      s.list = s.list.filter((x) => x.stay_uid !== a.p_stay_uid); s.rec = { ok: false, reason: 'stay_not_found' };
      return Promise.resolve({ data: o.removed || { ok: true, on_lock: true, lock_delete: true }, error: null });
    }
    return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'no' } });
  };
  return s;
}
function boot(rec, o = {}) {
  const D = load(), s = server(rec, o), h = { draws: 0, toasts: [] };
  D.init({ rpc: s.rpc, role: () => o.role || 'admin', redraw: () => { h.draws++; }, toast: (m) => h.toasts.push(m), today: () => '2026-12-26', house: () => ({ checkin_time: '2:00 pm', checkout_time: '12:00 noon' }) });
  return { D, s, h };
}
const tap = async (D, act, uid) => { const a = { 'data-dc': act, 'data-dcu': uid }; D._tap({ target: { closest: () => ({ getAttribute: (k) => (k in a ? a[k] : null) }) } }); await settle(); };
const STAY = { first: 'Guest', checkin_date: '2026-12-25', checkout_date: '2026-12-28', source: 'airbnb' };

test('missing guard card: the code, "Booking missing from the calendar \u00b7 code kept" and Remove; nothing else to do', async () => {
  const b = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' })); b.D.day('u1', STAY); await settle();
  const h = b.D.day('u1', STAY), t = text(h);
  assert.equal(t, 'Door code 4821 Booking missing from the calendar \u00b7 code kept Remove');
  assert.match(h, /DC_needc/); assert.doesNotMatch(t, /Copy message|Sent to the guest|Change the code|Allow check-in now/);
  assert.deepEqual(J(b.D.guest('u1')), { code: '4821', word: 'Booking missing \u00b7 code kept', tone: 'need', ic: 'alert' });
});

test('missing guard Remove: one confirm that says what it does; Keep it closes it; Remove calls the server once and says where the code goes', async () => {
  const b = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' })); b.D.day('u1', STAY); await settle();
  await tap(b.D, 'remove', 'u1');
  assert.match(text(b.D.day('u1', STAY)), /Remove Guest’s door code\? Only if the booking was really cancelled\. The code stops working on the lock\. Remove Keep it$/);
  assert.match(b.D.day('u1', STAY), /role="alertdialog"/);
  await tap(b.D, 'remove-no', 'u1');
  assert.match(text(b.D.day('u1', STAY)), /code kept Remove$/); assert.equal(b.s.calls.filter((c) => c[0] === 'staff_door_code_remove_v1').length, 0, 'Keep it: nothing sent');
  await tap(b.D, 'remove', 'u1'); await tap(b.D, 'remove-yes', 'u1');
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_remove_v1'), [['staff_door_code_remove_v1', { p_stay_uid: 'u1' }]]);
  assert.deepEqual(b.h.toasts, ['Door code removed. It comes off the lock within 5 minutes.']);
  assert.ok(b.s.calls.filter((c) => c[0] === 'staff_door_codes_missing_v1').length >= 1, 'the missing list is read again');
});

test('missing guard Remove: lock writes off = the passcode stays on the lock, the toast says to delete it in TTLock; refusals in plain words', async () => {
  const a = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' }), { removed: { ok: true, on_lock: true, lock_delete: false } }); a.D.day('u1', STAY); await settle();
  await tap(a.D, 'remove', 'u1'); await tap(a.D, 'remove-yes', 'u1');
  assert.deepEqual(a.h.toasts, ['Removed in the app. Delete it in the TTLock app too.']);
  const b = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' }), { refuse: 'not_missing' }); b.D.day('u1', STAY); await settle();
  await tap(b.D, 'remove', 'u1'); await tap(b.D, 'remove-yes', 'u1');
  assert.deepEqual(b.h.toasts, ['The booking is back on the calendar. The code stays.']);
  const c = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' }), { refuse: 'not_authorized' }); c.D.day('u1', STAY); await settle();
  await tap(c.D, 'remove', 'u1'); await tap(c.D, 'remove-yes', 'u1');
  assert.match(text(c.D.day('u1', STAY)), /Your account cannot remove door codes\./);
});

test('missing guard Needs you: one row per kept code with the stay in plain words; owner and admin only; none on a server without the guard', async () => {
  const b = boot(OWN()); assert.deepEqual(J(b.D.missing()), [], 'loading: nothing yet'); await settle();
  assert.deepEqual(J(b.D.missing()), [
    { uid: 'u1', first: 'Guest', title: 'Guest\u2019s booking dropped off the calendar', sub: 'Door code kept \u00b7 Staying now' },
    { uid: 'u2', first: 'Other', title: 'Other\u2019s booking dropped off the calendar', sub: 'Door code kept \u00b7 Tue\u00a029\u00a0Dec \u00b7 removed by itself 27\u00a0Dec, 9:00\u00a0am if still missing'.replace('Tue', 'Arrives Tue') }]);
  assert.match(text(b.D.removeHtml('u2', 'Other')), /^Remove$/);
  const c = boot(OWN(), { role: 'cleaner' }); assert.deepEqual(J(c.D.missing()), []); await settle();
  assert.equal(c.s.calls.filter((x) => x[0] === 'staff_door_codes_missing_v1').length, 0, 'the cleaner never asks');
  const d = boot(OWN(), { absent: true }); d.D.missing(); await settle(); assert.deepEqual(J(d.D.missing()), [], 'an older server: no rows');
});

test('missing guard history words: dropped off, back, and how it was removed', () => {
  const src = read('doorcode/DC_door.js');
  for (const w of ['Booking dropped off the calendar, code kept', 'Booking back on the calendar', 'Removed, Airbnb cancellation email', 'Removed, booking gone for a day']) assert.ok(src.includes(w), w);
  assert.match(src, /booking_missing: 1, booking_back: 1 \}/);
});

test('missing guard in the app: Needs you draws the kept codes first, with their own Remove, and counts them', () => {
  const src = read('app.js');
  assert.match(src, /function DC_nyHtml\(\) \{ return DC_missHtml\(\) \+ DC_nyRows\(\)\.map\(/);
  assert.match(src, /o\.door = DC_nyRows\(\)\.length \+ DC_missRows\(\)\.length;/);
  assert.match(src, /D\.removeHtml\(r\.uid, r\.first\)/);
  assert.doesNotMatch(read('doorcode/DC_door.js'), /\b09\d{9}\b|\+639/);
});
