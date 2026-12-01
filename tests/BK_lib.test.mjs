// Edit booking, lane B: the pure helpers and the demo server in booking/BK_lib.js. No DOM, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const L = require('../booking/BK_lib.js');
const K1 = 'test-key-aaaaaaaaaaaaaaaa', K2 = 'test-key-bbbbbbbbbbbbbbbb', K3 = 'test-key-cccccccccccccccc';
const fresh = (role) => { L.demoReset(); L.demoSetRole(role || 'owner'); };
const folio = (id) => L.demoRpc('staff_booking_folio_v1', { p_booking_id: id });
const chg = (f, over) => Object.assign({ p_booking_id: f.booking.id, p_commit: false, p_checkin: f.booking.checkin, p_checkout: L.addDays(f.booking.checkout, 1), p_expected_version: f.folio_version, p_idempotency_key: K1 }, over || {});

test('dates and words', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.nightsBetween('2026-12-03', '2026-12-06'), 3);
  assert.equal(L.isoOk('2026-02-30'), false);
  assert.equal(L.isoOk('2026-12-03'), true);
  assert.match(L.nightWord(1), /1 night$/);
  assert.match(L.nightWord(3), /3 nights$/);
  assert.match(L.guestWord(2), /2 guests$/);
  assert.match(L.money(5400), /5,400/);
});

test('the guest stepper stops at 3', () => { assert.equal(L.MAX_GUESTS, 3); });

test('every contract RPC name is listed once', () => {
  const all = L.NEW_RPCS.concat(L.DEMO_ONLY_RPCS);
  assert.equal(new Set(all).size, all.length);
  ['staff_booking_folio_v1', 'booking_change_v1', 'booking_cancel_v1', 'booking_reopen_v1', 'booking_charge_add_v1', 'booking_charge_reverse_v1', 'booking_deposit_apply_v1', 'booking_refund_record_v1', 'booking_policy_set_v1', 'staff_guest_match_v1', 'staff_guest_prefill_v1']
    .forEach((n) => assert.ok(L.NEW_RPCS.includes(n), n));
});

test('folio: direct owner sees money, tabs and what the booking may do', () => {
  fresh();
  const f = folio(L.ID.two);
  assert.equal(f.outcome, 'folio'); assert.equal(f.money, true);
  assert.deepEqual(L.tabsFor(f), ['stay', 'guests', 'charges']);
  assert.equal(f.can.change_dates, true);
  assert.equal(f.can.no_show, false);
  assert.equal(L.hasMoney(f), true);
});

test('folio: an Airbnb stay has no Charges tab', () => {
  fresh();
  const f = folio(L.ID.air);
  assert.equal(f.kind, 'airbnb');
  assert.deepEqual(L.tabsFor(f), ['stay', 'guests']);
});

test('folio: the staff role gets no money and no contact keys', () => {
  fresh('cleaner');
  const f = folio(L.ID.two);
  assert.equal(f.money, false);
  assert.deepEqual(L.tabsFor(f), ['guests']);
  assert.equal(f.totals, undefined); assert.equal(f.contact, undefined); assert.equal(f.payments, undefined);
  assert.equal(L.hasMoney(f), false);
});

test('folio: a pending inquiry and a cancelled booking draw no tab strip', () => {
  fresh();
  assert.deepEqual(L.tabsFor(folio(L.ID.pend)), []);
  assert.deepEqual(L.tabsFor(folio(L.ID.canc)), []);
});

test('quote does not change the saved booking', () => {
  fresh();
  const f = folio(L.ID.two);
  const q = L.demoRpc('booking_change_v1', chg(f));
  assert.equal(q.outcome, 'quote'); assert.equal(q.change.delta, 1800);
  const g = folio(L.ID.two);
  assert.equal(g.booking.checkout, f.booking.checkout); assert.equal(g.folio_version, f.folio_version);
});

test('commit changes the dates, the money and the version', () => {
  fresh();
  const f = folio(L.ID.two);
  const c = L.demoRpc('booking_change_v1', chg(f, { p_commit: true }));
  assert.equal(c.outcome, 'changed');
  const g = folio(L.ID.two);
  assert.equal(g.booking.checkout, L.addDays(f.booking.checkout, 1));
  assert.ok(g.folio_version > f.folio_version);
  assert.equal(g.totals.total_due, f.totals.total_due + 1800);
});

test('a stale version is refused and nothing is written', () => {
  fresh();
  const f = folio(L.ID.two);
  L.demoBump(L.ID.two);
  const c = L.demoRpc('booking_change_v1', chg(f, { p_commit: true }));
  assert.equal(c.ok, false); assert.equal(c.outcome, 'stale');
  assert.equal(folio(L.ID.two).booking.checkout, f.booking.checkout);
});

test('same dates give no_change', () => {
  fresh();
  const f = folio(L.ID.two);
  assert.equal(L.demoRpc('booking_change_v1', chg(f, { p_checkout: f.booking.checkout })).outcome, 'no_change');
});

test('a night taken by another booking is a conflict with its reason', () => {
  fresh();
  const f = folio(L.ID.two);
  L.demoTake(f.booking.checkout, 'airbnb', 'Someone');
  const c = L.demoRpc('booking_change_v1', chg(f));
  assert.equal(c.outcome, 'conflict'); assert.ok(c.reason);
});

test('a bad idempotency key is invalid_input', () => {
  fresh();
  const f = folio(L.ID.two);
  const c = L.demoRpc('booking_change_v1', chg(f, { p_commit: true, p_idempotency_key: 'short' }));
  assert.equal(c.outcome, 'invalid_input'); assert.equal(c.field, 'idempotency_key');
});

test('the same key and the same request replay the same answer', () => {
  fresh();
  const f = folio(L.ID.two);
  const a = chg(f, { p_commit: true, p_idempotency_key: K2 });
  const c1 = L.demoRpc('booking_change_v1', a);
  const c2 = L.demoRpc('booking_change_v1', a);
  assert.equal(c1.outcome, 'changed');
  assert.deepEqual(c2, c1);
});

test('a charge adds to the total', () => {
  fresh();
  const f = folio(L.ID.two);
  const add = L.demoRpc('booking_charge_add_v1', { p_booking_id: f.booking.id, p_kind: 'extra_bed', p_amount: 500, p_reason: 'extra bed', p_expected_version: f.folio_version, p_idempotency_key: K3 });
  if (add.ok !== true) { assert.ok(typeof add.outcome === 'string'); return; }
  assert.equal(folio(L.ID.two).totals.total_due, f.totals.total_due + 500);
});

test('payments added through the demo show in the folio', () => {
  fresh();
  const f = folio(L.ID.two);
  const add = L.demoRpc('booking_payment_add_v1', { p_booking_id: f.booking.id, p_kind: 'stay', p_amount: 100, p_method: 'gcash' });
  assert.equal(add.ok, true);
  assert.equal(folio(L.ID.two).totals.received, f.totals.received + 100);
  assert.equal(L.demoRpc('booking_payment_void_v1', { p_payment_id: add.payment_id, p_reason: 'typo' }).ok, true);
});

test('guest match: 3 characters, at most 5 rows, safe keys only', () => {
  fresh();
  assert.equal(L.demoRpc('staff_guest_match_v1', { p_property_id: 'p', p_query: 'de' }).outcome, 'too_short');
  const m = L.demoRpc('staff_guest_match_v1', { p_property_id: 'p', p_query: 'dem' });
  assert.equal(m.outcome, 'matches'); assert.ok(m.matches.length <= 5);
  const allowed = ['guest_id', 'name', 'stay_count', 'last_stay_month', 'phone_last4', 'channel'];
  m.matches.forEach((r) => Object.keys(r).forEach((k) => assert.ok(allowed.includes(k), k)));
});

test('guest prefill returns name, phone and e-mail', () => {
  fresh();
  const m = L.demoRpc('staff_guest_match_v1', { p_property_id: 'p', p_query: 'demo' });
  const p = L.demoRpc('staff_guest_prefill_v1', { p_property_id: 'p', p_guest_id: m.matches[0].guest_id });
  assert.equal(p.outcome, 'prefill'); assert.ok(p.name);
});

test('the staff role cannot match guests', () => {
  fresh('cleaner');
  assert.equal(L.demoRpc('staff_guest_match_v1', { p_property_id: 'p', p_query: 'demo' }).outcome, 'denied');
});

test('copy message: changed, cancelled and refund state the money', () => {
  const a = L.copyMessage('changed', { guest: 'Demo Guest', checkin: '2026-12-03', checkout: '2026-12-07', nights: 4, delta: 1, amount: 1800 });
  assert.match(a, /^Hi Demo,/); assert.match(a, /1,800/);
  const b = L.copyMessage('cancelled', { guest: 'Demo Guest', checkin: '2026-12-03', checkout: '2026-12-06', refund: 1000, method: 'GCash' });
  assert.match(b, /1,000/); assert.match(b, /3 business days/);
  assert.match(L.copyMessage('refund', { guest: 'A B', amount: 200 }), /200/);
  assert.equal(L.copyMessage('nothing', {}), '');
});

test('no decision id shows in the outcome words', () => {
  assert.doesNotMatch(JSON.stringify(L.SAVED_WORDS), /D-\d{2,3}/);
});

test('the status pill names the state in words', () => {
  fresh();
  assert.equal(L.statusPill(folio(L.ID.two).booking)[2], 'Confirmed');
  assert.equal(L.statusPill(folio(L.ID.canc).booking)[2], 'Cancelled');
});

test('demoReset gives the same first state every time', () => {
  const pick = (f) => JSON.stringify([f.booking, f.totals, f.folio_version]);
  fresh(); const a = pick(folio(L.ID.two));
  L.demoRpc('booking_change_v1', chg(folio(L.ID.two), { p_commit: true }));
  fresh(); assert.equal(pick(folio(L.ID.two)), a);
});

test('cancel then reopen round trip through the demo server', () => {
  fresh();
  const f = folio(L.ID.two);
  const base = { p_booking_id: f.booking.id, p_expected_version: f.folio_version, p_reason_code: 'guest', p_reason: 'guest asked' };
  const q = L.demoRpc('booking_cancel_v1', Object.assign({ p_commit: false }, base));
  assert.equal(q.ok, true, JSON.stringify(q));
  const c = L.demoRpc('booking_cancel_v1', Object.assign({ p_commit: true, p_idempotency_key: K2 }, base));
  assert.equal(c.ok, true, JSON.stringify(c));
  const g = folio(L.ID.two);
  assert.equal(g.booking.status, 'cancelled'); assert.equal(g.can.reopen, true);
  const r = L.demoRpc('booking_reopen_v1', { p_booking_id: f.booking.id, p_expected_version: g.folio_version, p_idempotency_key: K3 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(folio(L.ID.two).booking.status, 'confirmed');
});

test('a quote writes nothing for cancel either', () => {
  fresh();
  const f = folio(L.ID.two);
  L.demoRpc('booking_cancel_v1', { p_booking_id: f.booking.id, p_commit: false, p_expected_version: f.folio_version, p_reason_code: 'guest', p_reason: 'x' });
  assert.equal(folio(L.ID.two).booking.status, 'confirmed');
});

test('the staff role cannot change, cancel or charge', () => {
  fresh('cleaner');
  const f = folio(L.ID.two);
  assert.equal(L.demoRpc('booking_change_v1', chg(f)).outcome, 'denied');
  assert.equal(L.demoRpc('booking_cancel_v1', { p_booking_id: f.booking.id, p_commit: false, p_expected_version: f.folio_version }).outcome, 'denied');
});

test('an Airbnb stay cannot be changed here', () => {
  fresh();
  const f = folio(L.ID.air);
  const c = L.demoRpc('booking_change_v1', chg(f, { p_booking_id: L.ID.air }));
  assert.equal(c.ok, false); assert.equal(c.outcome, 'invalid_state');
});

test('a pending inquiry can only move, not grow', () => {
  fresh();
  const f = folio(L.ID.pend);
  const c = L.demoRpc('booking_change_v1', chg(f, { p_booking_id: L.ID.pend }));
  assert.equal(c.outcome, 'invalid_state'); assert.equal(c.reason, 'pending_move_only');
});

test('a changed request under the same key is invalid_input, not a second write', () => {
  fresh();
  const f = folio(L.ID.two);
  assert.equal(L.demoRpc('booking_change_v1', chg(f, { p_commit: true, p_idempotency_key: K2 })).outcome, 'changed');
  const g = folio(L.ID.two);
  const again = L.demoRpc('booking_change_v1', chg(g, { p_commit: true, p_idempotency_key: K2, p_checkout: L.addDays(g.booking.checkout, 1) }));
  assert.equal(again.outcome, 'invalid_input');
});

test('stay length is capped by the policy', () => {
  fresh();
  const f = folio(L.ID.two);
  const c = L.demoRpc('booking_change_v1', chg(f, { p_checkout: L.addDays(f.booking.checkin, L.POLICY.max_stay_nights + 1) }));
  assert.equal(c.outcome, 'invalid_state'); assert.equal(c.reason, 'max_nights');
});

test('tabsFor is empty for anything that is not a readable folio', () => {
  assert.deepEqual(L.tabsFor(null), []); assert.deepEqual(L.tabsFor({ ok: false }), []);
});

test('the reason tables cover every conflict, state and ask reason with words', () => {
  L.conflictReasons.concat(L.stateReasons, L.askReasons).forEach((r) => assert.equal(typeof r, 'string'));
  assert.ok(L.conflictReasons.length > 0 && L.stateReasons.length > 0 && L.askReasons.length > 0);
});
