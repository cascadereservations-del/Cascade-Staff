// s110 lane C: the KPIs tab, the Inventory card on Today, report consumption, report supply (receipt -> review -> confirm -> undo) and the laundry role.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { CS, D, P, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
const tick = async (n = 24) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// ---- the real module files, run against a window of our own (no browser needed)
function blobStub(size) { return { size: size || 1000, type: 'image/jpeg', arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; }
function makeWin(extra) {
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toBlob: (cb) => cb(blobStub()) };
  const win = Object.assign({ ICON: (n) => '<svg data-i="' + n + '"></svg>', document: { createElement: () => canvas }, createImageBitmap: async () => ({ width: 3000, height: 2000, close() {} }), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    crypto: { randomUUID: (() => { let n = 0; return () => 'uuid-' + (++n); })() } }, extra || {});
  win.window = win; return win;
}
function loadModule(file, win) { vm.runInContext(read(file), vm.createContext(win)); return win; }
function miniEl() {
  const L = {}; return { innerHTML: '', L, addEventListener: (t, f) => { (L[t] ||= []).push(f); }, removeEventListener() {}, querySelector: () => null };
}
const target = (attrs, extra) => { const t = Object.assign({ getAttribute: (n) => (n in attrs ? attrs[n] : null), hasAttribute: (n) => n in attrs, id: attrs.id || '' }, extra || {}); t.closest = () => t; return t; };
const fire = async (el, type, t) => { for (const f of el.L[type] || []) f({ target: t, preventDefault() {} }); await tick(); };
const clickK = (el, name, attrs) => fire(el, 'click', target(Object.assign({ 'data-kact': name }, attrs || {})));
const clickS = (el, name, attrs) => fire(el, 'click', target(Object.assign({ 'data-sact': name }, attrs || {})));
function fakeClient(handlers, fns, extra) {
  const calls = [];
  return { calls, rpc: (n, a) => { calls.push([n, clone(a || {})]); const h = handlers[n]; return Promise.resolve(h ? h(a) : { data: null, error: { code: 'PGRST202', message: 'not found' } }); },
    functions: { invoke: (n, o) => { calls.push(['fn:' + n, clone(o.body)]); const h = (fns || {})[n]; return Promise.resolve(h ? h(o.body) : { data: { ok: true }, error: null }); } },
    storage: { from: (b) => ({ createSignedUrls: (paths, secs) => { calls.push(['sign:' + b, clone(paths), secs]); return Promise.resolve({ data: paths.map((p) => ({ path: p, signedUrl: 'https://signed.example/' + p })) }); } }) }, ...(extra || {}) };
}

const KPI = (admin) => Object.assign({ ok: true, month: '2026-10-01',
  utility: { kwh_month: 412, kwh_per_day: 13.7, nights_booked: 22, nights_in_month: 31, last_reading: { recorded_at: '2026-10-14T02:00:00Z', delta_kwh: 38.2, days: 2, kwh_per_day: 19.1, flag: null }, // s111 rev 2 shape
    per_stay: [14, 18, 12, 24, 16, 13, 15, 14].map((v, i) => ({ checkout_date: '2026-10-0' + (i + 1), days: 2, kwh: v * 2, kwh_per_day: v })), brownouts: { count: 2, hours: 9 }, water_cuts: { count: 1, hours: 5 }, internet_cuts: { count: 2, hours: 3 } },
  inventory: { low_now: 5, restocks_month: 3, turnovers_month: 9, per_turnover: [{ item_id: 'a', name: 'Toilet paper', used_per_turnover: 2.1, usual: 2 }, { item_id: 'b', name: 'Water bottles', used_per_turnover: 4.6, usual: 4 }],
    runs_out: [{ item_id: 'c', name: 'Hand soap', days_left: 4 }, { item_id: 'd', name: 'Garbage bags', days_left: 21 }] } },
  admin ? { admin: { rate: { php_per_kwh: 11.25, effective_from: '2026-09-20', source: 'auto', source_url: 'https://www.facebook.com/socoteco2.EC/' }, last_reading_cost: 429.75, month_kwh_cost: 4635, supplies_month: 4950, supply_cost_per_turnover: 550, cleaning_pay_month: 6300,
    net_month: 38420, revenue_month: 61900, costs_month: 23480, occupancy: 0.73, sold_nights: 22, sellable_nights: 30, adr: 2814, direct_share: 0.41 } } : {});

// ---------------------------------------------------------------------------------------------- 1. role helpers
test('s110 laundry role: staff layout, own tab set, no checklist door, no guest contact, KPIs money only for owner/admin/finance', () => {
  assert.equal(CS.layoutForRole('laundry'), 'staff'); assert.equal(CS.isLaundry('laundry'), true); assert.equal(CS.isLaundry('cleaner'), false);
  assert.deepEqual(CS.tabKeys('laundry'), ['home', 'stock']);
  for (const r of ['owner', 'admin', 'finance']) assert.deepEqual(CS.tabKeys(r), ['home', 'calendar', 'tasks', 'kpis', 'more'], r);
  for (const r of ['cleaner', 'inspector', 'maintenance']) assert.deepEqual(CS.tabKeys(r), ['home', 'calendar', 'tasks', 'more'], r + ' (v7: KPIs under More)');
  assert.equal(CS.doorAllowed('checklist', 'laundry'), false); assert.deepEqual(CS.doorsForRole('laundry'), ['manual', 'guide']);
  assert.equal(CS.canSeeGuestContact('laundry'), false); assert.equal(CS.accessVerdict({ role: 'laundry', disabled: false, session_current: true }).ok, true);
  for (const r of ['owner', 'admin', 'finance']) assert.equal(CS.kpiAdmin(r), true, r);
  for (const r of ['cleaner', 'inspector', 'maintenance', 'laundry', '', null]) assert.equal(CS.kpiAdmin(r), false, String(r));
});

// ---------------------------------------------------------------------------------------------- 2. pure KPI helpers
test('s110 K_Kpi.lib: chart scale (s111), usage rows, money keys only for the money roles, forms refuse bad numbers', () => {
  const K = loadModule('kpi/K_kpi.js', makeWin()).K_Kpi.lib;
  const m = K.lineModel([14, 18, 12, 24, 16, 13, 15, 14]); assert.deepEqual([...m.ticks], [0, 5, 10, 15, 20, 25]); assert.equal(m.pts[3].y, 100 - 24 / 25 * 100); // s113: the line model replaced chartModel
  assert.equal(K.lineModel([0, 0]).pts[0].y, 100, 'a zero sits on the baseline, never stretched'); assert.equal(K.lineModel([]).n, 0);
  const u = K.usageRows([{ name: 'Toilet paper', used_per_turnover: 2.1, usual: 2 }, { name: 'Water', used_per_turnover: 4.6, usual: 4 }, { name: 'Coffee', used_per_turnover: 3, usual: 4 }, { name: '', used_per_turnover: 1 }]);
  assert.equal(u.length, 3); assert.deepEqual(u.map((r) => r.over), [false, true, false]); assert.equal(u[1].overPct, 15);
  assert.equal(K.daysTone(4), 'bad'); assert.equal(K.daysTone(9), 'warn'); assert.equal(K.daysTone(21), 'ok');
  assert.equal(K.monthLabel('2026-10-01'), 'October 2026'); assert.equal(K.daysIn('2026-02-01'), 28);
  for (const role of ['owner', 'admin', 'finance']) assert.equal(K.normalize(KPI(true), role).admin.rate.php, 11.25, role);
  for (const role of ['cleaner', 'laundry', 'inspector', 'maintenance']) assert.equal(K.normalize(KPI(true), role).admin, null, role + ' never keeps the admin keys');
  assert.equal(K.normalize({ ok: false, error: 'forbidden' }, 'owner'), null);
  assert.equal(K.normalize(KPI(true), 'owner').admin.rate.url, 'https://www.facebook.com/socoteco2.EC/'); assert.equal(K.normalize({ ...KPI(true), admin: { rate: { php_per_kwh: 11, source_url: 'javascript:alert(1)' } } }, 'owner').admin.rate.url, '', 'only https links');
  assert.equal(K.rateProblem('11.25', '2026-11-01'), null); assert.ok(K.rateProblem('0', '2026-11-01')); assert.ok(K.rateProblem('100', '2026-11-01')); assert.ok(K.rateProblem('abc', '2026-11-01')); assert.ok(K.rateProblem('11', ''));
  const row = { prevE: 4272, prevW: 805 }; assert.equal(K.correctionProblem(row, '4310', '812'), null); assert.match(K.correctionProblem(row, '4000', '812'), /electric/); assert.match(K.correctionProblem(row, '4310', '800'), /water/); assert.match(K.correctionProblem(row, '', '812'), /both/);
  assert.deepEqual(clone(K.blockCall('r1', 'typed_is_right', null, null, '')), { fn: 'admin_resolve_report_block_v1', args: { p_reading_id: 'r1', p_action: 'typed_is_right', p_electric: null, p_water: null, p_note: null } });
  assert.deepEqual(clone(K.resendCall('r1', '')), { fn: 'admin_request_meter_resend_v1', args: { p_reading_id: 'r1', p_note: null } });
  assert.deepEqual(clone(K.rateCall('11.5', '2026-11-01', ' new ')), { fn: 'utility_rate_set_v1', args: { p_php_per_kwh: 11.5, p_effective_from: '2026-11-01', p_note: 'new' } });
});

// ---------------------------------------------------------------------------------------------- 3. the KPIs screen, through the app, by role
const withModules = (win) => { win.H_loadAsset = (m) => { vm.runInContext(read(m.src), vm.createContext(Object.assign(win, { document: win.document }))); return Promise.resolve(); }; win.window = win; };
async function kpiScreen(role, payload) {
  const h = baseHandlers(role, { kpi_tab_v1: () => ({ error: null, data: payload }), admin_report_blocks_v1: () => ({ error: { code: '42501', message: 'x' }, data: null }) });
  const app = await boot({ role, hash: '#kpis', winInit: withModules, handlers: h });
  return { app, html: app.els['H_mod-kpis'].innerHTML, calls: app.calls };
}
test('s110 KPIs tab: owner and finance get Utility, Inventory and Admin; cleaner, inspector and laundry get two segments and never a peso', async () => {
  for (const role of ['owner', 'finance']) { const { html, calls } = await kpiScreen(role, KPI(true)); assert.match(html, /data-seg="admin"/, role); assert.match(html, /data-seg="utility"[\s\S]*data-seg="inventory"/); assert.ok(calls.some((c) => c[0] === 'kpi_tab_v1' && c[1].p_month === null), 'kpi_tab_v1 asked for the current month'); }
  for (const role of ['cleaner', 'inspector']) {
    const { html, app } = await kpiScreen(role, KPI(true)); // even a payload that wrongly carries the admin key
    assert.doesNotMatch(html, /data-seg="admin"/, role); assert.match(html, /412\skWh/); assert.doesNotMatch(html, /₱|PHP|11\.25|4,635|429/, role + ': no money anywhere');
    assert.match(html, /role="tablist"/); assert.equal((html.match(/role="tab"/g) || []).length, 2);
    assert.doesNotMatch(app.els.tabbar.innerHTML, /href="#kpis"/, role + ': v7, no KPIs tab; the screen still opens from More');
  }
  const bad = await kpiScreen('owner', { ok: false, error: 'forbidden' }); assert.match(bad.html, /not open to your account/);
});

// ---------------------------------------------------------------------------------------------- 4. the Admin segment and the meter checks, driven by clicks
function adminKpi(role, over) {
  const h = { kpi_tab_v1: () => ({ error: null, data: KPI(true) }),
    admin_report_blocks_v1: () => ({ error: null, data: [{ reading_id: 'r1', session_id: 's1', cleaner_name: 'Ana Reyes', checkout_date: '2026-10-13', recorded_at: '2026-10-14T01:00:00Z', typed_electric: 4310, typed_water: 812, prev_electric: 4272, prev_water: 805, photo_electric: 4301, photo_water: 812, photo_note_electric: null, photo_note_water: null, photo_path_electric: 'cs/e1.jpg', photo_path_water: 'cs/w1.jpg', resend_requested_at: null }] }),
    admin_resolve_report_block_v1: () => ({ error: null, data: { ok: true } }), admin_request_meter_resend_v1: () => ({ error: null, data: { ok: true } }), utility_rate_set_v1: () => ({ error: null, data: { ok: true, id: 'u1' } }) };
  const client = fakeClient(Object.assign(h, over || {})), win = loadModule('kpi/K_kpi.js', makeWin()), el = miniEl(), toasts = [];
  win.K_Kpi.mount(el, { client, role, propertyId: 'prop-1', toast: (t) => toasts.push(t) });
  return { client, el, toasts, K: win.K_Kpi };
}
test('s110 Admin segment: rate, last reported consumption at that rate, costs, Update rate for owner/admin only', async () => {
  const o = adminKpi('owner'); await tick(); await clickK(o.el, 'seg', { 'data-seg': 'admin' });
  assert.match(o.el.innerHTML, /₱11\.25 per kWh/); assert.match(o.el.innerHTML, /Last reading<\/span><span class="s num">[^<]*38\.2 kWh over 2 days<\/span><\/span><b class="num K_lastamt">₱430</, '3.11.0 (board KpiAfter): one row, as in 3.10.0'); assert.match(o.el.innerHTML, /₱4,635/); assert.match(o.el.innerHTML, /₱550/); assert.match(o.el.innerHTML, /₱6,300/);
  assert.match(o.el.innerHTML, /data-kact="rate-open"/); assert.match(o.el.innerHTML, /href="#manage\/kpis"/, 'the full key figures stay one tap away');
  await clickK(o.el, 'rate-open'); await fire(o.el, 'input', target({}, { id: 'K_f_php', value: '12,5' })); await fire(o.el, 'input', target({}, { id: 'K_f_from', value: '2026-11-01' }));
  await fire(o.el, 'submit', target({ 'data-kform': 'rate' })); await tick();
  assert.deepEqual(o.client.calls.filter((c) => c[0] === 'utility_rate_set_v1'), [['utility_rate_set_v1', { p_php_per_kwh: 12.5, p_effective_from: '2026-11-01', p_note: null }]]);
  assert.ok(o.client.calls.filter((c) => c[0] === 'kpi_tab_v1').length === 2, 'the figures reload after the rate is saved');
  await clickK(o.el, 'rate-open'); await fire(o.el, 'input', target({}, { id: 'K_f_php', value: '500' })); await fire(o.el, 'submit', target({ 'data-kform': 'rate' }));
  assert.equal(o.client.calls.filter((c) => c[0] === 'utility_rate_set_v1').length, 1, 'a rate out of range is refused before the server'); assert.match(o.el.innerHTML, /for example 11\.25/);
  const f = adminKpi('finance'); await tick(); await clickK(f.el, 'seg', { 'data-seg': 'admin' });
  assert.match(f.el.innerHTML, /₱11\.25 per kWh/); assert.doesNotMatch(f.el.innerHTML, /rate-open|Update rate/, 'finance reads, owner and admin edit'); assert.doesNotMatch(f.el.innerHTML, /#manage\/kpis/);
  const c = adminKpi('cleaner'); await tick(); await clickK(c.el, 'seg', { 'data-seg': 'admin' }); assert.doesNotMatch(c.el.innerHTML, /₱|Admin/, 'a cleaner cannot open the Admin segment');
  const none = adminKpi('owner', { kpi_tab_v1: () => ({ error: null, data: KPI(false) }) }); await tick(); await clickK(none.el, 'seg', { 'data-seg': 'admin' }); assert.match(none.el.innerHTML, /not available yet/); assert.doesNotMatch(none.el.innerHTML, /₱/);
});
test('s110 Meter checks: signed photos, typed vs photo numbers, the three answers with their exact RPC arguments', async () => {
  const o = adminKpi('admin'); await tick(); await clickK(o.el, 'seg', { 'data-seg': 'admin' }); await tick();
  assert.match(o.el.innerHTML, /Meter checks/); assert.match(o.el.innerHTML, /Typed numbers and photos do not match/); assert.match(o.el.innerHTML, /Photo reads 4301/);
  assert.deepEqual(o.client.calls.find((c) => c[0] === 'sign:cleaning-photos'), ['sign:cleaning-photos', ['cs/e1.jpg', 'cs/w1.jpg'], 900]);
  assert.match(o.el.innerHTML, /<img src="https:\/\/signed\.example\/cs\/e1\.jpg"/);
  await clickK(o.el, 'resend', { 'data-id': 'r1' });
  assert.deepEqual(o.client.calls.find((c) => c[0] === 'admin_request_meter_resend_v1'), ['admin_request_meter_resend_v1', { p_reading_id: 'r1', p_note: null }]);
  assert.match(o.el.innerHTML, /A new photo was asked for/, 'the row stays and says it was asked');
  await clickK(o.el, 'fix-open', { 'data-id': 'r1' }); await fire(o.el, 'input', target({ 'data-fix': 'e', 'data-id': 'r1' }, { id: 'K_fe_r1', value: '4000' }));
  await clickK(o.el, 'fix-save', { 'data-id': 'r1' }); assert.match(o.el.innerHTML, /electric number cannot be below/); assert.equal(o.client.calls.filter((c) => c[0] === 'admin_resolve_report_block_v1').length, 0);
  await fire(o.el, 'input', target({ 'data-fix': 'e', 'data-id': 'r1' }, { id: 'K_fe_r1', value: '4310' })); await clickK(o.el, 'fix-save', { 'data-id': 'r1' });
  assert.deepEqual(o.client.calls.find((c) => c[0] === 'admin_resolve_report_block_v1'), ['admin_resolve_report_block_v1', { p_reading_id: 'r1', p_action: 'correct_numbers', p_electric: 4310, p_water: 812, p_note: null }]);
  assert.match(o.el.innerHTML, /No meter readings need a look/);
  const t = adminKpi('owner'); await tick(); await clickK(t.el, 'seg', { 'data-seg': 'admin' }); await clickK(t.el, 'typed-ok', { 'data-id': 'r1' });
  assert.deepEqual(t.client.calls.find((c) => c[0] === 'admin_resolve_report_block_v1'), ['admin_resolve_report_block_v1', { p_reading_id: 'r1', p_action: 'typed_is_right', p_electric: null, p_water: null, p_note: null }]);
  const fin = adminKpi('finance', { admin_report_blocks_v1: () => ({ error: { code: '42501', message: 'not authorized' }, data: null }) }); await tick(); await clickK(fin.el, 'seg', { 'data-seg': 'admin' });
  assert.doesNotMatch(fin.el.innerHTML, /Meter checks/, 'a role the server refuses never sees the card');
});

// ---------------------------------------------------------------------------------------------- 5. Today and the tab bar, through the app
const homeFor = async (role, hash = '#home', extra) => boot({ role, hash, winInit: withModules, handlers: baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17', { checkin_time: '14:00', checkout_time: '12:00' }), stayRow('Ben Cruz', '2026-10-10', TODAY)]) }, extra || {})) });
test('s110 Today: no Inventory card on any Today (staff: More and the Inventory tab; admin layout: the House row); the tab bar by role', async () => {
  for (const role of ['cleaner', 'inspector', 'laundry']) assert.doesNotMatch((await homeFor(role)).els['v-home'].innerHTML, /id="K_inv"|K_inv-btn/, '3.8.3: ' + role + ' Today has no Inventory card');
  for (const role of ['owner', 'admin', 'finance']) { // 3.8.3: one House card, the Inventory row opens #stock
    const h = (await homeFor(role)).els['v-home'].innerHTML;
    assert.doesNotMatch(h, /id="K_inv"|K_inv-btn/, role); assert.match(h, /<span class="t">Inventory<\/span>/, role + ': the House row'); assert.match(h, /href="#stock"/, role);
  }
  const mt = (await homeFor('maintenance')).els['v-home'].innerHTML; assert.doesNotMatch(mt, /id="K_inv"|K_inv-btn/, 'a role with no door gets no empty card');
  const tabs = (await homeFor('cleaner')).els.tabbar.innerHTML; assert.deepEqual([...tabs.matchAll(/href="(#[a-z]+)"/g)].map((m) => m[1]), ['#home', '#calendar', '#tasks', '#more']);
  const own = (await homeFor('owner', '#kpis')).els.tabbar.innerHTML; assert.match(own, /href="#kpis" aria-current="page"/);
});
test('s110 Laundry: Today without Turnover, nudges, clean-done card, checklist door or cleaning fee; Inventory tab; calendar privacy; no money', async () => {
  const app = await homeFor('laundry'); const h = app.els['v-home'].innerHTML.replace(/<p class="A_turntag"[\s\S]*?<\/p>/, ''); // s116: the turnover-today tag is for every role, laundry included; the Turnover section still is not
  assert.doesNotMatch(h, /Turnover today|aria-label="Turnover|Walk through first|Start cleaning|H_cleandone|Clean done|slot-paid-notice|slot-owed|Cleaning fee|Start or continue/i);
  assert.doesNotMatch(h, /door\/checklist|CH-Cleaners-Checklist|data-primary="start-cleaning"/); assert.doesNotMatch(h, /id="K_inv"/, '3.8.3: the Inventory tab is the way in'); assert.match(h, /Today in the house|Up next/);
  assert.doesNotMatch(h, /₱|PHP/);
  assert.deepEqual([...app.els.tabbar.innerHTML.matchAll(/href="(#[a-z]+)"/g)].map((m) => m[1]), ['#home', '#stock']);
  assert.match(app.els.tabbar.innerHTML, />Inventory</);
  const cal = (await homeFor('laundry', '#calendar/house')).els['v-calendar'].innerHTML; assert.doesNotMatch(cal, /tel:|mailto:|id_photo|0900|₱|PHP/);
  const loaded = []; const st = await boot({ role: 'laundry', hash: '#stock', winInit: (w) => { w.H_loadAsset = (m) => { loaded.push(m.src); w[m.global] = { mount() {} }; return Promise.resolve(); }; }, handlers: baseHandlers('laundry') });
  assert.ok(loaded.includes('stock/I_stock.js'), 'laundry may open the stock screen'); const sv = st.els['v-stock'].innerHTML;
  assert.match(sv, /href="#supply\/use"/); assert.match(sv, /href="#supply"/); assert.doesNotMatch(sv, /Check inventory/, 'she is already on it'); assert.match(st.els.tabbar.innerHTML, /href="#stock" aria-current="page"/);
  const sup = []; await boot({ role: 'laundry', hash: '#supply/use', winInit: (w) => { w.H_loadAsset = (m) => { sup.push(m.src); w[m.global] = { mount() {} }; return Promise.resolve(); }; }, handlers: baseHandlers('laundry') }); assert.deepEqual(sup, ['stock/S110_supply.js']);
  const fin = []; const f = await boot({ role: 'finance', hash: '#supply', winInit: (w) => { w.H_loadAsset = (m) => { fin.push(m.src); return Promise.resolve(); }; }, handlers: baseHandlers('finance') }); assert.deepEqual(fin, [], 'finance holds no report_supply: nothing loads'); assert.equal(f.els['v-supply'].innerHTML, '');
  assert.doesNotMatch(read('stock/S110_supply.js') + read('kpi/K_kpi.js'), /\.unit_cost|unitCost|\.total|total_amount|\.price/, 'no price key is read by the new screens');
});

// ---------------------------------------------------------------------------------------------- 6. report consumption
const CATALOGUE = { ok: true, items: [{ id: 'i1', name: 'Toilet paper', category: 'Bathroom', unit: 'rolls', consumable: true, active: true, qty: 10 }, { id: 'i2', name: 'Hand <b>soap</b>', category: 'Bathroom', unit: 'bottles', consumable: true, active: true, qty: 4 },
  { id: 'i3', name: 'Bath towels', category: 'Linen', unit: 'pcs', consumable: false, active: true, qty: 12 }, { id: 'i4', name: 'Old thing', category: 'Misc', unit: 'pcs', consumable: true, active: false, qty: 1 }] };
function supplyMount(sub, handlers, fns, role) {
  const client = fakeClient(Object.assign({ get_inventory_catalogue_v1: () => ({ error: null, data: CATALOGUE }) }, handlers || {}), fns), win = loadModule('stock/S110_supply.js', makeWin()), el = miniEl(), navs = [], toasts = [];
  win.S110_Supply.mount(el, { client, role: role || 'laundry', sub, propertyId: 'prop-1', navigate: (h) => navs.push(h), toast: (t) => toasts.push(t) });
  return { client, el, navs, toasts, M: win.S110_Supply };
}
test('s110 Report consumption: consumable active items only, steppers, record_inventory_usage rows with a retry-safe key per row', async () => {
  let fails = 1; const s = supplyMount('use', { record_inventory_usage: () => (fails-- > 0 ? { error: { message: 'network down' }, data: null } : { error: null, data: { ok: true, rows: 2 } }) });
  await tick(); const h = s.el.innerHTML; assert.match(h, /Toilet paper/); assert.match(h, /Hand &lt;b&gt;soap&lt;\/b&gt;/, 'names are escaped'); assert.doesNotMatch(h, /Bath towels|Old thing/);
  assert.match(h, /disabled>Record</, 'nothing to record yet');
  await clickS(s.el, 'inc', { 'data-id': 'i1' }); await clickS(s.el, 'inc', { 'data-id': 'i1' }); await clickS(s.el, 'inc', { 'data-id': 'i2' }); await clickS(s.el, 'dec', { 'data-id': 'i2' }); await clickS(s.el, 'inc', { 'data-id': 'i2' });
  await fire(s.el, 'input', target({ 'data-q': 'i2' }, { id: 'S_q_i2', value: '0,5' }));
  await clickS(s.el, 'use-save'); assert.match(s.el.innerHTML, /Nothing was saved/); const first = s.client.calls.find((c) => c[0] === 'record_inventory_usage');
  assert.equal(first[1].p_property_id, 'prop-1'); assert.match(first[1].p_session_date, /^\d{4}-\d{2}-\d{2}$/); assert.equal(first[1].p_logged_by, null); assert.equal(first[1].p_notes, 'Logged in the staff app');
  assert.deepEqual(first[1].p_rows.map((r) => [r.item_id, r.used_qty]), [['i2', 0.5], ['i1', 2]]); assert.ok(first[1].p_rows.every((r) => /^stk-use-/.test(r.usage_key)));
  await clickS(s.el, 'use-save'); const calls = s.client.calls.filter((c) => c[0] === 'record_inventory_usage');
  assert.equal(calls.length, 2); assert.deepEqual(calls[1][1].p_rows.map((r) => r.usage_key), first[1].p_rows.map((r) => r.usage_key), 'the retry sends the same keys, so nothing is counted twice');
  assert.match(s.el.innerHTML, /Thank you\. 2 items recorded/); assert.match(s.el.innerHTML, /href="#home"/);
  const f = supplyMount('use', { get_inventory_catalogue_v1: () => ({ error: { code: '42501' }, data: null }) }); await tick(); assert.match(f.el.innerHTML, /could not be loaded/);
});

// ---------------------------------------------------------------------------------------------- 7. report supply
const NOWDAY = CS.manilaToday(), BOUGHT = CS.addDays(NOWDAY, -3);
const DRAFT = (over) => ({ error: null, data: { ok: true, draft: Object.assign({ id: 'dr-1', vendor: 'Demo Hardware', purchased_on: BOUGHT, receipt_path: 'p/u/1.jpg', status: 'draft', lines: [
  { line_no: 1, description: 'TOILET TISSUE 12S', qty: 2, match: { item_id: 'i1', name: 'Toilet paper', unit: 'rolls', photo_path: null } },
  { line_no: 2, description: 'LIQ SOAP 500ML', qty: 3, match: null },
  { line_no: 3, description: 'SCENTED CANDLE', qty: 1, match: null },
  { line_no: 4, description: 'PLASTIC BAG', qty: 1, match: null }] }, over || {}) } });
const file = (o) => Object.assign({ type: 'image/jpeg', name: 'receipt.jpg' }, o || {});
async function toReview(s) { await tick(); await fire(s.el, 'change', target({ 'data-sfile': 'receipt' }, { files: [file()] })); await tick(); }

test('s110 Report supply: photo -> ocr-receipt supply -> draft -> review; manual lines, change item, new item with photo, skip; confirm sends the key once; Undo', async () => {
  let confirms = 0;
  const s = supplyMount('', { inventory_receipt_draft_v1: () => DRAFT(), inventory_receipt_confirm_v2: (a) => { confirms++; return confirms === 1 ? { error: { message: 'network down' }, data: null } : { error: null, data: { ok: true, purchase_count: 3, new_items: [{ line_no: 3, item_id: 'ni-3' }], undo_token: 't' } }; },
    inventory_item_photo_set_v1: () => ({ error: null, data: { ok: true } }), inventory_receipt_undo_v1: () => ({ error: null, data: { ok: true } }), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) },
  { 'ocr-receipt': () => ({ data: { ok: true, draft_id: 'dr-1' }, error: null }), 'upload-photo': () => ({ data: { ok: true, path: 'items/ni-3/p.jpg' }, error: null }) });
  await tick(); assert.match(s.el.innerHTML, /Take a photo of the receipt/); assert.match(s.el.innerHTML, /Enter it by hand instead/); assert.match(s.el.innerHTML, /capture="environment"/);
  await fire(s.el, 'change', target({ 'data-sfile': 'receipt' }, { files: [file({ type: 'application/pdf', name: 'r.pdf' })] })); assert.match(s.el.innerHTML, /not a PDF/); assert.equal(s.client.calls.filter((c) => c[0] === 'fn:ocr-receipt').length, 0);
  await toReview(s);
  const names = s.client.calls.map((c) => c[0]); assert.deepEqual(names.filter((n) => /ocr-receipt|inventory_receipt/.test(n)), ['fn:ocr-receipt', 'inventory_receipt_draft_v1']);
  const ocr = s.client.calls.find((c) => c[0] === 'fn:ocr-receipt')[1]; assert.equal(ocr.mode, 'supply'); assert.equal(ocr.mime_type, 'image/jpeg'); assert.equal(ocr.image_base64, 'AQID'); assert.deepEqual(Object.keys(ocr).sort(), ['image_base64', 'mime_type', 'mode']);
  assert.deepEqual(s.client.calls.find((c) => c[0] === 'inventory_receipt_draft_v1')[1], { p_draft_id: 'dr-1' });
  let h = s.el.innerHTML; assert.match(h, /Check each line/); assert.match(h, /TOILET TISSUE 12S/); assert.match(h, /Toilet paper/); assert.equal((h.match(/No match yet/g) || []).length, 3); assert.doesNotMatch(h, /₱|PHP|unit_cost/);
  // an unfinished review is refused on the client and says which lines
  await clickS(s.el, 'confirm'); assert.equal(s.client.calls.filter((c) => c[0] === 'inventory_receipt_confirm_v2').length, 0); assert.equal((s.el.innerHTML.match(/Pick the item, add it as new, or skip this line/g) || []).length, 3);
  // line 2: change to an existing item; line 3: new item with a photo; line 4: skip; line 1 quantity 5
  await clickS(s.el, 'line-pick', { 'data-line': '2' }); await fire(s.el, 'change', target({ 'data-pick': '2' }, { value: 'i2' }));
  await clickS(s.el, 'line-new', { 'data-line': '3' }); await fire(s.el, 'input', target({ 'data-nw': 'name', 'data-line': '3' }, { id: 'S_nn_3', value: 'Vanilla candle' }));
  await fire(s.el, 'change', target({ 'data-nw': 'category', 'data-line': '3' }, { value: 'Uncategorised' })); await fire(s.el, 'input', target({ 'data-nw': 'unit', 'data-line': '3' }, { id: 'S_nu_3', value: 'pc' })); await fire(s.el, 'change', target({ 'data-nw': 'cons', 'data-line': '3' }, { value: 'no' }));
  await fire(s.el, 'change', target({ 'data-sfile': 'item', 'data-line': '3' }, { files: [file()] }));
  await clickS(s.el, 'line-skip', { 'data-line': '4' }); await fire(s.el, 'input', target({ 'data-q': 'L1' }, { id: 'S_q_L1', value: '5' }));
  await clickS(s.el, 'link-use', { 'data-line': '3' }); // an empty link is refused
  await fire(s.el, 'input', target({ 'data-link': '1', 'data-line': '3' }, { id: 'S_nl_3', value: 'https://example.com/x.jpg' })); await clickS(s.el, 'link-use', { 'data-line': '3' }); assert.match(s.el.innerHTML, /cdn\.shopify\.com or down-ph\.img\.susercontent\.com/);
  await clickS(s.el, 'confirm'); // first try: the network fails
  assert.match(s.el.innerHTML, /Nothing was saved/); const c1 = s.client.calls.filter((c) => c[0] === 'inventory_receipt_confirm_v2')[0][1];
  assert.deepEqual(c1.p_lines, [{ line_no: 1, item_id: 'i1', new_item: null, qty_units: 5, skip: false }, { line_no: 2, item_id: 'i2', new_item: null, qty_units: 3, skip: false },
    { line_no: 3, item_id: null, new_item: { name: 'Vanilla candle', category: 'Uncategorised', unit: 'pc', is_consumable: false }, qty_units: 1, skip: false }, { line_no: 4, item_id: null, new_item: null, qty_units: 1, skip: true }]);
  assert.equal(c1.p_draft_id, 'dr-1'); assert.equal(c1.p_purchased_on, BOUGHT); assert.equal(c1.p_add_anyway, false); assert.match(c1.p_idempotency_key, /^stk-rcpt-\w+$/);
  await clickS(s.el, 'confirm'); const cs = s.client.calls.filter((c) => c[0] === 'inventory_receipt_confirm_v2'); assert.equal(cs.length, 2);
  assert.equal(cs[1][1].p_idempotency_key, c1.p_idempotency_key, 'a retry sends the same key: the receipt is recorded once');
  assert.match(s.el.innerHTML, /Thank you\. 3 lines added to stock/); assert.match(s.el.innerHTML, />Undo</);
  await clickS(s.el, 'confirm'); assert.equal(s.client.calls.filter((c) => c[0] === 'inventory_receipt_confirm_v2').length, 2, 'once done, the screen has no confirm to press again');
  const up = s.client.calls.find((c) => c[0] === 'fn:upload-photo')[1]; assert.deepEqual([up.purpose, up.propertyId, up.itemId, up.mimeType], ['inventory', 'prop-1', 'ni-3', 'image/jpeg']);
  assert.deepEqual(s.client.calls.find((c) => c[0] === 'inventory_item_photo_set_v1')[1], { p_item_id: 'ni-3', p_path: 'items/ni-3/p.jpg' });
  const order = s.client.calls.map((c) => c[0]).filter((n) => /^(fn:|inventory_)/.test(n)); assert.deepEqual(order, ['fn:ocr-receipt', 'inventory_receipt_draft_v1', 'inventory_receipt_confirm_v2', 'inventory_receipt_confirm_v2', 'fn:upload-photo', 'inventory_item_photo_set_v1']);
  await clickS(s.el, 'undo'); assert.deepEqual(s.client.calls.at(-1), ['inventory_receipt_undo_v1', { p_draft_id: 'dr-1' }]); assert.match(s.el.innerHTML, /back as it was/);
});
test('s110 Report supply: a receipt that cannot be read leaves the start screen; Cancel cancels the draft; confirm errors read as plain sentences; manual entry', async () => {
  const bad = supplyMount('', {}, { 'ocr-receipt': () => ({ data: { ok: false, error: 'ocr_failed' }, error: { message: 'x' } }) }); await toReview(bad);
  assert.match(bad.el.innerHTML, /could not be read/); assert.match(bad.el.innerHTML, /Take a photo of the receipt/); assert.equal(bad.client.calls.filter((c) => c[0] === 'inventory_receipt_draft_v1').length, 0);
  const s = supplyMount('', { inventory_receipt_draft_v1: () => DRAFT({ lines: [{ line_no: 1, description: 'TISSUE', qty: 1, match: { item_id: 'i1', name: 'Toilet paper', unit: 'rolls' } }] }), inventory_receipt_confirm_v2: () => ({ error: null, data: { ok: false, error: 'not_draft' } }), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) }, { 'ocr-receipt': () => ({ data: { ok: true, draft_id: 'dr-1' }, error: null }) });
  await toReview(s); await clickS(s.el, 'confirm'); assert.match(s.el.innerHTML, /already added/); await clickS(s.el, 'cancel');
  assert.deepEqual(s.client.calls.find((c) => c[0] === 'inventory_receipt_cancel_v1'), ['inventory_receipt_cancel_v1', { p_draft_id: 'dr-1' }]); assert.deepEqual(s.navs, ['#home']);
  let mfail = 1; const m = supplyMount('', { inventory_receipt_manual_v1: () => (mfail-- > 0 ? { error: { message: 'network down' }, data: null } : { error: null, data: { ok: true, draft_id: 'man-1', purchase_count: 1, new_items: [] } }), inventory_receipt_undo_v1: () => ({ error: null, data: { ok: true } }) });
  await tick(); await clickS(m.el, 'manual'); await clickS(m.el, 'inc', { 'data-id': 'M' }); await fire(m.el, 'change', target({ 'data-man': 'item' }, { value: 'i2' })); assert.match(m.el.innerHTML, /How many bottles/, 'the field is in the own unit of the item');
  assert.doesNotMatch(m.el.innerHTML, /Packs received/); await clickS(m.el, 'man-save');
  const mc = m.client.calls.find((c) => c[0] === 'inventory_receipt_manual_v1')[1]; assert.deepEqual(mc.p_lines, [{ item_id: 'i2', new_item: null, qty_units: 2 }]); assert.equal(mc.p_vendor, null); assert.match(mc.p_purchased_on, /^\d{4}-\d{2}-\d{2}$/); assert.match(mc.p_idempotency_key, /^stk-man-/);
  assert.equal(m.client.calls.filter((c) => c[0] === 'record_inventory_receipt_v1').length, 0, 'the owner-only RPC is never called');
  await clickS(m.el, 'man-save'); const mcs = m.client.calls.filter((c) => c[0] === 'inventory_receipt_manual_v1'); assert.equal(mcs.length, 2); assert.equal(mcs[1][1].p_idempotency_key, mc.p_idempotency_key, 'a retry reuses the key');
  assert.match(m.el.innerHTML, /Thank you\. 2 bottles of Hand &lt;b&gt;soap&lt;\/b&gt; added to stock/); assert.match(m.el.innerHTML, />Undo</);
  await clickS(m.el, 'undo'); assert.deepEqual(m.client.calls.at(-1), ['inventory_receipt_undo_v1', { p_draft_id: 'man-1' }]); assert.match(m.el.innerHTML, /back as it was/);
  const m2 = supplyMount('', { inventory_receipt_manual_v1: () => ({ error: null, data: { ok: true, draft_id: 'man-2' } }) }); await tick(); await clickS(m2.el, 'manual'); await clickS(m2.el, 'man-save');
  const k1 = m2.client.calls[m2.client.calls.length - 1][1].p_idempotency_key; await clickS(m2.el, 'man-save'); assert.equal(m2.client.calls.at(-1)[1].p_idempotency_key, k1);
  const m3 = supplyMount('', { inventory_receipt_manual_v1: () => ({ error: { message: 'x' }, data: null }) }); await tick(); await clickS(m3.el, 'manual'); await clickS(m3.el, 'man-save'); const ka = m3.client.calls.at(-1)[1].p_idempotency_key; await clickS(m3.el, 'inc', { 'data-id': 'M' }); await clickS(m3.el, 'man-save');
  assert.notEqual(m3.client.calls.at(-1)[1].p_idempotency_key, ka, 'a changed amount is a new entry');
  const L = loadModule('stock/S110_supply.js', makeWin()).S110_Supply.lib;
  assert.equal(L.picUrl('https://cdn.shopify.com/s/files/1/x.jpg'), 'https://cdn.shopify.com/s/files/1/x.jpg'); assert.equal(L.picUrl('http://cdn.shopify.com/x.jpg'), ''); assert.equal(L.picUrl('https://evil.example/cdn.shopify.com/x'), '');
  assert.deepEqual(clone(L.newItemIds({ new_items: ['a', 'b'] }, [{ line_no: 2, new_item: {} }, { line_no: 5, new_item: {} }])), { 2: 'a', 5: 'b' });
});

// ---------------------------------------------------------------------------------------------- 8. demo, files and house rules
test('s110 demo: laundry is a role, the fakes answer the new calls, and the admin key is absent for laundry and cleaner', async () => {
  assert.ok(D.ROLES.includes('supplies')); assert.equal(D.roleFrom('?demo&role=supplies'), 'supplies'); assert.equal(D.roleFrom('?demo&role=laundry'), 'supplies', '3.9.0: the old name opens supplies'); assert.match(D.barHtml('supplies'), /data-demo-role="supplies" aria-pressed="true">Supplies</);
  const c = (role) => D.client(role, new Date('2026-10-15T04:30:00Z'));
  assert.equal((await c('owner').rpc('kpi_tab_v1', {})).data.admin.rate.php_per_kwh, 11.25);
  for (const r of ['supplies', 'laundry', 'cleaner']) { const k = (await c(r).rpc('kpi_tab_v1', {})).data; assert.equal('admin' in k, false, r); assert.equal(D.build(r).access.role, CS.normRole(r)); }
  assert.equal((await c('laundry').rpc('current_staff_access', {})).data.role, 'supplies'); assert.equal(CS.layoutForRole(D.build('laundry').access.role), 'staff');
  assert.ok((await c('laundry').rpc('get_inventory_catalogue_v1', {})).data.items.some((i) => i.consumable));
  assert.equal((await c('admin').rpc('admin_report_blocks_v1', {})).data.length, 1); assert.equal((await c('laundry').rpc('admin_report_blocks_v1', {})).error.code, '42501');
  assert.equal((await c('owner').functions.invoke('ocr-receipt', { body: {} })).data.draft_id, 'demo-draft'); assert.equal((await c('owner').rpc('inventory_receipt_draft_v1', { p_draft_id: 'x' })).data.draft.lines.length, 3);
  const noted = []; D.onNote((m) => noted.push(m)); await c('laundry').rpc('record_inventory_usage', {}); assert.deepEqual(noted, [D.NOTE]); D.onNote(null);
});
test('s110 files and house rules: precached, no nowrap, no px font sizes, no raw colours, gaps on the scale', () => {
  const sw = read('sw.js'); for (const f of ['./kpi/K_kpi.js', './kpi/K_kpi.css', './stock/S110_supply.js']) assert.ok(sw.includes("'" + f + "'"), f);
  const html = read('index.html'); assert.match(html, /id="v-kpis"/); assert.match(html, /id="v-supply"/);
  const blk = read('styles.css').match(/\/\* s110 kpi-inventory[\s\S]*?\/\* end s110 kpi-inventory \*\//)[0];
  for (const [name, css] of [['kpi/K_kpi.css', read('kpi/K_kpi.css')], ['styles block', blk]]) {
    if (name !== 'kpi/K_kpi.css') assert.doesNotMatch(css, /white-space\s*:\s*nowrap/, name); // s128: the KPI sheet keeps its pill and two rows on one line
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, name + ': no raw hex'); assert.doesNotMatch(css, /\brgba?\(|\bhsla?\(/, name + ': no raw colours');
    assert.doesNotMatch(css, /font(-size)?\s*:[^;}]*\b\d+(\.\d+)?px/, name + ': type only through --v5-t-* tokens');
    for (const m of css.matchAll(/(?:^|[;{\s])gap\s*:\s*([^;}]+)/g)) for (const v of m[1].trim().split(/\s+/)) assert.ok(['0', '4px', '8px', '12px', '16px', '24px'].includes(v), name + ' gap ' + v);
  }
  const k = read('kpi/K_kpi.js'), s = read('stock/S110_supply.js');
  for (const src of [k, s]) assert.doesNotMatch(src, /[A-Za-z.]!(?=['" <])/, 'no exclamation mark in the copy');
  assert.equal(read('index.html').includes('\r'), false); assert.equal(k.includes('\r') || s.includes('\r'), false, 'LF line endings');
});

// ---------------------------------------------------------------------------------------------- 9. fix round: review units, cancel, photos, unmount
const PACK_CAT = { ok: true, items: [{ id: 'i1', name: 'Toilet paper', category: 'Bathroom', unit: 'rolls', consumable: true, active: true, purchaseUnit: 'pack', unitsPerPurchase: 12 },
  { id: 'i2', name: 'Hand soap', category: 'Bathroom', unit: 'bottles', consumable: true, active: true, purchaseUnit: 'box', unitsPerPurchase: 6 }, { id: 'i3', name: 'Bath towels', category: 'Linen', unit: 'pcs', consumable: false, active: true }] };
const okFns = { 'ocr-receipt': () => ({ data: { ok: true, draft_id: 'dr-1' }, error: null }) };
test('s110 review: each stepper is in the item unit, a pack size prefills packs x units and says so, changing the item recomputes', async () => {
  const s = supplyMount('', { get_inventory_catalogue_v1: () => ({ error: null, data: PACK_CAT }), inventory_receipt_draft_v1: () => DRAFT(), inventory_receipt_confirm_v2: () => ({ error: null, data: { ok: true, purchase_count: 2 } }), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) }, okFns);
  await toReview(s); let h = s.el.innerHTML;
  assert.match(h, /How many rolls/); assert.match(h, /2 packs of 12 = 24 rolls/); assert.match(h, /id="S_q_L1"[^>]*value="24"/, 'prefilled with units, not packs');
  assert.doesNotMatch(h, />Quantity</);
  await clickS(s.el, 'line-pick', { 'data-line': '2' }); await fire(s.el, 'change', target({ 'data-pick': '2' }, { value: 'i2' })); h = s.el.innerHTML;
  assert.match(h, /3 boxes of 6 = 18 bottles/); assert.match(h, /id="S_q_L2"[^>]*value="18"/); assert.match(h, /How many bottles/);
  await fire(s.el, 'change', target({ 'data-pick': '2' }, { value: 'i3' })); h = s.el.innerHTML; assert.match(h, /id="S_q_L2"[^>]*value="3"/, 'no pack size: the receipt count stands'); assert.match(h, /How many pcs/);
  await fire(s.el, 'change', target({ 'data-pick': '2' }, { value: 'i1' })); assert.match(s.el.innerHTML, /3 packs of 12 = 36 rolls/);
  await clickS(s.el, 'inc', { 'data-id': 'L1' }); assert.match(s.el.innerHTML, /adding 25 rolls/, 'an edited amount is stated');
  await clickS(s.el, 'line-skip', { 'data-line': '3' }); await clickS(s.el, 'line-skip', { 'data-line': '4' }); await clickS(s.el, 'confirm');
  assert.deepEqual(s.client.calls.find((c) => c[0] === 'inventory_receipt_confirm_v2')[1].p_lines.filter((l) => !l.skip).map((l) => [l.item_id, l.qty_units]), [['i1', 25], ['i1', 36]]);
});
test('s110 review: Cancel is off while the confirm is in flight, and leaving the review frees the draft once', async () => {
  let release; const s = supplyMount('', { inventory_receipt_draft_v1: () => DRAFT({ lines: [{ line_no: 1, description: 'TISSUE', qty: 1, match: { item_id: 'i1', name: 'Toilet paper', unit: 'rolls' } }] }), inventory_receipt_confirm_v2: () => new Promise((r) => { release = () => r({ error: null, data: { ok: true, purchase_count: 1 } }); }), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) }, okFns);
  await toReview(s); await clickS(s.el, 'confirm'); assert.match(s.el.innerHTML, /data-sact="cancel" disabled/);
  await clickS(s.el, 'cancel'); assert.equal(s.client.calls.filter((c) => c[0] === 'inventory_receipt_cancel_v1').length, 0, 'no cancel while busy'); assert.deepEqual(s.navs, []);
  s.M.unmount(); assert.equal(s.client.calls.filter((c) => c[0] === 'inventory_receipt_cancel_v1').length, 0, 'unmount while busy leaves the draft to the confirm');
  release(); await tick();
  const t = supplyMount('', { inventory_receipt_draft_v1: () => DRAFT(), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) }, okFns);
  await toReview(t); t.M.unmount(); t.M.unmount(); assert.deepEqual(t.client.calls.filter((c) => c[0] === 'inventory_receipt_cancel_v1'), [['inventory_receipt_cancel_v1', { p_draft_id: 'dr-1' }]], 'leaving the review cancels the draft, once');
  const u = supplyMount('', { inventory_receipt_draft_v1: () => DRAFT(), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) }, okFns);
  await toReview(u); await clickS(u.el, 'cancel'); u.M.unmount(); assert.equal(u.client.calls.filter((c) => c[0] === 'inventory_receipt_cancel_v1').length, 1, 'Cancel then the shell unmount cancels once');
  const v = supplyMount('', {}); await tick(); v.M.unmount(); assert.equal(v.client.calls.filter((c) => c[0] === 'inventory_receipt_cancel_v1').length, 0, 'no draft, no cancel');
});
test('s110 photos: over 20 MB is refused before decoding, the canvas is released, previews are revoked', async () => {
  let decoded = 0; const win = makeWin({ createImageBitmap: async () => { decoded++; return { width: 3000, height: 2000, close() {} }; } });
  const revoked = []; win.URL = { createObjectURL: () => 'blob:x' + revoked.length, revokeObjectURL: (u) => revoked.push(u) };
  loadModule('stock/S110_supply.js', win);
  const client = fakeClient({ get_inventory_catalogue_v1: () => ({ error: null, data: CATALOGUE }), inventory_receipt_draft_v1: () => DRAFT(), inventory_receipt_confirm_v2: () => ({ error: null, data: { ok: true, purchase_count: 1, new_items: [{ line_no: 3, item_id: 'ni-3' }] } }) }, { 'ocr-receipt': () => ({ data: { ok: true, draft_id: 'dr-1' }, error: null }), 'upload-photo': () => ({ data: { ok: true, path: 'p.jpg' }, error: null }) });
  const el = miniEl(); win.S110_Supply.mount(el, { client, role: 'laundry', sub: '', propertyId: 'prop-1', navigate() {}, toast() {} }); await tick();
  await fire(el, 'change', target({ 'data-sfile': 'receipt' }, { files: [file({ size: 21 * 1048576 })] }));
  assert.equal(decoded, 0, 'never decoded'); assert.match(el.innerHTML, /too large to open/); assert.match(el.innerHTML, /Take a photo of the receipt/); assert.equal(client.calls.filter((c) => c[0] === 'fn:ocr-receipt').length, 0);
  const canvas = win.document.createElement('canvas');
  await fire(el, 'change', target({ 'data-sfile': 'receipt' }, { files: [file({ size: 3 * 1048576 })] })); assert.equal(decoded, 1); assert.equal(canvas.width + canvas.height, 0, 'the canvas is released once the blob exists');
  await clickS(el, 'line-new', { 'data-line': '3' }); await fire(el, 'change', target({ 'data-sfile': 'item', 'data-line': '3' }, { files: [file()] })); await fire(el, 'change', target({ 'data-sfile': 'item', 'data-line': '3' }, { files: [file()] }));
  assert.equal(revoked.length, 1, 'a replaced preview is revoked'); assert.equal(canvas.width, 0);
  await clickS(el, 'line-skip', { 'data-line': '2' }); await clickS(el, 'line-skip', { 'data-line': '4' }); await clickS(el, 'confirm'); assert.equal(revoked.length, 2, 'the last preview is revoked once the stock is added');
});

// ---------------------------------------------------------------------------------------------- 9b. receipts to stock: remembered items, by itself, asked once
const KNOWN = (over) => DRAFT(Object.assign({ lines: [{ line_no: 1, description: 'BODY WASH 1 + 1 650ML', qty: 1, pack_size: 2, pack_factor: 2, remembered: true, auto: true, match: { item_id: 'i2', name: 'Hand soap', unit: 'bottles' } },
  { line_no: 2, description: 'TOILET TISSUE 12S', qty: 2, pack_size: 12, pack_factor: 12, remembered: true, auto: true, match: { item_id: 'i1', name: 'Toilet paper', unit: 'rolls' } }] }, over || {}));
const sentTo = (s, fn) => s.client.calls.filter((c) => c[0] === fn).map((c) => c[1]);
test('receipts to stock: Staff 3.11.16, shell v162, and What\u2019s new says it to everyone who can report supply', () => {
  assert.match(read('app.js'), /version: '3\.11\.16'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v162'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v162'/); assert.match(read('package.json'), /"version": "3\.11\.16"/);
  for (const r of ['owner', 'admin', 'cleaner', 'finance']) assert.equal(JSON.stringify(CS.A_whatsNew(r)).includes('Receipts remember your stock items (3.11.16)'), r !== 'finance', r);
});
test('receipts to stock: every line matched before goes in by itself, with the units a person confirmed, and Undo is offered', async () => {
  const s = supplyMount('', { inventory_receipt_draft_v1: () => KNOWN(), inventory_receipt_confirm_v2: () => ({ error: null, data: { ok: true, purchase_count: 2 } }), inventory_receipt_undo_v1: () => ({ error: null, data: { ok: true } }) }, okFns);
  await toReview(s); const c = sentTo(s, 'inventory_receipt_confirm_v2'); assert.equal(c.length, 1);
  assert.deepEqual(clone(c[0].p_lines).map((l) => [l.item_id, l.qty_units]), [['i2', 2], ['i1', 24]]); assert.equal(c[0].p_purchased_on, BOUGHT); assert.equal(c[0].p_add_anyway, false);
  const h = s.el.innerHTML; assert.match(h, /Added to stock/); assert.match(h, /These were matched before, so they went straight in/); assert.match(h, /\+2 bottles/); assert.match(h, /\+24 rolls/); assert.match(h, /Tap Undo, and the app asks next time/); assert.doesNotMatch(h, /₱|PHP/);
  await clickS(s.el, 'undo'); assert.match(s.el.innerHTML, /back as it was/);
});
test('receipts to stock: one new line, an unread date, a date over a year old or a stopped item waits for a person', async () => {
  const waits = async (over, handlers) => { const s = supplyMount('', Object.assign({ inventory_receipt_draft_v1: () => KNOWN(over) }, handlers || {}), okFns); await toReview(s); assert.equal(sentTo(s, 'inventory_receipt_confirm_v2').length, 0); assert.match(s.el.innerHTML, /Check each line/); return s.el.innerHTML; };
  const two = KNOWN().data.draft.lines;
  let h = await waits({ lines: [two[0], Object.assign({}, two[1], { auto: false })] }); assert.equal((h.match(/Remembered from last time/g) || []).length, 2, 'the match is kept, only the count is asked'); assert.doesNotMatch(h, /could not be read/); assert.ok(h.includes('value="' + BOUGHT + '"'));
  h = await waits({ purchased_on: null }); assert.match(h, /The date could not be read, so this is today/); assert.ok(h.includes('type="date"') && h.includes('value="' + NOWDAY + '"'));
  await waits({ purchased_on: CS.addDays(NOWDAY, -366) }); await waits({ purchased_on: CS.addDays(NOWDAY, 1) });
  await waits({ lines: [two[0], Object.assign({}, two[1], { match: { item_id: 'gone', name: 'Old item', unit: 'pc' } })] }); await waits({ lines: [] });
});
test('receipts to stock: a wrong year is put right on the page, and an impossible date never reaches the server', async () => {
  const s = supplyMount('', { inventory_receipt_draft_v1: () => KNOWN({ purchased_on: '2023-12-24' }), inventory_receipt_confirm_v2: () => ({ error: null, data: { ok: true, purchase_count: 2 } }) }, okFns);
  await toReview(s); const pick = (v) => fire(s.el, 'change', target({}, { id: 'S_on', value: v }));
  await pick(CS.addDays(NOWDAY, 2)); await clickS(s.el, 'confirm'); assert.equal(sentTo(s, 'inventory_receipt_confirm_v2').length, 0); assert.match(s.el.innerHTML, /Check the date/);
  await pick(''); await clickS(s.el, 'confirm'); assert.equal(sentTo(s, 'inventory_receipt_confirm_v2').length, 0);
  await pick(CS.addDays(NOWDAY, -1)); await clickS(s.el, 'confirm'); assert.equal(sentTo(s, 'inventory_receipt_confirm_v2')[0].p_purchased_on, CS.addDays(NOWDAY, -1)); assert.match(s.el.innerHTML, /Added to stock/); assert.doesNotMatch(s.el.innerHTML, /went straight in/);
});
test('receipts to stock: one that looks added already is asked about once; Add anyway sends the same key, Don\u2019t add it again frees the draft', async () => {
  const earlier = { kind: 'item', waiting: false, vendor: 'Sample <Mart>', purchased_on: BOUGHT, added_at: BOUGHT + 'T03:00:00Z', added_by: 'Demo Admin', items: [{ name: 'Hand soap', units: 2, unit: 'bottles' }] };
  const mk = async () => { const s = supplyMount('', { inventory_receipt_draft_v1: () => KNOWN(), inventory_receipt_confirm_v2: (a) => ({ error: null, data: a.p_add_anyway ? { ok: true, purchase_count: 2 } : { ok: false, error: 'already_added', earlier } }), inventory_receipt_cancel_v1: () => ({ error: null, data: { ok: true } }) }, okFns); await toReview(s); return s; };
  const s = await mk(); assert.match(s.el.innerHTML, /Already added\?/); assert.match(s.el.innerHTML, /BODY WASH/, 'the lines stay in view'); assert.doesNotMatch(s.el.innerHTML, /data-sact="confirm"/);
  await clickS(s.el, 'anyway'); const c = sentTo(s, 'inventory_receipt_confirm_v2'); assert.deepEqual(c.map((x) => x.p_add_anyway), [false, true]); assert.equal(c[0].p_idempotency_key, c[1].p_idempotency_key); assert.match(s.el.innerHTML, /Added to stock/); assert.doesNotMatch(s.el.innerHTML, /went straight in/);
  const t = await mk(); await clickS(t.el, 'cancel'); assert.equal(sentTo(t, 'inventory_receipt_cancel_v1').length, 1); assert.deepEqual(t.navs, ['#home']); assert.equal(sentTo(t, 'inventory_receipt_confirm_v2').length, 1);
  const e = CS.RM_earlier(earlier); assert.deepEqual(clone(e), { why: 'The same item was already added for this day.', what: 'Hand soap +2 bottles', when: 'Sample <Mart> · bought ' + CS.dayLabel(BOUGHT) + ' · added ' + CS.dayLabel(BOUGHT) + ' by Demo Admin' });
  assert.match(CS.RM_earlier({ kind: 'order', waiting: true }).why, /waiting for delivery/); assert.deepEqual([CS.RM_earlier({ kind: 'photo' }).why, CS.RM_earlier({ kind: 'order' }).why, CS.RM_earlier({ kind: 'parcel' }).why].map((x) => /already in stock/.test(x)), [true, true, true]); assert.equal(CS.RM_earlier(null).when, '');
});
test('receipts to stock: a pack is what was confirmed before, then the item\u2019s own, then the one read on the line', () => {
  const L = loadModule('stock/S110_supply.js', makeWin()).S110_Supply.lib, it = { id: 'x', unit: 'pc', perPack: 1 }, box = { id: 'x', unit: 'pc', perPack: 6, purchaseUnit: 'box' };
  assert.deepEqual([L.packInfo(it, 2, { matchId: 'x', factor: 3, pack: 2 }).units, L.packInfo(box, 2, { matchId: 'x', factor: null, pack: 2 }).units, L.packInfo(it, 2, { matchId: '', factor: null, pack: 2 }).units, L.packInfo(it, 2, { matchId: 'y', factor: 3, pack: null }).units, L.packInfo(it, 2).units], [6, 12, 4, 2, 2]);
  assert.equal(L.packInfo(box, 1, { matchId: 'x', factor: 2 }).text, '1 pack of 2 = 2 pcs'); assert.equal(L.packInfo(box, 1, { matchId: 'x', factor: 6 }).text, '1 box of 6 = 6 pcs');
});

// ---------------------------------------------------------------------------------------------- 10. tab bars on the sub-pages
test('s110 laundry tab bar on the guest and pay pages: Inventory where Tasks would be, from the saved role', () => {
  const store = (r) => ({ getItem: (k) => (k === 'cs_role' ? r : null), setItem() {}, removeItem() {} });
  assert.equal(CS.recalledRole(store('laundry')), 'supplies'); assert.equal(CS.recalledRole(store('supplies')), 'supplies'); // 3.9.0: a role saved by an older build reads as supplies assert.equal(CS.recalledRole(store('hacker')), ''); assert.equal(CS.recalledRole(null), '');
  const keys = [...P.P_tabs('', (n) => '', (x) => x, CS.tabKeys('laundry')).matchAll(/href="\.\.\/(#[a-z]+)"/g)].map((m) => m[1]); assert.deepEqual(keys, ['#home', '#stock']);
  assert.deepEqual([...P.P_tabs('', (n) => '', (x) => x).matchAll(/href="\.\.\/(#[a-z]+)"/g)].map((m) => m[1]), ['#home', '#calendar', '#tasks', '#kpis', '#more'], 'no role: the standard bar');
  assert.match(P.P_shell('Title', '', { icon: (n) => '', esc: (x) => x, keys: CS.tabKeys('laundry') }), /Inventory/);
  const stored = {}; CS.rememberRole({ setItem: (k, v) => { stored[k] = v; }, removeItem: (k) => { delete stored[k]; } }, 'laundry'); assert.deepEqual(stored, { cs_role: 'supplies' });
  CS.rememberRole({ setItem() {}, removeItem: (k) => { delete stored[k]; } }, ''); assert.deepEqual(stored, {});
  // the real guest page, run against a window with a saved laundry role (no Supabase: the page draws its shell and stops)
  const root = { innerHTML: '' }, win = { CS, ICON: (n) => '<i data-i="' + n + '"></i>', localStorage: store(null), sessionStorage: store('laundry'), location: { hash: '#x', search: '' }, document: { getElementById: () => root } };
  win.window = win; const ctx = vm.createContext(win); vm.runInContext(read('guest/guest-lib.js'), ctx); vm.runInContext(read('guest/guest.js'), ctx);
  assert.deepEqual([...root.innerHTML.matchAll(/class="tab" href="\.\.\/(#[a-z]+)"/g)].map((m) => m[1]), ['#home', '#stock']); assert.match(root.innerHTML, />Inventory</);
  assert.match(read('pay/pay.js'), /keys: tabKeys\(\)/); assert.doesNotMatch(read('pay/C_admin.js'), /tabKeys|recalledRole/, 'the admin pay page touches no storage (payout hygiene)');
  assert.match(read('app.js'), /CS\.rememberRole\(store\('sessionStorage'\), state\.access\.role\)/);
});

// ---------------------------------------------------------------------------------------------- 11. Amendment 1: internet outages and the admin month
test('s110 KPIs: Internet outages row for every role, from utility.internet_cuts; no row on an older server', async () => {
  for (const role of ['cleaner', 'owner']) {
    const { html } = await kpiScreen(role, KPI(true)); assert.match(html, /Internet outages/, role); assert.match(html, /K_ic-purple/); assert.match(html, /data-i="wifioff"/);
    assert.match(html, /<b>2<\/b><span>3\sh total<\/span>/, role + ': count and hours');
  }
  const none = KPI(false); delete none.utility.internet_cuts; assert.doesNotMatch((await kpiScreen('cleaner', none)).html, /Internet outages/);
  const zero = KPI(false); zero.utility.internet_cuts = { count: 0, hours: 0 }; assert.match((await kpiScreen('cleaner', zero)).html, /Internet outages[\s\S]*?<b>0<\/b><span>none<\/span>/);
  assert.match(read('kpi/K_kpi.css'), /\.K_ic-purple \{[^}]*var\(--v5-tier-regular-t\)/);
});
test('s110 Admin segment: the month at a glance for owner, admin and finance only; unknown values read Not yet; nothing for the others', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const a = adminKpi(role); await tick(); await clickK(a.el, 'seg', { 'data-seg': 'admin' }); const h = a.el.innerHTML;
    assert.match(h, /Net this month so far[\s\S]*₱38,420/, role); assert.match(h, /Revenue ₱61,900, costs ₱23,480/);
    assert.match(h, /Occupancy[\s\S]*73%[\s\S]*22\u00a0of\u00a030/); assert.match(h, /Per night[\s\S]*₱2,814[\s\S]*average/); assert.match(h, /Direct[\s\S]*41%[\s\S]*of nights/); // 3.11.0 (board KpiAfter): the short labels of the one figure row
    assert.ok(h.indexOf('K_net') < h.indexOf('What a month costs'), 'the glance comes first');
  }
  const part = KPI(true); part.admin = { net_month: null, occupancy: null, adr: null, direct_share: null }; const p = adminKpi('finance', { kpi_tab_v1: () => ({ error: null, data: part }) }); await tick(); await clickK(p.el, 'seg', { 'data-seg': 'admin' });
  assert.equal((p.el.innerHTML.match(/Not yet/g) || []).length >= 4, true, 'null is Not yet'); assert.doesNotMatch(p.el.innerHTML, /\b0%|₱0\b/, 'never a made-up zero');
  const sparse = KPI(true); delete sparse.admin.occupancy; delete sparse.admin.direct_share; delete sparse.admin.net_month; const sp = adminKpi('owner', { kpi_tab_v1: () => ({ error: null, data: sparse }) }); await tick(); await clickK(sp.el, 'seg', { 'data-seg': 'admin' });
  assert.doesNotMatch(sp.el.innerHTML, /Net this month|Occupancy|Direct</, 'a key the server did not send draws nothing'); assert.match(sp.el.innerHTML, /Per night/);
  const K = loadModule('kpi/K_kpi.js', makeWin()).K_Kpi.lib;
  for (const role of ['cleaner', 'laundry', 'inspector', 'maintenance']) { assert.equal(K.normalize(KPI(true), role).admin, null, role); }
  assert.deepEqual(clone(K.normalize(KPI(true), 'finance').admin.occupancy), { pct: 0.73, sold: 22, sellable: 30 });
  for (const role of ['cleaner']) {
    const { html } = await kpiScreen(role, KPI(true)); assert.doesNotMatch(html, /₱|Net this month|Occupancy|Average rate|Direct bookings|38,420|2,814/, role + ': no money anywhere');
    const c = adminKpi(role); await tick(); await clickK(c.el, 'seg', { 'data-seg': 'admin' }); assert.doesNotMatch(c.el.innerHTML, /₱|Net this month|Occupancy/, role);
  }
});

test('s110 final review: specific words for not_found / no_lines; pack math without a purchase-unit name; plural units', () => {
  const L = loadModule('stock/S110_supply.js', makeWin()).S110_Supply.lib;
  assert.match(L.errText(null, { error: 'not_found' }), /no longer open/);
  assert.match(L.errText(null, { error: 'no_lines' }), /at least one line/);
  const p = L.packInfo({ unit: 'roll', perPack: 12 }, 2);
  assert.deepEqual([p.packed, p.units], [true, 24]); assert.equal(p.text, '2 packs of 12 = 24 rolls');
  assert.equal(L.packInfo({ unit: 'box', purchaseUnit: 'case', perPack: 6 }, 1).text, '1 case of 6 = 6 boxes');
  assert.equal(L.packInfo({ unit: 'pc', perPack: 1 }, 3).packed, false);
});
