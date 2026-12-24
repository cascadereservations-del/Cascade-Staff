// The price Advisor's sums (pricing/PR_advice.js) and their screen. MADE-UP stays only: every expected number is worked by hand beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read } from './_a_harness.mjs';
const require = createRequire(import.meta.url), A = require('../pricing/PR_advice.js'), L = require('../pricing/PR_lib.js');
const add = L.add, COSTS = { clean: 500, transport: 100, supplies: 150, supplies_unpriced: 0, power_night: 150, fee: 0.2 };
const st = (a, n, paid, o = {}) => ({ a, b: add(a, n), ch: 'airbnb', on: a, paid, cut: false, ...o });
// a history from Monday 2026-01-05: `weeks` weeks, on(week, weekday 0 = Monday) says whether the night is sold (one-night stays of 1,200)
function hist(weeks, on, o = {}) {
  const from = '2026-01-05', today = add(from, weeks * 7), stays = [];
  for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) if (on(w, d)) stays.push(st(add(from, w * 7 + d), 1, 1200));
  return { today, history_start: from, stays, held: [], maybe_closed: [], check: { nights: stays.length, paid: stays.length * 1200 }, months: [], costs: COSTS, settings: null, ...o };
}

test('what a stay costs: cleaning, transport and supplies once, power for each night; the owner\'s own supplies figure wins', () => {
  const c = A.cost({ costs: COSTS }, ''); assert.deepEqual([c.of(1), c.of(2)], [900, 1050]); // 500 + 100 + 150 + 150 a night
  assert.equal(A.ask(c, 1), 1130); // 900 / 0.8 = 1125, up to the next 10
  assert.equal(A.cost({ costs: COSTS }, '250').of(1), 1000); assert.equal(A.cost({ costs: COSTS }, '0').of(1), 750); assert.equal(A.cost({ costs: { ...COSTS, power_night: null } }, '').night, null, 'an unknown power figure is unknown, not 0');
});

test('nights are counted one by one: a closed night was never for sale, a night without a reason counts as unsold and is named', () => {
  const ev = { today: '2026-01-15', history_start: '2026-01-05', costs: COSTS, months: [], held: ['2026-01-08'], maybe_closed: ['2026-01-10'],
    stays: [st('2026-01-05', 2, 2400), st('2026-01-07', 1, null, { cut: true }), st('2026-01-14', 3, 3600)] }; // sold 5, 6, 7, 14; the stay under way counts its night so far
  const r = A.read(ev, ''); assert.deepEqual([r.all.sold, r.all.open, r.all.maybe], [4, 9, 1]); // ten nights, one held
  assert.equal(r.rate, 4 / 9); assert.equal(r.most, 4 / 8); assert.equal(r.paid, 6000); assert.equal(r.two.stays, 1); assert.equal(r.two.left, (2400 - 1050) / 2); assert.equal(r.one.stays, 0, 'a stay cut short says nothing about a price');
  assert.equal(A.read({ ...ev, stays: [] }, ''), null); assert.equal(A.read(null, ''), null);
});

test('a week or more without a guest may have been a closure; a week with a reason on record is one', () => {
  const on = (w) => w !== 3; const r = A.read(hist(8, on), ''); assert.deepEqual([r.all.open, r.all.sold, r.all.maybe], [56, 49, 7]); assert.equal(r.most, 1);
  const held = L.range('2026-01-26', '2026-02-01'), q = A.read(hist(8, on, { held }), ''); assert.deepEqual([q.all.open, q.all.sold, q.all.maybe], [49, 49, 0]);
});

test('a weekday stands out only with enough nights, clearly, in both halves, and whether or not the unexplained nights were closed', () => {
  const sat = (w, d) => d === 5 || (w + d) % 2 === 0, r = A.read(hist(40, sat), ''); assert.equal(r.week[6].out, 1); assert.equal(r.week[1].out, 0);
  assert.equal(A.read(hist(20, sat), '').week[6].out, 0, '20 Saturdays are too few');
  assert.equal(A.read(hist(40, (w, d) => (d === 5 ? w >= 8 : w < 20 ? true : (w + d) % 3 === 0)), '').week[6].out, 0, 'strong in one half only');
  const ev = hist(40, sat); ev.maybe_closed = L.range(ev.history_start, add(ev.today, -1)).filter((d) => !ev.stays.some((s) => s.a === d)); // every empty night may have been closed
  const m = A.read(ev, ''); assert.equal(m.week[6].out, 0); assert.equal(m.week[6].lean, 1);
});

test('the check: a payout that differs from Airbnb\'s report or a count that differs from the server\'s fails it; estimates only add a note', () => {
  const ev = hist(8, () => true), k = (e) => { const c = A.check(e, A.read(e, '')); return [c.failed, Object.fromEntries(c.rows.map((x) => [x.k, x.ok]))]; }, mo = (paid, app_paid) => ({ month: '2026-01-01', paid, app_paid });
  assert.deepEqual(k(ev), [0, { records: -1, sums: 1, costs: 1, closed: 1 }]); assert.deepEqual(k({ ...ev, months: [mo(100.1, 100.1)] })[1].records, 1);
  assert.deepEqual(k({ ...ev, months: [mo(100, 100), mo(100, 99.5)] }), [1, { records: 0, sums: 1, costs: 1, closed: 1 }]);
  assert.equal(k({ ...ev, check: { nights: 55, paid: 56 * 1200 } })[1].sums, 0); assert.equal(k({ ...ev, check: { nights: 56, paid: 1 } })[1].sums, 0); assert.equal(k({ ...ev, costs: { ...COSTS, supplies_unpriced: 3 } })[1].costs, -1);
});

test('one price, never under what a one-night stay costs', () => {
  const o = { months: [{ month: '2027-01', sellable: 30 }], occ: [0.5], keep: 0, cost: 3000, fee: 0, lim: { lo: 100, hi: 5000 } }; assert.equal(L.need(o).price, 200); // 3000 over 15 nights
  const r = L.need({ ...o, floor: 1125 }); assert.equal(r.price, 1130); assert.equal(r.held, 'cost');
});

test('how sure each piece of advice is: own bills are sure, a pattern has to be clear in both halves, the rest is not enough yet', () => {
  const of = (e) => Object.fromEntries(A.labels(A.read(e, '')).map((x) => [x.k + (x.n.day ?? ''), x.v])), all = hist(8, () => true); assert.deepEqual(of(all), { floor: 'sure', long: 'no', nights: 'no', holidays: 'no' });
  assert.equal(of({ ...all, costs: { ...COSTS, power_night: null } }).floor, 'no', 'no lowest price without the power');
  // one-night stays leave 300 (1,200 - 900); seven nights paid 7,000 leave (7,000 - 750 - 7 x 150) / 7 = 743
  const mix = (paid, n = 10) => { const stays = [], from = '2026-01-05'; for (let w = 0; w < n * 2; w++) { const a = add(from, w * 7); if (w % 2) stays.push(st(a, 7, paid(w))); else for (let d = 0; d < 7; d++) stays.push(st(add(a, d), 1, 1150 + d * 20)); } return { ...all, today: add(from, n * 14), stays }; };
  assert.equal(of(mix(() => 7000)).long, 'likely'); assert.equal(of(mix(() => 7000, 7)).long, 'no', '7 long stays are too few'); assert.equal(of(mix((w) => (w < 10 ? 11000 : 3000))).long, 'no', 'better in one half only');
  const sat = (w, d) => d === 5 || (w + d) % 2 === 0, ev = hist(40, sat); assert.equal(of(ev).day6, 'likely'); ev.maybe_closed = L.range(ev.history_start, add(ev.today, -1)).filter((d) => !ev.stays.some((s) => s.a === d)); assert.equal(of(ev).day6, 'no');
});

// ---- the review of 24 Dec 2026: figures that claimed more than they knew
test('one sum on every screen: each part is a whole peso before it is added', () => {
  const c = A.cost({ costs: { ...COSTS, supplies: 150.6, power_night: 149.5 } }, ''); assert.deepEqual([c.stay, c.night, c.of(1), c.of(7)], [751, 150, 901, 1801]);
});

test('"sure" needs every cost behind it: an item without a price, an old meter reading or no cleaning rate takes it away', () => {
  const ev = (o) => ({ ...hist(8, () => true), costs: { ...COSTS, ...o } }), of = (o, sup = '') => A.labels(A.read(ev(o), sup))[0].v, cost = (o, sup = '') => A.check(ev(o), A.read(ev(o), sup)).rows.find((x) => x.k === 'costs').ok;
  assert.equal(of({}), 'sure'); assert.equal(of({ supplies_unpriced: 1 }), 'likely'); assert.equal(of({ supplies_unpriced: 1 }, '180'), 'sure', 'his own figure settles it'); assert.equal(of({ supplies: null }), 'likely'); assert.equal(of({ transport: null }), 'likely'); assert.equal(cost({ transport: null }), -1); assert.equal(of({ transport: 0 }), 'sure'); assert.equal(of({ clean: 0 }), 'no'); assert.equal(of({ fee: null }), 'no');
  const old = add('2026-01-05', 56 - 36); assert.equal(of({ power_to: old }), 'likely'); assert.equal(of({ power_to: add(old, 1) }), 'sure');
  assert.deepEqual([cost({}), cost({ clean: 0 }), cost({ supplies: null }), cost({ power_to: old })], [1, -1, -1, -1]);
});

test('the check on the Airbnb reports: a payout that lands a day later in the next month agrees, a missing or old report gets a note, a real difference fails', () => {
  const ev = hist(8, () => true), rec = (l, today = ev.today) => { const e = { ...ev, today, months: l.map(([m, paid, app_paid]) => ({ month: m + '-01', paid, app_paid })) }; return A.check(e, A.read(ev, '')).rows[0]; };
  assert.equal(rec([['2026-01', 100, 100]]).ok, 1); assert.equal(rec([['2026-01', 1100, 100], ['2026-02', 0, 1000]]).ok, 1, '1,000 moved over the month end');
  assert.equal(rec([['2026-01', 1100, 100], ['2026-02', 0, 900]]).ok, 0); assert.equal(rec([['2026-01', 1100, 100]]).ok, 0, 'nothing after it to cancel it'); assert.equal(rec([['2026-01', 1100, 100], ['2026-03', 0, 1000]]).ok, 0, 'not the next month');
  let x = rec([['2025-11', 1, 1], ['2026-01', 1, 1]]); assert.deepEqual([x.ok, x.n.gap], [-1, '2025-12']); x = rec([['2025-12', 1, 1]], '2026-02-28'); assert.equal(x.ok, 1, 'January is still to come'); x = rec([['2025-12', 1, 1]], '2026-03-01'); assert.deepEqual([x.ok, x.n.gap], [-1, '2026-01']);
});

test('two stays on one night fail the check; months too far apart are not a forecast; seven weekdays by luck do not stand out', () => {
  const ev = hist(8, () => true); ev.stays.push(st('2026-01-06', 1, 1200)); ev.check = { nights: 56, paid: 57 * 1200 }; const x = A.check(ev, A.read(ev, '')).rows.find((y) => y.k === 'sums'); assert.deepEqual([x.ok, x.n.twice], [0, '2026-01-06']);
  const swing = hist(52, (w) => Math.floor(w / 5) % 2 === 0), r = A.read(swing, ''); assert.ok(r.off.usual > 3); assert.equal(A.labels(r).find((y) => y.k === 'nights').v, 'no');
  let seed = 7, luck = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 150; k++) if (A.read(hist(48, () => rnd() < 0.72), '').week.some((w) => w.out)) luck++; assert.ok(luck <= 9, luck + ' of 150 random histories showed a weekday pattern');
});

test('half a peso rounds up like on the server, whatever the discount', () => {
  assert.equal(L.tierRate(1375, 28.4), 985, '984.5');
  for (let b = 1000; b < 2600; b++) for (const p of [5, 7, 10, 15, 35]) assert.equal(L.tierRate(b, p), Math.floor((b * (100 - p) + 50) / 100), b + ' ' + p); // whole numbers only: no float in the expected value
});

// ---- the screen, with a server in memory
const DESK = () => ({ ok: true, settings: { discounts_on: true, tiers: { returning: { on: false, pct: 0 }, regular: { on: true, pct: 3 }, vip: { on: true, pct: 5 } }, tier_max: 5, auto_tiers: ['vip'], lo: 1300, hi: 2400, mode: 'suggest', weekend: { on: false, pct: 10, days: [6] }, holiday: { on: false, pct: 0 }, soon: { on: false, pct: 10, days: 2 }, beside: { on: false, pct: 5 }, holidays: L.HOL },
  costs: { from: '2026-09-01', to: '2026-11-30', stays: 9, nights: 20, stay: 700, night: 100, airbnb: 1500 }, auto_preview: {}, fees: { deposit: 800, early: 100, late: 200, can_edit: true }, offers: [], discounts: { waiting: [], to_send: [], done: [] } })
const settle = async (ms = 0) => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); if (ms) await new Promise((r) => setTimeout(r, ms)); };
function screen(ev, o = {}) {
  const calls = [], on = {}, parts = {}, store = o.store || {}, win = { PR_LIB: L, PR_ADVICE: A, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } };
  const client = { rpc: (n, a) => { calls.push([n, a && JSON.parse(JSON.stringify(a))]); return Promise.resolve(n === 'get_rate_card_v1' ? { data: { base: 1780, tiers: [], promotions: [], upcoming: [] } } : n === 'pricing_desk_v1' ? (o.desk ? { data: o.desk } : { error: { code: 'PGRST202', message: 'no function' } }) : n === 'price_advisor_evidence_v1' ? (ev ? { data: ev } : { error: { code: 'PGRST202', message: 'no function' } }) :
    n === 'price_advisor_inputs_v1' ? { data: { months: [{ month: '2026-12-01', days: 31, held_nights: 0, ly_month: '2025-12-01', ly_days_covered: 31, ly_airbnb_nights: 28, ly_direct_nights: 0, ly_held_nights: 0, ly_stays: 9 }], airbnb_fee: { rate: 0.1 }, expenses: { months_covered: 1, categories: [{ category: 'loan', total: 900, rows: 1 }, { category: 'internet', total: 1500, rows: 1 }], ...o.exp } } } : { data: {} }); },
    from: () => { const q = { then: (a, b) => Promise.resolve({ data: [] }).then(a, b) }; ['select', 'eq', 'in', 'order', 'limit'].forEach((k) => { q[k] = () => q; }); return q; } };
  vm.runInNewContext(read('pricing/PR_pricing.js'), { window: win, Promise, setTimeout, clearTimeout, Date, JSON, Math, Number, String, Array, Object, isFinite, document: { activeElement: null } });
  const el = { innerHTML: '', contains: () => false, addEventListener: (k, f) => { on[k] = f; }, removeEventListener() {}, querySelector: (q) => (parts[q] ||= {}) };
  win.PR_Pricing.mount(el, { role: o.role || 'owner', sub: 'advisor', client, propertyId: 'p', today: '2026-12-24', now: () => 0, toast() {}, pub: () => Promise.resolve([]) });
  return { el, parts, calls, store, S: () => win.PR_Pricing._state(), saves: () => calls.filter((c) => c[0] === 'price_advisor_settings_save_v1').map((c) => c[1].p_settings), text: () => el.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
    act: (a, v) => on.click({ target: { closest: () => ({ disabled: false, getAttribute: (k) => (k === 'data-pr' ? a : k === 'data-v' ? v : null) }) } }), type: (id, value) => on.input({ target: { id, value } }) };
}

test('the Advisor shows the records, the check and the cost of a stay; one cost figure counts everywhere, and what is typed reaches every phone in one save', async () => {
  const s = screen(hist(8, (w, d) => d !== 0, { months: [{ month: '2026-02-01', paid: 10, app_paid: 10 }] }), { desk: DESK() }); await settle(); const t = s.text();
  assert.match(t, /Nights sold 48 of 56 nights 86%/); assert.match(t, /Saturdays 8 of 8 nights 100%/); assert.match(t, /One-night stays Left a night after the costs of 48 stays ₱300/); // 1200 - 900
  assert.match(t, /Your records agree The payouts match your Airbnb report of February 2026/); assert.match(t, /The sums agree 48 nights sold/); assert.match(t, /1 night costs Power is about ₱150 of it ₱900/); assert.match(t, /The least to ask on Airbnb For one night, after its 20% fee ₱1,130/);
  assert.match(t, /Monthly costs From the last full month ₱1,500/, 'a loan starts switched off'); assert.match(t, /Nights you expect to sell A month, from your own average/); assert.doesNotMatch(t, /Price for this month/);
  assert.deepEqual([s.S().desk.costs.stay, s.S().desk.costs.night], [750, 150], 'the loss warnings use the same figure as the Advisor');
  s.type('PR_sup', '25'); s.type('PR_sup', '250'); assert.match(s.parts['#PR_cb'].innerHTML, /₱1,000/); assert.equal(s.S().desk.costs.stay, 850); assert.deepEqual(s.saves(), []); await settle(750); assert.equal(s.saves().length, 1); assert.deepEqual(s.saves()[0], { keep: '', over: '', sup: '250', useExp: 1 }, 'limits and rules have a home of their own');
});

test('no price idea: the Advisor says how sure it is, works out the Airbnb price, and one tap puts it in the box', async () => {
  const s = screen(hist(8, () => true), { desk: DESK() }); await settle(); const t = s.text();
  assert.match(t, /What I would change And how sure I am Nothing How sure I am of each thing so far\. Your lowest price ₱1,130 on Airbnb for one night\. Supplies come from the stock list Sure Longer stays Too few stays of 7 nights or more Not enough yet/);
  assert.match(t, /What Airbnb guests paid lately One night, Sunday to Friday ₱1,500 On Saturdays Your latest Saturday stays ₱1,500/); // 1,200 / 0.8
  s.act('tab', 'rates'); assert.match(s.text(), /Use ₱1,500 from your latest bookings/); s.act('usebnb', '1500'); assert.equal(s.S().draft.bnb, '1500'); assert.doesNotMatch(s.text(), /from your latest bookings/); assert.match(s.text(), /Airbnb price none → ₱1,500/);
  assert.deepEqual(s.calls.filter((c) => /save|publish/.test(c[0])), [], 'nothing is live until Publish');
});

test('a failed check says so and holds the advice; finance reads and never saves; a server without the records shows the old Advisor', async () => {
  const s = screen(hist(8, () => true, { check: { nights: 1, paid: 1 } })); await settle(); assert.match(s.text(), /Advisor check Runs on every visit 1 failed/); assert.match(s.text(), /No advice until the check below passes/); assert.match(s.text(), /What I would change On hold until the check below passes On hold/); assert.match(s.text(), /On hold until the Advisor check passes/);
  const f = screen(hist(8, () => true), { role: 'finance' }); await settle(); f.type('PR_sup', '99'); await settle(750); assert.deepEqual(f.saves(), []);
  const o = screen(null); await settle(); assert.doesNotMatch(o.text(), /Advisor check|What a stay costs you/); assert.match(o.text(), /A month, from last year/); assert.match(o.text(), /Kept on this phone/); o.type('PR_keep', '1000'); await settle(750); assert.deepEqual(o.saves(), []); assert.equal(JSON.parse(o.store.cs_pricing_v1).keep, '1000');
});

test('a bill on record in one of three months is named where the costs are counted', async () => {
  const s = screen(hist(8, () => true), { exp: { months_covered: 3, categories: [{ category: 'internet', total: 1500, rows: 1, months: 1 }, { category: 'utilities', total: 9000, rows: 3, months: 3 }] } }); await settle(); const t = s.text();
  assert.match(t, /Internet 1 entry, in 1 of 3 months: is a bill missing\?/i); assert.doesNotMatch(t, /3 entries, in/);
});

test('the shared figures win over this phone\'s; first starting values nobody changed give way to the new ones', async () => {
  const a = screen(hist(8, () => true, { settings: { keep: '20000', lo: '1', junk: 1 } }), { store: { cs_pricing_v1: '{"lo":"900","keep":"5"}' } }); await settle(); assert.equal(a.S().k.keep, '20000'); assert.equal(a.S().k.lo, '900', 'a limit is never read from here'); assert.equal(a.S().k.junk, undefined);
  const b = screen(null, { store: { cs_pricing_v1: '{"w":10,"won":1,"h":15,"hon":1,"l":10,"lon":1,"lo":"1000"}' } }); await settle(); assert.deepEqual([b.S().k.won, b.S().k.h, b.S().k.lon, b.S().k.lo], [0, 0, 0, '1000']);
  const c = screen(null, { store: { cs_pricing_v1: '{"w":10,"won":1,"h":20,"hon":1,"l":15,"lon":1}' } }); await settle(); assert.deepEqual([c.S().k.h, c.S().k.lon], [20, 1], 'a value he typed stays');
});
