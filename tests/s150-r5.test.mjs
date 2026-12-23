// Staff 3.9.0 (round 5, boards R5Today, R5More, R5Calendar, R5Stay, R5Reports, R5Report, R5Staff, R5Laundry): who is staying, face crops, reports, the pay card above
// Needs you, one count rule, names from registered accounts, laundry pay, laundry Back on Calendar, perf. The server functions are faked here; a missing one keeps the 3.8.6 screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CS, read, root, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';

const CUR = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'returning',
  guest_id: '11111111-1111-1111-1111-111111111111', phone: '0917 123 4567', companions: [{ name: 'Ana Reyes' }, { name: 'Mia Cruz', age_group: 'child' }] }, o || {});
const NEXT = (o) => Object.assign({ uid: 'stay-2', guest_name: 'Ben Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'vip', stay_count: 8,
  guest_id: '22222222-2222-2222-2222-222222222222' }, o || {});
const STRIP = (g) => Object.assign({}, g, { phone: undefined, email: undefined, companions: (g.companions || []).map((c) => ({ name: c.name })) });
const HOME = (role) => () => { const mgr = role === 'owner' || role === 'admin';
  return HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY, { uid: 'stay-1' }), stayRow('Ben Cruz', TODAY, '2026-10-18', { uid: 'stay-2' }), stayRow('Sam Reyes', '2026-10-18', '2026-10-19', { uid: 'stay-3' })],
    { current_guest: mgr ? CUR() : STRIP(CUR()), next_guest: mgr ? NEXT() : STRIP(NEXT()) }); };
const PEOPLE = (phones) => (a) => ({ error: null, data: a.p_stay_uid === 'stay-2'
  ? { ok: true, booker: { name: 'Mark Cruz', phone: phones ? '0917 222 3333' : null }, people: [{ has_id: false, companion_id: 'c0', name: 'Ben Cruz', is_lead: true, phone: phones ? '0917 555 0000' : null }, { has_id: false, companion_id: 'c2', name: 'Rita Cruz', age_group: 'adult', phone: null }] }
  : { ok: true, booker: { name: 'Ana Reyes', phone: phones ? '0917 123 4567' : null }, people: [{ has_id: false, companion_id: null, name: 'Ana Reyes', is_lead: true, age_group: 'adult', phone: phones ? '0917 123 4567' : null }, { has_id: false, companion_id: 'c1', name: 'Mia Cruz', age_group: 'child' }, { has_id: false, companion_id: 'c3', name: 'Leo Cruz', age_group: 'adult', phone: phones ? '0917 000 1111' : null }] } });
const REPS = (o) => () => ({ error: null, data: { ok: true, rows: [Object.assign({ id: 'r12', kind: 'cleaning', stay_uid: 'stay-1', guest_first: 'Ana', submitted_at: '2026-10-12T05:05:00Z', by_name: 'Cleo Clean', issues: 1, reviewed_at: null }, o || {})] } });
const NAMES2 = () => ({ error: null, data: { ok: true, people: [{ user_id: 'u1', role: 'owner', display_name: 'Oona Owner' }, { user_id: 'u2', role: 'cleaner', display_name: 'Cleo Clean' }, { user_id: 'u3', role: 'laundry', display_name: 'Lana Wash' }, { user_id: 'u4', role: 'admin', display_name: 'Adam Admin' }],
  by_role: { owner: ['Oona Owner'], admin: ['Adam Admin'], cleaner: ['Cleo Clean'], laundry: ['Lana Wash'], finance: [] } } });
const PAYQ = () => ({ error: null, data: { ok: true, requests: [{ id: 'q1', status: 'requested', payee_name: 'Cleo Clean', total: 1150, created_at: '2026-10-15T01:12:00Z' }], unrequested: [] } });
const MISSING = () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null });
const H = (role, over) => baseHandlers(role, Object.assign({ staff_home_v1: HOME(role), staff_stay_people_v1: PEOPLE(true), cleaning_reports_v1: REPS(), staff_names_v2: NAMES2, staff_pay_admin_list_v1: PAYQ,
  staff_guest_faces_v1: () => ({ error: null, data: { ok: true, faces: [{ stay_uid: 'stay-2', companion_id: null, path: 'stay-2/lead.webp' }] } }) }, over || {}));
const go = (role, hash, over, extra) => boot(Object.assign({ role, hash, handlers: H(role, over) }, extra || {}));
const view = (app, v) => app.els['v-' + v].innerHTML;
const at = (h, s, from) => h.indexOf(s, from);
const ROLES = ['owner', 'admin', 'cleaner', 'laundry'];

// ------------------------------------------------------------------------------------------------ pure helpers
test('R5 helpers: who is staying lines, the booker, IDs among adults, report words, one count line', () => {
  const v = CS.R5_people(PEOPLE(true)({ p_stay_uid: 'stay-2' }).data);
  assert.equal(v.lead.name, 'Ben Cruz'); assert.equal(v.bookerStays, false);
  assert.equal(CS.R5_withLine(v), 'With Rita · booked by Mark', 'adult or child is said only inside Who is staying');
  assert.equal(CS.R5_countLine(v), '2 people · Ben and Rita');
  assert.equal(CS.R5_whoHead(v), '2 people · booked by Mark');
  const a = CS.R5_people(PEOPLE(false)({ p_stay_uid: 'stay-1' }).data);
  assert.equal(a.bookerStays, true, 'a person with no companion id is the booker staying'); assert.equal(CS.R5_idLine(a), '3 people · ID 0 of 2', 'a child needs no ID');
  assert.equal(CS.R5_people({ ok: false }), null); assert.equal(CS.R5_people(null), null);
  assert.equal(CS.R5_tel('0917 123 4567'), 'tel:09171234567'); assert.equal(CS.R5_tel(''), null); assert.equal(CS.R5_tel('12'), null);
  const r = { submitted_at: '2026-10-12T05:05:00Z', by_name: 'Cleo Clean', guest_first: 'Ana', issues: 1 };
  assert.equal(CS.R5_repTitle(r), '12 Oct · before Ana'); assert.equal(CS.R5_repBy(r), 'Cleo · sent 1:05 pm'); assert.equal(CS.R5_repSub(r), '12 Oct · Cleo · 1 issue');
  assert.deepEqual(CS.R5_repMonths([r]).map((m) => m.label), ['October']);
  assert.deepEqual(CS.NY_line({ report: 1, inbox: 1, heads: 2 }), { count: 4, line: 'Report, messages and 2 notices' });
  assert.deepEqual(CS.NY_line({}), { count: 0, line: '' });
});

test('names: staff_names_v2 by role, the owner has its own key; an older answer still reads', () => {
  const n = CS.S7_names(CS.N_rowsV2(NAMES2().data));
  assert.deepEqual(n, { staff: 'Cleo', supplies: 'Lana', admin: 'Adam', owner: 'Oona', finance: null, needs: [] }); // 3.9.0: the laundry account is the supplies account
  assert.equal(CS.S7_names(CS.N_rowsV2({ ok: true, by_role: { owner: ['Oona Owner'] } })).admin, 'Oona', 'no admin: the owner stands in');
  assert.equal(CS.N_rowsV2({ ok: false }), null);
  assert.equal(CS.N_askLine({ owner: 'Oona' }), 'Ask Oona.'); assert.equal(CS.N_askLine({}, 'Tell'), 'Tell the owner.');
});

// ------------------------------------------------------------------------------------------------ admin Today
test('admin Today (3.9.3, board R6Today): the pay request is the first row inside Needs you, which opens for it; one count shared by the pill', async () => {
  for (const role of ['owner', 'admin']) {
    const h = view(await go(role, '#home'), 'home');
    const ny = at(h, 'id="NY_card"'), pay = at(h, 'class="card glass F_span R6_pay"');
    assert.ok(ny > 0 && pay > ny, role + ': the pay request sits inside Needs you'); assert.doesNotMatch(h, /P_alert/, role + ': no card above Needs you');
    assert.match(h.slice(pay), /Pay requests · since 9:12 am[^]*Cleo · <span class="num">₱1,150<\/span>[^]*href="#payex\/q\/q1"[^>]*>Pay<\/a>/, role + ': who and how much, from the request');
    const card = h.slice(ny, at(h, '<h2 class="S_sec F_span"><span>Guests'));
    assert.match(h, /<details class="card glass A_card F_span NY_card" id="NY_card" open>/, role + ': open for a pay request');
    assert.ok(card.indexOf('R6_pay') < card.indexOf('B_card'), role + ': first inside');
    const n = +card.match(/id="NY_n" aria-label="[^"]*">(\d+)</)[1], pill = +h.match(/<span class="E_lbl">(\d+) · Needs you<\/span>/)[1];
    assert.equal(n, 3, role + ': the pay request and the two notices (3.10.0: the report to review is the Reports row under House)'); assert.equal(pill, n, role + ': the pill and the card count the same');
    assert.match(card, /<span id="NY_pre">1 is urgent<\/span>/, role + ': 3.11.0 (board TodayAfter)');
    assert.doesNotMatch(card, /Cleaning report to review/, role + ': 3.10.0 (board R6MTodayAdmin)'); assert.match(h.slice(at(h, '<span>House</span>')), /href="#reports"[^]*<span class="t">Reports<\/span><span class="s">1 cleaning report to review</, role);
    assert.doesNotMatch(card, /aria-label="Bookings to confirm"|class="B_foldhd"/, role + ': no second Bookings row, no second fold');
  }
});

test('admin Today: closed by the person, Needs you stays closed; nothing waiting: hidden', async () => {
  const app = await go('owner', '#home');
  for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open: false, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } });
  await app.click({ 'data-act': 'refresh' }); await app.flush();
  assert.match(view(app, 'home'), /<details class="card glass A_card F_span NY_card" id="NY_card">/);
  const quiet = view(await go('owner', '#home', { staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [], unrequested: [] } }), cleaning_reports_v1: () => ({ error: null, data: { ok: true, rows: [] } }), notices_v1: () => ({ error: null, data: { generated_at: '2026-10-15T02:00:00Z', role: 'owner', house_times: { check_out: '12:00', check_in: '14:00' }, notices: [], house: [], inbox_open: 0, weather: null } }) }), 'home');
  assert.match(quiet, /id="NY_card" hidden>/);
});

test('admin Today guest cards: Who is staying row to the sheet, "With Rita · booked by Mark", the report of the clean before this stay; 3.8.6 rows when the function is missing', async () => {
  const h = view(await go('admin', '#home'), 'home');
  const now = h.slice(at(h, 'aria-label="Today in the house"'), at(h, 'aria-label="Next arrival"')), nx = h.slice(at(h, 'aria-label="Next arrival"'), at(h, 'id="US_card"'));
  assert.match(now, /href="#reports\/r12"[^]*<span class="t">Cleaning report<\/span><span class="s">12 Oct · Cleo · 1 issue/);
  assert.match(now, /href="#stay\/stay-1"[^]*Who is staying<\/span><span class="s">3 people · Ana, Mia and Leo/);
  assert.match(nx, /<p class="AD_wi">With Rita · booked by Mark<\/p>/); assert.match(nx, /href="#stay\/stay-2"/);
  assert.match(nx, /<p class="AD_gl">Prepare · Lana [0-9]+ of [0-9]+ · Cleo [0-9]+ of [0-9]+<\/p>/, 'the lanes carry the registered names');
  assert.doesNotMatch(now + nx, /Guest profile|Companions/, 'one Who is staying row');
  const old = view(await go('admin', '#home', { staff_stay_people_v1: MISSING, cleaning_reports_v1: MISSING }), 'home');
  assert.match(old, /Guest profile[^]*Companions/, 'an older server keeps the 3.8.6 rows'); assert.doesNotMatch(old, /#stay\/|#reports\/r12/);
  assert.match(old, /<p class="AD_wi">With Mia \(child\)<\/p>/);
});

test('admin Today House has Reports; the report of today\'s clean is one tap from Unit status', async () => {
  const h = view(await go('owner', '#home', { cleaning_reports_v1: REPS({ stay_uid: 'stay-2', id: 'r15' }) }), 'home');
  assert.match(h.slice(at(h, '<span>House</span>')), /href="#reports"[^]*<span class="t">Reports<\/span><span class="s">(Cleaning and supplies|\d+ cleaning reports? to review)</);
  const us = h.slice(at(h, 'id="US_card"'), at(h, '<span>House</span>'));
  assert.doesNotMatch(us, /class="US_rep"/, '3.10.0 (board R6MTodayAdmin): Reports is one row under House, not a Unit status link');
  assert.ok(at(h, 'id="NY_card"') < at(h, 'id="US_card"') && at(h, 'id="AD_msgs"') < at(h, 'id="US_card"'), 'Unit status stays below Coming up');
});

test('admin start: no RPC is called twice with the same arguments (staff_stay_marks_v1, names), and the long guide devices read waits for More or Guide access', async () => {
  for (const role of ['owner', 'admin']) {
    const app = await go(role, '#home'); const seen = {};
    app.calls.forEach((c) => { const k = c[0] + JSON.stringify(c[1]); seen[k] = (seen[k] || 0) + 1; });
    assert.deepEqual(Object.entries(seen).filter(([, n]) => n > 1).map(([k]) => k), [], role);
    assert.equal(app.calls.filter((c) => c[0] === 'staff_guide_devices_v1').length, 0, role + ': deferred');
    const m = await go(role, '#more'); assert.equal(m.calls.filter((c) => c[0] === 'staff_guide_devices_v1').length, 1, role + ': read once when More opens');
    assert.equal(app.calls.filter((c) => c[0] === 'staff_guest_faces_v1').length, 1, role + ': one faces batch');
    assert.deepEqual(app.calls.filter((c) => c[0] === 'staff_guest_faces_v1')[0][1].p_stay_uids.slice().sort(), ['stay-1', 'stay-2', 'stay-3'], role + ': the house, the next and the later stays');
  }
});

// ------------------------------------------------------------------------------------------------ admin More
test('admin More: Reports and Front door lead House and system, Manage is there; Money rows are plain (no repeated sub lines)', async () => {
  const fn = { 'entry-unlock': () => ({ data: { ok: true, buttons: [{ entry_key: 'k' }], owner: false, paused: false }, error: null }) };
  for (const role of ['owner', 'admin']) {
    const m = view(await go(role, '#more', {}, { fnHandlers: fn }), 'more');
    const house = m.slice(at(m, 'data-g="house"'), at(m, '</details>', at(m, 'data-g="house"')));
    const titles = [...house.matchAll(/<span class="t">([^<]+)<\/span>/g)].map((x) => x[1]);
    assert.deepEqual(titles.slice(0, 2), ['Reports', 'Front door'], role); assert.ok(titles.indexOf('Manage') < 0, role + ': 3.10.0, Manage is retired into Money and More');
    assert.match(house, /<span class="AD_mh">Reports, Front door, System health, Admin dashboard<\/span>/, role);
    const money = m.slice(at(m, 'data-g="money"'), at(m, 'data-g="house"'));
    assert.doesNotMatch(money, /AD_sub/, role + ': no sub folds in Money and stock');
    assert.doesNotMatch(m.slice(at(m, 'data-g="guests"'), at(m, 'data-g="money"')), /href="#manage"/, role + ': Manage left Bookings');
  }
});

// ------------------------------------------------------------------------------------------------ reports
test('reports: owner, admin and finance read the list (exception chips only) and the page; cleaner and laundry go to Today', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const app = await go(role, '#reports'); const h = view(app, 'reports');
    assert.match(h, /<h1 class="ttl">Reports<\/h1>/, role); assert.match(h, /data-act="r5-rkind" data-k="cleaning"[^>]*aria-selected="true"/);
    assert.match(h, /12 Oct · before Ana[^]*Cleo · sent 1:05 pm[^]*<span class="pill p-warn">1 problem<\/span><span class="pill p-info">To review<\/span>/, role + ' (3.9.3 set A board R6Reports: problem)');
    assert.equal(app.calls.filter((c) => c[0] === 'cleaning_reports_v1' && c[1].p_kind === 'cleaning').length >= 1, true);
  }
  const clean = view(await go('owner', '#reports', { cleaning_reports_v1: REPS({ issues: 0, reviewed_at: '2026-10-12T06:00:00Z' }) }), 'reports');
  assert.match(clean, /class="rowi R5_rep R5_clean"/, 'no chips on a clean, reviewed report');
  for (const role of ['cleaner', 'laundry']) { const app = await go(role, '#reports'); assert.equal(app.location.hash, '#home', role); }
});

test('report page: facts, the issue, sections, sticky Mark reviewed for owner and admin (one call, one shared mark); finance reads only', async () => {
  const REP = () => ({ error: null, data: { ok: true, report: { id: 'r12', stay_uid: 'stay-1', guest_first: 'Ana', submitted_at: '2026-10-12T05:05:00Z', by_name: 'Cleo Clean', email_sent_at: '2026-10-12T05:06:00Z',
    sections: [{ name: 'Bedroom', done: 12, total: 12, issues: [] }, { name: 'Bathroom', done: 9, total: 9, issues: [{ text: 'Fan noisy', photo_path: null }] }], meters: { power: 4474, water: 1205 }, photos: ['a.jpg', 'b.jpg'], reviewed_at: null } } });
  const calls = [];
  const app = await go('admin', '#reports/r12', { cleaning_report_v1: REP, cleaning_report_review_v1: (a) => { calls.push(a); return { error: null, data: { ok: true, reviewed_at: '2026-10-15T04:31:00Z', reviewed_by_name: 'Adam Admin' } }; } });
  let h = view(app, 'reports');
  assert.match(h, /<h1 class="ttl">Cleaning report<\/h1>/); assert.match(h, /Cleaned by<\/span><b class="num">Cleo<\/b>[^]*Report sent<\/span><b class="num">1:05 pm[^]*Checklist<\/span><b class="num">100%/); assert.doesNotMatch(h, /E-mail sent/, '3.9.3 set A board R6Report: no E-mail sent line');
  assert.match(h, /<b>1 issue:<\/b> Fan noisy/); assert.match(h, /Bathroom<\/span><span class="pill p-warn num">9 of 9 · 1 issue/); assert.match(h, /Power 4474 kWh/);
  assert.match(h, /<div class="R5_rvbar"><button class="btn btn-primary btn-block" type="button" data-act="r5-review" data-id="r12">Mark reviewed<\/button><\/div>/);
  await app.click({ 'data-act': 'r5-review', 'data-id': 'r12' }); await app.flush();
  assert.equal(JSON.stringify(calls), JSON.stringify([{ p_id: 'r12' }])); h = view(app, 'reports');
  assert.doesNotMatch(h, /data-act="r5-review"/); assert.match(h, /Reviewed by Adam/);
  { const home = await go('admin', '#home', { cleaning_reports_v1: REPS({ reviewed_at: '2026-10-15T04:31:00Z' }) }); assert.doesNotMatch(view(home, 'home'), /Cleaning report to review/, 'a reviewed report leaves Needs you'); }
  const f = view(await go('finance', '#reports/r12', { cleaning_report_v1: REP }), 'reports'); assert.doesNotMatch(f, /data-act="r5-review"/, 'finance reads only');
});

// ------------------------------------------------------------------------------------------------ who sees phone numbers
test('phones: staff see a number only when staff_stay_people_v1 sends it; the list payload never carries one', async () => {
  for (const role of ['cleaner', 'laundry']) {
    const app = await go(role, '#home'); const h = view(app, 'home');
    assert.match(h, /<a class="R5_call R5_hcall" href="tel:09175550000" aria-label="Call Ben Cruz">/, role + ': the lead on the Next card');
    assert.match(h, /aria-label="Staying now"[^]*Ana Reyes[^]*Lead guest · adult[^]*href="tel:09171234567"[^]*Mia Cruz[^]*Leo Cruz[^]*href="tel:09170001111"/, role + ': everyone in the house'); assert.doesNotMatch(h, /No number on file/, role + ': 3.9.3 (board R6Staff): switched off');
    const none = view(await go(role, '#home', { staff_stay_people_v1: PEOPLE(false) }), 'home');
    assert.doesNotMatch(none, /href="tel:/, role + ': no number sent, none shown');
    const old = view(await go(role, '#home', { staff_stay_people_v1: MISSING }), 'home');
    assert.doesNotMatch(old, /href="tel:|R5_who/, role + ': an older server: the 3.8.6 cards'); assert.match(old, /class="card A_card F_span S7_stay"/, role);
  }
  for (const role of ['owner', 'admin', 'cleaner', 'laundry']) { const app = await go(role, '#home'); assert.ok(app.calls.some((c) => c[0] === 'staff_stay_people_v1' && c[1].p_stay_uid === 'stay-2'), role); }
  const f = await go('finance', '#home'); assert.ok(!f.calls.some((c) => c[0] === 'staff_stay_people_v1'), 'finance never asks for people or phones');
});

test('staff Next card: WHO IS STAYING with "booked by", Edit for the cleaner only; faces when a crop exists, initials when none', async () => {
  const c = view(await go('cleaner', '#home'), 'home'), l = view(await go('laundry', '#home'), 'home');
  for (const [role, h] of [['cleaner', c], ['laundry', l]]) {
    assert.match(h, /<span class="S7_lab">Who is staying<\/span><span class="R5_whr"><span>2 people · booked by Mark<\/span>/, role); // 3.9.3 (board R6Staff): one label for both lists
    assert.match(h, /aria-label="Next arrival"><div class="S7_ntop"><span class="TC_ph"><span class="R5_ph" style="width:84px;height:84px" data-r5face="stay-2\/lead.webp"/, role + ': the lead face crop, 84 px');
    assert.match(h, /<span class="R5_ph" style="width:44px;height:44px" aria-hidden="true"><span class="R5_ini">RC<\/span>/, role + ': initials when no crop');
  }
  assert.match(c, /<a class="R5_edit" href="#stay\/stay-2" aria-label="Edit who is staying">Edit<\/a>/); assert.doesNotMatch(l, /R5_edit|#stay\//, 'laundry has no Edit');
  assert.match(c, /Tell Lana what\u2019s short</, 'the laundry account by name');
  assert.match(l, /Mark ready and tell Cleo/);
});

// ------------------------------------------------------------------------------------------------ pay
test('staff pay card: open, says what waits and who it was sent to; laundry asks too, and an older server keeps laundry without the card', async () => {
  const PAY = { staff_pay_candidates_v1: () => ({ error: null, data: { ok: true, sessions: [{ id: 's1', base: 500, transport: 75, date: '2026-10-12' }], claims: [] } }), staff_pay_my_requests_v1: () => ({ error: null, data: { ok: true, requests: [{ id: 'q1', status: 'requested', total: 1150, created_at: '2026-10-15T01:12:00Z' }] } }) };
  const c = view(await go('cleaner', '#home', PAY), 'home');
  assert.match(c, /<details class="card A_card F_span paycard S7_pay" open>[^]*<span class="s num">₱1,150 asked for at 9:12 am<\/span>[^]*Sent to Oona and admins/);
  const LP = { staff_pay_candidates_v1: PAY.staff_pay_candidates_v1, staff_pay_my_requests_v1: () => ({ error: null, data: { ok: true, requests: [] } }) };
  const l = view(await go('laundry', '#home', LP), 'home');
  assert.match(l, /S7_pay" open>[^]*₱575 to ask for · 1 supplies run[^]*>Ask for ₱575</, 'supplies (old role value laundry): what to ask for, with Ask');
  const old = view(await go('laundry', '#home', { staff_pay_candidates_v1: () => ({ error: { code: '42501', message: 'not_authorized' }, data: null }) }), 'home');
  assert.doesNotMatch(old, /S7_pay/, 'an older server refuses laundry: no card');
});

// ------------------------------------------------------------------------------------------------ calendar
test('Calendar: one Who is staying row "3 people · ID 0 of 2", Edit info for the guest page, one line per agenda row (3.11.0: no faces, board CalendarAfter); laundry has Back', async () => {
  const h = view(await go('admin', '#calendar'), 'calendar');
  assert.match(h, /<a class="G5_row TC_gl" href="#stay\/stay-1" aria-label="Who is staying, 3 people, ID 0 of 2">[^]*<span class="G5_v num">3 people · ID 0 of 2<\/span>/);
  assert.match(h, /<a class="G5_row" href="#guests\/11111111-1111-1111-1111-111111111111">[^]*<span class="G5_t">Edit<\/span>/); assert.doesNotMatch(h, /Open guest card/); // 3.10.0 (board R6MCalendar): one Edit row
  assert.match(h, /<p class="sub T_with">With Rita · booked by Mark<\/p>/);
  const ag = h.slice(at(h, 'id="agenda"'), at(h, 'id="warnings"'));
  assert.doesNotMatch(ag, /TC_aface/); assert.equal((ag.match(/<b class="TC_nm">(?!Open|Blocked)/g) || []).length, 3, 'the stay in the house, the next and the later one'); assert.match(ag, /Here now<\/span>/); assert.match(ag, />Next<\/span>/);
  assert.match(view(await go('laundry', '#calendar/next'), 'calendar'), /<header class="appbar"><a class="iconbtn" href="#home" aria-label="Back">/);
  assert.doesNotMatch(view(await go('cleaner', '#calendar'), 'calendar'), /aria-label="Back"/, 'a tab screen keeps no Back');
});

test('month grid: a one-night stay before a turnover shows its whole name across its two cells', () => {
  const src = read('app.js'); assert.match(src, /width:calc\(200% \+ 3px - 8px\);max-width:none/);
});

// ------------------------------------------------------------------------------------------------ who is staying sheet
test('Who is staying sheet: owner, admin and the cleaner; laundry and finance go to Today', async () => {
  for (const role of ['owner', 'admin', 'cleaner']) {
    const h = view(await go(role, '#stay/stay-2'), 'stay');
    assert.match(h, /<h1 class="ttl">Who is staying<\/h1>/, role); assert.match(h, /<p class="R5S_sub">Ben · 15 to 18 Oct · Airbnb<\/p>/, role);
    assert.match(h, /Booked by Mark<\/span><\/span><a class="R5S_call" href="tel:09172223333"/, role); assert.match(h, /Mark is staying too[^]*role="switch" data-act="r5-booker" aria-checked="false"/, role);
    assert.match(h, /<span class="t">Ben Cruz<\/span><span class="s">Lead guest<\/span>/, role);
    if (role === 'cleaner') { assert.doesNotMatch(h, /data-act="r5-age"|R5S_add/, 'companion edits are the owner\'s and admin\'s'); }
    else { assert.match(h, /data-act="r5-age" data-cid="c2" data-v="adult" aria-pressed="true"/, role); assert.match(h, /Add someone[^]*Fill in from a chat/, role); }
  }
  for (const role of ['laundry', 'finance']) { const app = await go(role, '#stay/stay-2'); assert.equal(app.location.hash, '#home', role); }
});

test('Who is staying sheet: Make lead guest saves on the tap; Remove waits 5 seconds and Undo cancels it', async () => {
  const lead = [], del = [];
  const app = await go('admin', '#stay/stay-2', { set_stay_lead_v1: (a) => { lead.push(a); return { error: null, data: { ok: true } }; }, delete_guest_companion_v1: (a) => { del.push(a); return { error: null, data: { ok: true } }; } });
  await app.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' });
  let h = view(app, 'stay'); assert.match(h, /role="dialog" aria-modal="true" aria-label="Options for Rita"/); assert.match(h, /Make lead guest[^]*Rename Rita[^]*Phone number[^]*None yet[^]*Add ID photo[^]*Remove Rita from this stay/);
  await app.click({ 'data-act': 'r5-lead' }); await app.flush();
  assert.equal(JSON.stringify(lead), JSON.stringify([{ p_stay_uid: 'stay-2', p_companion_id: 'c2' }]));
  await app.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' }); await app.click({ 'data-act': 'r5-rm' });
  h = view(app, 'stay'); assert.doesNotMatch(h, /<span class="t">Rita Cruz<\/span>/, 'hidden at once'); assert.deepEqual(del, [], 'not sent yet');
  await app.click({ 'data-act': 'r5-undo', 'data-task': 'stay-2|c2' }); await app.flush();
  assert.match(view(app, 'stay'), /<span class="t">Rita Cruz<\/span>/, 'Undo brings Rita back'); assert.deepEqual(del, []);
  const off = await go('admin', '#stay/stay-2', { staff_stay_people_v1: MISSING });
  assert.match(view(off, 'stay'), /after the next update/, 'an older server: a plain line, never a broken screen');
});

// ------------------------------------------------------------------------------------------------ perf and shipped files
test('server contract changes: booker_staying wins, laundry pay sends its runs only, a laundry hand-off shows its items, app_settings json strings', async () => {
  const d = PEOPLE(true)({ p_stay_uid: 'stay-2' }).data;
  assert.equal(CS.R5_people(Object.assign({}, d, { booker_staying: true })).bookerStays, true, 'the server says the booker stays');
  assert.equal(CS.R5_people(Object.assign({}, d, { booker_staying: false })).bookerStays, false);
  const P = (await import('node:module')).createRequire(import.meta.url)('../pay/pay-lib.js');
  const lc = { role: 'laundry', sessions: [{ id: 'run-1', date: '2026-10-14', type: 'laundry', base: 300, transport: null }], claims: [], advance: [] };
  const body = P.buildPayload(lc, { sessions: { 'run-1': { on: true, transport: false } }, claims: {}, extras: [{ description: 'Soap', amount: 50 }], advance: {} }, 'k1');
  assert.deepEqual(JSON.parse(JSON.stringify(body)), { sessions: [{ id: 'run-1' }], idempotency_key: 'k1' }, 'no claims, extras, transport or advance for laundry');
  assert.equal(P.typeLabel('laundry'), 'Supplies run'); assert.equal(P.typeLabel('supplies'), 'Supplies run');
  const rep = (a) => ({ error: null, data: { ok: true, report: { id: a.p_id, kind: 'laundry', stay_uid: 'stay-1', guest_first: 'Ana', submitted_at: '2026-10-12T05:05:00Z', by_name: 'Lana Wash', sections: [{ name: 'Laundry', done: 3, total: 4, issues: [] }], meters: null, photos: [], items: ['Bed sheet set', { name: 'Bath towels', qty: 4, short: true }], reviewed_at: null, email_sent_at: null } } });
  const app = await go('owner', '#reports/r12', { cleaning_report_v1: rep });
  const h = view(app, 'reports');
  assert.match(h, />Hand-off</, '3.9.3 set A board R6ReportSupplies'); assert.match(h, /Bed sheet set/); assert.match(h, /Bath towels \u00d74<\/span><\/span><span class="pill p-warn">Can\u2019t get/); assert.doesNotMatch(h, /Meters|Mark reviewed/, 'no meters and no review bar on a laundry hand-off');
  const src = read('app.js'); assert.match(src, /W\.address = sv\(m\.house_address\)/); assert.match(src, /H_tgSet\(R5_sv\(c\.tg_ops_chat\), R5_sv\(c\.tg_finance_chat\)\)/);
});

test('demo.js loads only on ?demo', () => {
  for (const f of ['index.html', 'pay/index.html', 'pay/admin.html', 'guest/index.html', 'quick/index.html']) {
    const h = read(f); assert.doesNotMatch(h, /<script src="(\.\.\/)?demo\.js"><\/script>/, f); assert.match(h, /if \(\/\[\?&\]demo\(=\|&\|\$\)\/\.test\(location\.search\)\) document\.write/, f);
  }
});

test('version 3.9.0 everywhere, the service worker cache bumped with it', () => {
  assert.match(read('app.js'), /version: '3\.11\.0'/); assert.equal(JSON.parse(read('package.json')).version, '3.11.0');
  assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v146'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v146'/);
  assert.match(CS.A_whatsNew('admin')[0].title, /3\.9\.0/); assert.ok(CS.A_whatsNew('laundry').some((x) => /3\.9\.0/.test(x.text)) && CS.A_whatsNew('supplies').some((x) => /3\.9\.0/.test(x.text))); assert.match(CS.A_whatsNew('cleaner')[0].title, /3\.9\.0/);
});

// The names of people are data (registered accounts, app_settings), never typed into what the app ships. Tests, demo.js and docs are not shipped code.
test('shipped files carry none of the old typed names', () => {
  const NAMES = /\b(Lloyd|Marifel|Honey|Suzanne|Saning)\b|rocloyd87/i; // comments too: the whole file is read
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => { const p = d ? d + '/' + e.name : e.name;
    if (e.isDirectory()) return /^(\.git|node_modules|tests|docs)$/.test(e.name) ? [] : walk(p); return (/\.(js|mjs|html|css|json|webmanifest|svg)$/.test(e.name) || p === 'README.md') && p !== 'demo.js' && p !== 'package-lock.json' ? [p] : []; });
  const hits = walk('').filter((f) => NAMES.test(fs.readFileSync(path.join(root, f), 'utf8')));
  assert.deepEqual(hits, []);
});

// ------------------------------------------------------------------------------------------------ review round fixes
const QUIET = { staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [], unrequested: [] } }), cleaning_reports_v1: () => ({ error: null, data: { ok: true, rows: [] } }), notices_v1: () => ({ error: null, data: { generated_at: '2026-10-15T02:00:00Z', role: 'owner', house_times: { check_out: '12:00', check_in: '14:00' }, notices: [], house: [], inbox_open: 0, weather: null } }) };
const IREQ = (a) => ({ error: null, data: a.p_scope === 'mine' ? { ok: true, requests: [] } : { ok: true, requests: [{ id: 'ir1', stay_key: 'stay-9', requester_name: 'Cleo Clean', requester_role: 'cleaner', items: [{ name: 'Bath mat', qty: 1 }], status: 'open', created_at: '2026-10-15T01:14:00Z' }] } });

test('review 1 (3.9.3): an item request alone shows Needs you, closed (not red), with a count of 1, for the owner and the admin', async () => {
  for (const role of ['owner', 'admin']) {
    const h = view(await go(role, '#home', Object.assign({}, QUIET, { item_requests_v1: IREQ })), 'home');
    assert.match(h, /<details class="card glass A_card F_span NY_card" id="NY_card">/, role + ': shown, closed (board R6TodayClosed)');
    assert.match(h, /id="NY_n" aria-label="1 thing waiting">1</, role); assert.match(h, /<span id="NY_pre">An item request<\/span>/, role);
    const none = view(await go(role, '#home', QUIET), 'home'); assert.match(none, /id="NY_card" hidden>/, role + ': nothing waiting, hidden');
  }
  assert.deepEqual(CS.NY_line({ sys: 2 }), { count: 2, line: 'System checks' });
  assert.deepEqual(CS.NY_fromBoard([{ group: 'notice', weight: 1 }]), { heads: 1 }, 'a notice row is named as a notice');
});

test('review 2 and 7: Booker is staying too keeps typed names; Remove from this stay edits only this stay (never the guest profile), clears the lead, Undo stops it', async () => {
  const T = (a) => ({ error: null, data: { ok: true, booker_staying: false, booker: { name: 'Mark Cruz', phone: null }, people: [{ has_id: false, companion_id: 'c0', name: 'Ben Cruz', is_lead: true }, { has_id: false, companion_id: null, name: 'Tom Lee' }, { has_id: false, companion_id: 'c2', name: 'Rita Cruz', age_group: 'adult' }] } });
  const st = [], lead = [], del = [];
  const over = { staff_stay_people_v1: T, set_stay_staying_v1: (a) => { st.push(a.p_names); return { error: null, data: { ok: true } }; }, set_stay_lead_v1: (a) => { lead.push(a); return { error: null, data: { ok: true } }; }, delete_guest_companion_v1: (a) => { del.push(a); return { error: null, data: { ok: true } }; } };
  const app = await go('admin', '#stay/stay-2', over);
  await app.click({ 'data-act': 'r5-booker' }); await app.flush();
  assert.deepEqual(st, ['Mark Cruz, Ben Cruz, Tom Lee, Rita Cruz'], 'every name on the stay, typed ones too, and the booker');
  st.length = 0;
  await app.click({ 'data-act': 'r5-menu', 'data-cid': '', 'data-name': 'Tom Lee' });
  assert.match(view(app, 'stay'), /Remove Tom from this stay/, 'a typed name can be removed too');
  await app.click({ 'data-act': 'r5-rm' });
  app.location.hash = '#home'; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); await app.flush();
  assert.deepEqual(st, ['Ben Cruz, Rita Cruz'], 'leaving the sheet sends the waiting removal: this stay\'s list without Tom'); assert.deepEqual(lead, [], 'Tom was not the lead');
  st.length = 0;
  const b2 = await go('admin', '#stay/stay-2', over);
  await b2.click({ 'data-act': 'r5-menu', 'data-cid': 'c0', 'data-name': 'Ben Cruz' }); await b2.click({ 'data-act': 'r5-rm' });
  b2.location.hash = '#home'; for (const f of b2.winListeners.hashchange || []) f(); await b2.flush(); await b2.flush();
  assert.deepEqual(st, ['Tom Lee, Rita Cruz']); assert.equal(JSON.stringify(lead), JSON.stringify([{ p_stay_uid: 'stay-2', p_companion_id: null }]), 'the lead is cleared when the lead leaves');
  assert.deepEqual(del, [], 'delete_guest_companion_v1 is never called: the person stays on the guest profile');
  st.length = 0;
  const c = await go('admin', '#stay/stay-2', over);
  await c.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' }); await c.click({ 'data-act': 'r5-rm' });
  await c.click({ 'data-act': 'r5-undo', 'data-task': 'stay-2|c2' });
  c.location.hash = '#home'; for (const f of c.winListeners.hashchange || []) f(); await c.flush();
  assert.deepEqual(st, [], 'Undo: nothing is sent');
  assert.ok(/R5_hideFlush\(false\)/.test(read('app.js').slice(read('app.js').indexOf('function H_resetModules'), read('app.js').indexOf('function H_resetModules') + 200)), 'sign-out drops a waiting removal unsent');
});

test('review 3: ID chips and counts follow people[].has_id; an older server without it shows nothing about IDs', async () => {
  const OLD = (a) => { const d = PEOPLE(true)(a); d.data.people.forEach((p) => { delete p.has_id; }); return d; };
  const cal = view(await go('admin', '#calendar', { staff_stay_people_v1: OLD }), 'calendar');
  assert.match(cal, /aria-label="Who is staying, 3 people">[^]*<span class="G5_v num">3 people<\/span>/); assert.doesNotMatch(cal, /ID 0 of/);
  const app = await go('admin', '#stay/stay-2', { staff_stay_people_v1: OLD }); let h = view(app, 'stay');
  assert.doesNotMatch(h, /ID needed|ID on file/);
  await app.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' }); assert.doesNotMatch(view(app, 'stay'), /Add ID photo/);
  const NEW = (a) => { const d = PEOPLE(true)(a); d.data.people.forEach((p) => { if (p.name === 'Leo Cruz' || p.name === 'Ben Cruz') p.has_id = true; }); return d; };
  assert.match(view(await go('admin', '#calendar', { staff_stay_people_v1: NEW }), 'calendar'), /<span class="G5_v num">3 people · ID 1 of 2<\/span>/);
  const n = await go('admin', '#stay/stay-2', { staff_stay_people_v1: NEW }); h = view(n, 'stay');
  assert.match(h, /Ben Cruz[^]*p-ok">ID on file[^]*Rita Cruz[^]*p-warn">ID needed/);
  await n.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' }); assert.match(view(n, 'stay'), /Add ID photo/);
});

test('review 4: with none of the new functions, every role gets the 3.8.6 screens or "after the next update", never a load or save error', async () => {
  const off = { staff_stay_people_v1: MISSING, cleaning_reports_v1: MISSING, cleaning_report_v1: MISSING, cleaning_report_review_v1: MISSING, staff_guest_faces_v1: MISSING, staff_names_v2: MISSING, set_stay_lead_v1: MISSING, set_stay_staying_v1: MISSING, laundry_handoff_log_v1: MISSING };
  const BAD = /could not load|did not save|That did not save|not there any more/;
  for (const role of ['owner', 'admin', 'finance', 'cleaner', 'laundry']) {
    for (const hash of ['#home', '#calendar', '#reports', '#reports/r12', '#stay/stay-2']) {
      const app = await go(role, hash, off); await app.flush();
      const v = hash.slice(1).split('/')[0], h = view(app, app.location.hash.slice(1).split('/')[0] || 'home');
      assert.doesNotMatch(h, BAD, role + ' ' + hash);
      if (/^(owner|admin|finance)$/.test(role) && v === 'reports') assert.match(h, /Reports show here after the next update/, role + ' ' + hash);
      if (/^(owner|admin|cleaner)$/.test(role) && v === 'stay') assert.match(h, /after the next update/, role + ' ' + hash);
    }
  }
  const w = await go('admin', '#stay/stay-2', { set_stay_lead_v1: MISSING });
  await w.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' }); await w.click({ 'data-act': 'r5-lead' }); await w.flush();
  const h = view(w, 'stay'); assert.match(h, /Available after the next update/); assert.doesNotMatch(h, /That did not save/);
});

test('review 5: a report goes on the arriving guest\'s card and Unit status by next_stay_uid, titled before that guest', async () => {
  const R = REPS({ stay_uid: 'stay-1', guest_first: 'Ana', next_stay_uid: 'stay-2', next_guest_first: 'Ben' });
  const h = view(await go('admin', '#home', { cleaning_reports_v1: R }), 'home');
  const now = h.slice(at(h, 'aria-label="Today in the house"'), at(h, 'aria-label="Next arrival"')), nx = h.slice(at(h, 'aria-label="Next arrival"'), at(h, 'id="US_card"')), us = h.slice(at(h, 'id="US_card"'), at(h, '<span>House</span>'));
  assert.doesNotMatch(now, /href="#reports\/r12"/, 'not on the leaving guest'); assert.match(nx, /href="#reports\/r12"[^]*Cleaning report/, 'on the arriving guest');
  assert.doesNotMatch(us, /class="US_rep"/, '3.10.0 (board R6MTodayAdmin): the report is on the guest card and the Reports row, not on Unit status');
  assert.equal(CS.R5_repTitle({ submitted_at: '2026-10-12T05:05:00Z', guest_first: 'Ana', next_stay_uid: 'stay-2', next_guest_first: 'Ben' }), '12 Oct · before Ben');
  assert.equal(CS.R5_repTitle({ submitted_at: '2026-10-12T05:05:00Z', guest_first: 'Ana', next_stay_uid: null, next_guest_first: null }), '12 Oct', 'no stay followed: no "before"');
  const lone = view(await go('admin', '#home', { cleaning_reports_v1: REPS({ next_stay_uid: null, next_guest_first: null }) }), 'home');
  assert.doesNotMatch(lone.slice(0, at(lone, '<span>House</span>')), /href="#reports\/r12"[^]*<span class="t">Cleaning report<\/span>|class="US_rep"/, 'no arriving stay: on no card');
  assert.match(view(await go('owner', '#reports', { cleaning_reports_v1: R }), 'reports'), /12 Oct · before Ben/);
});

test('review 6 and 8: the checklist reads hire_date from staff_signin_list_v2 (absent: no fast path); hand-off names are cut at 80 and a failed log says so', () => {
  const ck = read('checklist/index.html');
  assert.match(ck, /rest\/v1\/rpc\/staff_signin_list_v2/); assert.match(ck, /function N_hireFrom\(rows\)/); assert.match(ck, /loadStaffNames\(\);\n  loadHireDates\(\);/);
  const src = read('app.js');
  assert.match(src, /name: String\(x\.title\)\.trim\(\)\.slice\(0, 80\)/);
  assert.match(src, /The hand-off list did not save for Reports\.', \{ act: 'r5-hlog'/);
});

test('review 10: the options sheet takes focus, Escape closes it and gives focus back to the person\'s button', async () => {
  const focused = [];
  const btn = { getAttribute: (n) => (n === 'data-name' ? 'Rita Cruz' : n === 'data-cid' ? 'c2' : null), focus() { focused.push('back'); } };
  const first = { focus() { focused.push('in'); } };
  const stay = Object.assign({}, { innerHTML: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, addEventListener() {},
    querySelector: (q) => (/R5S_sheet/.test(q) ? first : null), querySelectorAll: (q) => (/r5-menu/.test(q) ? [btn] : []), contains: () => false, focus() {}, scrollIntoView() {}, closest: () => null, appendChild() {}, style: {}, children: [] });
  const app = await go('admin', '#stay/stay-2', {}, { els: { 'v-stay': stay } });
  await app.click({ 'data-act': 'r5-menu', 'data-cid': 'c2', 'data-name': 'Rita Cruz' });
  assert.deepEqual(focused, ['in']); assert.match(stay.innerHTML, /role="dialog" aria-modal="true"/);
  for (const f of app.listeners.keydown || []) f({ key: 'Escape', target: { closest: () => null } }); await app.flush();
  assert.doesNotMatch(stay.innerHTML, /role="dialog"/, 'Escape closes it'); assert.deepEqual(focused, ['in', 'back']);
});

test('review 12: the pay card follows the boards (earned line, Ask for, who it went to); a one-night stay starting on a Sunday says its name on Monday too', async () => {
  const PAY = { staff_pay_candidates_v1: () => ({ error: null, data: { ok: true, sessions: [{ id: 's1', base: 500, transport: 75, date: '2026-10-12' }], claims: [] } }), staff_pay_my_requests_v1: () => ({ error: null, data: { ok: true, requests: [{ id: 'q1', status: 'requested', total: 1150, created_at: '2026-10-15T01:12:00Z' }] } }) };
  const c = view(await go('cleaner', '#home', PAY), 'home'), card = c.slice(at(c, 'S7_pay" open>'), at(c, '</details>', at(c, 'S7_pay" open>')));
  assert.match(card, /<span class="s num">₱1,150 asked for at 9:12 am<\/span>[^]*<p class="S7_sub num">Total earned in October: ₱1,725<\/p><a class="btn btn-primary btn-block" href="[^"]*">Ask for ₱575<\/a><p class="S7_sub">Sent to Oona and admins<\/p><\/div>/); assert.doesNotMatch(card, /S7_link|Open your pay page/, '3.10.0 (board R6MCleaner): one pay button');
  assert.doesNotMatch(card, /S7_ask|S7_prows|To ask for/, 'no 3.8.6 Ask block');
  const l = view(await go('laundry', '#home', { staff_pay_candidates_v1: PAY.staff_pay_candidates_v1, staff_pay_my_requests_v1: () => ({ error: null, data: { ok: true, requests: [] } }) }), 'home');
  const lc = l.slice(at(l, 'S7_pay" open>'), at(l, '</details>', at(l, 'S7_pay" open>')));
  assert.match(lc, /<p class="S7_sub num">Total earned in October: ₱575<\/p><a class="btn btn-primary btn-block"[^>]*>Ask for ₱575<\/a><\/div>/, 'laundry: no pay page link'); assert.doesNotMatch(lc, /S7_link/);
  const cal = view(await go('admin', '#calendar'), 'calendar');
  assert.match(cal, /data-day="2026-10-19"[^>]*>[^]*?<span class="A_tag in A_tagx" style="[^"]*;width:calc\(200% \+ 3px - 8px\);max-width:none">Sam<\/span>/, 'Sam (Sun 18 to Mon 19) on Monday, across two cells');
});

test('3.9.0 render check: the Call pill never cuts the name on Who is staying rows (names wrap, the pill drops below on a narrow row)', () => {
  const css = read('styles.css');
  assert.match(css, /\.R5_p \{ flex-wrap: wrap;/);
  assert.match(css, /\.R5_p \.TC_m > b, \.R5_p \.TC_m > span \{ white-space: normal; overflow: visible; text-overflow: clip;/);
});

// ------------------------------------------------------------------------------------------------ 3.9.4: the ID photos of everyone on the stay (owner, 23 Dec 2026)
test('R5_idPhotos: names and files only; anything else is an empty list', () => {
  assert.deepEqual(CS.R5_idPhotos({ ok: true, photos: [{ companion_id: 'c1', name: ' Ana Reyes ', path: 'a.jpg' }, { name: 'Ana Reyes', path: 'a.jpg' }, { name: '', path: 'b.jpg' }, { name: 'Rita', path: null }, null, { name: 'Rita Cruz', path: 'r.jpg' }] }),
    [{ name: 'Ana Reyes', path: 'a.jpg' }, { name: 'Rita Cruz', path: 'r.jpg' }]);
  for (const d of [null, undefined, {}, { ok: false, photos: [{ name: 'x', path: 'y' }] }, { ok: true, photos: 'no' }]) assert.deepEqual(CS.R5_idPhotos(d), []);
});
test('Calendar, Guest ID card: the team sees each companion\'s ID photo under its name; an admin gets a row with Show; without the server function the card is as before', async () => {
  const PH = (a) => ({ error: null, data: { ok: true, stay_uid: a.p_stay_uid, photos: a.p_stay_uid === 'stay-1' ? [{ companion_id: 'c0', name: 'Ana Reyes', path: 'ids/ana.jpg' }, { companion_id: 'c1', name: 'Rita <b>Cruz', path: 'ids/rita.jpg' }] : [] } });
  const home = (role) => () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY, { uid: 'stay-1' })], { current_guest: Object.assign(role === 'admin' ? CUR() : STRIP(CUR()), { id_photo_path: 'ids/ana.jpg' }), next_guest: null });
  for (const role of ['cleaner', 'admin']) {
    const app = await go(role, '#calendar', { staff_home_v1: home(role), staff_stay_id_photos_v1: PH }), h = view(app, 'calendar'), id = h.slice(at(h, 'Guest ID'));
    assert.ok(app.calls.some((c) => c[0] === 'staff_stay_id_photos_v1' && c[1].p_stay_uid === 'stay-1'), role + ' asks once for the stay');
    assert.equal(app.calls.filter((c) => c[0] === 'staff_stay_id_photos_v1').length, 1, role);
    assert.ok(id.includes('Rita &lt;b&gt;Cruz') && !id.includes('Rita <b>'), role + ': the name is escaped');
    if (role === 'admin') { assert.match(id, /data-act="id-full" data-idshow="ids\/rita\.jpg"/); assert.equal((id.match(/data-idshow="ids\/ana\.jpg"/g) || []).length, 1, 'the main guest is not listed twice'); }
    else { assert.match(id, /R5_idn[^>]*>Rita[\s\S]*data-idpath="ids\/rita\.jpg"/); assert.equal((id.match(/data-idpath="ids\/ana\.jpg"/g) || []).length, 1, 'the main guest is not listed twice'); }
    const old = await go(role, '#calendar', { staff_home_v1: home(role), staff_stay_id_photos_v1: MISSING }), o = view(old, 'calendar');
    assert.ok(o.includes('ids/ana.jpg') && !o.includes('ids/rita.jpg') && !o.includes('R5_idn'), role + ': an older server');
  }
  const f = await go('finance', '#home', { staff_stay_id_photos_v1: PH }); assert.ok(!f.calls.some((c) => c[0] === 'staff_stay_id_photos_v1'), 'finance never asks');
});
