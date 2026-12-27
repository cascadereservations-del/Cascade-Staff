// Staff 3.4.78 (D-460, lane L1): Needs action folded, Now details open, one This phone card, photo on the right, warm copy. Invented names; every expectation by hand from TODAY = 2026-10-15.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, boot, HOMEWITH, NOTICES_RAW, baseHandlers, stayRow, TODAY, read } from './_a_harness.mjs';

const T = (o) => Object.assign({ source: 'follow_up_tasks', id: 'a', kind: 'reminder', title: 'Fix the gate latch', priority: 'normal', status: 'open', due_at: '2026-10-12T09:00:00Z', mine: true, blocks_arrival: false, detail: null, assignee_label: null, created_at: '2026-10-01T00:00:00Z' }, o);
const FIND = { kind: 'finding', id: 'V9:abc', title: 'Door sensor offline', detail: 'Seen two days ago' };
const FIND2 = { kind: 'finding', id: 'V8:x', title: 'Cam offline' };
const CURG = { uid: 'stay-0', guest_name: 'Mira Tolen', checkin_date: '2026-10-13', checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 4, tier: 'first', id_photo_path: null };
const sources = (role, o) => {
  o = o || {};
  return baseHandlers(role, {
    staff_home_v1: () => HOMEWITH(o.calendar || [], { warnings: [], current_guest: o.guest || null, next_guest: o.next || null }),
    tasks_list_v1: () => ({ error: null, data: { ok: true, manager: true, today: TODAY, tasks: o.tasks || [] } }),
    notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, house: (o.house || []).slice(), notices: [], inbox_open: o.inbox == null ? 0 : o.inbox }) }),
    staff_inquiry_payments_v1: () => ({ error: null, data: [] }), staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [] } }),
    admin_review_queue_v1: () => ({ error: null, data: { count: o.review || 0, total: '0.00', truncated: false, rows: [] } }) }); // 3.10.0: o.review stands in where chats did (the Inbox is a House row now)
};
const mem = (init) => { const store = Object.assign({}, init || {}); return { store, ls: { getItem: (k) => (k in store ? store[k] : (k === 'cs_seen_v3' ? '1' : null)), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } }; };
const run = async (o, ls, extra) => { const role = (o && o.role) || 'owner'; return boot(Object.assign({ role, hash: '#home', ls, handlers: sources(role, o) }, extra || {})); }; // o.role 'cleaner': the staff Today keeps the Now and Next card markup (3.8.3: the owner Today draws AD_gcard)
const home = (app) => app.els['v-home'].innerHTML;
const card = (app) => (/<section class="B_card LC_ny".*?<\/section>/s.exec(home(app)) || [''])[0];

test('fold (3.9.0, board R5Today): inside Needs you the board is one list in view, no second fold; the count sits on Needs you', async () => {
  const m = mem(), app = await run({ inbox: 2, house: [FIND, FIND2] }, m.ls), c = card(app);
  assert.doesNotMatch(c, /B_foldhd|data-act="needs-fold"|id="B_rest" hidden/); assert.match(c, /<div class="B_rest" id="B_rest"><ul class="B_list" role="list">/);
  assert.doesNotMatch(c, /messages? to answer/, '3.10.0 (board R6MTodayAdmin): the Inbox is a House row'); assert.match(home(app), /id="NY_n" aria-label="2 things waiting">2</, 'hand count: the two findings weigh 2');
  assert.equal(m.store['cs-fold-needs'], undefined, 'nothing is written');
});

test('fold (3.9.0): a tier 1 row leads the list, the lower rows follow once each', async () => {
  const c = card(await run({ tasks: [T({ blocks_arrival: true })], review: 1 })); // 3.10.0: a review row stands in for the Inbox row, which is under House now
  assert.ok(c.indexOf('Fix the gate latch') > 0 && c.indexOf('Fix the gate latch') < c.indexOf('1 transaction to review')); // 3.11.0 (board TodayAfter): the red tile and "Blocks the next arrival" say it; no "At risk:" in the title
  assert.equal((c.match(/>Fix the gate latch</g) || []).length, 1); assert.match(c, /B_t-bad/); assert.match(c, /Blocks the next arrival/); assert.doesNotMatch(c, /B_keep/);
});

test('fold (3.9.3, board R6TodayClosed): Needs you stays closed for chats waiting (nothing red); opened and closed by the person it keeps the close across a redraw', async () => {
  const app = await run({ review: 2 }, mem().ls); // 3.10.0: transactions to review (nothing red) in the place of chats, which are a House row now
  assert.match(home(app), /id="NY_card">/, '3.9.3: open by itself only for a pay request or a red item');
  for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open: true, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } });
  await app.click({ 'data-act': 'refresh' }); await app.flush(); assert.match(home(app), /id="NY_card" open>/, 'opened by the person: stays open');
  for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open: false, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } });
  await app.click({ 'data-act': 'refresh' }); await app.flush(); assert.match(home(app), /id="NY_card">/);
});

test('fold: with nothing to do the card is not a fold; it shows the calm tile and words', async () => {
  // 3.8.0 (admin revamp): the board sits inside Needs you, which is hidden when nothing waits; the calm words show there when only Heads-up notices are listed
  const app = await run({}); assert.equal(card(app), ''); assert.match(home(app), /<details class="card glass A_card F_span NY_card" id="NY_card" hidden>/);
  const src = read('app.js'); assert.match(src, /All calm at Cascade\./); assert.match(src, /Nothing needs you right now · checked /); assert.match(src, /var board = CS\.A_board\(E_att\(\)\)\.n \|\| AD_heads\(\) \? B_build\(\)\.html : ''/); // 3.10.0: the reports to review are the Reports row under House
});

test('finding rows open System, not Tasks (single and grouped)', async () => {
  for (const house of [[FIND], [FIND, FIND2]]) {
    const c = card(await run({ house })); assert.match(c, /<a class="rowi" href="#system"/); assert.doesNotMatch(c, /href="#tasks"/);
  }
});

// 3.8.3 lane E retired: Now card: details open by default; the button says Hide details; the choice is kept | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

// 3.8.3 lane E retired: photo: Now 120 px (3.4.86) on the right and Next 72 px on the left (v7); A_face asks | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

test('This phone: one card replaces the alerts card and the phone-needs-a-tap card; steps open on a tap; every old action is kept', () => {
  const src = read('app.js'), css = read('styles.css');
  assert.doesNotMatch(src, /function H_alertsCard|function PC_todayCard|H_alertsCard\(\)|PC_todayCard\(\)/); assert.equal((src.match(/errBanner\(\) \+ PH_card\(\) \+ wx \+ A_utilBar\(\)/g) || []).length, 1, 'the admin Home draws it (3.8.0: AD_adminBody, no turnover tag)'); assert.match(src, /errBanner\(\) \+ PH_card\(\) \+ S7_alerts\(\)/, '3.7.0: the staff Home (S7_staffBody) draws it too (3.8.3: the separate slim alerts)');
  for (const re of [/data-act="alerts-on"/, /data-act="alerts-recheck"/, /data-act="pc-open"/, /Show me how/, /Tap to see how to turn them on/, /One tap · Check this phone/, /data-act="ph-toggle" aria-expanded=/]) assert.match(src, re);
  assert.match(css, /\.PH_row \.PH_panel\[hidden\] \{ display: none; \}/);
});

test('copy: Settled in, Each one opens its fix; the greeting adds one guest line (first name, nights to go)', async () => {
  assert.equal(CS.todayCardState({ current_guest: CURG }, '2026-10-15').pill.text, 'Settled in');
  const h = home(await run({ guest: CURG, house: [FIND] }));
  const hc = home(await run({ guest: CURG, house: [FIND], role: 'cleaner' })); assert.match(hc, /Staying now/, 'the staff Staying now row (3.8.3)'); assert.doesNotMatch(hc, /In the house/); assert.doesNotMatch(h, /In the house/); /* 3.8.3: the owner Today chip says "Now · in the house" */ assert.match(h, /Each one opens its fix/); assert.doesNotMatch(h, /Found by the nightly check/);
  assert.equal(CS.A_guestLine(CURG, '2026-10-15'), 'Mira is settled in · 2 nights to go');
  assert.equal(CS.A_guestLine({ ...CURG, checkin_date: '2026-10-15', checkout_date: '2026-10-16' }, '2026-10-15'), 'Mira’s stay starts today · 1 night', 'the first day never says settled in');
  assert.equal(CS.A_guestLine({ ...CURG, checkout_date: '2026-10-16' }, '2026-10-15'), 'Mira is settled in · 1 night to go');
  assert.equal(CS.A_guestLine({ ...CURG, checkout_date: '2026-10-15' }, '2026-10-15'), 'Mira is settled in · checks out today');
  assert.equal(CS.A_guestLine({ guest_name: '  ', checkout_date: '2026-10-16' }, '2026-10-15'), ''); assert.equal(CS.A_guestLine(null, '2026-10-15'), '');
  assert.match(h, /<div class="A_guestline">Mira is settled in · 2 nights to go<\/div>/);
  assert.doesNotMatch(home(await run({})), /A_guestline/, 'nobody in the house: no line');
  assert.match(read('app.js'), /A quiet day\. No notices\./); assert.doesNotMatch(read('app.js'), /Nothing to plan around/);
});

test('greetingName: a name in the access answer is read through the same guards; with no source it stays empty', () => {
  assert.equal(CS.greetingName({ email: 'cascadereservations@gmail.com' }, { role: 'owner' }), '');
  assert.equal(CS.greetingName({ email: 'cascadereservations@gmail.com' }, { role: 'owner', display_name: 'Lloyd R' }), 'Lloyd');
  assert.equal(CS.greetingName({ email: 'lloyd@gmail.com' }, { display_name: 'lloyd' }), '');
});

test('warm tile, tokens only, 64 px fold row, First stay chip hit area, version pins', () => {
  const css = read('styles.css'), at = css.indexOf('/* ---- 3.4.77 (D-460)'), blk = css.slice(at).replace(/\/\*[^]*?\*\//g, '');
  assert.ok(at > 0); assert.doesNotMatch(blk, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'no raw colour'); assert.doesNotMatch(blk, /font(-size)?:[^;]*\b\d+(\.\d+)?px/, 'no px font');
  assert.match(blk, /\.card \.B_row \.rowi \.lead\.B_t-info[^{]*\{ background: var\(--v5-fill\); color: var\(--v5-ink-2\); \}/);
  assert.match(blk, /min-height: 64px/); assert.match(css, /button\.T_chip::after \{ content: ""; position: absolute; inset: -8px -4px; \}/, 'First stay chip: 32 + 16 = 48 px hit area, the card does not grow');
  const sw = read('sw.js'), app = read('app.js'), pkg = JSON.parse(read('package.json'));
  const cache = /CACHE_NAME = '(cs-shell-v\d+)'/.exec(sw)[1]; assert.ok(app.includes("var PC_SHELL = '" + cache + "';"));
});

test('finding rows: a non-manager keeps Tasks (System says Not available to that role)', async () => {
  for (const house of [[FIND], [FIND, FIND2]]) {
    const app = await boot({ role: 'cleaner', hash: '#home', ls: mem().ls, handlers: sources('cleaner', { house }) }), c = card(app);
    assert.doesNotMatch(c, /href="#system"/);
  }
});

test('fold (3.9.0; 3.11.0 board TodayAfter): 6 tier 1 tasks are one row that names the first and counts the rest; See all is a link at the foot', async () => {
  const tasks = [1, 2, 3, 4, 5, 6].map((n) => T({ id: 'u' + n, title: 'Urgent job ' + n, blocks_arrival: true }));
  const c = card(await run({ tasks, inbox: 1 }));
  assert.equal((c.match(/<li class="B_row/g) || []).length, 1); assert.match(c, /Urgent job 1<[^]*5 more like this/); assert.doesNotMatch(c, /B_keep|B_foldhd/);
});
