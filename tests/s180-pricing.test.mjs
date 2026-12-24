// Staff 3.11.6: the Pricing tab (#pricing): a price for a night, the rate card and the advisor. Every write goes through the server's own functions; nothing is saved by looking or typing.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read, boot, baseHandlers } from './_a_harness.mjs';
const require = createRequire(import.meta.url), L = require('../pricing/PR_lib.js');
const TODAY = '2026-12-24', PROP = 'prop-1', J = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
const TIERS = [[2, 5], [5, 10], [7, 15], [14, 20], [28, 25]].map(([min_nights, pct]) => ({ min_nights, pct }));
const promo = (id, a, b, p, name) => ({ id, name: name || 'Special rate', first_night: a, last_night: b, nightly_rate: p, active: true, updated_at: '2026-12-20T00:00:00Z' });

// ---- a server in memory with the rules of the real one: owner or admin, no two active prices on one night, a 3 letter name
function server(o = {}) {
  const s = { calls: [], rows: (o.rows || []).map((r) => ({ ...r })), card: { base: 1780, tiers: TIERS }, up: null, bnb: null, n: 0, fail: o.fail || {}, role: o.role || 'owner' };
  const no = (m, code) => ({ data: null, error: { message: m, code: code || '22023' } });
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]); if (s.fail[n] && s.fail[n](a, s)) return Promise.resolve(no('network'));
    if (/^(pricing_desk_v1|booking_policy_set_v1)$/.test(n)) return Promise.resolve(no('Could not find the function', 'PGRST202')); // a server from before part two: the tab works as it did (s181 has the new one)
    if (n === 'get_rate_card_v1') return Promise.resolve({ data: { base: s.card.base, currency: 'PHP', tiers: s.card.tiers, deposit_pct: 100, promotions: s.rows.filter((r) => r.active && r.last_night >= TODAY), upcoming: s.up ? [s.up] : [] } });
    if (n === 'price_advisor_inputs_v1') return Promise.resolve({ data: { months: [{ month: '2026-12-01', days: 31, held_nights: 1, ly_month: '2025-12-01', ly_days_covered: 31, ly_airbnb_nights: 10, ly_direct_nights: 5, ly_held_nights: 1, ly_stays: 6, ly_paid_nights: 10, ly_payout_total: 15000 }], airbnb_fee: { rate: 0.03 }, expenses: { months_covered: 6, window_end: '2026-12-23', categories: [{ category: 'cleaning', total: 18000, rows: 20, estimate_total: 0 }, { category: 'guest_refund', total: 600, rows: 1, estimate_total: 0 }] } } });
    if (!/^(owner|admin)$/.test(s.role)) return Promise.resolve(no('denied', '42501'));
    if (n === 'publish_rate_card_v1') { if (a.p_effective_from > TODAY) s.up = { base: a.p_base, tiers: a.p_tiers, effective_from: a.p_effective_from }; else s.card = { base: a.p_base, tiers: a.p_tiers }; return Promise.resolve({ data: { ok: true } }); }
    const row = s.rows.find((r) => r.id === a.p_id);
    if (n === 'end_rate_promotion_v1') { if (!row || !row.active) return Promise.resolve(no('not found')); row.active = false; return Promise.resolve({ data: null }); }
    if (a.p_name.length < 3 || a.p_last_night < TODAY || a.p_first_night > a.p_last_night) return Promise.resolve(no('invalid'));
    if (s.rows.some((r) => r.active && r !== row && r.first_night <= a.p_last_night && a.p_first_night <= r.last_night)) return Promise.resolve(no('conflicting key value violates exclusion constraint', '23P01'));
    const to = row || { id: 'n' + ++s.n, active: true }; Object.assign(to, { name: a.p_name, first_night: a.p_first_night, last_night: a.p_last_night, nightly_rate: a.p_nightly_rate }); if (!row) s.rows.push(to); return Promise.resolve({ data: to.id });
  };
  s.from = (t) => { const q = { then: (ok, no2) => Promise.resolve({ data: t === 'rate_promotions' ? J(s.rows) : t === 'app_settings' && s.bnb ? [s.bnb] : [], error: null }).then(ok, no2), upsert: (v) => { s.calls.push(['upsert', J(v)]); s.bnb = v; return Promise.resolve({ data: null, error: null }); } }; for (const k of ['select', 'eq', 'in', 'order', 'limit']) q[k] = () => q; return q; };
  s.live = () => s.rows.filter((r) => r.active).map((r) => [r.first_night, r.last_night, r.nightly_rate]).sort();
  s.writes = () => s.calls.filter((c) => /save_|end_|publish_|upsert/.test(c[0])).map((c) => c[0]);
  return s;
}
function screen(role = 'owner', o = {}) {
  const srv = o.srv || server({ role, ...o }), on = {}, store = o.store || {}, subs = [], win = { PR_LIB: L, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } };
  vm.runInNewContext(read('pricing/PR_offers.js') + read('pricing/PR_pricing.js'), { window: win, Promise, setTimeout, clearTimeout, Date, JSON, Math, Number, String, Array, Object, isFinite, document: { activeElement: null } });
  const parts = {}, el = { innerHTML: '', contains: () => false, addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; }, querySelector: (q) => (parts[q] ||= {}) };
  const mount = () => win.PR_Pricing.mount(el, { role, sub: o.sub || '', client: srv, propertyId: PROP, today: TODAY, now: () => 1766543000000, setSub: (x) => subs.push(x), toast() {}, pub: (p) => Promise.resolve(p === 'availability' ? o.booked || [{ checkin_date: '2027-01-08', checkout_date: '2027-01-10' }] : { security_deposit: 800, stay_times: { early_fee_per_hour: 100, late_fee_per_hour: 200 } }) });
  mount();
  const act = (a, v) => on.click({ target: { closest: () => ({ disabled: false, getAttribute: (k) => (k === 'data-pr' ? a : k === 'data-v' ? v : null) }) } });
  return { srv, el, on, act, win, store, subs, parts, mount, P: win.PR_Pricing, S: () => win.PR_Pricing._state(), type: (id, value) => on.input({ target: { id, value } }), text: () => el.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
}

test('a stay is priced as the server prices it: own nights at their price with no discount, other nights by the length of the stay, the card of the check-in day', () => {
  const card = { base: 1780, tiers: TIERS, upcoming: [{ base: 2000, tiers: [], effective_from: '2027-02-01' }] }, own = [promo('a', '2027-01-15', '2027-01-16', 2050)];
  const q = (a, b) => { const x = L.quote(card, own, a, b); return [x.total, x.pct, x.mine]; };
  assert.deepEqual(q('2027-01-10', '2027-01-11'), [1780, 0, 0]); assert.deepEqual(q('2027-01-10', '2027-01-12'), [3382, 5, 0]);
  assert.deepEqual(q('2027-01-15', '2027-01-17'), [4100, 5, 2]); assert.deepEqual(q('2027-01-14', '2027-01-17'), [5791, 5, 2]); assert.deepEqual(q('2027-01-31', '2027-02-02'), [3382, 5, 0]); assert.deepEqual(q('2027-02-01', '2027-02-03'), [4000, 0, 0]);
});

test('saving over prices already set: rows that are in the way are ended or cut first, and the way back restores every night', () => {
  const rows = [promo('a', '2027-01-10', '2027-01-20', 2000, 'Long one'), promo('b', '2027-01-22', '2027-01-22', 1500)], srv = server({ rows });
  const run = (steps) => steps.reduce((p, s) => p.then(async (d) => { const r = await srv.rpc(s.op === 'end' ? 'end_rate_promotion_v1' : 'save_rate_promotion_v1', s.op === 'end' ? { p_id: s.id } : { p_id: s.id || null, p_name: s.n, p_first_night: s.a, p_last_night: s.b, p_nightly_rate: s.p }); assert.equal(r.error, undefined, JSON.stringify([s, r.error])); s.newId = s.id || r.data; return d.concat(s); }), Promise.resolve([]));
  const want = {}; L.range('2027-01-14', '2027-01-15').concat('2027-01-22').forEach((d) => { want[d] = { p: 2100, n: 'Festival rate' }; });
  return run(L.plan(rows, want, TODAY)).then((done) => {
    assert.deepEqual(srv.live(), [['2027-01-10', '2027-01-13', 2000], ['2027-01-14', '2027-01-15', 2100], ['2027-01-16', '2027-01-20', 2000], ['2027-01-22', '2027-01-22', 2100]]);
    return run(L.back(done));
  }).then(() => assert.deepEqual(srv.live(), [['2027-01-10', '2027-01-20', 2000], ['2027-01-22', '2027-01-22', 1500]]));
});

test('suggestions follow the rules and the limits; the Holy Week nights are worked out', () => {
  const o = { card: { base: 1780, tiers: [] }, rules: { won: 1, w: 10, hon: 1, h: 15, lon: 1, l: 10, bon: 1, b: 5, hol: L.HOL }, lim: { lo: 1500, hi: 2000 }, today: TODAY, taken: { '2027-01-20': 1 } }, s = (d) => { const x = L.suggest(d, o); return [x.p, x.why.join('+')]; };
  assert.deepEqual(s('2027-01-15'), [1960, 'Weekend']); assert.deepEqual(s('2026-12-31'), [2000, 'New Year']); assert.deepEqual(s('2027-01-12'), [1780, '']); assert.deepEqual(s('2027-01-19'), [1870, 'Beside a booking']); assert.deepEqual(s('2026-12-26'), [1780, 'Weekend+Still open']);
  assert.equal(L.easter(2027), '2027-03-28'); assert.equal(L.onHol(L.HOL, '2027-03-25').n, 'Holy Week'); assert.equal(L.onHol(L.HOL, '2027-03-28'), null);
});

test('who sees what: owner and admin all three parts, finance the advisor only, nobody else', async () => {
  for (const r of ['cleaner', 'supplies', 'inspector', undefined]) { const s = screen(r ?? '', { role: r }); await settle(); assert.match(s.el.innerHTML, /Not available for your role/); assert.equal(s.srv.calls.length, 0); }
  const f = screen('finance'); await settle(); assert.match(f.el.innerHTML, /What a night should cost/); assert.doesNotMatch(f.el.innerHTML, /role="tablist"|data-pr="use"|PR_cal/);
  for (const r of ['owner', 'admin']) { const s = screen(r); await settle(); assert.match(s.el.innerHTML, /Calendar<\/button>[^]*Rates and offers<\/button>[^]*Advisor<\/button>/); assert.deepEqual(s.srv.writes(), [], 'opening it changes nothing'); }
});

test('pricing two nights: booked nights cannot be picked, the total is shown before and after, Save writes one price, Undo takes it away', async () => {
  const none = screen(); await settle(); none.act('next'); assert.doesNotMatch(none.el.innerHTML, /, suggested/, 'it starts with no price idea');
  const s = screen('owner', { store: { cs_pricing_v1: '{"w":12,"won":1}' } }); await settle(); s.act('next'); assert.match(s.el.innerHTML, /data-v="2027-01-08" disabled[^>]*aria-label="Fri 8 Jan, booked"/); assert.match(s.el.innerHTML, /aria-label="Sat 16 Jan, ₱1,780, suggested ₱1,990"/); // switched on, the weekend rule starts with Saturday only
  s.act('day', '2027-01-15'); s.act('day', '2027-01-16'); assert.match(s.text(), /2 nights Fri 15 Jan to Sat 16 Jan/); assert.match(s.text(), /5% stay discount included ₱3,382/);
  s.type('PR_val', '2,050'); assert.match(s.parts['#PR_btn'].innerHTML, /Save ₱2,050 for 2 nights/); assert.match(s.parts['#PR_pay'].innerHTML, /After you save[^]*₱4,100/); assert.deepEqual(s.srv.writes(), [], 'typing saves nothing');
  s.act('save'); await settle(); assert.deepEqual(s.srv.live(), [['2027-01-15', '2027-01-16', 2050]]);
  const w = s.srv.calls.find((c) => c[0] === 'save_rate_promotion_v1')[1]; assert.deepEqual([w.p_property_id, w.p_name, w.p_id], [PROP, 'Seasonal rate', null]); assert.ok(w.p_reason.length >= 3);
  assert.match(s.text(), /Saved ₱2,050 for 2 nights\. The site and Cassy use it within a minute\. Undo/); s.act('undo'); await settle(); assert.deepEqual(s.srv.live(), []); assert.match(s.text(), /The old prices are back/);
});

test('no blank price and none outside the limits; a stay across a booking cannot be picked', async () => {
  const s = screen(); await settle(); s.act('next'); s.act('day', '2027-01-15');
  for (const [v, re] of [['', null], ['0', /Type a price in pesos/], ['abc', /Type a price in pesos/], ['178', /₱178 is under your lowest price/], ['17800', /₱17,800 is over your highest price/]]) { s.type('PR_val', v); assert.match(s.parts['#PR_btn'].innerHTML, / disabled>Save this price/, v); if (re) assert.match(s.parts['#PR_bad'].innerHTML, re); s.act('save'); }
  await settle(); assert.deepEqual(s.srv.writes(), []); s.act('clear'); s.act('day', '2027-01-07'); s.act('day', '2027-01-11'); assert.equal(s.S().a, '2027-01-11', 'a new first night, not a run over the booked ones');
});

test('nights that already have a price are kept unless Replace is chosen; Back to the standard rate removes them', async () => {
  const s = screen('admin', { rows: [promo('a', '2027-01-15', '2027-01-15', 2200, 'Tuna weekend')] }); await settle(); s.act('next'); s.act('day', '2027-01-15'); s.act('day', '2027-01-16'); s.type('PR_val', '2000');
  assert.match(s.parts['#PR_bad'].innerHTML, /1 night already has your price, ₱2,200/); s.act('save'); await settle(); assert.deepEqual(s.srv.live(), [['2027-01-15', '2027-01-15', 2200], ['2027-01-16', '2027-01-16', 2000]]);
  s.act('day', '2027-01-15'); s.act('day', '2027-01-16'); s.type('PR_val', '1900'); s.act('rep', '1'); s.act('save'); await settle(); assert.deepEqual(s.srv.live(), [['2027-01-15', '2027-01-16', 1900]]);
  s.act('day', '2027-01-15'); s.act('std'); await settle(); assert.deepEqual(s.srv.live(), [['2027-01-16', '2027-01-16', 1900]]);
});

test('half a change is never left behind: when a later step fails, the steps before it are put back and it says nothing was saved', async () => {
  const s = screen('owner', { rows: [promo('a', '2027-01-15', '2027-01-16', 2200)], fail: { save_rate_promotion_v1: (a) => a.p_nightly_rate === 1900 } }); await settle(); s.act('next'); s.act('day', '2027-01-15'); s.act('day', '2027-01-16'); s.type('PR_val', '1900'); s.act('rep', '1'); s.act('save'); await settle();
  assert.deepEqual(s.srv.live(), [['2027-01-15', '2027-01-16', 2200]]); assert.match(s.text(), /Nothing was saved/); assert.doesNotMatch(s.el.innerHTML, /data-pr="undo"/);
});

test('new rates are a draft: nothing leaves until Publish, a reason is needed, the old card comes back with Undo', async () => {
  const s = screen('owner', { sub: 'rates' }); await settle(); assert.match(s.el.innerHTML, /id="PR_live" hidden/); assert.match(s.text(), /Early check-in[^₱]*₱100[^₱]*₱200[^₱]*₱800/);
  s.type('PR_base', '1,850'); s.type('PR_t0', '6'); assert.match(s.parts['#PR_pub'].innerHTML, /₱1,780 → ₱1,850[^]*2 nights or more[^]*5% → 6%/); s.act('publish'); assert.deepEqual(s.srv.writes(), [], 'no reason yet');
  s.type('PR_reason', 'New rate'); s.act('publish'); await settle(); const w = s.srv.calls.find((c) => c[0] === 'publish_rate_card_v1')[1];
  assert.deepEqual([w.p_base, w.p_tiers[0], w.p_tiers.length, w.p_effective_from, w.p_reason, w.p_deposit_pct, w.p_property_id], [1850, { min_nights: 2, pct: 6 }, 5, TODAY, 'New rate', 100, PROP]); assert.match(w.p_idempotency_key, /^.{16,160}$/);
  assert.equal(s.srv.card.base, 1850); s.act('undo'); await settle(); assert.deepEqual(s.srv.card, { base: 1780, tiers: TIERS });
  for (const [b, re] of [['', /standard rate in pesos/], ['178', /between your lowest and highest/]]) { s.type('PR_base', b); assert.match(s.parts['#PR_pub'].innerHTML, re); }
});

test('a draft survives a look at another screen and is gone after sign-out; a price being saved holds the screen', async () => {
  const s = screen('owner', { sub: 'rates' }); await settle(); s.type('PR_base', '1900'); s.P.unmount(); assert.equal(s.el.innerHTML, ''); s.mount(); await settle(); assert.match(s.el.innerHTML, /value="1900"/); s.P.reset(); s.mount(); await settle(); assert.match(s.el.innerHTML, /value="1,780"/);
  const c = screen(); await settle(); c.act('next'); c.act('day', '2027-01-15'); c.type('PR_val', '2000'); c.act('save'); assert.equal(c.P.canLeave(), false); await settle(); assert.equal(c.P.canLeave(), true);
});

test('the advisor: what a night must cost, and its button only fills the draft', async () => {
  const s = screen('owner', { sub: 'advisor', store: { 'cascade.priceAdvisor.v1': '{"minPrice":"1500","maxPrice":"2400"}' } }); await settle(); assert.match(s.text(), /Monthly costs Average of the last 6 full months ₱3,000/); assert.match(s.text(), /Lowest price|Limits/); assert.match(s.el.innerHTML, /id="PR_elo"[^>]*value="1,500"/);
  s.type('PR_keep', '25,000'); assert.match(s.parts['#PR_nb'].innerHTML, /₱1,910 a night/); s.act('use', '1910'); assert.equal(s.S().tab, 'rates'); assert.equal(s.S().draft.base, '1910'); assert.deepEqual(s.srv.writes(), []); assert.deepEqual(s.subs, ['rates']);
});

test('in the app: the two Today tiles and the old dashboard addresses open the tab; finance opens the advisor; staff keep out', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const h = (await boot({ role, hash: '#home', handlers: baseHandlers(role) })).els['v-home'].innerHTML; assert.equal(h.includes('href="#pricing"'), role !== 'finance', role); assert.ok(h.includes('href="#pricing/advisor"'), role); assert.doesNotMatch(h, /door\/dashboard\/pricing/);
  }
  const app = read('app.js'); assert.match(app, /pricing: \{ src: 'pricing\/PR_pricing\.js'[^\n]*roles: \['owner', 'admin', 'finance'\]/); assert.match(app, /parts\[2\] === 'pricing'[^\n]*'#pricing\/advisor' : '#pricing'/); assert.match(read('index.html'), /id="v-pricing"/);
});
