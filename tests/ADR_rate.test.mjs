// The average daily rate graph on KPIs, Admin: the server's own rate by month or by week, a gap where no night was sold, never a zero price.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read } from './_a_harness.mjs';
const demoMod = createRequire(import.meta.url)('../demo.js');

const tick = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const KPI = (adr = 2100) => ({ ok: true, month: '2026-10-01', utility: {}, inventory: {}, admin: { net_month: 1, revenue_month: 2, costs_month: 1, occupancy: 0.7, sold_nights: 20, sellable_nights: 30, adr, direct_share: 0.1 } });
const NOW = Date.parse('2026-10-14T03:00:00Z'); // Wednesday, 11:00 in Manila
const ADR = [2000, 2050, null, 1900, 1950, 2000, 2010, 2020, 2030, 2040, 2060, 2100], SOLD = [20, 10, 0, 20, 20, 20, 20, 20, 20, 20, 20, 20];
const SERIES = { financeVisible: true, months: ADR.map((adr, i) => ({ month: new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 10), capacity_nights: 30, sold_nights: SOLD[i], adr })) };
const metrics = (sold, adr, cap = 7) => ({ metrics: { capacity_nights: { value: String(cap) }, sold_nights: { value: String(sold) }, adr: { value: adr == null ? null : String(adr) } } });

function load(role, over, kpi) {
  class FixedDate extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } }
  const win = { ICON: () => '<svg></svg>', Date: FixedDate }; win.window = win; vm.runInContext(read('kpi/K_kpi.js'), vm.createContext(win));
  const calls = [], L = {}, h = Object.assign({ kpi_tab_v1: () => ({ data: kpi || KPI(), error: null }), get_hospitality_series_v1: () => ({ data: SERIES, error: null }),
    get_hospitality_metrics_v1: (a) => ({ data: a.p_start === '2026-09-07' ? metrics(0, null) : metrics(3, 2000), error: null }) }, over || {});
  const el = { innerHTML: '', addEventListener: (t, f) => { (L[t] ||= []).push(f); }, removeEventListener() {}, querySelector: () => null };
  win.K_Kpi.mount(el, { role, propertyId: 'p1', r6: true, client: { rpc: (n, a) => { calls.push([n, a]); return Promise.resolve(h[n] ? h[n](a) : { data: null, error: { code: 'PGRST202' } }); } } });
  const click = async (attrs) => { const t = { getAttribute: (n) => (n in attrs ? attrs[n] : null) }; t.closest = () => t; for (const f of L.click) f({ target: t }); await tick(); };
  return { el, calls, click, lib: win.K_Kpi.lib, h, card: () => (el.innerHTML.match(/id="K_adr"[\s\S]*?<\/details>/) || [''])[0] };
}
const admin = async (role, over, kpi) => { const k = load(role, over, kpi); await tick(); await k.click({ 'data-kact': 'seg', 'data-seg': 'admin' }); return k; };
const n = (k, fn) => k.calls.filter((c) => c[0] === fn).length;

test('by month: one read, only when Admin is open; the running month reads the same as the Per night tile', async () => {
  const k = load('owner'); await tick();
  assert.equal(n(k, 'get_hospitality_series_v1'), 0, 'nothing is read for the other segments');
  await k.click({ 'data-kact': 'seg', 'data-seg': 'admin' });
  assert.equal(n(k, 'get_hospitality_series_v1'), 1); assert.equal(n(k, 'get_hospitality_metrics_v1'), 0);
  assert.equal(k.calls.find((c) => c[0] === 'get_hospitality_series_v1')[1].p_months, 12);
  const c = k.card(); assert.match(c, /Average daily rate/); assert.match(c, /KU_val-em[^>]*>₱2,100</); assert.match(k.el.innerHTML, /Per night<\/span><span class="K_val">₱2,100</);
  assert.match(c, /October: ₱2,100 a night, 20 nights sold/); assert.match(c, /before Airbnb’s fee, without the cleaning fee/);
});

test('a period with no sold night is a gap and says None sold; it is never drawn or written as zero', async () => {
  const c = (await admin('owner')).card();
  assert.equal((c.match(/<polyline/g) || []).length, 2, 'the line breaks'); assert.equal((c.match(/class="KU_pt/g) || []).length, 11, 'no dot for the empty month');
  assert.match(c, /January<\/th><td>None sold<\/td><td>0</); assert.doesNotMatch(c, /₱0</);
  const noPrice = (await admin('owner', { get_hospitality_series_v1: () => ({ data: { months: [{ month: '2026-09-01', capacity_nights: 30, sold_nights: 5, adr: null }, { month: '2026-10-01', capacity_nights: 30, sold_nights: 2, adr: 2100 }] }, error: null }) })).card();
  assert.match(noPrice, /September<\/th><td>No price<\/td><td>5</, 'sold without a price on record is not None sold');
});

test('the average is by nights, not an average of the monthly averages; months before opening are left out', async () => {
  const { lib, card } = await admin('owner'), rows = lib.monthRates(SERIES), nights = SOLD.reduce((a, b) => a + b, 0), want = ADR.reduce((a, v, i) => a + (v || 0) * SOLD[i], 0) / nights;
  assert.equal(lib.rateAvg(rows), want); assert.match(card(), new RegExp('12-month average ₱' + Math.round(want).toLocaleString('en-US')));
  assert.equal(lib.monthRates({ months: [{ month: '2025-09-01', capacity_nights: 0, sold_nights: 0, adr: null }, ...SERIES.months.slice(-2)] }).length, 2);
  assert.equal(lib.rateAvg([]), null);
});

test('by week: twelve Monday to Sunday weeks ending with this one, two reads at a time, read once', async () => {
  let live = 0, peak = 0; const k = await admin('admin', { get_hospitality_metrics_v1: (a) => { live++; peak = Math.max(peak, live); return new Promise((r) => setImmediate(() => { live--; r({ data: a.p_start === '2026-09-07' ? metrics(0, null) : metrics(3, 2000), error: null }); })); } });
  await k.click({ 'data-kact': 'adr', 'data-kunit': 'week' });
  const w = k.calls.filter((c) => c[0] === 'get_hospitality_metrics_v1').map((c) => c[1]);
  assert.equal(w.length, 12); assert.ok(peak <= 2); assert.equal(w[0].p_start, '2026-07-27'); assert.equal(w[11].p_start, '2026-10-12'); assert.equal(w[11].p_end_exclusive, '2026-10-19');
  w.forEach((x) => assert.equal(new Date(x.p_start + 'T00:00:00Z').getUTCDay(), 1));
  const c = k.card(); assert.match(c, /12 to 18 Oct<\/th><td>₱2,000<\/td><td>3</); assert.match(c, /28 Sep to 4 Oct/); assert.match(c, /7 to 13 Sep<\/th><td>None sold</); assert.match(c, /Every week/);
  await k.click({ 'data-kact': 'adr', 'data-kunit': 'month' }); await k.click({ 'data-kact': 'adr', 'data-kunit': 'week' });
  assert.equal(n(k, 'get_hospitality_metrics_v1'), 12); assert.equal(n(k, 'get_hospitality_series_v1'), 1);
  assert.equal(k.lib.weekStarts('2026-10-18', 1)[0], '2026-10-12', 'Sunday closes the week'); assert.equal(k.lib.weekStarts('2026-10-19', 1)[0], '2026-10-19');
});

test('a failed read says so and Try again reads it once more; the rest of the screen stays', async () => {
  let ok = false; const k = await admin('owner', { get_hospitality_series_v1: () => (ok ? { data: SERIES, error: null } : { data: null, error: { code: '500' } }) });
  assert.match(k.el.innerHTML, /The rates could not be loaded/); assert.match(k.el.innerHTML, /Per night/);
  ok = true; await k.click({ 'data-kact': 'adr-retry' }); assert.match(k.card(), /12-month average/);
});

test('nothing sold yet says so; an answer without its figures is a failed read, never "no nights sold"', async () => {
  assert.match((await admin('owner', { get_hospitality_series_v1: () => ({ data: { months: [] }, error: null }) })).el.innerHTML, /id="K_adr"[\s\S]*No nights sold yet\./);
  const none = (await admin('owner', { get_hospitality_series_v1: () => ({ data: { months: [{ month: '2026-10-01', capacity_nights: 18, sold_nights: 0, adr: null }] }, error: null }) })).el.innerHTML; assert.match(none, /No nights sold yet\./); assert.doesNotMatch(none, /<polyline/);
  assert.match((await admin('owner', { get_hospitality_series_v1: () => ({ data: { ok: true }, error: null }) })).el.innerHTML, /could not be loaded/);
  const k = await admin('owner', { get_hospitality_metrics_v1: () => ({ data: {}, error: null }) }); await k.click({ 'data-kact': 'adr', 'data-kunit': 'week' }); assert.match(k.el.innerHTML, /could not be loaded/);
});

test('money rule: a cleaner or supplies account never reads or sees it; finance does', async () => {
  for (const role of ['cleaner', 'supplies', 'inspector']) { const k = await admin(role); assert.equal(n(k, 'get_hospitality_series_v1'), 0, role); assert.doesNotMatch(k.el.innerHTML, /daily rate|₱/, role); }
  assert.match((await admin('finance')).card(), /Average daily rate/);
});

test('the axis: round steps, at most four, every value inside it, also for one or equal prices', () => {
  const { lib } = load('owner');
  for (const v of [[2000, 2050, null, 1900, 2100], [2000], [2000, 2000, 2000], [1200, 2600], [900, 9800], [30, 45]]) {
    const m = lib.rateModel(v, lib.rateAvg(v.filter((x) => x != null).map((adr) => ({ adr, nights: 1 }))));
    assert.ok(m.ticks.length >= 2 && m.ticks.length <= 5, v + ' ' + m.ticks); assert.ok(m.min >= 0 && m.min < Math.min(...v.filter(Boolean)) && m.max > Math.max(...v)); assert.equal(m.ticks[0], m.min); assert.equal(m.ticks.at(-1), m.max);
    m.pts.forEach((p) => assert.ok(p.y === null || (p.y >= 0 && p.y <= 100)));
  }
});

test('demo: the running month is the demo Per night, and other roles get no figures', async () => {
  const at = new Date('2026-11-23T03:00:00Z'), own = demoMod.client('owner', at), s = (await own.rpc('get_hospitality_series_v1', { p_months: 12 })).data, k = (await own.rpc('kpi_tab_v1', {})).data;
  assert.equal(s.months.length, 12); assert.equal(s.months[11].month, '2026-11-01'); assert.equal(s.months[11].adr, k.admin.adr); assert.equal(s.months[11].sold_nights, k.admin.sold_nights);
  assert.ok((await demoMod.client('cleaner', at).rpc('get_hospitality_series_v1', {})).error);
});
