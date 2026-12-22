// 3.10.0 (boards R6MKpis, R6MKpisInv, R6MKpisAdmin): the KPIs screen without its notes, through the app (round 6 on), by role.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, boot, baseHandlers } from './_a_harness.mjs';

const KPI = { ok: true, month: '2026-10-01',
  utility: { kwh_month: 412, kwh_per_day: 13.7, nights_booked: 22, nights_in_month: 31, last_reading: { recorded_at: '2026-10-14T02:00:00Z', delta_kwh: 38.2, days: 2, kwh_per_day: 19.1, flag: null },
    per_stay: [14, 18, 12, 24, 16, 13, 15, 14].map((v, i) => ({ checkout_date: '2026-10-0' + (i + 1), days: 2, kwh: v * 2, kwh_per_day: v })), brownouts: { count: 2, hours: 9 }, water_cuts: { count: 1, hours: 5 }, internet_cuts: { count: 2, hours: 3 } },
  inventory: { low_now: 5, restocks_month: 3, turnovers_month: 9, per_turnover: [{ item_id: 'a', name: 'Toilet paper', used_per_turnover: 2.1, usual: 2 }, { item_id: 'b', name: 'Water bottles', used_per_turnover: 4.6, usual: 4 }],
    runs_out: [{ item_id: 'c', name: 'Hand soap', days_left: 4 }] },
  admin: { rate: { php_per_kwh: 11.25, effective_from: '2026-09-20', source: 'auto', source_url: 'https://www.facebook.com/socoteco2.EC/' }, last_reading_cost: 429.75, month_kwh_cost: 4635, supplies_month: 4950, supply_cost_per_turnover: 550, cleaning_pay_month: 6300,
    net_month: 38420, revenue_month: 61900, costs_month: 23480, occupancy: 0.73, sold_nights: 22, sellable_nights: 30, adr: 2814, direct_share: 0.41 } };
const BLOCK = { reading_id: 'r1', session_id: 's1', cleaner_name: 'Zz One', checkout_date: '2026-10-13', recorded_at: '2026-10-14T01:00:00Z', typed_electric: 4310, typed_water: 812, prev_electric: 4272, prev_water: 805, reason: 'mismatch' };
async function screen(role, seg, blocks) {
  const withModules = (win) => { win.__SEG = seg; win.H_loadAsset = (m) => { vm.runInContext(read(m.src).replace("var memory = { seg: 'utility'", "var memory = { seg: window.__SEG || 'utility'"), vm.createContext(Object.assign(win, { document: win.document }))); return Promise.resolve(); }; win.window = win; };
  const h = baseHandlers(role, { kpi_tab_v1: () => ({ error: null, data: KPI }), admin_report_blocks_v1: () => ({ error: null, data: blocks || [] }) });
  const app = await boot({ role, hash: '#kpis', winInit: withModules, handlers: h });
  return app.els['H_mod-kpis'].innerHTML;
}

test('3.10.0 KPIs Utility: the chart note leaves; tiles, chart, usual range and outages stay', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const html = await screen(role, 'utility');
    assert.doesNotMatch(html, /class="K_cap"/, role); assert.doesNotMatch(html, /Each point is the use/, role);
    assert.match(html, /13\.7/); assert.match(html, /usual 13\.8 to 16\.5 kWh/); assert.match(html, /Brownouts/); assert.match(html, /id="K_day"/);
  }
});
test('3.10.0 KPIs Inventory: the item that runs over says so on its row; no Gold line', async () => {
  const html = await screen('owner', 'inventory');
  assert.doesNotMatch(html, /Gold is above the usual amount/); assert.doesNotMatch(html, /Everything is close to the usual amount/);
  assert.match(html, /Water bottles<\/span>[\s\S]*?4\.6 \/ 4 <b class="K_over">15% over<\/b>/);
  assert.doesNotMatch(html, /Toilet paper<\/span>[^]*?2\.1 \/ 2 <b class="K_over">/, 'only the item over its usual amount');
});
test('3.10.0 KPIs Admin: Last reading is one row with the peso amount; Meter checks only when a reading needs a look', async () => {
  for (const role of ['owner', 'admin']) {
    const html = await screen(role, 'admin');
    assert.match(html, /<div class="rowi" id="K_lastcost"[^>]*><span class="mid"><span class="t">Last reading<\/span><span class="s num">(\d+ \w+, )?38\.2 kWh over 2 days<\/span><\/span><b class="num K_lastamt">₱430<\/b>/, role);
    assert.doesNotMatch(html, /Last reported consumption|About ₱430 for/, role);
    assert.match(html, /₱11\.25 per kWh/, role + ': the rate stays above');
    assert.doesNotMatch(html, /Meter checks|No meter readings need a look/, role);
    assert.match(html, /Open the full key figures/, role);
    const withBlock = await screen(role, 'admin', [BLOCK]);
    assert.match(withBlock, /<h2 class="K_h">Meter checks<\/h2>/, role + ': a reading that needs a look still shows');
  }
});
test('3.10.0 KPIs: cleaner keeps two segments, no money, and no chart note', async () => {
  const html = await screen('cleaner', 'utility');
  assert.doesNotMatch(html, /data-seg="admin"/); assert.doesNotMatch(html, /₱/); assert.doesNotMatch(html, /class="K_cap"/);
});
