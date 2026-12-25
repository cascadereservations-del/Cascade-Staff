// Staff 3.5.3 (boards FeeDue and TimesPaid, approved "Build them as drawn"): early check-in and late check-out times and their fees.
// A: the guest request dialog saves the time (booking_times_set_v1) and opens Edit booking on the charge, prefilled. B: the prefilled charge view.
// C: Paid or Due on each fee line, and Link a payment (booking_payment_link_v1). D: the times on the Next card, the day sheet and the cleaner's Today.
// Every new server call degrades: without it the 3.5.2 dialog, no chip, no link. Demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { CS, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const UID = 'cascade-direct-de000000-0000-4000-8000-000000000002';
const NEXT = (o) => Object.assign({ uid: UID, source: 'direct', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: null, notes: null, id_photo_path: null, guest_id: null }, o || {});
const CUR = (o) => Object.assign({ uid: 'airbnb-demo-1', source: 'airbnb', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, notes: null, id_photo_path: null }, o || {});
const HOUSE = CS.A_houseTimes(null);
const PROBE = (a) => (a.p_idempotency_key == null ? { error: null, data: { ok: false, outcome: 'invalid_input', field: 'idempotency_key' } } : null);
const SAVED = (over) => (a) => PROBE(a) || { error: null, data: Object.assign({ ok: true, outcome: 'saved', already_processed: false, kind: 'direct', uid: a.p_uid, checkin_time: a.p_checkin_time, checkout_time: a.p_checkout_time,
  early_hours: 0, late_hours: 2, fee_due: { fee_early_checkin: 0, fee_late_checkout: 400, total: 400, early_per_hour: 100, late_per_hour: 200 }, fees_collected_by: 'cascade', clash: false, clash_early: false, clash_late: false, beyond_caps: false }, over || {}) };
const FOLIO = () => ({ error: null, data: { ok: true, outcome: 'folio', kind: 'direct', money: true, fees: { early_per_hour: 100, late_per_hour: 200, free_hours: 0 } } });
const handlers = (role, cal, more) => baseHandlers(role, Object.assign({
  staff_home_v1: () => HOMEWITH(cal || [stayRow('Demo Guest Two', TODAY, '2026-10-18')], { next_guest: NEXT() }),
  item_request_guest_v1: () => ({ error: null, data: { ok: true, request_id: 'g1' } }) }, more || {}));
const BKSTUB = (opened) => (w) => { w.BK_Booking = { mount() {}, setHost() {}, open(o) { opened.push(JSON.parse(JSON.stringify(o))); return true; } }; };
const body = (app) => app.els['cs-body'].innerHTML;
const sec = (app) => app.els['ft-sec'].innerHTML; // a time pick redraws only the time section (#ft-sec), as on the phone

// ---------------------------------------------------------------------------------------------- the pure helpers
test('FT_ helpers: the pills, the words of the boards, the hours, the note, the arguments and the chips', () => {
  assert.deepEqual(CS.FT_picks('late', HOUSE).map(CS.FT_word), ['12:00 NN', '1:00 PM', '2:00 PM', '3:00 PM'], 'Leaves at');
  assert.deepEqual(CS.FT_picks('early', HOUSE).map(CS.FT_word), ['9:00 AM', '10:00 AM', '11:00 AM', '12:00 NN', '1:00 PM', '2:00 PM'], 'Arrives at, from 9:00 AM (Dec 23 booking settings)');
  assert.equal(CS.FT_hours('late', '14:00', HOUSE), 2); assert.equal(CS.FT_hours('early', '12:00', HOUSE), 2); assert.equal(CS.FT_hours('late', '12:00', HOUSE), 0);
  assert.deepEqual(CS.FT_note('late', 2, 200, false), { due: '₱400 due', text: ' · 2 hours × ₱200. Nobody checks in that day.' });
  assert.equal(CS.FT_note('late', 2, 200, true).text, ' · 2 hours × ₱200. Another guest checks in that day.');
  assert.deepEqual(CS.FT_note('early', 1, 100, false), { due: '₱100 due', text: ' · 1 hour × ₱100. Nobody checks out that day.' });
  assert.equal(CS.FT_note('late', 2, 0, false).due, null, 'no rate read: no money words');
  const st = NEXT(), stays = [st, { checkin_date: '2026-10-18', checkout_date: '2026-10-20', status: 'confirmed' }];
  assert.equal(CS.FT_other('late', st, stays), true); assert.equal(CS.FT_other('late', st, [st]), false); assert.equal(CS.FT_other('early', st, stays), false);
  assert.deepEqual(CS.FT_args('prop-1', st, 'late', '14:00', HOUSE, 'k'.repeat(20), 'Guest request in the Staff app'),
    { p_property_id: 'prop-1', p_uid: UID, p_checkin_time: null, p_checkout_time: '14:00', p_reason: 'Guest request in the Staff app', p_idempotency_key: 'k'.repeat(20) }, 'the house time goes as null; the other end keeps the stay\u2019s own');
  assert.equal(CS.FT_args('prop-1', NEXT({ checkin_time: '13:00:00' }), 'late', '15:00', HOUSE, 'k', 'r').p_checkin_time, '13:00');
  assert.equal(CS.FT_line('late', '14:00', true), 'Late check-out to 2:00 PM · fee due'); assert.equal(CS.FT_line('early', '12:00', false), 'Early check-in at 12:00 NN');
  assert.deepEqual(CS.FT_chips(CUR({ checkout_time: '14:00:00' }), 'out', HOUSE).map((c) => [c.tone, c.text]), [['warn', 'Leaves 2:00 PM · late'], ['info', 'Cleaning after 2:00 PM']]);
  assert.deepEqual(CS.FT_chips(NEXT({ checkin_time: '12:00' }), 'in', HOUSE).map((c) => c.text), ['Arrives 12:00 NN · early']);
  assert.deepEqual(CS.FT_chips(NEXT({ source: 'airbnb', checkin_time: '12:00' }), 'in', HOUSE).map((c) => c.text), ['Arrives 12:00 NN · from Airbnb']);
  assert.deepEqual(CS.FT_chips(NEXT(), 'in', HOUSE), [], 'the house time says nothing'); assert.deepEqual(CS.FT_chips(NEXT({ checkin_time: null }), 'in', HOUSE), []);
  assert.equal(CS.FT_airFee(NEXT({ source: 'airbnb', checkin_time: '12:00' }), 'in', HOUSE), true); assert.equal(CS.FT_airFee(NEXT({ checkin_time: '12:00' }), 'in', HOUSE), false);
  assert.deepEqual(CS.RC_reqItems({}, '', ['late', 'bed'], { late: 'Late check-out to 2:00 PM · fee due' }).items.map((x) => x.name), ['Late check-out to 2:00 PM · fee due', 'Extra bed · to prepare'], 'the extra bed stays free');
});

// ---------------------------------------------------------------------------------------------- A: the dialog, a direct stay
test('A (direct, Late picked): Leaves at pills, "₱400 due · 2 hours × ₱200. Nobody checks in that day.", Add the fee in Edit booking saves the time and opens the charge prefilled', async () => {
  const opened = [];
  const app = await boot({ role: 'admin', hash: '#home', winInit: BKSTUB(opened), handlers: handlers('admin', null, { booking_times_set_v1: SAVED(), staff_booking_folio_v1: FOLIO }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': UID });
  const probe = app.calls.filter((c) => c[0] === 'booking_times_set_v1');
  assert.equal(probe.length, 1); assert.equal(probe[0][1].p_idempotency_key, null, 'asked with no key: refused before any write');
  assert.match(body(app), /Early check-in and late check-out have a fee: charge it in Edit booking/, 'nothing picked: the 3.5.2 help line');
  assert.doesNotMatch(body(app), /Leaves at/);
  await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' });
  let b = body(app);
  assert.doesNotMatch(b, /charge it in Edit booking once you agree/, 'the time section replaces the help line');
  assert.match(b, /<p class="A_label RC_lbl">Leaves at<\/p><div class="row-wrap RC_picks" role="group" aria-label="Leaves at">(<button class="chip" type="button" data-act="ft-time" data-k="late" data-v="\d\d:00" aria-pressed="false">[^<]+<\/button>){4}<\/div>/);
  assert.deepEqual([...b.matchAll(/data-k="late" data-v="[^"]+" aria-pressed="false">([^<]+)</g)].map((m) => m[1]), ['12:00 NN', '1:00 PM', '2:00 PM', '3:00 PM']);
  assert.equal(app.calls.filter((c) => c[0] === 'staff_booking_folio_v1').length, 1, 'the policy rates, read once');
  await app.click({ 'data-act': 'ft-time', 'data-k': 'late', 'data-v': '14:00' });
  b = sec(app);
  assert.match(b, /data-v="14:00" aria-pressed="true">2:00 PM/);
  assert.match(b, /<p class="note warn" role="status"><span><b>₱400 due<\/b> · 2 hours × ₱200\. Nobody checks in that day\.<\/span><\/p>/);
  assert.match(b, /<div class="stack FT_btns"><button class="btn btn-primary btn-block" type="button" data-act="ft-save" data-v="fee">Add the fee in Edit booking<\/button><button class="btn btn-secondary btn-block" type="button" data-act="ft-save" data-v="time">Save the time only<\/button><\/div>/);
  assert.match(b, /<p class="help RC_help">Saving the time moves the cleaning start and the morning summary\. The cleaning team sees “Cleaning after 2:00 PM”\.<\/p>/);
  assert.doesNotMatch(b, /—/, 'no em dashes');
  await app.click({ 'data-act': 'ft-save', 'data-v': 'fee' });
  const save = app.calls.filter((c) => c[0] === 'booking_times_set_v1').pop()[1];
  assert.deepEqual(save, { p_property_id: 'prop-1', p_uid: UID, p_checkin_time: null, p_checkout_time: '14:00', p_reason: 'Guest request in the Staff app', p_idempotency_key: 'times-uuid' });
  assert.deepEqual(app.calls.filter((c) => c[0] === 'item_request_guest_v1').pop()[1].p_items, [{ item_id: null, name: 'Late check-out to 2:00 PM · fee due', qty: 1 }]);
  assert.ok(!app.calls.some((c) => /charge_add|payment_add|payment_link/.test(c[0])), 'the dialog writes no money');
  assert.equal(app.els['cs-toast'].textContent, 'Time saved. Added to both checklists as Extra items.');
  await app.flush();
  assert.deepEqual(opened.pop(), { uid: UID, charge: { kind: 'early_late', el: 'fee_late_checkout', hours: 2, what: 'Late check-out to 2:00 PM, guest request' } });
  assert.ok(app.calls.filter((c) => c[0] === 'staff_home_v1').length >= 2, 'Today reads the new time');
});

test('A: another guest checking in that day changes the note; the server\u2019s clash says it after saving; Save the time only opens nothing', async () => {
  const opened = [];
  const cal = [stayRow('Demo Guest Two', TODAY, '2026-10-18'), stayRow('Demo Guest Three', '2026-10-18', '2026-10-20')];
  const app = await boot({ role: 'owner', hash: '#home', winInit: BKSTUB(opened), handlers: handlers('owner', cal, { booking_times_set_v1: SAVED({ clash: true, clash_late: true }), staff_booking_folio_v1: FOLIO }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': UID }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' }); await app.click({ 'data-act': 'ft-time', 'data-k': 'late', 'data-v': '15:00' });
  assert.match(sec(app), /<b>₱600 due<\/b> · 3 hours × ₱200\. Another guest checks in that day\./);
  await app.click({ 'data-act': 'ft-save', 'data-v': 'time' }); await app.flush();
  // 3.11.16: the arrival that day asks once first (Save anyway), naming the guest; nothing saved before the answer
  assert.match(sec(app), /<b>Demo checks in at 2:00 pm that day\.<\/b><span>A 3:00 pm check-out is after they arrive\.<\/span>/);
  assert.equal(app.calls.filter((c) => c[0] === 'booking_times_set_v1' && c[1].p_idempotency_key).length, 0);
  await app.click({ 'data-act': 'ft-lw', 'data-v': 'yes' }); await app.flush();
  assert.equal(app.calls.filter((c) => c[0] === 'booking_times_set_v1').pop()[1].p_checkout_time, '15:00');
  assert.equal(app.els['cs-toast'].textContent, 'Time saved. Added to both checklists as Extra items. Another guest checks in that day.');
  assert.equal(opened.length, 0, 'Save the time only does not open Edit booking');
});

test('A: Early picked says Arrives at; the house time has no fee and one Save the time; a refused save keeps the sheet', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: handlers('admin', null, { booking_times_set_v1: (a) => PROBE(a) || { error: null, data: { ok: false, outcome: 'invalid_state', reason: 'status' } }, staff_booking_folio_v1: FOLIO }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': UID }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'early' });
  let b = body(app);
  assert.deepEqual([...b.matchAll(/data-k="early" data-v="[^"]+" aria-pressed="false">([^<]+)</g)].map((m) => m[1]), ['9:00 AM', '10:00 AM', '11:00 AM', '12:00 NN', '1:00 PM', '2:00 PM']);
  assert.match(b, /<p class="A_label RC_lbl">Arrives at<\/p>/);
  await app.click({ 'data-act': 'ft-time', 'data-k': 'early', 'data-v': '12:00' });
  assert.match(sec(app), /<b>₱200 due<\/b> · 2 hours × ₱100\. Nobody checks out that day\./);
  await app.click({ 'data-act': 'ft-time', 'data-k': 'early', 'data-v': '14:00' });
  b = sec(app);
  assert.doesNotMatch(b, /due<\/b>|Add the fee in Edit booking/, 'the house time: no fee');
  assert.match(b, /data-act="ft-save" data-v="time">Save the time<\/button>/);
  await app.click({ 'data-act': 'ft-save', 'data-v': 'time' });
  assert.match(body(app), /This booking is not open for changes\./); assert.equal(app.calls.filter((c) => c[0] === 'item_request_guest_v1').length, 0);
});

// ---------------------------------------------------------------------------------------------- A: an Airbnb stay
test('A (Airbnb): "Late check-out to 2:00 PM. Airbnb collects any fee, so there\'s nothing to add here." and one Save the time; no rates read', async () => {
  const opened = [];
  const air = NEXT({ uid: 'airbnb-demo-2', source: 'airbnb' });
  const app = await boot({ role: 'owner', hash: '#home', winInit: BKSTUB(opened), handlers: handlers('owner', [stayRow('Demo Guest Two', TODAY, '2026-10-18', { source: 'airbnb' })], {
    staff_home_v1: () => HOMEWITH([stayRow('Demo Guest Two', TODAY, '2026-10-18', { source: 'airbnb' })], { next_guest: air }), booking_times_set_v1: SAVED({ kind: 'airbnb', fee_due: null, fees_collected_by: 'airbnb' }), staff_booking_folio_v1: FOLIO }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': 'airbnb-demo-2' }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' }); await app.click({ 'data-act': 'ft-time', 'data-k': 'late', 'data-v': '14:00' });
  const b = sec(app);
  assert.match(b, /<div class="note info"><span><b>Airbnb booking<\/b><br>Late check-out to 2:00 PM\. Airbnb collects any fee, so there’s nothing to add here\.<\/span><\/div>/);
  assert.match(b, /<div class="stack FT_btns"><button class="btn btn-secondary btn-block" type="button" data-act="ft-save" data-v="time">Save the time<\/button><\/div>/);
  assert.doesNotMatch(b, /₱|Add the fee/); assert.equal(app.calls.filter((c) => c[0] === 'staff_booking_folio_v1').length, 0);
  await app.click({ 'data-act': 'ft-save', 'data-v': 'time' }); await app.flush();
  assert.equal(app.calls.filter((c) => c[0] === 'booking_times_set_v1').pop()[1].p_uid, 'airbnb-demo-2');
  assert.deepEqual(app.calls.filter((c) => c[0] === 'item_request_guest_v1').pop()[1].p_items, [{ item_id: null, name: 'Late check-out to 2:00 PM', qty: 1 }], 'no fee words for Airbnb');
  assert.equal(opened.length, 0);
});

// ---------------------------------------------------------------------------------------------- A: an older server
test('A on a server without booking_times_set_v1: the 3.5.2 dialog (no pills, no money), asked once a visit, nothing scary', async () => {
  for (const ans of [() => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }), undefined]) {
    const more = ans ? { booking_times_set_v1: ans } : {};
    const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner', null, more) });
    await app.click({ 'data-act': 'greq-open', 'data-stay': UID }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' });
    const b = body(app);
    assert.match(b, /Early check-in and late check-out have a fee: charge it in Edit booking once you agree the time with the guest\./);
    assert.doesNotMatch(b, /Leaves at|ft-time|₱/);
    await app.click({ 'data-act': 'sheet-close' }); await app.click({ 'data-act': 'greq-open', 'data-stay': UID });
    assert.equal(app.calls.filter((c) => c[0] === 'booking_times_set_v1').length, 1, 'asked once a visit');
    assert.equal(app.calls.filter((c) => c[0] === 'staff_booking_folio_v1').length, 0);
    assert.doesNotMatch(app.els['cs-toast'] ? app.els['cs-toast'].textContent : '', /not available|error/i);
  }
  // the function goes away between the probe and the save: the sheet goes back to 3.5.2 with what was picked
  let n = 0;
  const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner', null, { booking_times_set_v1: (a) => (n++ === 0 ? PROBE(a) : { error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }), staff_booking_folio_v1: FOLIO }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': UID }); await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' }); await app.click({ 'data-act': 'ft-time', 'data-k': 'late', 'data-v': '14:00' });
  await app.click({ 'data-act': 'ft-save', 'data-v': 'fee' });
  assert.equal(app.els['cs-toast'].textContent, 'Available after the next update.');
  assert.match(body(app), /data-v="late" aria-pressed="true">Late check-out/); assert.doesNotMatch(body(app), /Leaves at/);
});

test('A: cleaner and laundry are unchanged: no Guest request, no time pills, no probe', async () => {
  for (const role of ['cleaner', 'laundry']) {
    const app = await boot({ role, hash: '#home', handlers: handlers(role, null, { booking_times_set_v1: SAVED() }) });
    assert.doesNotMatch(app.els['v-home'].innerHTML, /greq-open|ft-time/, role);
    await app.click({ 'data-act': 'greq-open', 'data-stay': UID });
    assert.equal(app.calls.filter((c) => c[0] === 'booking_times_set_v1').length, 0, role);
  }
});

// ---------------------------------------------------------------------------------------------- D: the times on Today and the day sheet
test('D: the Next card says Leaves 2:00 PM · late and Cleaning after 2:00 PM for the guest leaving, and Arrives 12:00 NN · early; the cleaner sees the same words and no fee line', async () => {
  const home = () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY, { source: 'airbnb', checkout_time: '14:00:00' }), stayRow('Demo Guest Two', TODAY, '2026-10-18', { checkin_time: '12:00:00' })],
    { current_guest: CUR({ checkout_time: '14:00:00' }), next_guest: NEXT({ checkin_time: '12:00:00' }) });
  for (const role of ['owner', 'admin', 'cleaner']) {
    const app = await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: home }) });
    const h = app.els['v-home'].innerHTML, card = h.slice(h.indexOf('aria-label="Next arrival"'), h.indexOf('</section>', h.indexOf('aria-label="Next arrival"')));
    if (role === 'cleaner') { // 3.8.3 (board CleanerToday): the cleaner's Next guest card words the same chips as the board does
      assert.match(card, /Late check-out: Demo leaves 2:00 PM<\/span>/); assert.match(card, /Clean from 2:00 PM<\/span>/); assert.match(card, /Arrives 12:00 NN · early<\/span>/); assert.doesNotMatch(h, /Fee collected by Airbnb|₱/, 'the cleaner sees no fee words'); continue;
    }
    assert.match(card, /<div class="row-wrap FT_chips"><span class="pill p-warn"><svg[^>]*data-i="logout"[^>]*><\/svg>Leaves 2:00 PM · late<\/span><span class="pill p-info"><svg[^>]*data-i="sparkles"[^>]*><\/svg>Cleaning after 2:00 PM<\/span><span class="pill p-warn"><svg[^>]*data-i="clock"[^>]*><\/svg>Arrives 12:00 NN · early<\/span><\/div>/, role);
    if (role === 'cleaner') assert.doesNotMatch(h, /Fee collected by Airbnb|₱/, 'the cleaner sees no fee words');
    else assert.match(card, /<p class="help FT_fee">Fee collected by Airbnb<\/p>/, role + ': the Airbnb guest leaving late');
  }
  // the house times: no chips at all
  const plain = await boot({ role: 'owner', hash: '#home', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest Two', TODAY, '2026-10-18')], { next_guest: NEXT() }) }) });
  assert.doesNotMatch(plain.els['v-home'].innerHTML, /FT_chips|FT_fee/);
});

test('D: an Airbnb arrival at its own time says Arrives 12:00 NN · from Airbnb and Fee collected by Airbnb (owner and admin)', async () => {
  const home = () => HOMEWITH([stayRow('Demo Guest Two', TODAY, '2026-10-18', { source: 'airbnb', checkin_time: '12:00:00' })], { next_guest: NEXT({ uid: 'airbnb-demo-2', source: 'airbnb', checkin_time: '12:00:00' }) });
  // 3.8.3: the owner Today draws AD_gcard; an arrival today with nobody in the house draws no card there (see spec47), so the owner's guest arrives tomorrow
  const tm = CS.addDays(TODAY, 1), homeTm = () => HOMEWITH([stayRow('Demo Guest Two', tm, '2026-10-18', { source: 'airbnb', checkin_time: '12:00:00' })], { next_guest: NEXT({ uid: 'airbnb-demo-2', source: 'airbnb', checkin_time: '12:00:00', checkin_date: tm }) });
  const own = (await boot({ role: 'owner', hash: '#home', handlers: baseHandlers('owner', { staff_home_v1: homeTm }) })).els['v-home'].innerHTML;
  assert.match(own, /<span class="pill p-warn"><svg[^>]*><\/svg>Arrives 12:00 NN · from Airbnb<\/span><\/div><p class="help FT_fee">Fee collected by Airbnb<\/p>/);
  const cl = (await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: home }) })).els['v-home'].innerHTML;
  assert.match(cl, /Arrives 12:00 NN · from Airbnb/); assert.doesNotMatch(cl, /Fee collected by Airbnb/);
});

test('D: the day sheet\u2019s stay rows (3.11.0, board DayAfter) carry the same words: Checks out with Leaves and Cleaning after, Arrives with early or from Airbnb', async () => {
  const cal = [stayRow('Demo Guest One', '2026-10-12', TODAY, { source: 'airbnb', uid: 'airbnb-demo-1', checkout_time: '15:00:00' }), stayRow('Demo Guest Two', TODAY, '2026-10-18', { uid: UID, checkin_time: '13:00:00' })];
  const app = await boot({ role: 'owner', hash: '#calendar', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH(cal, { current_guest: CUR({ checkout_time: '15:00:00' }), next_guest: NEXT({ checkin_time: '13:00:00' }) }) }) });
  await app.click({ 'data-day': TODAY });
  const b = body(app), out = b.slice(b.indexOf('aria-label="Checks out: Demo Guest One"'), b.indexOf('aria-label="Arrives: Demo Guest Two"')), arr = b.slice(b.indexOf('aria-label="Arrives: Demo Guest Two"'));
  assert.match(out, /Leaves 3:00 PM, late<\/span><span class="s LC_warn">Cleaning after 3:00 PM<\/span><span class="s FT_fee">Fee collected by Airbnb<\/span>/);
  assert.match(arr.slice(0, arr.indexOf('</div>')), /Arrives 1:00 PM, early/);
  assert.doesNotMatch(arr.slice(0, arr.indexOf('</div>')), /Fee collected by Airbnb/, 'a direct stay: its fee is in Edit booking');
});

// ---------------------------------------------------------------------------------------------- B and C: Edit booking
const NOW = Date.parse('2026-12-01T02:00:00Z');
const tick = () => new Promise((r) => setImmediate(r));
async function settle(n = 10) { for (let i = 0; i < n; i++) await tick(); }
function mkDom() {
  const focused = [];
  const mk = (tag) => {
    const e = { tag, children: [], attrs: {}, innerHTML: '', id: '', className: '', style: {}, _on: new Set(), isConnected: true };
    e.classList = { add: (c) => e._on.add(c), remove: (c) => e._on.delete(c), contains: (c) => e._on.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
    e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null); e.removeAttribute = (k) => { delete e.attrs[k]; };
    e.appendChild = (c) => { e.children.push(c); return c; }; e.querySelector = () => null; e.focus = () => focused.push(e.id || tag);
    return e;
  };
  const docb = mk('body'), app = mk('div'); app.id = 'app'; docb.children.push(app);
  const find = (n, id) => (n.id === id ? n : n.children.reduce((a, c) => a || find(c, id), null));
  const byId = (id) => find(docb, id) || (/^bk-f-/.test(id) ? Object.assign(mk('input'), { id }) : null);
  const html = () => (find(docb, 'bk-body') || { innerHTML: '' }).innerHTML;
  return { document: { body: docb, createElement: mk, getElementById: byId, addEventListener() {}, activeElement: null }, html, focused };
}
function load(role = 'owner', over = {}) {
  const dom = mkDom(), win = {}, calls = [];
  const sandbox = { window: win, document: dom.document, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, console, navigator: {} };
  win.ICON = (n) => '<i class="i ' + n + '"></i>';
  for (const f of ['booking/BK_lib.js', 'booking/BK_booking.js']) vm.runInNewContext(read(f), sandbox, { filename: f });
  const L = win.BK_lib, B = win.BK_Booking; L._setClock(() => NOW); L.demoReset(); L.demoSetRole(role);
  const client = { rpc(name, args) {
    calls.push([name, JSON.parse(JSON.stringify(args))]);
    if (over[name]) return Promise.resolve(over[name](args, L));
    return Promise.resolve({ data: JSON.parse(JSON.stringify(L.demoRpc(name, args))), error: null });
  } };
  B.setHost(() => ({ client, demo: false, role, propertyId: 'prop-1', toast() {}, navigate() {}, onChanged() {}, closeSheet() {} }));
  const click = (a, v) => B._on('click', { target: { closest: () => ({ tagName: 'BUTTON', getAttribute: (k) => (k === 'data-bk' ? a : k === 'data-v' ? (v == null ? null : String(v)) : null) }) } });
  return { L, B, dom, calls, click };
}

test('B: open({ uid, charge }) lands on Add a charge: Early or late, Late check-out, 2 hours, "₱200 an hour, from the booking rules", the reason filled, Hours focused; Add charge sends the policy kind and hours', async () => {
  const t = load('owner'); t.B.open({ uid: 'cascade-direct-' + t.L.ID.two, charge: { kind: 'early_late', el: 'fee_late_checkout', hours: 2, what: 'Late check-out to 2:00 PM, guest request' } }); await settle();
  const h = t.dom.html();
  assert.match(h, /id="bk-h" tabindex="-1">Add a charge</);
  assert.match(h, /data-bk="charge-kind" data-v="early_late" aria-pressed="true"/);
  assert.match(h, /data-bk="charge-el" data-v="fee_late_checkout" aria-pressed="true">Late check-out/);
  assert.match(h, /id="bk-f-hours"[^>]*value="2"/);
  assert.match(h, /<p class="BK_note"><i class="i info"><\/i>₱200 an hour, from the booking rules<\/p>/);
  assert.match(h, /id="bk-f-what"[^>]*value="Late check-out to 2:00 PM, guest request"/);
  assert.equal(t.dom.focused.pop(), 'bk-f-hours', 'the Hours field has the focus');
  assert.ok(!t.calls.some((c) => c[0] === 'booking_charge_add_v1'), 'staff still tap Add the charge');
  t.click('charge-go'); await settle();
  const add = t.calls.find((c) => c[0] === 'booking_charge_add_v1')[1];
  assert.equal(add.p_kind, 'fee_late_checkout'); assert.equal(add.p_hours, 2); assert.equal(add.p_amount, null, 'the server prices it'); assert.equal(add.p_take_from, 'guest');
  // an Airbnb stay or a role that cannot add a charge opens as usual
  const a = load('owner'); a.B.open({ uid: 'airbnb-demo-1', charge: { kind: 'early_late', el: 'fee_late_checkout', hours: 2 } }); await settle();
  assert.doesNotMatch(a.dom.html(), /Add a charge/);
  const c = load('cleaner'); c.B.open({ bookingId: c.L.ID.two, charge: { kind: 'early_late', el: 'fee_late_checkout', hours: 2 } }); await settle();
  assert.doesNotMatch(c.dom.html(), /Add a charge|₱/);
});

test('C: each fee line says its hours, Booked on the site or Added by, and Paid · GCash or Due; the caption; Link a payment turns Due to Paid', async () => {
  const t = load('owner'); t.B.open({ bookingId: t.L.ID.chain, tab: 'charges' }); await settle();
  let h = t.dom.html();
  assert.match(h, /<span>Late check-out, 2 h<small>Booked on the site<\/small><\/span><span class="amt">\+₱400<small class="BK_chip"><span class="pill p-ok">Paid · GCash<\/span><\/small><\/span>/);
  assert.match(h, /<span>Early check-in, 1 h<small>Added by Demo Admin<\/small><\/span><span class="amt">\+₱100<small class="BK_chip"><span class="pill p-warn">Due<\/span><\/small><\/span>/);
  assert.match(h, /<p class="BK_note"><i class="i info"><\/i>Each payment can name the fee it pays\.<\/p>/);
  assert.equal((h.match(/data-bk="link-open"/g) || []).length, 1, 'Link a payment on the Due line only');
  assert.equal((h.match(/class="BK_chip"/g) || []).length, 2, 'the stay line has no chip');
  // record a payment, then link it
  t.L.demoRpc('booking_payment_add_v1', { p_booking_id: t.L.ID.chain, p_kind: 'stay', p_amount: 100, p_method: 'cash' }); t.B.reload(); await settle();
  const early = t.L.demoRpc('staff_booking_folio_v1', { p_booking_id: t.L.ID.chain }).lines.find((l) => l.kind === 'fee_early_checkin');
  t.click('link-open', early.id); h = t.dom.html();
  assert.match(h, /<li class="BK_lk"><div class="BK_ask"><p>Which payment pays Early check-in\?<\/p>/);
  const pays = [...h.matchAll(/data-bk="link-go" data-v="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(pays.length, 2, 'the two stay payments not yet linked (the GCash one for the late fee is already linked)');
  const cash = t.L.demoRpc('staff_booking_folio_v1', { p_booking_id: t.L.ID.chain }).payments.find((p) => p.method === 'cash');
  t.click('link-go', cash.id); await settle();
  assert.deepEqual(t.calls.find((c) => c[0] === 'booking_payment_link_v1')[1], { p_payment_id: cash.id, p_adjustment_id: early.id, p_reason: 'Linked in Edit booking' });
  h = t.dom.html();
  assert.match(h, /Early check-in, 1 h<small>Added by Demo Admin<\/small><\/span><span class="amt">\+₱100<small class="BK_chip"><span class="pill p-ok">Paid · Cash<\/span>/);
  assert.doesNotMatch(h, /data-bk="link-open"/);
});

test('C on an older server: no paid field, no chip, no caption, no link; booking_payment_link_v1 missing hides the action', async () => {
  const strip = (args, L) => { const f = JSON.parse(JSON.stringify(L.demoRpc('staff_booking_folio_v1', args))); f.lines.forEach((l) => { delete l.paid; delete l.paid_by_payment_ids; }); f.payments.forEach((p) => { delete p.adjustment_id; }); return { data: f, error: null }; };
  const t = load('owner', { staff_booking_folio_v1: strip }); t.B.open({ bookingId: t.L.ID.chain, tab: 'charges' }); await settle();
  let h = t.dom.html();
  assert.doesNotMatch(h, /BK_chip|Each payment can name|link-open|Booked on the site/);
  assert.match(h, /Late check-out<small>Late check-out to 2:00 PM · System<\/small>/, 'the 3.5.2 line');
  const g = load('owner', { booking_payment_link_v1: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) }); g.B.open({ bookingId: g.L.ID.chain, tab: 'charges' }); await settle();
  g.L.demoRpc('booking_payment_add_v1', { p_booking_id: g.L.ID.chain, p_kind: 'stay', p_amount: 100, p_method: 'cash' }); g.B.reload(); await settle();
  const early = g.L.demoRpc('staff_booking_folio_v1', { p_booking_id: g.L.ID.chain }).lines.find((l) => l.kind === 'fee_early_checkin');
  g.click('link-open', early.id); const pay = [...g.dom.html().matchAll(/data-bk="link-go" data-v="([^"]+)"/g)][0][1];
  g.click('link-go', pay); await settle();
  h = g.dom.html();
  assert.doesNotMatch(h, /link-open|link-go/, 'the action goes for the visit'); assert.doesNotMatch(h, /BK_bad/, 'nothing scary');
  // an admin sees the link too; a cleaner sees no money at all
  const ad = load('admin'); ad.B.open({ bookingId: ad.L.ID.chain, tab: 'charges' }); await settle(); assert.match(ad.dom.html(), /data-bk="link-open"/);
});

test('Demo server: booking_times_set_v1 and booking_payment_link_v1 are contract names; the folio keys carry paid, paid_by_payment_ids and adjustment_id', () => {
  const t = load('owner'), L = t.L;
  assert.ok(L.NEW_RPCS.includes('booking_times_set_v1') && L.NEW_RPCS.includes('booking_payment_link_v1'));
  assert.ok(L.KEYS.line.includes('paid') && L.KEYS.line.includes('paid_by_payment_ids') && L.KEYS.payment.includes('adjustment_id'));
  const f = L.demoRpc('staff_booking_folio_v1', { p_booking_id: L.ID.chain });
  const keys = (o) => JSON.stringify(Object.keys(o).sort());
  f.lines.forEach((l) => assert.equal(keys(l), JSON.stringify(L.KEYS.line.slice().sort())));
  f.payments.forEach((p) => assert.equal(keys(p), JSON.stringify(L.KEYS.payment.slice().sort())));
  assert.equal(f.totals.owed, 100, 'Owed ₱100 as on the board');
  assert.equal(JSON.stringify(L.demoRpc('booking_times_set_v1', { p_uid: 'direct:' + L.ID.two, p_reason: 'r' })), JSON.stringify({ ok: false, outcome: 'invalid_input', field: 'idempotency_key' }), 'no key: refused first');
  const s = L.demoRpc('booking_times_set_v1', { p_uid: 'direct:' + L.ID.two, p_checkout_time: '14:00', p_reason: 'Guest request', p_idempotency_key: 'times-0123456789abcdef' });
  assert.equal(s.outcome, 'saved'); assert.equal(s.late_hours, 2); assert.equal(s.fee_due.fee_late_checkout, 400);
  assert.equal(L.demoRpc('booking_times_set_v1', { p_uid: 'airbnb-demo-1', p_checkout_time: '14:00', p_reason: 'Guest request', p_idempotency_key: 'times-0123456789abcdeg' }).fee_due, null, 'Airbnb collects');
  assert.equal(L.demoRpc('staff_booking_folio_v1', { p_booking_id: L.ID.two }).lines.length, 1, 'saving a time writes no money');
  L.demoSetRole('cleaner'); assert.equal(L.demoRpc('booking_times_set_v1', { p_idempotency_key: 'times-0123456789abcdef' }).outcome, 'denied');
});

test('The app demo answers the probe, the rates and a save', async () => {
  const D = (await import('../demo.js')).default || (await import('../demo.js'));
  const sb = D.client('owner', new Date('2026-10-15T04:30:00Z'));
  assert.equal((await sb.rpc('booking_times_set_v1', { p_idempotency_key: null })).data.outcome, 'invalid_input');
  assert.equal((await sb.rpc('booking_times_set_v1', { p_uid: 'demo-stay-2', p_checkout_time: '14:00', p_reason: 'r', p_idempotency_key: 'times-0123456789abcdef' })).data.fee_due.total, 400);
  assert.equal((await sb.rpc('staff_booking_folio_v1', { p_uid: 'demo-stay-2' })).data.fees.late_per_hour, 200);
  assert.equal((await D.client('cleaner', new Date()).rpc('booking_times_set_v1', {})).data.outcome, 'denied');
});

// ---------------------------------------------------------------------------------------------- house CSS rules on the new blocks
test('3.5.3 CSS: tokens only, gaps 4/8/12/16/24, no new nowrap, no raw hex, no font sizes in px', () => {
  const css = read('styles.css'), bk = read('booking/BK_booking.css');
  const a = css.slice(css.indexOf('/* 3.5.3 (board FeeDue)'), css.indexOf('.FT_fee') + 40), b = bk.slice(bk.indexOf('/* 3.5.3 (board TimesPaid)'), bk.indexOf('.BK_lines li.BK_lk') + 120);
  assert.ok(a.includes('.FT_btns') && a.includes('.FT_chips') && a.includes('.FT_fee')); assert.ok(b.includes('.BK_chip') && b.includes('.BK_lk'));
  for (const block of [a, b]) {
    assert.doesNotMatch(block, /nowrap/); assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b/i); assert.doesNotMatch(block, /font-size:\s*\d/); assert.doesNotMatch(block, /transition|animation/);
    for (const m of block.matchAll(/gap:\s*([^;]+);/g)) assert.ok(m[1].trim().split(/\s+/).every((v) => ['4px', '8px', '12px', '16px', '24px'].includes(v)), m[0]);
    for (const m of block.matchAll(/margin(?:-top)?:\s*([^;]+);/g)) assert.ok(m[1].trim().split(/\s+/).every((v) => ['0', '4px', '8px', '12px', '16px', '24px'].includes(v)), m[0]);
  }
  const app = read('app.js'); const ft = app.slice(app.indexOf('// ---- 3.5.3 (boards FeeDue, TimesPaid)'), app.indexOf('// ---- Anything else for <guest>?'));
  assert.doesNotMatch(ft, /style="/, 'no inline styles in the new dialog section'); assert.doesNotMatch(ft, /—/);
});
