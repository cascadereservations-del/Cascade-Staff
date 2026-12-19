// 3.4.80 (D-463): system checks keyed per finding, Airbnb gaps from a Manila date, Inbox needs_reply, Analytics (#analytics), Calendar Blocked row.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const CS = require('../lib.js');
const tick = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// ---- A: one entry per finding key ----
test('A: findings with the same title and date keep their own key; E_warnKey includes the finding key', () => {
  const w = (key) => ({ kind: 'verifier', title: 'Meter check', date: '2026-12-01', key });
  assert.notEqual(CS.E_warnKey(w('meter_spike:a')), CS.E_warnKey(w('meter_spike:b')));
  assert.equal(CS.E_warnKey(w('meter_spike:a')), CS.E_warnKey(w('meter_spike:a')));
  assert.notEqual(CS.E_warnKey({ kind: 'verifier', title: 't', detail: { key: 'k1' } }), CS.E_warnKey({ kind: 'verifier', title: 't', detail: { key: 'k2' } }));
});
test('A: the reason words come from the detail, never from a guest field, and an unknown check keeps the server title', () => {
  const r = CS.V_reason({ key: 'meter_chain_broken:x', check_id: 'meter_chain_broken', title: 'Server title', detail: { meter: 'electric', before: 100, prev: 90, checkout: '2026-12-01' } });
  assert.match(r.title, /Electric meter went backwards by 10/); assert.ok(r.meter);
  const u = CS.V_reason({ key: 'zzz:1', title: 'Something new' }); assert.equal(u.title, 'Something new'); assert.ok(!u.meter);
});
test('A: with the findings RPC answering, the board counts each finding once and the legacy verifier warnings drop out', () => {
  const f = (k) => ({ key: k, title: 'Meter check', detail: { kind: 'meter_spike' } });
  const sec = CS.E_attention({ role: 'owner', vf: [f('a'), f('b'), f('c')], warnings: [{ kind: 'verifier', title: 'Meter check' }], house: [{ kind: 'finding', id: 'x', title: 'Meter check' }] });
  assert.equal(sec.n, 3, 'the pill counts the three findings once'); assert.deepEqual(sec.sections[0].rows.map((x) => x.go.key), ['a', 'b', 'c']);
});

// ---- B: Airbnb gaps ----
const stay = (a, b, extra) => Object.assign({ source: 'direct', status: 'confirmed', guest_name: 'Ann Lee', checkin_date: a, checkout_date: b }, extra || {});
test('B: nights before Manila today never count; a stay under way counts only its remaining nights', () => {
  const g = CS.A_airbnbGaps([stay('2026-12-01', '2026-12-05')], '2026-12-03');
  assert.equal(g.length, 1); assert.deepEqual(g[0].nights, ['2026-12-03', '2026-12-04']); assert.equal(g[0].who, 'Ann');
  assert.equal(CS.A_airbnbGaps([stay('2026-12-01', '2026-12-03')], '2026-12-03').length, 0, 'checkout today: no nights left');
});
test('B: midnight edges, an Airbnb block covers a night only inside [checkin, checkout)', () => {
  const blk = { source: 'airbnb', status: 'blocked', checkin_date: '2026-12-05', checkout_date: '2026-12-07' };
  assert.deepEqual(CS.A_airbnbGaps([stay('2026-12-05', '2026-12-08'), blk], '2026-12-04')[0].nights, ['2026-12-07']);
  assert.equal(CS.A_airbnbGaps([stay('2026-12-05', '2026-12-07'), blk], '2026-12-04').length, 0);
  assert.equal(CS.A_airbnbGaps([stay('2026-12-05', '2026-12-07'), Object.assign({}, blk, { status: 'cancelled' })], '2026-12-04').length, 1, 'a cancelled block covers nothing');
  assert.equal(CS.A_airbnbGaps([stay('2026-12-05', '2026-12-07')], 'bad').length, 0);
});
const FACTS = (o) => Object.assign({ ok: true, airbnb_synced_at: '2026-12-03T05:00:00Z', booking_created: {}, guide: { first_event_at: '2026-11-25T01:00:00Z', sign_ins_30d: 12, sign_ins_outside_stay_30d: 3 } }, o || {});
// The real staff_home_v1 calendar row shape: no created_at (the booking time comes only from staff_app_facts_v1).
const calRow = (uid, a, b, extra) => Object.assign({ uid, guest_name: 'Ann Lee', checkin_date: a, checkout_date: b, nights: 1, status: 'confirmed', source: 'direct', checkin_time: '14:00', checkout_time: '11:00', block_reason: null, block_label: null }, extra || {});
test('B: soonest first; without the facts the Today line still lists the stay, the Needs action row does not (A1.4)', () => {
  const list = [calRow('b', '2026-12-10', '2026-12-11'), calRow('a', '2026-12-06', '2026-12-07')];
  assert.deepEqual(CS.A_airbnbGaps(list, '2026-12-03').map((x) => x.first), ['2026-12-06', '2026-12-10']);
  assert.equal(CS.A_airbnbGaps(list, '2026-12-03', { strict: true }).length, 0, 'no facts: no Needs action row');
});
test('B: the gate is created < synced AND at least 3 hours old; a missing uid counts unless check-in is today (A1.3)', () => {
  const made = '2026-12-03T01:00:00Z', row = calRow('u1', '2026-12-06', '2026-12-07'), now = Date.parse(made) + 4 * 3600000, ok = { strict: true, now };
  const f = (o) => FACTS(Object.assign({ booking_created: { u1: made } }, o));
  assert.equal(CS.A_airbnbGaps([row], '2026-12-03', Object.assign({ facts: f({ airbnb_synced_at: '2026-12-03T00:30:00Z' }) }, ok)).length, 0, 'synced before the booking: not yet');
  assert.equal(CS.A_airbnbGaps([row], '2026-12-03', Object.assign({ facts: f({ airbnb_synced_at: null }) }, ok)).length, 0, 'never synced: not yet');
  assert.equal(CS.A_airbnbGaps([row], '2026-12-03', Object.assign({ facts: f() }, ok)).length, 1, 'synced after and 4 h old: shown');
  assert.equal(CS.A_airbnbGaps([row], '2026-12-03', { strict: true, facts: f(), now: Date.parse(made) + 2 * 3600000 }).length, 0, 'under 3 h old: wait');
  assert.equal(CS.A_airbnbGaps([row], '2026-12-03', { strict: true, facts: f(), now: Date.parse(made) + 3 * 3600000 }).length, 1, 'exactly 3 h: shown');
  assert.equal(CS.A_airbnbGaps([row], '2026-12-03', { strict: true, facts: FACTS(), now }).length, 1, 'uid not in the map, check-in later: shown');
  assert.equal(CS.A_airbnbGaps([calRow('u2', '2026-12-03', '2026-12-05')], '2026-12-03', { strict: true, facts: FACTS(), now }).length, 0, 'uid not in the map, check-in today: not a Needs action row');
  assert.equal(CS.A_airbnbGaps([calRow('u2', '2026-12-03', '2026-12-05')], '2026-12-03', { facts: FACTS(), now }).length, 1, 'but the Today line still shows it');
});
test('B: a stay with separate gaps lists each night range; consecutive nights fold into one', () => {
  const blk = (a, b) => calRow('k' + a, a, b, { source: 'airbnb', status: 'blocked', guest_name: null });
  const g = CS.A_airbnbGaps([calRow('s', '2026-12-05', '2026-12-12'), blk('2026-12-07', '2026-12-08'), blk('2026-12-09', '2026-12-10')], '2026-12-03')[0];
  assert.deepEqual(g.ranges.map((r) => [r.from, r.to, r.n]), [['2026-12-05', '2026-12-07', 2], ['2026-12-08', '2026-12-09', 1], ['2026-12-10', '2026-12-12', 2]]);
  assert.equal(g.nights.length, 5);
});
test('B: R_record.airbnbBlockMissing takes a from-date', () => {
  const R = require('../record/R_record.js'); const b = { checkin_date: '2026-12-01', checkout_date: '2026-12-04' };
  assert.deepEqual(R.lib.airbnbBlockMissing(b, [], '2026-12-03'), ['2026-12-03']);
  assert.deepEqual(R.lib.airbnbBlockMissing(b, [], '2026-12-04'), []);
  assert.equal(R.lib.airbnbBlockMissing(b, [], '2026-12-01').length, 3);
});

// ---- C: Inbox needs_reply ----
test('C: the Inbox uses the server needs_reply when it is a boolean, else open handoffs', () => {
  const X = require('../inbox/X_inbox.js');
  assert.equal(X.lib.rowNeeds({ needs_reply: false, open_handoffs: 3 }), false); assert.equal(X.lib.rowNeeds({ needs_reply: true, open_handoffs: 0 }), true);
  assert.equal(X.lib.rowNeeds({ open_handoffs: 2 }), true); assert.equal(X.lib.rowNeeds({ open_handoffs: 0 }), false);
});
test('C: No reply needed calls concierge_no_reply_v1 with p_psid and p_seen_at for owner and admin only, and never sends text to the guest', () => {
  const s = read('inbox/X_inbox.js'); assert.match(s, /callRpc\('concierge_no_reply_v1', \{ p_psid: psid, p_seen_at: seen \}\)/);
  assert.ok(!/concierge_no_reply_v1[^;]*p_body/.test(s)); assert.match(s, /canUse\(S\.opts\.role\) && !S\.noReplyAbsent/);
  assert.match(s, /outcome === 'newer_message'/); assert.match(s, /x\.status = 'dismissed'/);
});
test('C: seenAt is the newest guest turn as an ISO time; riskyOpen is any open non-routine hand-off (A1.5)', () => {
  const X = require('../inbox/X_inbox.js').lib;
  const d = { history: [{ role: 'guest', ts: '2026-12-03T01:00:00Z' }, { role: 'assistant', ts: '2026-12-03T01:01:00Z' }, { role: 'guest', ts: '2026-12-03T02:00:00+00:00' }, { role: 'assistant', ts: '2026-12-03T02:01:00Z' }] };
  assert.equal(X.seenAt(d), '2026-12-03T02:00:00.000Z'); assert.equal(X.seenAt({ history: [] }), null); assert.equal(X.seenAt({ history: [{ role: 'guest', ts: 'junk' }] }), null);
  assert.equal(X.riskyOpen({ handoffs: [{ status: 'open', risk: 'urgent' }] }), true); assert.equal(X.riskyOpen({ handoffs: [{ status: 'open', risk: 'safety' }] }), true);
  assert.equal(X.riskyOpen({ handoffs: [{ status: 'open', risk: 'routine' }, { status: 'dismissed', risk: 'urgent' }] }), false); assert.equal(X.riskyOpen({ handoffs: [{ status: 'open' }] }), false);
});

// ---- D: Analytics ----
class FakeEl { constructor() { this.html = ''; this.l = {}; } set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; } addEventListener(t, f) { (this.l[t] ||= []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); } querySelector() { return null; } }
const NOW = Date.parse('2026-12-03T04:00:00Z');
const boot = (rpc, role = 'owner', sub = '') => {
  const win = {}, ctx = { window: win, console, Date, Promise, JSON, Math, Number, String, Array, Object, RegExp, isFinite }; vm.createContext(ctx); vm.runInContext(read('analytics/AN_analytics.js'), ctx);
  const calls = [], args = [], client = { rpc: (n, a) => { calls.push(n); args.push([n, a]); return Promise.resolve(rpc(n, a)); } }, el = new FakeEl(), nav = [];
  win.AN_Analytics._setClock(() => NOW); win.AN_Analytics.reset(); win.AN_Analytics.mount(el, { client, role, sub, navigate: (h) => nav.push(h) });
  const click = async (act, v) => { const t = { getAttribute: (k) => ({ 'data-an': act, 'data-v': v === undefined ? null : v })[k] ?? null }; t.closest = () => t; (el.l.click || []).forEach((f) => f({ target: t })); await tick(); };
  const fold = async (open = true) => { const d = { open, getAttribute: (k) => (k === 'data-an-fold' ? '1' : null) }; (el.l.toggle || []).forEach((f) => f({ target: d })); await tick(); };
  return { A: win.AN_Analytics, el, calls, args, nav, click, fold, text: () => el.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
};
const USAGE = { first_event_at: '2026-11-25T01:00:00Z', devices: 14, verified_stays: 5, opens: 41, by_day: [{ day: '2026-11-25', devices: 2, events: 4 }], sections: [{ section: 'wifi', views: 33, avg_seconds: 18 }], top_taps: [{ target: 'wifi_copy', section: 'wifi', taps: 24 }], funnel: { verify_start: 9, verify_ok: 5, checklist_done: 3 }, searches_without_result: [] };
const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
const FACTS_OK = { ok: true, airbnb_synced_at: null, booking_created: {}, guide: { first_event_at: '2026-11-25T01:00:00Z', sign_ins_30d: 12, sign_ins_outside_stay_30d: 3 } };
const guideRpc = (extra) => (n) => (extra && extra[n] ? extra[n]() : n === 'staff_guide_usage_v1' ? { data: USAGE, error: null } : n === 'staff_app_facts_v1' ? { data: FACTS_OK, error: null } : missing);
test('D: Guest guide takes sign-ins and the first date from staff_app_facts_v1, with likely tests apart and visits apart', async () => {
  const t = boot(guideRpc()); await tick();
  assert.match(t.text(), /Guest sign-ins Counting began 25 Nov/); assert.match(t.text(), /Guest sign-ins Guide sessions started 12/); assert.match(t.text(), /Outside a stay \(likely tests\)[^0-9]*3/);
  assert.match(t.text(), /Stays that used the guide Stays with any guide use 5/); assert.match(t.text(), /Guide visits/); assert.match(t.text(), /Phones that opened it 14/);
  assert.deepEqual(t.calls.sort(), ['staff_app_facts_v1', 'staff_guide_usage_v1'], 'no guest list until the fold opens'); assert.ok(!t.calls.includes('staff_guide_guests_v1'));
  assert.deepEqual(t.args.find((a) => a[0] === 'staff_app_facts_v1')[1], undefined, 'the facts take no arguments');
  assert.ok(t.el.html.indexOf('Guest sign-ins') < t.el.html.indexOf('Guide visits'));
});
test('D: the facts missing or failing leaves the sign-in rows out and the rest standing; counting began only inside 28 days', async () => {
  const t = boot((n) => (n === 'staff_guide_usage_v1' ? { data: USAGE, error: null } : missing)); await tick();
  assert.match(t.text(), /Phones that opened it 14/); assert.ok(!/Outside a stay|Guide sessions started/.test(t.text())); assert.ok(!/Counting began/.test(t.text()), 'no first date, no claim');
  const W = t.A.windowWords; assert.equal(W('2026-11-25T01:00:00Z'), 'Counting began 25 Nov'); assert.equal(W('2026-11-05T01:00:00Z'), 'Last 30 days', 'older than 28 days: just the window'); assert.equal(W(''), 'Not measured yet'); assert.equal(W('junk'), 'Not measured yet');
});
test('D: the guide card keeps the old per-day graph and the devices figure; a quiet window draws no graph', async () => {
  const by = Array.from({ length: 10 }, (_, i) => ({ day: new Date(Date.parse('2026-11-24T00:00:00Z') + i * 86400000).toISOString().slice(0, 10), devices: 1, events: i + 1 }));
  const t = boot(guideRpc({ staff_guide_usage_v1: () => ({ data: Object.assign({}, USAGE, { by_day: by }), error: null }) })); await tick();
  assert.match(t.el.html, /<svg class="AN_spark"/); assert.match(t.text(), /Guide actions per day, last 30 days\. 55 in all\./); assert.match(t.text(), /Phones that opened it 14/);
  const d = t.A.model({ since: '2026-11-03', devices: 1, opens: 1, by_day: [{ day: '2026-12-03', events: 7 }, { day: '2026-12-02', events: 2 }, { day: '2026-11-04', events: 3 }] });
  assert.equal(d.perDay.length, 30); assert.equal(d.perDay[29], 7, 'Manila today is the last point'); assert.equal(d.perDay[28], 2); assert.equal(d.perDay[0], 3); assert.equal(d.perDay.reduce((a, v) => a + v, 0), 12, 'nothing dropped');
  const q = boot(guideRpc({ staff_guide_usage_v1: () => ({ data: Object.assign({}, USAGE, { by_day: [] }), error: null }) })); await tick(); assert.ok(!/AN_spark/.test(q.el.html));
});
test('D: nothing ever recorded reads "not measured yet", never a bare 0', async () => {
  const t = boot(() => ({ data: { devices: 0, opens: 0, verified_stays: 0 }, error: null })); await tick();
  assert.match(t.text(), /Not measured yet/); assert.match(t.text(), /Phones that opened it \u2013/);
});
test('D: Booking site uses the real step names in funnel order, drops page_view, labels page views likely people, and a missing RPC says not available yet', async () => {
  const names = ['reservation_success', 'page_view', 'hero_check_dates', 'receipt_selected', 'date_range_selected', 'guest_details_started', 'payment_method_viewed', 'reservation_submit', 'guest_details_valid'];
  const site = { ok: true, days: 30, first_event_at: '2026-11-24T02:00:00Z', likely_automatic: 6200, page_views: 923, sessions: 214, steps: names.map((event, i) => ({ event, sessions: 100 - i, events: 120 })), errors: [], contact: { airbnb_outbound: 4, contact_outbound: 0 } };
  const t = boot((n) => (n === 'staff_site_funnel_v1' ? { data: site, error: null } : { data: USAGE, error: null })); await tick(); await t.click('tab', 'site');
  const ord = ['Checked dates on the home page', 'Chose dates', 'Started the guest details', 'Finished the guest details', 'Saw payment choices', 'Added a receipt', 'Sent a reservation', 'Reservation completed'].map((x) => t.text().indexOf(x));
  assert.ok(ord.every((x, i) => x >= 0 && (i === 0 || x > ord[i - 1])), 'all eight steps, in funnel order: ' + ord);
  assert.ok(!/page_view|Page view \d|choose_dates|reservation_sent/.test(t.text().replace('Page views', '')), 'page_view is not a step'); assert.deepEqual(Array.from(t.A.STEP_ORDER), names.filter((x) => x !== 'page_view').sort((a, b) => ['hero_check_dates', 'date_range_selected', 'guest_details_started', 'guest_details_valid', 'payment_method_viewed', 'receipt_selected', 'reservation_submit', 'reservation_success'].indexOf(a) - ['hero_check_dates', 'date_range_selected', 'guest_details_started', 'guest_details_valid', 'payment_method_viewed', 'receipt_selected', 'reservation_submit', 'reservation_success'].indexOf(b)));
  assert.match(t.text(), /Booking steps Counting began 24 Nov \u00b7 may include our own tests/); assert.match(t.text(), /Page views \(likely people\) From at most 214 visits 923/); assert.match(t.text(), /Likely automatic Counted apart[^0-9]*6,200/);
  assert.ok(t.el.html.indexOf('Booking steps') < t.el.html.indexOf('Likely automatic'));
  const m = boot(() => missing); await tick(); await m.click('tab', 'site'); assert.match(m.text(), /Not available yet/); assert.ok(!/error|toast/i.test(m.text().replace(/Booking site/g, '')));
});
// ---- D (ported from the deleted s135 guide-usage tests): the guests fold, caps, errors, escaping, denial, reset ----
const GUEST = (i, o = {}) => Object.assign({ thread_id: 'th' + i, guest_label: 'Guest ' + i, checkin_date: '2026-11-10', checkout_date: '2026-11-12', first_seen: '2026-11-09T03:00:00Z', opens: i, checklist_done: false, messaged: false }, o);
const GUESTS = (n, extra = {}) => Object.assign({ total: n, guests: Array.from({ length: n }, (_, i) => GUEST(i + 1)) }, extra);
const gcalls = (t) => t.args.filter((a) => a[0] === 'staff_guide_guests_v1');
const withG = (g) => guideRpc({ staff_guide_guests_v1: g });
test('D ported: guests are read lazily with exactly {p_days: 30} when the fold opens, cached after, and never before', async () => {
  const t = boot(withG(() => ({ data: GUESTS(3), error: null }))); await tick(); assert.equal(gcalls(t).length, 0);
  await t.fold(); assert.equal(JSON.stringify(gcalls(t).map((a) => a[1])), '[{"p_days":30}]'); assert.match(t.text(), /Guests who used the guide \(3\)/);
  await t.fold(false); await t.fold(); assert.equal(gcalls(t).length, 1, 'cached');
});
test('D ported: rows are hand-computed, capped at ten with Show all (N = server total), and a messaged guest alone is a button that opens the thread', async () => {
  const U = '0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
  const g = { total: 14, guests: [GUEST(1, { guest_label: 'Honey R.', checkin_date: '2026-11-24', checkout_date: '2026-11-27', first_seen: '2026-11-23T03:00:00Z', opens: 14, checklist_done: true, messaged: true, thread_id: U })].concat(Array.from({ length: 13 }, (_, i) => GUEST(i + 2))) };
  const t = boot(withG(() => ({ data: g, error: null }))); await tick(); await t.fold();
  assert.match(t.text(), /Honey R\. · 24–27 Nov First opened 23 Nov · 14 opens \u00b7 \u2713 Checklist \u00b7 \u2709 Messaged/); assert.match(t.text(), /Show all \(14\)/);
  assert.equal((t.el.html.match(/data-an="guest"/g) || []).length, 1, 'only the messaged guest is a button'); assert.ok(!t.el.html.includes(U), 'the thread id is never drawn');
  await t.click('guest', '0'); assert.deepEqual(t.nav, ['#inbox/guide:' + U]);
  await t.click('all'); assert.ok(!/Show all/.test(t.text()), 'all shown, the row goes');
  const ten = boot(withG(() => ({ data: GUESTS(10), error: null }))); await tick(); await ten.fold(); assert.ok(!/Show all/.test(ten.text()), 'exactly ten: none');
});
test('D ported: an empty list and single_property say one plain line; a failed read shows Try again, which reads once more', async () => {
  for (const data of [{ total: 0, guests: [] }, { total: 3, guests: [GUEST(1)], single_property: true }]) { const t = boot(withG(() => ({ data, error: null }))); await tick(); await t.fold(); assert.match(t.text(), /Guests who used the guide \(0\) No guest has signed in to the guide in the last 30 days\./); }
  let n = 0; const t = boot(withG(() => (++n === 1 ? { data: null, error: { message: 'Failed to fetch' } } : { data: GUESTS(2), error: null }))); await tick(); await t.fold();
  assert.match(t.text(), /The guest list could not be loaded/); assert.match(t.el.html, /data-an="retry-ggg"/); assert.match(t.text(), /Phones that opened it/, 'the rest still draws');
  await t.click('retry-ggg'); assert.equal(gcalls(t).length, 2); assert.match(t.text(), /Guests who used the guide \(2\)/);
});
test('D ported: a missing or refused guests function draws no block and is not asked again; escaping; the loading line shows at once', async () => {
  for (const g of [() => missing, () => ({ data: null, error: { code: '42501', message: 'not authorised' } })]) { const t = boot(withG(g)); await tick(); await t.fold(); assert.ok(!/Guests who used the guide \(/.test(t.text())); await t.fold(false); await t.fold(); assert.equal(gcalls(t).length, 1, 'one read'); }
  const EVIL = '<img src=x onerror=alert(1)>', e = boot(withG(() => ({ data: { total: 1, guests: [GUEST(1, { guest_label: EVIL + '"x' })] }, error: null }))); await tick(); await e.fold();
  assert.ok(!e.el.html.includes('<img'), 'no raw tag'); assert.ok(e.el.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  let release; const gate = new Promise((r) => { release = r; }); const l = boot(withG(() => gate)); await tick(); await l.fold(); assert.match(l.text(), /Loading/, 'pending reply'); release({ data: GUESTS(1), error: null }); await tick(); assert.match(l.text(), /Guests who used the guide \(1\)/);
});
test('D ported: reset drops the remembered absent answer and the cache (another person signs in)', async () => {
  const t = boot(withG(() => missing)); await tick(); await t.fold(); assert.equal(gcalls(t).length, 1);
  t.A.mount(t.el, { client: { rpc: (n, a) => { t.calls.push(n); t.args.push([n, a]); return Promise.resolve(withG(() => ({ data: GUESTS(2), error: null }))(n)); } }, role: 'owner', navigate() {} });
  await tick(); await t.fold(false); await t.fold(); assert.equal(gcalls(t).length, 1, 'absent is remembered for the session');
  t.A.reset(); t.A.mount(t.el, { client: { rpc: (n, a) => { t.args.push([n, a]); return Promise.resolve(withG(() => ({ data: GUESTS(2), error: null }))(n)); } }, role: 'owner', navigate() {} }); await tick(); await t.fold(); assert.equal(gcalls(t).length, 2, 'after reset it asks again');
});
test('D ported: model trims, caps and escapes; the CSS ships the graph and keeps braces balanced', () => {
  const t = boot(() => missing), M = t.A.model({ devices: 3, opens: 5, verified_stays: 2, sections: Array.from({ length: 9 }, (_, i) => ({ section: 's' + i, views: i, avg_seconds: 4 })), top_taps: [], funnel: {} });
  assert.equal(M.sections.length, 5, 'top five'); assert.equal(M.empty, false); assert.equal(t.A.model({ devices: 0, opens: 0, verified_stays: 0 }).empty, true);
  const c = read('analytics/AN_analytics.css'); assert.match(c, /\.AN_graph/); assert.match(c, /\.AN_spark/); assert.equal((c.match(/\{/g) || []).length, (c.match(/\}/g) || []).length);
});
test('D: #analytics refuses cleaner and staff roles with no read; the module and the route are owner/admin', async () => {
  for (const role of ['cleaner', 'staff', 'finance', 'laundry', 'inspector']) { const t = boot(() => ({ data: USAGE, error: null }), role); await tick(); assert.deepEqual(t.calls, [], role); assert.match(t.text(), /Not available for your role/); }
  assert.match(read('app.js'), /analytics: \{ src: 'analytics\/AN_analytics\.js', css: 'analytics\/AN_analytics\.css', global: 'AN_Analytics', title: 'Analytics', roles: \['owner', 'admin'\]/);
});
test('D: the guide card and the guests fold are gone from Manage and live in Analytics; every entry point points at #analytics', () => {
  const n = read('manage/N_manage.js') + read('manage/N_manage.css'); assert.ok(!/staff_guide_usage_v1|staff_guide_guests_v1|Guests who used the guide|N_gg|ggHtml/.test(n));
  const a = read('analytics/AN_analytics.js'); assert.match(a, /staff_guide_usage_v1/); assert.match(a, /staff_guide_guests_v1/); assert.match(a, /Guests who used the guide/);
  assert.match(read('app.js'), /M_mgr\(\) \? row\(\{ icon: 'users', title: 'Analytics', sub: 'Guest guide and booking site', href: '#analytics' \}\)/);
  assert.match(read('index.html'), /id="v-analytics"/); assert.match(read('sw.js'), /\.\/analytics\/AN_analytics\.js/);
});
test('D: Analytics tap targets are 44 px and no CSS rule clips text', () => {
  const c = read('analytics/AN_analytics.css'); assert.match(c, /\.AN_row \{[^}]*min-height: 44px/); assert.match(c, /\.AN_btn \{ min-height: 44px/); assert.ok(!/text-overflow: ellipsis/.test(c));
});

// ---- E: Calendar Blocked row, Needs action subtitle wrap ----
test('E: the Blocked row never repeats Blocked or the stay; a Needs action subtitle wraps instead of an ellipsis', () => {
  const app = read('app.js'); assert.match(app, /function TC_blkText\(l\)/); assert.match(app, /l\.note !== 'same nights as the stay'/);
  const css = read('styles.css'); const row = /\.B_row \.s \{[^}]*\}/.exec(css)[0]; assert.match(row, /white-space: normal/); assert.ok(!/ellipsis/.test(row));
});

// ---- F: version and duplicate definitions ----
test('F: 3.4.80 and cs-shell-v134 agree, and no function is defined twice in app.js or lib.js', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.8.2-1'); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v134'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v134'/);
  for (const f of ['app.js', 'lib.js', 'analytics/AN_analytics.js', 'inbox/X_inbox.js', 'system/Y_system.js']) {
    const names = [...read(f).matchAll(/^ {2}function ([A-Za-z_$][\w$]*)\(/gm)].map((m) => m[1]); const dup = names.filter((x, i) => names.indexOf(x) !== i);
    assert.deepEqual([...new Set(dup)], [], f + ' defines twice');
  }
});

test('R1-04 the folded Today line lists each run of open nights, not first-to-last across a gap', () => {
  const rows = [{ uid: 'u1', source: 'direct', status: 'confirmed', guest_name: 'Bo Chan', checkin_date: '2026-10-22', checkout_date: '2026-10-27' }, { uid: 'b', source: 'airbnb', status: 'blocked', guest_name: 'Blk', checkin_date: '2026-10-24', checkout_date: '2026-10-25' }];
  const g = CS.A_airbnbGaps(rows, '2026-10-15', {}); assert.equal(g.length, 1); assert.equal(g[0].ranges.length, 2, 'nights 22-23 and 25-26 are two runs');
  const t = CS.A_moreStaysText(g); assert.equal(t, 'Bo ' + CS.A_rangeLabel('2026-10-22', '2026-10-24') + ', ' + CS.A_rangeLabel('2026-10-25', '2026-10-27')); assert.ok(t.indexOf(CS.A_rangeLabel('2026-10-22', '2026-10-27')) < 0, 'never 22 to 27');
});
