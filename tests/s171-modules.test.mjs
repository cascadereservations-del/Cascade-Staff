// 3.11.0 less clutter, the module screens: Expenses, Key figures (Admin), System, Coming up, Weather, Analytics and Templates against their boards
// (ExpensesAfter, KpiAfter, SystemAfter, ComingAfter, WeatherAfter). Each check also says where a moved function lives now, per role. Invented data only.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const CS = createRequire(import.meta.url)('../lib.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const NOW = Date.parse('2026-11-23T03:00:00Z'); // 11:00 am on Mon 23 Nov in Manila
const open = [];
afterEach(() => { for (const f of open.splice(0)) { try { f(); } catch (e) { /* gone */ } } });

class El {
  constructor() { this.html = ''; this.l = {}; this.focused = []; }
  set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] ||= []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector(sel) { return { focus: () => { this.focused.push(sel); }, scrollTop: 0, disabled: false, scrollIntoView() {} }; }
  querySelectorAll() { return []; }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  async fire(type, attrs = {}, extra = {}) { const t = { ...extra, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, closest: (s) => (s.split(',').some((x) => x.replace(/[[\]]/g, '') in attrs) ? t : null) }; for (const f of this.l[type] || []) f({ type, target: t, preventDefault() {}, ...extra }); await settle(); }
}
function sandbox(files, win = {}) {
  const w = { ICON: (n) => `<i data-ic="${n}"></i>`, CS, CSPay: {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, ...win }; w.window = w;
  class FixedDate extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } }
  const ctx = vm.createContext({ window: w, navigator: { onLine: true }, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; }, clearTimeout, Date: FixedDate, Intl, Promise, JSON, Math, URL, Blob: class {}, CustomEvent: class {} });
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return w;
}
const client = (rpc) => { const calls = []; return { calls, rpc: (n, a) => { calls.push([n, JSON.parse(JSON.stringify(a || {}))]); const h = rpc[n]; return Promise.resolve(h ? { data: JSON.parse(JSON.stringify(typeof h === 'function' ? h(a) : h)), error: null } : { data: null, error: { code: 'PGRST202', message: 'missing' } }); } }; };
const noEmoji = (h, w) => assert.doesNotMatch(h.replace(/<[^>]+>/g, ''), /\p{Extended_Pictographic}/u, w + ': words or the icon set, no emoji');
const heads = (h) => [...h.matchAll(/<h([1-6])[ >]/g)].map((m) => +m[1]);
const noJump = (h, w) => { let p = 1; for (const x of heads(h)) { assert.ok(x <= p + 1, w + ': heading ' + x + ' after ' + p); p = x; } };

// ------------------------------------------------------------------------------------------------ 1. Expenses
const ROW = (o) => ({ id: 'r1', date: '2026-11-23', amount: '540.00', category: 'supplies', label: 'Supplies', title: 'Light bulbs', payee: 'Shop', notes: 'Bulbs', status: 'confirmed', chip: 'receipt', has_receipt: true, locked: false, amount_locked: false, created_at: '2026-11-23T02:00:00Z', receipt_ref: null, receipt_can: { add: true }, ...o });
const ROWS = [ROW(), ROW({ id: 'r2', date: '2026-11-22', amount: '1200.00', category: 'cleaning', title: 'Cleaning fee', chip: 'staff_pay', has_receipt: false, locked: true, amount_locked: true }), ROW({ id: 'r3', date: '2026-11-20', amount: '1850.50', category: 'utilities', title: 'Electricity bill', chip: 'bill', method: 'gcash', covers: { from: '2026-10-21', to: '2026-11-21' }, locked: true, amount_locked: true }),
  ROW({ id: 'p1', date: '2026-11-19', title: 'Tape', chip: 'telegram', status: 'pending_review', has_receipt: false, lookalike: { id: 'r1', date: '2026-11-23', amount: '540.00', chip: 'receipt' } }), ROW({ id: 'p2', date: '2026-11-18', title: 'Stock bought', chip: 'stock', status: 'pending_review', has_receipt: false, amount_locked: true, s134_incomplete: true })];
const SCREEN = (a) => ({ ok: true, month: '2026-11-01', total: 3590, count: 3, prev_total: 41200, basis: 47413, basis_months: ['2026-08', '2026-10'], pending: { count: 2, total: 1340 }, unlinked: 2, unpriced: { count: 1, items: ['Soap'] },
  by_category: [{ category: 'utilities', label: 'Utilities', txn_type: 'expense', total: 1850, count: 1 }, { category: 'cleaning', label: 'Cleaning', txn_type: 'expense', total: 1200, count: 1 }, { category: 'supplies', label: 'Supplies', txn_type: 'expense', total: 540, count: 1 }],
  rows: ROWS.filter((r) => !a.p_filter || (a.p_filter === 'review' ? r.status === 'pending_review' : r.chip === a.p_filter)), categories: [{ slug: 'supplies', label: 'Supplies' }, { slug: 'cleaning', label: 'Cleaning' }, { slug: 'utilities', label: 'Utilities' }], can_write: true, more: false });
const WAIT = { ok: true, rows: [{ id: 'w1', vendor: 'Hardware Depot', purchased_on: '2026-11-23', total: 1280, line_count: 3 }] };
async function expenses(role = 'owner') {
  const w = sandbox(['expenses/E_expenses.js']), el = new El(), c = client({ expenses_screen_v1: SCREEN, receipt_scan_waiting_v1: WAIT });
  w.E_Expenses._setClock(() => NOW); w.E_Expenses.mount(el, { client: c, role, sub: '', propertyId: 'p', r6: true, navigate() {}, toast() {}, haptic() {} }); open.push(() => w.E_Expenses.unmount()); await settle();
  return { el, c, tap: (a, o = {}) => el.fire('click', { 'data-e': a, ...o }), asked: () => c.calls.filter((x) => x[0] === 'expenses_screen_v1').map((x) => x[1].p_filter) };
}
test('Expenses (board ExpensesAfter): review first as one list of rows, the month and its bars in one card, one flat list, one large button and the camera', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const { el } = await expenses(role), h = el.html, t = el.text();
    assert.match(t, /Needs review 3 Hardware Depot 23 Nov, not paid yet ₱1,280 Tape 19 Nov, from Telegram, may repeat a 23 Nov receipt ₱540 Stock bought 18 Nov, stock, some items have no price ₱540/, role);
    assert.match(t, /1 stock purchase has no price/); assert.ok(h.indexOf('id="E_review"') < h.indexOf('Spent this month'));
    const month = h.slice(h.indexOf('E_month'), h.indexOf('All expenses')); assert.match(month, /Usual month ₱47,413 \(average of Aug to Oct\)\. Last month ₱41,200/); assert.equal((month.match(/class="E_cat"/g) || []).length, 3, 'the bars are in the same card');
    assert.match(month, /2 waiting for review, ₱1,340 not counted yet/); assert.match(month, /2 stock purchases are not in the expenses yet\./);
    assert.match(t, /Light bulbs Today, supplies, receipt attached ₱540 Cleaning fee Yesterday, staff pay to Shop ₱1,200 Electricity bill Fri 20 Nov, bill, GCash, receipt attached ₱1,850\.50/); assert.doesNotMatch(h, /E_day|E_chip/, 'no day headings, no chips');
    assert.equal((h.match(/btn-primary/g) || []).length, 1, 'one large button'); assert.match(h, /data-e="scan" aria-label="Scan a receipt"/); noEmoji(h, role); noJump(h, role);
  }
});
test('Expenses: Mark received, the lock, the period covered and the receipt are one tap in', async () => {
  const x = await expenses(); assert.doesNotMatch(x.el.html, /Mark received/); await x.tap('wait', { 'data-id': 'w1' }); assert.match(x.el.text(), /Hardware Depot ₱1,280\.00 Date 23 Nov Status Not paid yet Items 3 lines/); assert.match(x.el.html, /data-e="recv" data-id="w1"/);
  await x.tap('close'); await x.tap('open', { 'data-id': 'r3' }); assert.match(x.el.text(), /Category Utilities .*Paid with GCash Covers 21 Oct – 21 Nov/); assert.match(x.el.html, /data-ic="lock"/); assert.match(x.el.html, /data-e="go-bills"/);
  await x.tap('close'); await x.tap('open', { 'data-id': 'p1' }); assert.match(x.el.text(), /Added by Telegram/); assert.match(x.el.html, /data-e="review">Review</); await x.tap('review'); assert.match(x.el.text(), /Looks like Receipt 23 Nov \(₱540\.00\)/);
});
test('Expenses Filter sheet (boards FilterA, FilterOn): ticks are multi-select, the badge and the Showing line count them, one kind is asked of the server, two are picked here, Escape and Close give the focus back', async () => {
  const x = await expenses(); await x.tap('lf-open');
  assert.match(x.el.html, /role="dialog" aria-modal="true" aria-labelledby="LC_ft"/); assert.equal(x.el.focused.at(-1), '#LC_ft', 'the focus goes into the sheet');
  for (const k of ['stock', 'bill', 'staff_pay', 'manual', 'telegram', 'receipt', 'review', 'c:supplies']) assert.match(x.el.html, new RegExp('role="checkbox" aria-checked="false" data-e="lf-tick" data-k="' + k + '"'));
  assert.match(x.el.html, /data-k="bill"[^]*?<span class="LC_n num">1</, 'how many of each');
  await x.tap('lf-tick', { 'data-k': 'bill' }); assert.deepEqual(x.asked(), [null, 'bill']); assert.match(x.el.html, /aria-checked="true" data-e="lf-tick" data-k="bill"/); assert.equal(x.el.focused.at(-1), '[data-k="bill"]'); assert.match(x.el.text(), /Show 1 item/);
  await x.tap('lf-tick', { 'data-k': 'staff_pay' }); assert.deepEqual(x.asked(), [null, 'bill', null], 'two kinds: the full month again');
  await x.el.fire('keydown', {}, { key: 'Escape' }); assert.doesNotMatch(x.el.html, /E_fsheet/); assert.equal(x.el.focused.at(-1), '[data-e="lf-open"]');
  assert.match(x.el.html, /Filter <span class="LC_badge">2</); assert.match(x.el.text(), /Showing Bills, Staff pay , 2 items Clear/); assert.doesNotMatch(x.el.text(), /Light bulbs/);
  await x.tap('lf-clear'); assert.match(x.el.text(), /Light bulbs/); assert.doesNotMatch(x.el.html, /LC_badge|LC_showing/);
  await x.tap('lf-open'); await x.tap('lf-tick', { 'data-k': 'manual' }); await x.tap('lf-show'); assert.match(x.el.text(), /No expenses match this filter\./);
});
test('Expenses: a late answer of an earlier tick never overwrites the newer one', async () => {
  const w = sandbox(['expenses/E_expenses.js']), el = new El(), wait = [], c = { rpc: (n, a) => (n === 'expenses_screen_v1' ? new Promise((r) => wait.push(() => r({ data: SCREEN(a), error: null }))) : Promise.resolve({ data: null, error: {} })) };
  w.E_Expenses._setClock(() => NOW); w.E_Expenses.mount(el, { client: c, role: 'owner', propertyId: 'p' }); open.push(() => w.E_Expenses.unmount()); await settle(); wait[0](); await settle();
  await el.fire('click', { 'data-e': 'lf-open' }); await el.fire('click', { 'data-e': 'lf-tick', 'data-k': 'bill' }); await el.fire('click', { 'data-e': 'lf-clear' }); wait[2](); await settle(); wait[1](); await settle();
  assert.match(el.text(), /Light bulbs/, 'the cleared list stays');
});
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
test('Expenses bars: the bar colour reaches 3:1 on its track in light and dark', () => {
  const css = read('expenses/E_expenses.css'), tk = read('tokens.css'); assert.match(css, /\.E_bar i \{[^}]*var\(--v5-gold-text\)/); assert.match(css, /\.E_bar \{[^}]*var\(--v5-sunk\)/);
  const all = (n) => [...tk.matchAll(new RegExp('--v5-' + n + ': (#[0-9A-Fa-f]{6})', 'g'))].map((m) => m[1]), bar = all('gold-text'), track = all('sunk'); assert.ok(bar.length >= 2 && track.length >= 2);
  for (const i of [0, 1]) { const a = lum(bar[i]), b = lum(track[i]), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); assert.ok(r >= 3, bar[i] + ' on ' + track[i] + ' = ' + r.toFixed(2)); }
});

// ------------------------------------------------------------------------------------------------ 2. Key figures, Admin
const KPI = (over = {}) => ({ ok: true, month: '2026-11-01', utility: { kwh_month: 214, last_reading: { recorded_at: '2026-11-22T02:00:00Z', delta_kwh: 38.2, days: 3 }, usage_months: [{ month: '2026-10', kwh: 380, m3: 8.9, kwh_change_pct: 4, m3_change_pct: 36 }, { month: '2026-11', kwh: 338, m3: 5.5, kwh_change_pct: -11, m3_change_pct: -38, forecast: true, kwh_so_far: 214, m3_so_far: 3.5 }] }, inventory: {},
  admin: { net_month: 38420, revenue_month: 61900, costs_month: 23480, occupancy: 0.73, sold_nights: 22, sellable_nights: 30, adr: 2814, direct_share: 0.41, month_kwh_cost: 4635, supplies_month: 4950, cleaning_pay_month: 6300, last_reading_cost: 429.75, rate_year_avg: 10.78,
    target: { net_target: 30000, costs_basis: 24100, revenue_needed: 54100, adr: 2814, nights_on_books: 22, needed_occupancy: 0.64, needed_adr: 2459 }, costs_pending_month: { count: 2, total: 1850 },
    rate: { php_per_kwh: 11.25, effective_from: '2026-11-01', source: 'auto', source_url: 'https://example.org/rate', checked_at: '2026-11-23T01:00:00Z' }, rate_history: [{ month: '2026-11', php_per_kwh: 11.25, change_pct: -4.7 }, { month: '2026-10', php_per_kwh: 11.8, change_pct: 1.3 }],
    water_rate: { min_php: 212, min_m3: 10, next_php: 23.05, next_upto: 20, source_url: 'https://example.org/water' },
    bills: { electric: { cycle_from: '2026-11-21', cycle_to: '2026-12-21', days: 2, kwh: 383, so_far_php: 4314, forecast_kwh: 409, forecast_php: 4607, per_day_kwh: 13.2, per_day_php: 149 }, water: { cycle_from: '2026-11-21', days: 2, m3: 7.2, so_far_php: 212, forecast_m3: 7.7, forecast_php: 212, per_day_m3: 0.25, min_php: 212, min_m3: 10 } },
    stays: [{ from: '2026-11-21', to: '2026-11-22', nights: 1, kwh: 10, m3: 0.11, cost_php: 113, guest_name: 'Demo Guest', tier: 'vip' }], ...over } });
async function kpis(role = 'owner', over) {
  const w = sandbox(['kpi/K_kpi.js']), el = new El(), c = client({ kpi_tab_v1: KPI(over), admin_report_blocks_v1: [] }); w.K_Kpi.mount(el, { client: c, role, propertyId: 'p', r6: true, toast() {} }); open.push(() => w.K_Kpi.unmount()); await settle();
  const tap = (a, o = {}) => el.fire('click', { 'data-kact': a, ...o }); await tap('seg', { 'data-seg': 'admin' }); return { el, c, tap };
}
test('Key figures Admin (board KpiAfter): one dark card with the target bar, one row of three figures, rows for the doors', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const { el } = await kpis(role), h = el.html, t = el.text();
    assert.equal((h.match(/class="K_money"/g) || []).length, 1, 'one dark card'); assert.match(t, /Net this month so far ₱38,420 Revenue ₱61,900, costs ₱23,480 Past the ₱30,000 target/, role); assert.match(h, /K_bar100[^>]*><i style="width:100%">/);
    assert.match(t, /Occupancy 73% 22 of 30 Per night ₱2,814 average Direct 41% of nights/); assert.equal((h.match(/id="K_glance"/g) || []).length, 1);
    assert.match(h, /<a class="rowi" href="#expenses">[^]*?See expenses<\/span><span class="s num">₱1,850 of expenses waiting for review</); noEmoji(h, role); noJump(h, role); assert.doesNotMatch(h, /To reach ₱54,100 in revenue[^]*id="K_glance"/);
    if (role === 'finance') { assert.match(h, /data-kfold="target"[^]*?To reach ₱54,100/); assert.doesNotMatch(h, /tgt-open|rate-open|#manage\/kpis/); assert.match(t, /Checked today/); }
    else { assert.match(h, /data-kact="tgt-open"[^]*?Set target<[^]*?₱30,000 net/); assert.match(h, /data-kact="rate-open"[^]*?Update rate<[^]*?Checked today/); assert.match(h, /href="#manage\/kpis"/); }
    for (const w of ['Rate by month', 'Last reading', 'Usage tracking', 'Money in utility and stock']) assert.ok(t.includes(w), w);
  }
  const less = await kpis('owner', { net_month: 12000 }); assert.match(less.el.text(), /₱18,000 to go to the ₱30,000 target/); assert.match(less.el.html, /K_bar100[^>]*><i style="width:40%">/);
  const even = await kpis('owner', { net_month: -500, target: { net_target: 0 } }); assert.match(even.el.text(), /₱500 to go to break-even/);
});
test('What a month costs: one switch, one card per meter, the source link stays, the charts and the rate table are in closed folds', async () => {
  const { el, tap } = await kpis(), page = () => el.html.replace(/\u00a0/g, ' '); let t = el.text(), h = page();
  assert.match(h, /<h2 class="K_h">What a month costs<\/h2><div class="LC_seg" role="tablist" aria-label="Electricity or water">/);
  assert.match(t, /This bill so far, 21 Nov to 21 Dec ₱4,314 about ₱4,607 by the end/); assert.match(t, /Rate now ₱11\.25 per kWh Against October down 4\.7% Guests use about ₱149 a day, 13\.2 kWh/); assert.match(h, /href="https:\/\/example\.org\/rate"[^>]*>See the source</);
  assert.match(h, /<details class="K_fold" data-kfold="rates"><summary/); assert.match(h, /data-kfold="rates"[^]*?id="K_chg"[^]*?₱11\.80[^]*?up\s1\.3%/); assert.match(h, /data-kfold="usage"[^]*?214 kWh and 3\.5 m³ so far[^]*?id="K_ume"/); assert.doesNotMatch(h, /id="K_umw"/);
  await tap('cost', { 'data-kunit': 'm3' }); t = el.text(); h = page();
  assert.match(t, /This bill so far, since 21 Nov ₱212 about ₱212 by the end/); assert.match(t, /Use against October down 38% Guests use about 0\.25 m³ a day/); assert.match(t, /the minimum covers the first 10 m³, then ₱23\.05 per m³ up to 20 m³/); assert.match(h, /href="https:\/\/example\.org\/water"/); assert.match(h, /id="K_umw"/); assert.doesNotMatch(h, /id="K_ume"|rate-open/);
  noEmoji(h, 'water');
});

// ------------------------------------------------------------------------------------------------ 3 and 4. System, Coming up
test('System (board SystemAfter): Refresh, then the findings and the jobs as one card each, worst first; every finding still has its links', async () => {
  const w = sandbox(['messages/M_lib.js', 'system/Y_system.js']), el = new El(); w.M_MSG._setClock(() => NOW); await w.Y_System.mount(el, { demo: true, role: 'owner' }); open.push(() => w.Y_System.unmount()); await settle();
  const h = el.html, t = el.text(); assert.match(h, /class="LC_link" type="button" data-sy="refresh"/); assert.match(t, /To look at 4 Mark all handled/);
  assert.match(h, /<div class="Y_find Y_first" data-find="d1">[^]*?>Snooze 3 days<[^]*?>Accept</, 'the first is open'); assert.equal((h.match(/<details class="Y_find"/g) || []).length, 3); assert.equal((h.match(/data-sy="acc-open"/g) || []).length, 4); assert.equal((h.match(/data-sy="ack"/g) || []).length, 4);
  assert.match(t, /Back: the 3-day snooze ended and it is still wrong\./); assert.deepEqual([...h.matchAll(/class="Y_w [^"]+">([^<]+)</g)].map((m) => m[1]), ['Failing', 'Late', 'No signal', 'OK']); assert.match(t, /Calendar sync Bookings and calendar\. Last worked 12 min ago OK/);
  assert.doesNotMatch(h, /class="pill/); assert.deepEqual(heads(h), [2, 2]); assert.doesNotMatch(t, /\d (AM|PM)\b/);
  await el.fire('click', { 'data-sy': 'acc-open', 'data-key': 'd3' }); assert.match(el.html, /data-find="d3" open>[^]*?Why is this correct\?/, 'the reason step opens in its own row'); assert.equal(el.focused.at(-1), '#sy-why');
  await el.fire('click', { 'data-sy': 'acc-no' }); assert.doesNotMatch(el.html, /Why is this correct/); assert.equal(el.focused.at(-1), '[data-sy="acc-open"][data-key="d3"]');
});
test('Coming up (board ComingAfter): the pause line, one Send by hand card, the days as rows that open Skip or Undo, Already sent folded', async () => {
  const w = sandbox(['messages/M_lib.js', 'messages/M_messages.js']), el = new El(); w.M_MSG._setClock(() => NOW); await w.M_Messages.mount(el, { demo: true, role: 'owner' }); open.push(() => w.M_Messages.unmount()); await settle();
  const h = el.html, t = el.text(); assert.match(t, /^Automatic messages are on Pause all Send by hand 4 8 am Demo Before you arrive No open chat and no e-mail Copy text I sent it/);
  assert.match(t, /Demo Mid-stay check You send this one Copy text Tomorrow 9 am Demo Check-out reminder, by e-mail/); assert.match(t, /Wed 25 Nov to Mon 30 Nov Wed 4 pm Demo After you leave Skipped by staff/); assert.match(t, /Already sent 4 since 17 Nov/); assert.match(t, /How and when each message goes$/);
  assert.doesNotMatch(h, /class="pill/); assert.deepEqual([...new Set(heads(h))], [2]); assert.doesNotMatch(t, /\d (AM|PM)\b/);
  const plan = h.split('<details class="M_plan"').slice(1); assert.equal(plan.length, 4); assert.match(plan[0], /<summary[^]*<\/summary>[^]*Scheduled, e-mail \(expected\)\.[^]*data-m="skip"/); assert.match(plan[2], /<\/summary>[^]*data-m="unskip"/);
  assert.match(h, /<details class="card glass list M_done" data-mfold="done"><summary/);
});

// ------------------------------------------------------------------------------------------------ 5, 6 and 7. Weather, the switches, dates and times
test('Weather (board WeatherAfter): one card, rain said once, one row of four figures, 12-hour times', async () => {
  const L = createRequire(import.meta.url)('../weather/W_weather.js').lib, m = L.parse(L.sample(NOW), NOW), S = { model: m, tab: 'cascade', open: {}, layer: 'rain', demo: true }, h = L.page(S), hero = h.slice(h.indexOf('W_hero'), h.indexOf('data-w-part="alerts"'));
  assert.match(h, /<div class="LC_seg" role="tablist" aria-label="Forecast place">/); assert.match(hero, /29°[^]*Partly cloudy[^]*Feels like 34°\. High 32°, low 25°[^]*as of 11:00 am/); assert.equal((h.match(/Rain likely/g) || []).length, 1); assert.doesNotMatch(h, /Rain watch|Rain is likely/); assert.match(hero, /Rain likely, 4 to 7 pm<\/b><span class="W_s">Up to 80% chance/);
  assert.equal((hero.match(/class="W_k"/g) || []).length, 4); for (const x of ['Humidity', 'Wind km/h', 'gusts 28', 'from ENE', 'UV', 'Air']) assert.ok(hero.includes(x), x); assert.doesNotMatch(h, /\d (AM|PM)\b|W_chip/); assert.deepEqual([...new Set(heads(h))], [2]);
});
test('Analytics and Templates use the one switch style; Templates says whose sending each line is about; no new px type, raw colour or nowrap in the changed sheets', () => {
  assert.match(read('analytics/AN_analytics.js'), /<div class="LC_seg" role="group" aria-label="Analytics">/); assert.match(read('reply/T_templates.js'), /seg\('LC_seg TE_view'/); assert.doesNotMatch(read('reply/T_templates.js'), /'Send by hand'/); assert.match(read('reply/T_templates.js'), /'On Airbnb, send it by hand'[^]*'Direct bookings: '/);
  const an = read('analytics/AN_analytics.js'); assert.doesNotMatch(an, /<h4/); assert.match(an, /<h2 class="hd"/);
  for (const f of ['expenses/E_expenses.css', 'kpi/K_kpi.css', 'system/Y_system.css', 'messages/M_messages.css', 'weather/W_weather.css', 'analytics/AN_analytics.css']) { const css = read(f), i = css.indexOf('3.11.0'), blk = i < 0 ? '' : css.slice(i); assert.doesNotMatch(css, /—/, f); assert.doesNotMatch(blk, /font(-size)?:[^;}]*\b\d+px/, f); if (/expenses|kpi|system/.test(f)) { assert.ok(i > 0, f); assert.doesNotMatch(blk, /nowrap|#[0-9a-f]{3,8}\b|rgba?\(/i, f); for (const g of blk.matchAll(/[;{ ]gap: ([^;}]+)/g)) for (const v of g[1].trim().split(/\s+/)) assert.ok(['0', '4px', '8px', '12px', '16px', '24px'].includes(v), f + ' gap ' + v); } }
});

test('3.11.0: a module screen never restyles another screen: its new class names are its own', () => {
  // found on the Calendar card: the guest page's .G_face (a 60px circle) also hit the card's photo row once that module had loaded, and squashed the name
  const plain = (f) => new Set([...read(f).replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim()).filter((s) => /^\.[A-Za-z][\w-]*$/.test(s)).map((s) => s.slice(1)));
  const base = plain('styles.css'), app = read('app.js') + read('lib.js');
  for (const [f, names] of [['guests/G_guests.css', ['G_face', 'G_now']], ['weather/W_weather.css', ['W_now']]]) { const own = plain(f); for (const n of names) assert.ok(!own.has(n), f + ' must not style .' + n + ', the main screens use it'); }
  assert.ok(!base.has('K_sw'), 'styles.css must not style .K_sw, the Bookings legend uses it');
  for (const [f, names] of [['guests/G_guests.css', ['G_hface', 'G_hnow']], ['weather/W_weather.css', ['W_nowr']]]) { const own = plain(f); for (const n of names) { assert.ok(own.has(n), f + ' keeps .' + n); assert.ok(!new RegExp('\\b' + n + '\\b').test(app), n + ' stays out of the main screens'); } }
});
