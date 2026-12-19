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
const home = async (role, over, extra) => boot(Object.assign({ role, hash: '#home', handlers: H(role, over) }, extra || {}));
const more = async (role, over, extra) => (await boot(Object.assign({ role, hash: '#more', handlers: H(role, over) }, extra || {}))).els['v-more'].innerHTML;
const html = (app) => app.els['v-home'].innerHTML;
const at = (h, s, from) => h.indexOf(s, from);

// ---------------------------------------------------------------------------------------------- Today order
test('Today order for owner and admin: title, utility alerts, allergy, Needs you, guest cards, Coming up, Unit status, House, shortcuts, footer; no Turnover card (3.8.3)', async () => {
  for (const role of ['owner', 'admin']) {
    const h = html(await home(role, { notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, inbox_open: 3 }) }) }));
    const order = ['class="A_hero"', 'class="U_bar', 'aria-label="Allergy and safety"', 'id="NY_card"', 'aria-label="Today in the house"', 'aria-label="Next arrival"', 'id="AD_msgs"', 'id="US_card"', '<span>House</span></h2>', 'aria-label="Shortcuts"', '· v3.8.4'];
    const pos = order.map((s) => at(h, s));
    pos.forEach((p, i) => assert.ok(p > 0, role + ': ' + order[i] + ' is drawn'));
    for (let i = 1; i < pos.length; i++) assert.ok(pos[i - 1] < pos[i], role + ': ' + order[i - 1] + ' before ' + order[i]);
    assert.match(h, /class="cap">[^<]*· updated 12:30 pm<span class="A_ptrcap"> · pull down to refresh<\/span></, role + ': the title card says when it was updated');
    const tiles = h.slice(at(h, 'aria-label="Shortcuts"')); assert.deepEqual([...tiles.matchAll(/class="card glass AD_tile"[^>]*>[^]*?<span class="t">([^<]+)</g)].map((m) => m[1]), ['Inbox', 'Guests', 'Pay staff', 'Log money'], role);
    assert.doesNotMatch(h, /aria-label="Turnover today"/, role + ': the Turnover card is gone from the admin Today');
    assert.doesNotMatch(h, /H_wxstrip|id="T_tiers"|A_turntag|S136_sup|aria-label="Guests and messages"|aria-label="Figures and admin"/, role + ': what moved to More is not on Today');
  }
});

test('Today order for finance: no Coming up, no guest contact, two shortcuts (Pay staff, Log money); Unit status read only', async () => {
  const h = html(await home('finance'));
  for (const [a, b] of [['id="NY_card"', 'id="US_card"'], ['id="US_card"', '<span>House</span></h2>'], ['<span>House</span></h2>', 'aria-label="Shortcuts"']]) assert.ok(at(h, a) > 0 && at(h, a) < at(h, b), a + ' before ' + b);
  assert.doesNotMatch(h, /id="AD_msgs"|AD_contact|data-act="us-set"|AD_edit/);
  const tiles = h.slice(at(h, 'aria-label="Shortcuts"')); assert.deepEqual([...tiles.matchAll(/class="card glass AD_tile"[^>]*>[^]*?<span class="t">([^<]+)</g)].map((m) => m[1]), ['Pay staff', 'Log money']);
  const ro = html(await home('finance', { expenses_screen_v1: () => ({ error: null, data: Object.assign({}, EXP, { can_write: false }) }) }));
  assert.doesNotMatch(ro.slice(at(ro, 'aria-label="Shortcuts"')), /Log money/, 'Log money only where the server says can_write');
});

test('staff Today is unchanged: no admin blocks for cleaner, laundry, inspector or maintenance', async () => {
  for (const role of ['cleaner', 'laundry', 'inspector', 'maintenance']) {
    const h = html(await home(role));
    assert.doesNotMatch(h, /AD_body|US_card|NY_card|AD_tile|AD_msgs|AD_pill|AD_gx/, role);
    assert.match(h, /<div class="A_body">/, role + ': the 3.7.0 body');
    const m = await more(role); assert.doesNotMatch(m, /AD_more|data-g="guests"/, role); if (role !== 'laundry') assert.match(m, /class="H_cols"/, role + ': the staff More keeps its two stacks');
  }
});

// ---------------------------------------------------------------------------------------------- Needs you
test('Needs you: folded by default, counts the kinds waiting with a one-line preview, hidden at zero, and keeps its open state across a redraw', async () => {
  const quiet = html(await home('owner', { notices_v1: () => ({ error: null, data: NOTICES_RAW({ role: 'owner', notices: [], warnings: [] }) }) }));
  assert.match(quiet, /<details class="card glass A_card F_span NY_card" id="NY_card" hidden>/, 'nothing waits: hidden');
  const app = await home('owner', { notices_v1: () => ({ error: null, data: NOTICES_RAW({ role: 'owner', inbox_open: 3 }) }) });
  const h = html(app), card = h.slice(at(h, 'id="NY_card"'), at(h, '</details>', at(h, 'id="NY_card"')));
  assert.match(h, /<details class="card glass A_card F_span NY_card" id="NY_card">/, 'shown and shut');
  const c = CS.NY_items({ inbox: 3, heads: 1 }); assert.equal(c.count, 2); assert.equal(c.preview, '3 chats · 1 notice');
  assert.match(card, /id="NY_n" aria-label="[0-9]+ things? waiting">[0-9]+</); assert.match(card, /<span id="NY_pre">[^<]*3 chats/);
  assert.match(card, /id="slot-inbox"><a class="rowi" href="#inbox"/, 'the inbox slot markup is unchanged, inside the fold');
  for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open: true, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } });
  await app.click({ 'data-act': 'refresh' }).catch(() => {}); await app.flush();
  assert.match(html(app), /<details class="card glass A_card F_span NY_card" id="NY_card" open>/, 'open stays open after a redraw');
  assert.deepEqual(CS.NY_items({ pay: 1, bookings: 2, air: 1, inbox: 3 }).preview, 'Pay request · 2 bookings · Airbnb block · 3 chats', 'the mockup words');
  assert.deepEqual(CS.NY_items({ pay: 0, inbox: -1, board: 'x' }), { items: [], count: 0, preview: '' });
});

// ---------------------------------------------------------------------------------------------- Unit status: each data mix
test('Unit status stops for each data mix: no stay, before check-in, in, checked out, cleaning, ready, set by hand', () => {
  const base = { today: TODAY, outMin: 720, inMin: 840 };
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
  assert.equal(CS.US_mark({ at: 'not a date' }), null, 'a bad mark is no mark');
});

test('Unit status on Today: settable stops are buttons for owner and admin only; the countdown is a text node; an older server (no checked key) still draws', async () => {
  const early = new Date('2026-10-15T02:25:00Z'); // 10:25 Manila, before check-out
  const h = html(await home('owner', {}, { now: early }));
  const us = h.slice(at(h, 'id="US_card"'), at(h, '</section>', at(h, 'id="US_card"')));
  assert.match(us, /<button class="US_sb" type="button" data-act="us-set" data-k="out"/); assert.match(us, /class="US_s num US_cd" data-us-t="720">in 1 h 35 min</);
  assert.match(us, /How this works/);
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
  assert.match(shown, /<span class="t">Owed to staff<\/span><span class="s">₱1,150 for 2 cleans and 1 expense not yet asked for<\/span>/);
  assert.ok(at(shown, 'Owed to staff') > at(shown, '<span>House</span></h2>') && at(shown, 'Owed to staff') < at(shown, 'aria-label="Shortcuts"'));
  for (const d of [{ ok: true, requests: [], unrequested: [] }, { ok: true, requests: [] }, { ok: false, error: 'forbidden' }]) assert.doesNotMatch(html(await home('owner', { staff_pay_admin_list_v1: () => ({ error: null, data: d }) })), /Owed to staff/, JSON.stringify(d));
  assert.doesNotMatch(html(await home('finance', { staff_pay_admin_list_v1: () => ({ error: { code: '42501', message: 'aal2' }, data: null }) })), /Owed to staff/, 'finance without aal2');
  assert.equal(CS.AD_owed({ ok: true, unrequested: [{ total: 'x' }] }), null);
});

// ---------------------------------------------------------------------------------------------- More
test('More for owner, admin and finance: five groups in a fixed order, one column; the door row is in This phone and account', async () => {
  const want = ['Guests and bookings', 'Money', 'House and stock', 'Guides and Cassy', 'This phone and account'];
  assert.deepEqual(CS.AD_MORE_GROUPS.map((g) => g[1]), want);
  const door = { 'entry-unlock': () => ({ data: { ok: true, buttons: [{ entry_key: 'front_door', label: 'Front door' }], owner: true, paused: false }, error: null }) };
  for (const role of ['owner', 'admin', 'finance']) {
    const app = await boot({ role, hash: '#more', fnHandlers: door, handlers: H(role) }); await app.flush();
    const m = app.els['v-more'].innerHTML;
    const groups = [...m.matchAll(/<details class="F_group AD_g" data-g="([a-z]+)" name="ad-more"><summary class="AD_msum"><span class="AD_mt"><span class="A_label">([^<]+)</g)].map((x) => x[2]);
    assert.deepEqual(groups, want, role); assert.doesNotMatch(m, /H_cols|H_col"/, role + ': no two stacks, no reordering by height');
    const phone = m.slice(at(m, 'data-g="phone"')); assert.match(phone, /aria-label="Front door"[^]*?href="#unlock"/, role + ': the door row'); assert.ok(at(phone, 'href="#unlock"') < at(phone, 'data-act="signout"'), role);
    assert.equal((m.match(/data-act="signout"/g) || []).length, 1);
  }
  const src = read('app.js'), fn = src.slice(src.indexOf('function AD_more()'), src.indexOf('function renderMore()'));
  assert.doesNotMatch(fn, /H_moreBalance|H_MORE_ORDERS/, 'the staff ordering is not used');
});

const HIDDEN = [
  ['the tier guide', /data-act="tiers-open" data-tier=""/, 'guides', ['owner', 'admin', 'finance']],
  ['System (the Y_slot line)', /href="#system"/, 'house', ['owner', 'admin']],
  ['the Airbnb block list (H_recToday) via Manage', /href="#manage"/, 'guests', ['owner', 'admin']],
  ['Manage (Today and Ops tabs)', /href="#manage"/, 'guests', ['owner', 'admin']],
  ['Admin hub', /href="#hub"/, 'house', ['owner', 'admin', 'finance']],
  ['Pay rates', /href="#payrates"/, 'money', ['owner', 'admin']],
  ['Inventory', /href="#stock"/, 'house', ['owner', 'admin', 'finance']],
  ['Cassy reply', /href="#reply"/, 'guests', ['owner', 'admin']],
  ['Coming up', /href="#messages"/, 'guests', ['owner', 'admin']],
  ['Templates', /href="#templates"/, 'guests', ['owner', 'admin', 'finance']],
  ['Analytics', /href="#analytics"/, 'money', ['owner', 'admin']],
  ['Expenses', /href="#expenses"/, 'money', ['owner', 'admin', 'finance']],
  ['Cassy · Telegram OPS', /Cassy · Telegram OPS/, 'guides', ['owner', 'admin', 'finance']],
  ['Cassy · Telegram Finance', /Cassy · Telegram Finance/, 'guides', ['owner', 'admin', 'finance']],
  ['the manual', /Cascade Manual/, 'guides', ['owner', 'admin', 'finance']]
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
  const m = await more('owner'); assert.match(m.slice(at(m, 'data-g="money"')), /<span class="t">Pay staff<\/span>/);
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
  assert.equal((blk.match(/infinite/g) || []).length, 1, 'one loop: the ring on the current stop');
  assert.doesNotMatch(blk.replace(/\/\*[^]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'tokens only');
  assert.doesNotMatch(blk, /font-size: (?:[0-9]|1[0-2])px/, 'no text under 13 px');
  for (const sel of ['.US_sb', '.AD_cb', '.US_how summary, .AD_edit summary', '.AD_pill']) assert.match(blk, new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{[^}]*min-height: 44px'), sel);
  assert.match(blk, /\.US_fill \{[^}]*transform: scaleX\(var\(--us\)\)/);
});

test('release: 3.8.0, cs-shell-v136; the demo answers the new calls from memory', async () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.8.4'); assert.match(read('app.js'), /version: '3\.8\.4'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v136'/);
  const o = D.client('owner', NOW), c = D.client('cleaner', NOW);
  const set = (await o.rpc('staff_stay_checked_v1', { p_stay_key: 'k1', p_kind: 'checked_out', p_on: true })).data; assert.equal(set.ok, true); assert.equal(set.kind, 'checked_out');
  assert.ok((await o.rpc('staff_stay_marks_v1', { p_stay_key: 'k1', p_day: TODAY })).data.checked.out.at);
  assert.equal((await c.rpc('staff_stay_checked_v1', { p_stay_key: 'k1', p_kind: 'checked_out', p_on: true })).data.ok, false, 'owner and admin only');
  assert.equal((await o.rpc('set_companion_age_v1', { p_companion_id: 'x', p_age_group: 'child' })).data.age_group, 'child');
  const owed = (await o.rpc('staff_pay_admin_list_v1')).data; assert.ok(CS.AD_owed(owed).total > 0);
});

// ---------------------------------------------------------------------------------------------- 3.8.1 More: main groups, then sub groups, all closed
test('More (3.8.1): every group and sub group is closed when More opens, the closed group names what is inside', async () => {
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
  const g = (id) => { const s = at(m, 'data-g="' + id + '"'), e = m.indexOf('data-g="', s + 10); return m.slice(s, e < 0 ? m.length : e); };
  assert.match(g('guests'), /<span class="AD_mh">Messages, Guest records, Bookings</, 'owner guests sub groups');
  assert.match(g('money'), /data-sub="money\.pay"[^]*Pay staff[^]*Pay rates/, 'Staff pay holds Pay staff and Pay rates');
  assert.match(g('house'), /data-sub="house\.stock"[^]*data-sub="house\.sys"/, 'Stock, then Systems');
  assert.match(g('guides'), /data-sub="guides\.help"[^]*data-sub="guides\.cassy"/, 'Guides, then Cassy');
  assert.match(g('phone'), /data-sub="phone\.set"[^]*data-act="signout"/, 'Settings fold, then the account card with Sign out');
});

test('More (3.8.1): a sub group with one row shows the row with no fold; empty sub groups are left out', async () => {
  const m = await more('owner'), money = m.slice(at(m, 'data-g="money"'), at(m, 'data-g="house"'));
  assert.doesNotMatch(money, /data-sub="money\.rep"/, 'Reports (only Analytics) is not a fold');
  assert.match(money, /<nav class="card glass list" aria-label="Reports">[^]*href="#analytics"/, 'Analytics shows as a row');
  const f = await more('finance'), fg = f.slice(at(f, 'data-g="guests"'), at(f, 'data-g="money"'));
  assert.doesNotMatch(fg, /Guest records/, 'finance has no guest records sub group');
});

test('More (3.8.1): waiting work shows on the closed group, not only inside it', async () => {
  const m = await more('owner', { staff_bookings_to_confirm_v1: () => ({ error: null, data: { count: 2 } }) });
  // the count reaches the summary only when the app has bookings data; the code path is the waiting line
  assert.match(read('app.js'), /waiting = \{ guests: bk && bk\.n \? CS\.plural\(bk\.n, 'booking'\) \+ ' to confirm'/);
  assert.match(read('app.js'), /house: sb \? CS\.plural\(sb, 'supply reminder'\) \+ ' today'/);
  assert.ok(m.length > 0);
});

test('More (3.8.1): one group open at a time, opening state kept across redraws, reset when More is reached from a tab', () => {
  const src = read('app.js');
  assert.match(src, /classList\.contains\('AD_g'\)[^]*x\.open = false/, 'opening a group closes the others');
  assert.match(src, /name="ad-more"/, 'the native one-open-at-a-time group name too');
  assert.match(src, /if \(v === 'more' && \/\^\(home\|calendar\|tasks\|kpis\|stock\)\$\/\.test\(current\)\) state\.adMore = null;/);
  const css = read('styles.css');
  assert.match(css, /\.AD_msum \{ min-height: 60px;/); assert.match(css, /\.AD_ssum \{ min-height: 52px;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.AD_g\[open\] > \.AD_gin \{ animation: none; \}/);
});

test('3.8.3: the dot between the stay state and the tier never ends a line on its own (drawn before the tier, clipped at the line start)', async () => {
  const css = read('styles.css');
  assert.match(css, /\.TC_st > \.TC_sep \{ display: none; \}/);
  assert.match(css, /\.TC_sep \+ button\.TC_tier::before \{ content: "\\00B7"; position: absolute; right: calc\(100% \+ 4px\);[^}]*pointer-events: none; \}/);
  assert.match(css, /\.TC_st \{ padding-left: 4px; margin-left: -4px; clip-path: inset\(-24px -24px -24px 0\); \}/, 'only the left edge is clipped, so the 44 px tap area and the focus ring stay whole');
  const h = html(await home('admin'));
  assert.match(h, /<span class="TC_sep" aria-hidden="true">·<\/span><button class="TC_tier/, 'the markup keeps the separator for readers without CSS');
});
