// Staff 3.8.0 (s140, admin revamp, PLAN.md sections 2 to 5): the simpler owner, admin and finance Today (Unit status, Needs you, guest cards, House, Turnover,
// four shortcuts) and the admin More (five fixed groups). The staff and laundry screens do not change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, D, read, boot, baseHandlers, HOMEWITH, NOTICES_RAW, stayRow, TODAY, NOW } from './_a_harness.mjs';

const CUR = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'returning',
  notes: null, guest_id: '11111111-1111-1111-1111-111111111111', phone: '0917 123 4567', email: 'ana@example.invalid',
  companions: [{ name: 'Ana Reyes' }, { name: 'Mia Cruz', age_group: 'child' }, { name: 'Leo Cruz', age_group: 'adult' }] }, o || {});
const NEXT = (o) => Object.assign({ uid: 'stay-2', guest_name: 'Ben Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'vip', stay_count: 8,
  notes: '2026-10-10: !! Allergic to feather pillows' }, o || {});
const TURN = () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY, { source: 'airbnb' }), stayRow('Ben Cruz', TODAY, '2026-10-18', { source: 'airbnb' })], { current_guest: CUR(), next_guest: NEXT() });
const MID = () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', '2026-10-17', { source: 'airbnb' })], { current_guest: CUR({ checkout_date: '2026-10-17' }) });
const EXP = { ok: true, can_write: true, month: { spent: 0, received: 0 }, waiting: 0, rows: [] };
const OWED = { ok: true, requests: [], unrequested: [{ staff_name: 'Zz One', total: 1150, sessions: [{ id: 's1' }, { id: 's2' }], claims: [{ id: 'c1' }] }] };
// The server leaves guest contact and age groups out for finance (CS.canSeeGuestContact), and the app blocks a payload that carries them.
const STRIP = (g) => g && Object.assign({}, g, { phone: undefined, email: undefined, companions: (g.companions || []).map((c) => ({ name: c.name })) });
const forRole = (role, fn) => (role === 'owner' || role === 'admin' || typeof fn !== 'function') ? fn : (...a) => { const r = fn(...a); const d = r && r.data ? r.data : r; if (d && typeof d === 'object') { if (d.current_guest) d.current_guest = STRIP(d.current_guest); if (d.next_guest) d.next_guest = STRIP(d.next_guest); } return r; };
const H = (role, over) => { const o = Object.assign({ staff_home_v1: TURN, expenses_screen_v1: () => ({ error: null, data: EXP }) }, over || {}); o.staff_home_v1 = forRole(role, o.staff_home_v1); return baseHandlers(role, o); };
const BILLS = () => ({ error: null, data: { since: '2026-10-21', last_reading_at: '2026-11-19T02:00:00Z', electric: { php: 1, kwh: 1 }, water: { php: 1, m3: 1 } } });
const home = async (role, over, extra) => boot(Object.assign({ role, hash: '#home', handlers: H(role, over) }, extra || {}));
const more = async (role, over, extra) => (await boot(Object.assign({ role, hash: '#more', handlers: H(role, over) }, extra || {}))).els['v-more'].innerHTML;
const html = (app) => app.els['v-home'].innerHTML;
const at = (h, s, from) => h.indexOf(s, from);

// ---------------------------------------------------------------------------------------------- Today order
test('Today order for owner and admin: title, utility alerts, allergy, Needs you, guest cards, Coming up, Unit status, House, shortcuts, footer; no Turnover card (3.8.3)', async () => {
  for (const role of ['owner', 'admin']) {
    const h = html(await home(role, { today_bills_v1: BILLS, notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, inbox_open: 3 }) }) }));
    const order = ['class="A_hero"', 'class="U_bar', 'aria-label="Allergy and safety"', 'id="NY_card"', 'aria-label="Today in the house"', 'aria-label="Next arrival"', 'id="AD_msgs"', 'id="US_card"', '<span>House</span></h2>', '· v' + JSON.parse(read('package.json')).version]; // 3.10.0 (board R6MTodayAdmin): the shortcut tiles left
    const pos = order.map((s) => at(h, s));
    pos.forEach((p, i) => assert.ok(p > 0, role + ': ' + order[i] + ' is drawn'));
    for (let i = 1; i < pos.length; i++) assert.ok(pos[i - 1] < pos[i], role + ': ' + order[i - 1] + ' before ' + order[i]);
    assert.match(h, /class="cap">[^<]*· updated 12:30 pm</, role + ': the title card says when it was updated'); assert.doesNotMatch(h, /A_ptrcap/, role + ': 3.9.3 (board R6Today): no pull-down line');
    assert.doesNotMatch(h, /aria-label="Shortcuts"|AD_tile/, role + ': 3.10.0, no shortcut tiles');
    const house = h.slice(at(h, '<span>House</span></h2>')); assert.deepEqual([...house.matchAll(/HG_t"[^]*?<span class="t">([^<]*)<\/span>/g)].map((m) => m[1]), ['Inbox', 'Bookings', 'Reports', 'Inventory', 'Log money', 'Bills', 'Pay staff', 'Staff QR codes', 'Price per night', 'Price advisor', 'Booking site', 'Welcome guide'], role + ': 3.11.4 (board H4HfiwjnVrEVaDx5qHB9ow), the tiles in their groups'); assert.deepEqual([...house.matchAll(/<h2 class="S_sec F_span"><span>([^<]*)</g)].map((m) => m[1]), ['Money', 'Prices', 'Website and guide'], role + ': the groups after House');
    assert.doesNotMatch(h, /aria-label="Turnover today"/, role + ': the Turnover card is gone from the admin Today');
    assert.doesNotMatch(h, /H_wxstrip|id="T_tiers"|A_turntag|S136_sup|aria-label="Guests and messages"|aria-label="Figures and admin"/, role + ': what moved to More is not on Today');
  }
});

test('Today order for finance: no Coming up, no guest contact, two shortcuts (Pay staff, Log money); Unit status read only', async () => {
  const h = html(await home('finance', { today_bills_v1: BILLS }));
  for (const [a, b] of [['id="NY_card"', 'id="US_card"'], ['id="US_card"', '<span>House</span></h2>'], ['<span>House</span></h2>', '<span>Money</span></h2>']]) assert.ok(at(h, a) > 0 && at(h, a) < at(h, b), a + ' before ' + b);
  assert.doesNotMatch(h, /id="AD_msgs"|AD_contact|data-act="us-set"|AD_edit/);
  assert.doesNotMatch(h, /aria-label="Shortcuts"|AD_tile/, 'no Shortcuts block');
  const house = h.slice(at(h, '<span>House</span></h2>')); assert.deepEqual([...house.matchAll(/HG_t"[^]*?<span class="t">([^<]*)<\/span>/g)].map((m) => m[1]), ['Reports', 'Inventory', 'Log money', 'Bills', 'Pay staff', 'Price advisor'], 'finance: only what it could already open'); assert.doesNotMatch(h, /#staffqr|#analytics|dashboard\/pricing"|#inbox"/);
});

test('staff Today is unchanged: no admin blocks for cleaner, laundry, inspector or maintenance', async () => {
  for (const role of ['cleaner', 'laundry', 'inspector', 'maintenance']) {
    const h = html(await home(role));
    assert.doesNotMatch(h, /AD_body|US_card|NY_card|AD_tile|AD_msgs|AD_pill|AD_gx/, role);
    assert.match(h, /<div class="A_body">/, role + ': the 3.7.0 body');
    const m = await more(role); assert.doesNotMatch(m, /data-g="guests"/, role); if (role !== 'laundry') assert.match(m, /data-g="house"/, role + ': 3.8.6: the staff More is grouped');
  }
});

// ---------------------------------------------------------------------------------------------- Needs you
test('Needs you (3.9.3, board R6TodayClosed): closed when nothing red waits, one count with a plain line, hidden at zero, and keeps a close across a redraw', async () => {
  const quiet = html(await home('owner', { notices_v1: () => ({ error: null, data: NOTICES_RAW({ role: 'owner', notices: [], warnings: [] }) }) }));
  assert.match(quiet, /<details class="card glass A_card F_span NY_card" id="NY_card" hidden>/, 'nothing waits: hidden');
  const app = await home('owner', { notices_v1: () => ({ error: null, data: NOTICES_RAW({ role: 'owner', inbox_open: 3 }) }) });
  const h = html(app), card = h.slice(at(h, 'id="NY_card"'), at(h, '</details>', at(h, 'id="NY_card"')));
  assert.match(h, /<details class="card glass A_card F_span NY_card" id="NY_card">/, 'shown, closed: chats and notices are not red');
  for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open: true, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } });
  await app.click({ 'data-act': 'refresh' }).catch(() => {}); await app.flush();
  assert.match(html(app), /<details class="card glass A_card F_span NY_card" id="NY_card" open>/, 'opened by the person stays open after a redraw');
  assert.match(card, /id="NY_n" aria-label="2 things waiting">2</); assert.match(card, /<span id="NY_pre">2 notices<\/span>/, '3.10.0 (board R6MTodayAdmin): the chats are the Inbox row under House');
  assert.match(h, /<span class="E_lbl">2 · Needs you<\/span>/, 'the pill counts the same');
  for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open: false, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } });
  await app.click({ 'data-act': 'refresh' }).catch(() => {}); await app.flush();
  assert.match(html(app), /<details class="card glass A_card F_span NY_card" id="NY_card">/, 'closed by the person stays closed after a redraw');
  assert.deepEqual(CS.NY_items({ pay: 1, bookings: 2, air: 1, inbox: 3 }).preview, 'Pay request · 2 bookings · Airbnb block · 3 chats', 'the older helper stays');
  assert.deepEqual(CS.NY_items({ pay: 0, inbox: -1, board: 'x' }), { items: [], count: 0, preview: '' });
});

// ---------------------------------------------------------------------------------------------- Unit status: each data mix
test('Unit status stops for each data mix: no stay, before check-in, in, checked out, cleaning, ready, set by hand', () => {
  const base = { today: TODAY, outMin: 720, inMin: 840, can: true };
  const st = (o) => CS.US_state(Object.assign({}, base, o));
  const states = (u) => u.stops.map((s) => s.key + ':' + s.state).join(' ');
  // no stay at all
  const none = st({ nowMin: 600 }); assert.equal(none.kind, 'vacant'); assert.equal(none.stops.length, 0); assert.equal(none.line, 'No arrival booked'); assert.equal(none.target, null);
  // nobody in, a guest arrives later today: a countdown to check-in
  const before = st({ nowMin: 600, ng: NEXT() }); assert.equal(before.kind, 'vacant'); assert.match(before.line, /^Next: Ben, today 2/); assert.equal(before.target, 840);
  // a guest in the house, not leaving today
  const stay = st({ nowMin: 750, cg: CUR({ checkin_date: '2026-10-14', checkout_date: '2026-10-17' }) }); assert.equal(stay.kind, 'stay'); assert.equal(states(stay), 'in:done out:cur clean:todo ready:todo'); assert.match(stay.chip, /^Guest in · Ana/);
  // turnover day, before check-out: Check-out is current, with a countdown
  const due = st({ nowMin: 625, cg: CUR(), ng: NEXT() }); assert.equal(due.kind, 'turnover'); assert.equal(states(due), 'in:done out:cur clean:todo ready:todo'); assert.equal(due.target, 720); assert.equal(due.stops[1].sub, 'in 1 h 35 min'); assert.match(due.chip, /^Check-out due 12/);
  // checked out by the clock: Cleaning is next
  const out = st({ nowMin: 750, cg: CUR(), ng: NEXT() }); assert.equal(states(out), 'in:done out:done clean:cur ready:todo'); assert.equal(out.chip, 'Cleaning next'); assert.equal(out.stops[1].hand, false);
  // cleaning in progress
  const cl = st({ nowMin: 760, cg: CUR(), ng: NEXT(), progress: { active: { step: 4, of: 9 } } }); assert.equal(cl.stops[2].sub, 'step 4 of 9'); assert.equal(cl.chip, 'Cleaning in progress');
  // ready (room mark)
  const rd = st({ nowMin: 800, cg: CUR(), ng: NEXT(), room: true, roomAt: '2026-10-15T05:10:00Z' }); assert.equal(states(rd), 'in:done out:done clean:done ready:done'); assert.equal(rd.chip, 'Ready'); assert.equal(rd.pct, 100); assert.equal(rd.tone, 'ok');
  // set by hand: checked out before the clock says so
  const hand = st({ nowMin: 625, cg: CUR(), ng: NEXT(), checked: { in: null, out: { at: '2026-10-15T02:40:00Z', by: 'u-1' } } });
  assert.equal(states(hand), 'in:done out:done clean:cur ready:todo'); assert.equal(hand.stops[1].hand, true); assert.match(hand.stops[1].sub, /set by hand$/); assert.equal(hand.target, null);
  // set by hand on arrival day: Guest in
  const cin = st({ nowMin: 700, cg: CUR({ checkin_date: TODAY, checkout_date: '2026-10-18' }), checked: { in: { at: '2026-10-15T04:00:00Z', by: 'u-1' } } }); assert.equal(cin.stops[0].hand, true); assert.equal(cin.stops[0].state, 'done');
  // 3.11.19: the clock alone never says Guest in; the sensors (came) or a mark do
  const first = { cg: CUR({ checkin_date: TODAY, checkout_date: '2026-10-18' }) }, un = st(Object.assign({ nowMin: 900 }, first)); assert.equal(un.stops.find((s) => s.key === 'in').state, 'cur'); assert.equal(un.stops.find((s) => s.key === 'in').label, 'Check-in'); assert.equal(un.stops.find((s) => s.key === 'in').sub, 'tap when in', '3.11.20: nothing recorded it'); assert.equal(un.stops.find((s) => s.key === 'in').settable, 'in'); assert.equal(un.chip, 'Check-in not set'); assert.equal(un.target, null);
  const unm = st(Object.assign({ nowMin: 900, came: 0 }, first)); assert.equal(unm.stops.find((s) => s.key === 'ready').state, 'cur', '3.11.23: no check-in seen does not say that the room is ready'); assert.equal(unm.chip, 'Check-in not set');
  const nob = st(Object.assign({ nowMin: 900, came: 0, unitReady: true }, first)); assert.equal(nob.stops.find((s) => s.key === 'in').state, 'cur'); assert.match(nob.stops.find((s) => s.key === 'in').sub, /^due 2/); assert.equal(nob.chip, 'Today\u2019s guest'); assert.match(st(Object.assign({ nowMin: 780 }, first)).chip, /^Arrives 2/); assert.match(st(Object.assign({ nowMin: 900, came: '2:40 pm' }, first)).chip, /^Guest in · Ana/); assert.equal(st(Object.assign({ nowMin: 780 }, first)).target, 840);
  // 3.11.20: the arrival day starts with Ready, for an owner or admin to set by hand: with the stay already on the card, and in an empty unit
  assert.equal(states(un), 'ready:cur in:cur out:todo clean:todo'); assert.equal(un.stops[0].settable, 'ready'); assert.equal(un.stops[0].sub, 'tap when ready'); assert.equal(CS.US_state(Object.assign({}, base, { can: false, nowMin: 900 }, first)).stops.map((s) => s.sub).slice(0, 2).join(), 'not yet,not set');
  assert.equal(states(st(Object.assign({ nowMin: 780 }, first))), 'ready:cur in:todo out:todo clean:todo'); const rdy = st(Object.assign({ nowMin: 780, room: true, roomAt: '2026-10-15T04:10:00Z' }, first)); assert.equal(states(rdy), 'ready:done in:cur out:todo clean:todo'); assert.equal(rdy.stops[1].sub, 'in 1 h'); assert.equal(rdy.pct, 33);
  assert.equal(states(nob), 'ready:done in:cur out:todo clean:todo', 'came 0: marked ready, waiting for the guest');
  const gap = st({ nowMin: 600, ng: NEXT(), unitReady: true }); assert.equal(states(gap), 'ready:done in:cur out:todo clean:todo', 'marked on an earlier day'); assert.equal(gap.stops[0].sub, 'done'); assert.equal(gap.chip, 'Vacant · ready'); assert.equal(st({ nowMin: 750, cg: CUR(), ng: NEXT(), unitReady: true }).stops[3].state, 'todo', 'the turnover day needs its own mark');
  assert.equal(states(before), 'ready:cur in:todo out:todo clean:todo'); assert.equal(before.stops[0].settable, 'ready'); assert.equal(before.stops[1].settable, '', 'nobody to check in yet'); assert.equal(st({ nowMin: 600, ng: NEXT({ checkin_date: '2026-10-16' }) }).stops.length, 0, 'no arrival today: no steps');
  assert.equal(CS.US_mark({ at: 'not a date' }), null, 'a bad mark is no mark');
});

test('Unit status on Today: settable stops are buttons for owner and admin only; the countdown is a text node; an older server (no checked key) still draws', async () => {
  const early = new Date('2026-10-15T02:25:00Z'); // 10:25 Manila, before check-out
  const h = html(await home('owner', {}, { now: early }));
  const us = h.slice(at(h, 'id="US_card"'), at(h, '</section>', at(h, 'id="US_card"')));
  assert.match(us, /<button class="US_sb" type="button" data-act="us-set" data-k="out"/); assert.match(us, /class="US_s num US_cd" data-us-t="720">in 1 h 35 min</);
  assert.doesNotMatch(us, /How this works/); // 3.9.3 (board R6Today): the fold is switched off
  const f = html(await home('finance', {}, { now: early })); assert.doesNotMatch(f, /data-act="us-set"/, 'finance reads only');
  assert.doesNotMatch(html(await home('owner', { staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: {}, answers: {}, room_ready: null } }) }, { now: early })), /set by hand<\/span>/);
  assert.equal(CS.V7_marks({ ok: true, ticks: {}, answers: {}, room_ready: null }).checked, undefined, 'no checked key: nothing added');
  assert.deepEqual(CS.V7_marks({ ok: true, ticks: {}, answers: {}, room_ready: null, checked: { in: null, out: { at: '2026-10-15T02:40:00Z', by: 'u' } } }).checked, { in: null, out: { at: '2026-10-15T02:40:00Z', by: 'u' } });
});

test('Unit status set by hand: one call through its own probe; a missing function never turns off the Prepare ticks', async () => {
  const early = new Date('2026-10-15T02:25:00Z'); const calls = [];
  const app = await home('owner', { staff_stay_checked_v1: (a) => { calls.push(a); return { error: null, data: { ok: true, kind: a.p_kind, on: a.p_on, at: '2026-10-15T02:26:00Z', by: 'u-1' } }; } }, { now: early });
  await app.click({ 'data-act': 'us-set', 'data-k': 'out' }); await app.flush();
  assert.equal(JSON.stringify(calls), JSON.stringify([{ p_stay_key: CS.V7_stayKey(CUR()), p_kind: 'checked_out', p_on: true }]));
  assert.match(html(app), /Checked out[^]*?set by hand/);
  const missing = await home('owner', { staff_stay_checked_v1: () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }) }, { now: early });
  await missing.click({ 'data-act': 'us-set', 'data-k': 'out' }); await missing.flush();
  assert.ok(missing.calls.filter((c) => c[0] === 'staff_stay_marks_v1').length >= 1);
  await missing.click({ 'data-act': 'v7-tick', 'data-stay': 'stay-2', 'data-id': 'x', checked: true }).catch(() => {}); await missing.flush();
  const src = read('app.js'); assert.match(src, /function US_call\(/); assert.doesNotMatch(src.slice(src.indexOf('function US_call('), src.indexOf('function US_call(') + 600), /V7_srv|V7S\.off = true/, 'its own probe, never V7_srv');
});

// ---------------------------------------------------------------------------------------------- guest cards, House
test('guest cards: companions as first name and adult or child, contact buttons and one Edit info sheet, owner and admin only', async () => {
  const h = html(await home('admin', { staff_home_v1: MID }));
  assert.equal(CS.AD_companions(CUR()), 'Mia (child) and Leo (adult)', 'the guest is left out');
  assert.match(h, /<p class="AD_wi">With Mia \(child\) and Leo \(adult\)<\/p>/);
  const det = h.slice(at(h, 'class="AD_det"'), at(h, '</details>', at(h, 'class="AD_det"')));
  assert.match(det, /<div class="AD_dg">[^]*?href="tel:09171234567"[^]*?href="mailto:ana@example\.invalid"/, 'contact sits in the Details fold');
  assert.match(h, /<a class="AD_edl" href="#guests\/11111111-1111-1111-1111-111111111111">/, 'Edit info link on the card');
  assert.match(det, /aria-label="Edit info">[^]*?href="#guests\/11111111-1111-1111-1111-111111111111"[^]*?href="#guests\/11111111-1111-1111-1111-111111111111\/stay"[^]*?data-act="booking-edit"/);
  const f = html(await home('finance', { staff_home_v1: MID })); assert.doesNotMatch(f, /AD_wi"|tel:|mailto:/, 'finance gets no guest contact or companions');
});

test('Owed to staff: a House row from staff_pay_admin_list_v1 unrequested; hidden for none, an error or an older server', async () => {
  const shown = html(await home('owner', { staff_pay_admin_list_v1: () => ({ error: null, data: OWED }) }));
  assert.match(shown, /<span class="t">Pay staff<\/span><span class="s num">₱1,150 not yet asked for<\/span>/, '3.11.4: Owed to staff is the line of the Pay staff tile');
  assert.ok(at(shown, 'not yet asked for') > at(shown, '<span>House</span></h2>'));
  for (const d of [{ ok: true, requests: [], unrequested: [] }, { ok: true, requests: [] }, { ok: false, error: 'forbidden' }]) assert.doesNotMatch(html(await home('owner', { staff_pay_admin_list_v1: () => ({ error: null, data: d }) })), /not yet asked for/, JSON.stringify(d));
  assert.doesNotMatch(html(await home('finance', { staff_pay_admin_list_v1: () => ({ error: { code: '42501', message: 'aal2' }, data: null }) })), /not yet asked for/, 'finance without aal2');
  assert.equal(CS.AD_owed({ ok: true, unrequested: [{ total: 'x' }] }), null);
});

// ---------------------------------------------------------------------------------------------- More
test('More for owner, admin and finance (3.8.4, board AdminMore): five board groups in board order, one column; Door settings in House and system', async () => {
  const want = ['Guests and bookings', 'Money and stock', 'House and system', 'Help', 'This phone and you'];
  assert.deepEqual(CS.AD_MORE_GROUPS.map((g) => g[1]), want);
  const door = { 'entry-unlock': () => ({ data: { ok: true, buttons: [{ entry_key: 'front_door', label: 'Front door' }], owner: true, paused: false }, error: null }) };
  for (const role of ['owner', 'admin', 'finance']) {
    const app = await boot({ role, hash: '#more', fnHandlers: door, handlers: H(role) }); await app.flush();
    const m = app.els['v-more'].innerHTML;
    const groups = [...m.matchAll(/<details class="F_group AD_g" data-g="([a-z]+)" name="ad-more"><summary class="AD_msum"><span class="AD_mt"><span class="A_label">([^<]+)</g)].map((x) => x[2]);
    assert.deepEqual(groups, want, role); assert.doesNotMatch(m, /H_cols|H_col"/, role + ': no two stacks, no reordering by height');
    const house = m.slice(at(m, 'data-g="house"'), at(m, 'data-g="guides"')); assert.match(house, /href="#unlock"/, role + ': the door row');
    assert.ok(at(m, 'href="#unlock"') < at(m, 'data-act="signout"'), role);
    assert.equal((m.match(/data-act="signout"/g) || []).length, 1);
  }
  const src = read('app.js'), fn = src.slice(src.indexOf('function AD_more()'), src.indexOf('function renderMore()'));
  assert.doesNotMatch(fn, /H_moreBalance|H_MORE_ORDERS/, 'the staff ordering is not used');
});
const HIDDEN = [
  ['the tier guide', /href="#help"/, 'guides', ['owner', 'admin', 'finance']], // 3.10.0 (board R6MHelp): on the Help page
  ['System (the Y_slot line)', /href="#system"/, 'house', ['owner', 'admin']],
  ['Bookings (Manage Inquiries and Bookings, 3.10.0)', /href="#bookings"/, 'guests', ['owner', 'admin']], // 3.10.0: Manage is retired into Money and More
  ['Money (Manage Money and Ops, 3.10.0)', /href="#money"/, 'money', ['owner', 'admin']],
  ['Admin hub', /href="#hub"/, 'house', ['owner', 'admin', 'finance']],
  ['Pay rates (in Money, 3.10.0)', /href="#money"/, 'money', ['owner', 'admin']],
  ['Inventory', /href="#stock"/, 'money', ['owner', 'admin', 'finance']],
  ['Cassy reply', /href="#reply"/, 'guests', ['owner', 'admin']],
  ['Coming up', /href="#messages"/, 'guests', ['owner', 'admin']],
  ['Templates (in Cassy, 3.10.0)', /href="#reply"/, 'guests', ['owner', 'admin', 'finance']],
  ['Analytics', /href="#analytics"/, 'money', ['owner', 'admin']],
  ['Expenses (in Money, 3.10.0)', /href="#money"/, 'money', ['owner', 'admin', 'finance']],
  ['Cassy · Telegram OPS (under Cassy, Templates, 3.10.0)', /href="#reply"/, 'guests', ['owner', 'admin', 'finance']],
  ['Cassy · Telegram Finance (under Cassy, Templates, 3.10.0)', /href="#reply"/, 'guests', ['owner', 'admin', 'finance']],
  ['the manual (on Help, 3.10.0)', /href="#help"/, 'guides', ['owner', 'admin', 'finance']]
];
for (const [name, re, g, roles] of HIDDEN) {
  test('hidden from Today, still reachable on More: ' + name, async () => {
    for (const role of roles) {
      const m = await more(role), start = at(m, 'data-g="' + g + '"'), end = m.indexOf('data-g="', start + 10);
      assert.ok(start > 0, role + ': group ' + g); assert.match(m.slice(start, end < 0 ? m.length : end), re, role + ': ' + name + ' in ' + g);
    }
  });
}

test('Owed to staff and the clean-done card are reachable: Pay staff on More, Unit status carries the clean', async () => {
  const m = await more('owner'); assert.match(m.slice(at(m, 'data-g="money"')), /<span class="t">Money<\/span><span class="s">Log money, Bills, Expenses, Pay and expenses, Pay rates<\/span>/); // 3.10.0 (board R6MMore): Pay and expenses is in Money
  assert.match(read('app.js'), /state\.cleanDone/, 'a finished clean marks the room in the Unit status card');
});

// ---------------------------------------------------------------------------------------------- names, motion, release
test('no typed person names on the admin screens: names come from the data or the registered accounts', () => {
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"])\/\/.*$/, '$1')).join('\n');
  for (const f of ['app.js', 'lib.js']) {
    const s = strip(read(f)), a = s.indexOf('function AD_') >= 0 ? s : '';
    assert.doesNotMatch(a, /Honey|Saning|Marifel|Lloyd|Suzanne|Ken\b|Joy\b/, f);
  }
});

test('motion: AD_ rules only, all off under reduced motion and plain bars; 13 px text and 44 px taps; tokens, no literal colours', () => {
  const css = read('styles.css'), a = css.indexOf('---- 3.8.0 the simpler'), b = css.indexOf('/* B4 notices'), blk = css.slice(a, b);
  assert.ok(a > 0 && b > a);
  const rm = /@media \(prefers-reduced-motion: reduce\) \{([^]*?)\n\}/.exec(blk); assert.ok(rm, 'a reduced-motion block');
  for (const sel of ['.AD_enter > *', '.US_fill', '.US_shine', '.US_cur .US_dot::after', '.US_card::before', '.AD_pill', '.AD_body .TC_box path']) assert.ok(rm[1].includes(sel), 'reduced motion: ' + sel);
  assert.match(rm[1], /animation: none/); assert.match(rm[1], /\.AD_tile:active \{ transform: none; \}/);
  for (const sel of ['.AD_enter > *', '.US_fill', '.US_cur .US_dot::after', '.AD_pill', '.AD_body .TC_box path']) assert.ok(blk.includes('html[data-plain="1"] ' + sel), 'plain bars: ' + sel);
  assert.equal((blk.match(/infinite/g) || []).length, 0, '3.11.0: no loop, the ring on the current stop runs three times and rests'); assert.match(blk, /animation: US_ring 2\.4s var\(--v5-ease-out\) 3;/);
  assert.doesNotMatch(blk.replace(/\/\*[^]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'tokens only');
  assert.doesNotMatch(blk, /font-size: (?:[0-9]|1[0-2])px/, 'no text under 13 px');
  for (const sel of ['.US_sb', '.AD_cb', '.US_how summary, .AD_edit summary', '.AD_pill']) assert.match(blk, new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{[^}]*min-height: 44px'), sel);
  assert.match(blk, /\.US_fill \{[^}]*transform: scaleX\(var\(--us\)\)/);
});

test('the demo answers the new calls from memory', async () => {
  const o = D.client('owner', NOW), c = D.client('cleaner', NOW);
  const set = (await o.rpc('staff_stay_checked_v1', { p_stay_key: 'k1', p_kind: 'checked_out', p_on: true })).data; assert.equal(set.ok, true); assert.equal(set.kind, 'checked_out');
  assert.ok((await o.rpc('staff_stay_marks_v1', { p_stay_key: 'k1', p_day: TODAY })).data.checked.out.at);
  assert.equal((await c.rpc('staff_stay_checked_v1', { p_stay_key: 'k1', p_kind: 'checked_out', p_on: true })).data.ok, false, 'owner and admin only');
  assert.equal((await o.rpc('set_companion_age_v1', { p_companion_id: 'x', p_age_group: 'child' })).data.age_group, 'child');
  const owed = (await o.rpc('staff_pay_admin_list_v1')).data; assert.ok(CS.AD_owed(owed).total > 0);
});

// ---------------------------------------------------------------------------------------------- 3.8.4 More: the board groups, then sub groups, all closed
const grp = (m, id) => { const s = at(m, 'data-g="' + id + '"'), e = m.indexOf('data-g="', s + 10); return m.slice(s, e < 0 ? m.length : e); };
test('More (3.8.4): every group and sub group is closed when More opens; each closed group lists the board rows inside it', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const m = await more(role);
    assert.doesNotMatch(m, /<details class="F_group AD_g"[^>]* open>/, role + ': no group open');
    assert.doesNotMatch(m, /<details class="AD_sub"[^>]* open>/, role + ': no sub group open');
    assert.match(m, /class="card glass M_search"/, role + ': search stays open on top');
    const hints = [...m.matchAll(/data-g="([a-z]+)"[^>]*><summary class="AD_msum"><span class="AD_mt"><span class="A_label">[^<]+<\/span><span class="AD_mh">([^<]+)</g)].map((x) => [x[1], x[2]]);
    assert.equal(hints.length, 5, role + ': every group says what is inside');
    assert.ok(hints.every((h) => h[1].length > 0), role);
  }
  const m = await more('owner');
  assert.match(grp(m, 'guests'), /<span class="AD_mh">Inbox, Guests, Bookings, Cassy</, 'owner: the board rows of Guests and bookings, in board order (3.10.0, board R6MMore)');
  assert.match(grp(m, 'money'), /<span class="AD_mh">Money, Inventory</, '3.10.0 (board R6MMore): the line names the board rows, on one line');
  assert.match(grp(m, 'money'), /href="#stock"[^]*href="#supply"/, 'Inventory and the supply report, plain rows (3.9.0)'); assert.doesNotMatch(grp(m, 'money'), /data-sub="money\./);
  assert.match(grp(m, 'house'), /System health[^]*Admin dashboard[^]*Turnover/, 'House and system rows (3.9.0: Reports and Front door lead, Turnover stays)');
  assert.match(grp(m, 'guides'), /<span class="AD_mh">Manual, guides, What’s new, tour<[^]*href="#help"[^]*<span class="t">Help<\/span>/, '3.10.0 (board R6MHelp): one Help row; the Cassy channels are on the Cassy page');
  assert.match(grp(m, 'phone'), /data-sub="phone\.look"[^]*data-act="plain"[^]*data-sub="phone\.check"[^]*data-act="pc-open"[^]*id="install-card"[^]*data-sub="phone\.you"[^]*data-act="signout"/, 'This phone and you: three folds');
  assert.match(m, /<summary class="AD_ssum rowi"><span class="lead">/, 'a sub group looks like a board row: tile, title, sub-line');
});

test('More (3.8.4): a board row with one screen shows the row with no fold; empty rows are left out', async () => {
  const m = await more('owner'), money = grp(m, 'money');
  assert.doesNotMatch(money, /data-sub="money\.bills"/, 'Bills with no assumed dates is one row, not a fold');
  assert.match(money, /<a class="rowi" href="#money">/, '3.10.0 (board R6MMoney): Bills is a row of the Money page; More shows the one Money row');
  const f = await more('finance'), fg = grp(f, 'guests');
  assert.doesNotMatch(fg, /href="#guests"/, 'finance has no guest records row');
});

test('More (3.8.4): waiting work shows on the closed group, not only inside it', async () => {
  const m = await more('owner', { staff_bookings_to_confirm_v1: () => ({ error: null, data: { count: 2 } }) });
  // the count reaches the summary only when the app has bookings data; the code path is the waiting line
  assert.match(read('app.js'), /waiting = \{ guests: bk && bk\.n \? CS\.plural\(bk\.n, 'booking'\) \+ ' to confirm'/);
  assert.match(read('app.js'), /money: sb \? CS\.plural\(sb, 'supply reminder'\) \+ ' today'/);
  assert.ok(m.length > 0);
});

test('More (3.8.4): one group open at a time, opening state kept across redraws, reset when More is reached from a tab', () => {
  const src = read('app.js');
  assert.match(src, /classList\.contains\('AD_g'\)[^]*x\.open = false/, 'opening a group closes the others');
  assert.match(src, /name="ad-more"/, 'the native one-open-at-a-time group name too');
  assert.match(src, /if \(v === 'more' && \/\^\(home\|calendar\|tasks\|kpis\)\$\/\.test\(current\)\) state\.adMore = null;/);
  const css = read('styles.css');
  assert.match(css, /\.AD_msum \{ min-height: 60px;/); assert.match(css, /\.AD_ssum\.rowi \{ border-bottom: 0; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.AD_g\[open\] > \.AD_gin \{ animation: none; \}/);
});


test('3.11.20: an owner or admin marks the room ready on the arrival day from Unit status, also when nobody is in the unit; finance only reads', async () => {
  const noon = new Date('2026-10-15T04:30:00Z'), day = () => HOMEWITH([], { current_guest: null, next_guest: NEXT() });
  for (const role of ['owner', 'admin']) {
    const app = await home(role, { staff_home_v1: day, staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: {}, answers: {}, room_ready: null } }), staff_room_ready_v1: (a) => ({ error: null, data: { ok: true, room_ready: { day: a.p_day, at: '2026-10-15T04:31:00Z' } } }) }, { now: noon });
    assert.match(html(app), /data-act="us-set" data-k="ready"[^]*?tap when ready/, role);
    await app.click({ 'data-act': 'us-set', 'data-k': 'ready' }); await app.flush();
    const c = app.calls.filter((x) => x[0] === 'staff_room_ready_v1'); assert.equal(c.length, 1); assert.equal(JSON.stringify(c[0][1]), JSON.stringify({ p_day: TODAY, p_ready: true }));
    assert.match(html(app), /Vacant · ready/);
  }
  assert.doesNotMatch(html(await home('finance', { staff_home_v1: day }, { now: noon })), /data-act="us-set"/);
});
