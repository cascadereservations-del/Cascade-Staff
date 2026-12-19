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
    admin_review_queue_v1: () => ({ error: null, data: { count: 0, total: '0.00', truncated: false, rows: [] } }) });
};
const mem = (init) => { const store = Object.assign({}, init || {}); return { store, ls: { getItem: (k) => (k in store ? store[k] : (k === 'cs_seen_v3' ? '1' : null)), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } } }; };
const run = async (o, ls, extra) => { const role = (o && o.role) || 'owner'; return boot(Object.assign({ role, hash: '#home', ls, handlers: sources(role, o) }, extra || {})); }; // o.role 'cleaner': the staff Today keeps the Now and Next card markup (3.8.3: the owner Today draws AD_gcard)
const home = (app) => app.els['v-home'].innerHTML;
const card = (app) => (/<section class="card glass A_card B_card".*?<\/section>/s.exec(home(app)) || [''])[0];
const nowCard = (app) => (/<section class="card glass A_card F_span T_card[^"]*T_now TC_card".*?<\/section>/s.exec(home(app)) || [''])[0];

test('fold: Needs action is shut by default; the header is one button with the most urgent line, the count and aria-expanded=false', async () => {
  const m = mem(), app = await run({ inbox: 2, house: [FIND, FIND2] }, m.ls), c = card(app);
  assert.match(c, /<button class="B_foldhd" type="button" id="B_h" data-act="needs-fold" aria-expanded="false" aria-controls="B_rest">/);
  assert.match(c, /<span class="t">Needs action<\/span><span class="s">2 guests waiting for a reply<\/span>/, 'sub-line from the most urgent row (hand: inbox is tier 2, before the system checks)');
  assert.match(c, /class="count B_total" aria-hidden="true">3<\/span>/, 'hand count: the messages row weighs 1, the two findings weigh 2');
  assert.match(c, /<div class="B_rest" id="B_rest" hidden>/); assert.equal(m.store['cs-fold-needs'], undefined, 'nothing is written until a tap');
});

test('fold: a tier 1 row (blocks an arrival) stays visible while folded; lower rows sit in the hidden part, once each', async () => {
  const c = card(await run({ tasks: [T({ blocks_arrival: true })], inbox: 1 }));
  const keep = /<ul class="B_list B_keep"[^>]*>(.*?)<\/ul>/s.exec(c), rest = /<div class="B_rest" id="B_rest" hidden>(.*)<\/div>/s.exec(c);
  assert.ok(keep, 'a keep list'); assert.match(keep[1], /At risk: Fix the gate latch/); assert.doesNotMatch(keep[1], /message to answer/);
  assert.match(rest[1], /1 message to answer/); assert.doesNotMatch(rest[1], /At risk/);
  assert.match(c, /<span class="s">1 blocks an arrival<\/span>/); assert.match(c, /aria-expanded="false"/);
});

test('fold: the choice is remembered on this device (cs-fold-needs) and read back on the next load; only flags are stored', async () => {
  const m = mem(), app = await run({ inbox: 2 }, m.ls);
  await app.click({ 'data-act': 'needs-fold' });
  assert.equal(m.store['cs-fold-needs'], '1'); assert.match(card(app), /aria-expanded="true"/); assert.doesNotMatch(card(app), /id="B_rest" hidden/);
  const again = await run({ inbox: 2 }, mem({ 'cs-fold-needs': '1' }).ls); assert.match(card(again), /aria-expanded="true"/, 'a new load starts open');
  await app.click({ 'data-act': 'needs-fold' }); assert.equal(m.store['cs-fold-needs'], '0'); assert.match(card(app), /aria-expanded="false"/);
  assert.ok(Object.entries(m.store).filter(([k]) => /^cs-fold|^cs-tc/.test(k)).every(([, v]) => v === '0' || v === '1'));
});

test('fold: with nothing to do the card is not a fold; it shows the calm tile and words', async () => {
  // 3.8.0 (admin revamp): the board sits inside Needs you, which is hidden when nothing waits; the calm words show there when only Heads-up notices are listed
  const app = await run({}); assert.equal(card(app), ''); assert.match(home(app), /<details class="card glass A_card F_span NY_card" id="NY_card" hidden>/);
  const src = read('app.js'); assert.match(src, /All calm at Cascade\./); assert.match(src, /Nothing needs you right now · checked /); assert.match(src, /var board = CS\.A_board\(E_att\(\)\)\.n \|\| AD_heads\(\) \? B_build\(\)\.html : ''/);
});

test('finding rows open System, not Tasks (single and grouped)', async () => {
  for (const house of [[FIND], [FIND, FIND2]]) {
    const c = card(await run({ house })); assert.match(c, /<a class="rowi" href="#system"/); assert.doesNotMatch(c, /href="#tasks"/);
  }
});

test('Now card: details open by default; the button says Hide details; the choice is kept in cs-tc-now; the Next card rules are unchanged', async () => {
  const cal = [stayRow('Mira Tolen', '2026-10-13', '2026-10-17')], m = mem(), app = await run({ guest: CURG, calendar: cal, role: 'cleaner' }, m.ls), now = nowCard(app);
  assert.match(now, /data-act="tc-more" data-tc="now" aria-expanded="true"[^>]*data-lbl="Stay details">[^]*Hide details<\/button>/);
  assert.match(now, /<div class="TC_more" id="TC_more_now">/, 'open: no hidden attribute');
  const attrs = { 'data-act': 'tc-more', 'data-tc': 'now', 'data-lbl': 'Stay details' }, label = { nodeType: 3, nodeValue: 'Hide details' };
  const btn = { hasAttribute: (n) => n in attrs, getAttribute: (n) => (n in attrs ? attrs[n] : null), setAttribute: (n, v) => { attrs[n] = v; }, lastChild: label };
  for (const fn of app.listeners.click || []) fn({ target: { closest: () => btn } });
  assert.equal(attrs['aria-expanded'], 'false'); assert.equal(label.nodeValue, 'Stay details', 'the label follows the state');
  assert.equal(m.store['cs-tc-now'], '0', 'shut by the person: kept');
  const n2 = nowCard(await run({ guest: CURG, calendar: cal, role: 'cleaner' }, mem({ 'cs-tc-now': '0' }).ls));
  assert.match(n2, /aria-expanded="false"[^>]*>[^]*Stay details<\/button>/); assert.match(n2, /id="TC_more_now" hidden/);
  const src = read('app.js'); assert.match(src, /TC_isOpen\('now', true\)/); assert.match(src, /function TC_lsGet\(key\) \{ var ls = key === 'now'/, 'only the Now choice is kept; rule-driven rows are not');
});

test('photo: Now 120 px (3.4.86) on the right and Next 72 px on the left (v7); A_face asks for the matching sizes; the 64/48 override is gone', async () => {
  const src = read('app.js'), css = read('styles.css');
  assert.match(src, /TC_top TC_right">' \+ A_face\(g, 120\)/); assert.match(src, /TC_top TC_left">' \+ V7_face\(n\)/); assert.match(src, /function V7_face\(n, sz\) \{\n    var f = A_face\(n, sz || 72\)/); // 3.8.3: the admin Today passes 64
  assert.match(css, /\.TC_top \.T_face\[data-facepx="120"\] \{ width: 120px; height: 120px; border-radius: 16px; \}/);
  assert.match(css, /\.TC_top \.T_face\[data-facepx="72"\] \{ width: 72px; height: 72px; border-radius: 14px; \}/);
  assert.doesNotMatch(css, /data-facepx="48"/); assert.match(css, /\.TC_top \.T_face\[data-facepx="64"\] \{ width: 64px; height: 64px; border-radius: 50%; \}/, "3.8.3: the admin Now and Next face is a 64 px circle"); assert.match(css, /\.TC_top\.TC_right \{ flex-direction: row-reverse; align-items: flex-start; \}/);
  const nx = { uid: 's1', guest_name: 'Orrin Vale', checkin_date: '2026-10-16', checkout_date: '2026-10-19', checkout_time: '12:00', checkin_time: '14:00', nights: 3, tier: 'first', id_photo_path: 'g/2.jpg', id_face_box: null };
  const h = home(await run({ guest: { ...CURG, id_photo_path: 'g/1.jpg', id_face_box: null }, next: nx, role: 'cleaner' }));
  assert.deepEqual([...h.matchAll(/data-facepx="(\d+)"/g)].map((x) => x[1]), ['120', '72']);
});

test('This phone: one card replaces the alerts card and the phone-needs-a-tap card; steps open on a tap; every old action is kept', () => {
  const src = read('app.js'), css = read('styles.css');
  assert.doesNotMatch(src, /function H_alertsCard|function PC_todayCard|H_alertsCard\(\)|PC_todayCard\(\)/); assert.equal((src.match(/errBanner\(\) \+ PH_card\(\) \+ wx \+ A_utilBar\(\)/g) || []).length, 1, 'the admin Home draws it (3.8.0: AD_adminBody, no turnover tag)'); assert.match(src, /errBanner\(\) \+ PH_card\(\) \+ A_utilBar\(\)/, '3.7.0: the staff Home (S7_staffBody) draws it too');
  for (const re of [/data-act="alerts-on"/, /data-act="alerts-recheck"/, /data-act="pc-open"/, /Show me how/, /Tap to see how to turn them on/, /One tap · Check this phone/, /data-act="ph-toggle" aria-expanded=/]) assert.match(src, re);
  assert.match(css, /\.PH_row \.PH_panel\[hidden\] \{ display: none; \}/);
});

test('copy: Settled in, Each one opens its fix; the greeting adds one guest line (first name, nights to go)', async () => {
  assert.equal(CS.todayCardState({ current_guest: CURG }, '2026-10-15').pill.text, 'Settled in');
  const h = home(await run({ guest: CURG, house: [FIND] }));
  const hc = home(await run({ guest: CURG, house: [FIND], role: 'cleaner' })); assert.match(hc, /Settled in/, 'the staff Now card'); assert.doesNotMatch(hc, /In the house/); assert.doesNotMatch(h, /In the house/); /* 3.8.3: the owner Today chip says "Now · in the house" */ assert.match(h, /Each one opens its fix/); assert.doesNotMatch(h, /Found by the nightly check/);
  assert.equal(CS.A_guestLine(CURG, '2026-10-15'), 'Mira is settled in · 2 nights to go');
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
  const cache = /CACHE_NAME = '(cs-shell-v\d+)'/.exec(sw)[1]; assert.equal(cache, 'cs-shell-v135'); assert.ok(app.includes("var PC_SHELL = '" + cache + "';"));
  assert.equal(pkg.version, '3.8.3'); assert.match(app, /version: '3.8.3'/);
});

test('finding rows: a non-manager keeps Tasks (System says Not available to that role)', async () => {
  for (const house of [[FIND], [FIND, FIND2]]) {
    const app = await boot({ role: 'cleaner', hash: '#home', ls: mem().ls, handlers: sources('cleaner', { house }) }), c = card(app);
    assert.doesNotMatch(c, /href="#system"/);
  }
});

test('fold: 6 tier 1 rows - the See all row stays in view while folded and the sub-line counts all six', async () => {
  const tasks = [1, 2, 3, 4, 5, 6].map((n) => T({ id: 'u' + n, title: 'Urgent job ' + n, blocks_arrival: true }));
  const c = card(await run({ tasks, inbox: 1 }));
  const keep = /<ul class="B_list B_keep"[^>]*>(.*?)<\/ul>/s.exec(c);
  assert.ok(keep, 'a keep list'); assert.match(keep[1], /See all /); assert.doesNotMatch(keep[1], /message to answer/);
  assert.match(c, /<span class="s">6 block arrivals<\/span>/);
});
