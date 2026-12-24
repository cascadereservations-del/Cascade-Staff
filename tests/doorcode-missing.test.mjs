// door_code_safeguards (draft, Stay_At_CascadeGSC migration 20270206000400): a booking that is missing or cancelled keeps its door code until an owner or admin
// answers; the Door code card says so with Keep code / Remove code, and Needs you lists each unanswered kept code with the same two, because the stay is no
// longer on the calendar the app draws. 3.11.13: the full confirm card as drawn (checked in, last code use, the sensor): tests/doorcode-safeguards.test.mjs.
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
  { stay_uid: 'u2', first: 'Other', checkin_date: '2026-12-29', checkout_date: '2026-12-31', missing_since: '2026-12-26T01:00:00Z', in_house: false, kept_at: null },
  { stay_uid: 'u3', first: 'Kept', checkin_date: '2026-12-29', checkout_date: '2026-12-31', missing_since: '2026-12-26T01:00:00Z', in_house: false, kept_at: '2026-12-26T02:00:00Z' }];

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
    if (n === 'staff_door_code_keep_v1') {
      if (o.refuse) return Promise.resolve({ data: { ok: false, reason: o.refuse }, error: null });
      s.list = s.list.map((x) => x.stay_uid === a.p_stay_uid ? { ...x, kept_at: '2026-12-26T03:00:00Z' } : x);
      return Promise.resolve({ data: { ok: true, missing: { kept_at: '2026-12-26T03:00:00Z' } }, error: null });
    }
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

test('missing card: the code, "Booking missing from the calendar \u00b7 code kept", Keep code and Remove code; nothing else to do', async () => {
  const b = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' })); b.D.day('u1', STAY); await settle();
  const h = b.D.day('u1', STAY), t = text(h);
  // 3.11.13: the confirm card as drawn (an older server's answer without the evidence still gets the two answers)
  assert.match(t, /^Door code 4821 Booking missing \u00b7 code kept On the lock Guest .*Before you answer .* Keep code Remove code Nothing is removed until you answer\./);
  assert.match(h, /DC_needc/); assert.doesNotMatch(t, /Copy message|Sent to the guest|Change the code|Allow check-in now/);
  assert.deepEqual(J(b.D.guest('u1')), { code: '4821', word: 'Booking missing \u00b7 code kept', tone: 'need', ic: 'alert' });
});

test('missing guard Remove: one confirm that says what it does; Keep it closes it; Remove calls the server once and says where the code goes', async () => {
  const b = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' })); b.D.day('u1', STAY); await settle();
  await tap(b.D, 'remove', 'u1');
  assert.match(text(b.D.day('u1', STAY)), /Remove Guest’s door code\? The code stops working on the lock\. Remove code Keep it$/);
  assert.match(b.D.day('u1', STAY), /role="alertdialog"/);
  await tap(b.D, 'remove-no', 'u1');
  assert.match(text(b.D.day('u1', STAY)), /Keep code Remove code Nothing is removed until you answer\. We ask again every day\. A kept code ends at check-out\.$/); assert.equal(b.s.calls.filter((c) => c[0] === 'staff_door_code_remove_v1').length, 0, 'Keep it: nothing sent');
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
  assert.deepEqual(b.h.toasts, ['Nothing waits for an answer any more. The code stays.']);
  const c = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' }), { refuse: 'not_authorized' }); c.D.day('u1', STAY); await settle();
  await tap(c.D, 'remove', 'u1'); await tap(c.D, 'remove-yes', 'u1');
  assert.match(text(c.D.day('u1', STAY)), /Your account cannot remove door codes\./);
});

test('missing guard Needs you: one row per kept code with the stay in plain words; owner and admin only; none on a server without the guard', async () => {
  const b = boot(OWN()); assert.deepEqual(J(b.D.missing()), [], 'loading: nothing yet'); await settle();
  assert.deepEqual(J(b.D.missing()).map((r) => ({ uid: r.uid, kind: r.kind, first: r.first, title: r.title, sub: r.sub })), [
    { uid: 'u1', kind: 'missing', first: 'Guest', title: 'Guest\u2019s booking is missing or cancelled', sub: 'Door code kept \u00b7 Staying now \u00b7 Not checked in \u00b7 Asked again tomorrow' },
    { uid: 'u2', kind: 'missing', first: 'Other', title: 'Other\u2019s booking is missing or cancelled', sub: 'Door code kept \u00b7 Arrives Tue\u00a029\u00a0Dec \u00b7 Not checked in \u00b7 Asked again tomorrow' }], 'an answered one (Kept) is not listed; nothing goes by itself');
  assert.match(text(b.D.removeHtml('u2', 'Other')), /^Keep code Remove code$/);
  const c = boot(OWN(), { role: 'cleaner' }); assert.deepEqual(J(c.D.missing()), []); await settle();
  assert.equal(c.s.calls.filter((x) => x[0] === 'staff_door_codes_missing_v1').length, 0, 'the cleaner never asks');
  const d = boot(OWN(), { absent: true }); d.D.missing(); await settle(); assert.deepEqual(J(d.D.missing()), [], 'an older server: no rows');
});

test('safeguards history words: missing, back, kept, held, applied, late check-out, moved, code used', () => {
  const D = load(), ev = (kind, detail, by_role) => D.lib.evWord({ kind, detail: detail || {}, by_role: by_role || 'system' }, null);
  assert.equal(ev('booking_missing'), 'Booking dropped off the calendar, code kept');
  assert.equal(ev('booking_missing', { cancel_mail: true }), 'Airbnb cancellation email, code kept');
  assert.equal(ev('booking_missing', { cancelled_in_app: true }), 'Booking cancelled in the app, code kept');
  assert.equal(ev('booking_back'), 'Booking back on the calendar');
  assert.equal(ev('missing_kept', {}, 'admin'), 'Code kept by Admin, booking missing');
  assert.equal(ev('window_held'), 'Booking changed during the stay, code unchanged');
  assert.equal(ev('window_applied', {}, 'owner'), 'Booking change applied by Owner');
  assert.equal(ev('late_checkout', { hours: 1, to: '13:00' }, 'admin'), 'Late check-out to 1:00 pm by Admin');
  assert.equal(ev('moved_uid'), 'Airbnb re-issued the booking, code moved with it');
  assert.equal(ev('entry'), 'Code used');
  assert.equal(ev('removed', { reason: 'cancelled', confirmed_by: 'tap' }, 'admin'), 'Removed by Admin, booking cancelled');
});

test('Keep code: one tap, the server once, the row leaves Needs you; refusals in plain words', async () => {
  const b = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' })); b.D.missing(); await settle();
  await tap(b.D, 'keep', 'u1');
  assert.deepEqual(b.s.calls.filter((c) => c[0] === 'staff_door_code_keep_v1'), [['staff_door_code_keep_v1', { p_stay_uid: 'u1' }]]);
  assert.deepEqual(b.h.toasts, ['Door code kept. It ends at check-out.']);
  await settle();
  assert.deepEqual(J(b.D.missing()).map((r) => r.uid), ['u2']);
  const c = boot(OWN({ missing_since: '2026-12-26T01:00:00Z' }), { refuse: 'not_authorized' }); c.D.day('u1', STAY); await settle();
  await tap(c.D, 'keep', 'u1');
  assert.match(text(c.D.day('u1', STAY)), /Your account cannot answer for door codes\./);
});

test('missing guard in the app: Needs you draws the kept codes first, with their own Remove, and counts them', () => {
  const src = read('app.js');
  assert.match(src, /function DC_nyHtml\(\) \{ return DC_missHtml\(\) \+ DC_nyRows\(\)\.map\(/);
  assert.match(src, /o\.door = DC_nyRows\(\)\.length \+ DC_missRows\(\)\.length;/);
  assert.match(src, /D\.rowHtml\(r, B_tile\)/);
  assert.doesNotMatch(read('doorcode/DC_door.js'), /\b09\d{9}\b|\+639/);
});
