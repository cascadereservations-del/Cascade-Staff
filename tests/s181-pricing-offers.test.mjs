// Staff, Pricing part two: promotions, guest tiers, discounts that wait for a yes, Automatic, editable fees and limits, loss warnings. Every figure here is made up; a server in memory answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read, boot, baseHandlers } from './_a_harness.mjs';
const require = createRequire(import.meta.url), L = require('../pricing/PR_lib.js');
const TODAY = '2026-12-24', PROP = 'prop-1', J = (x) => JSON.parse(JSON.stringify(x)), ALL = [0, 1, 2, 3, 4, 5, 6];
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };
const TIERS = [[2, 5], [5, 10], [7, 15], [14, 20], [28, 25]].map(([min_nights, pct]) => ({ min_nights, pct })), CARD = { base: 1780, tiers: TIERS }, COSTS = { from: '2026-09-01', to: '2026-11-30', stays: 24, nights: 46, stay: 640, night: 190, month: 1800, airbnb: 1500, sells: [0.6, 0.4, 0.5, 0.6, 0.5, 0.8, 0.9] };
const SET = { discounts_on: true, tiers: { returning: { on: false, pct: 0 }, regular: { on: true, pct: 3 }, vip: { on: true, pct: 5 } }, tier_max: 5, auto_tiers: ['vip'], lo: 1300, hi: 2400, mode: 'suggest', weekend: { on: true, pct: 10, days: [6] }, holiday: { on: true, pct: 0 }, soon: { on: false, pct: 10, days: 2 }, beside: { on: false, pct: 5 }, holidays: [{ n: 'New Year', a: '12-30', b: '01-01' }] };
const offer = (o = {}) => ({ id: 'o1', name: 'Quiet nights saver', kind: 'pct', amount: 10, stay_nights: null, pay_nights: null, first_night: '2027-01-05', last_night: '2027-02-28', weekdays: [1, 4], audience: 'everyone', min_nights: 1, tell_guests: true, active: true, ...o });
const disc = (o = {}) => ({ id: 'd1', booking_id: 'b1', guest: 'Sample Guest D', label: 'Regular 3%', source: 'tier', tier: 'regular', amount: 153, held: false, checkin: '2026-12-29', checkout: '2027-01-01', nights: 3, total: 5073, stays: 4, confirmed: true, status: 'waiting', by_itself: false, ...o });

function server(o = {}) {
  const s = { calls: [], role: o.role || 'owner', set: { ...J(SET), ...(o.set || {}) }, fees: { deposit: 800, early: 100, late: 200 }, offers: J(o.offers || []), disc: J(o.disc || []), costs: o.costs === undefined ? COSTS : o.costs, card: J(CARD), fail: o.fail || {}, bnb: null };
  const w = (f) => J(s.disc.filter(f));
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]); const ok = (data) => Promise.resolve({ data }); if (s.fail[n] && s.fail[n](a)) return ok({ ok: false, field: 'x' });
    if (n === 'get_rate_card_v1') return ok({ ...s.card, promotions: [], upcoming: [], auto: s.set.mode === 'auto' && s.set.weekend.on ? { '2027-01-09': 1960 } : {} });
    if (n === 'price_advisor_inputs_v1') return ok({ months: [], expenses: { months_covered: 3, window_end: TODAY, categories: [] }, airbnb_fee: { rate: 0.03 } });
    if (n === 'pricing_desk_v1') return ok({ ok: true, settings: J(s.set), costs: s.costs, auto_preview: s.set.weekend.on ? { '2027-01-09': 1960, '2027-01-16': 1960 } : {}, fees: { ...s.fees, can_edit: s.role === 'owner' }, offers: s.role === 'finance' ? null : J(s.offers), discounts: s.role === 'finance' ? null : { ok: true, waiting: w((d) => d.status === 'waiting'), to_send: w((d) => d.status === 'due' && d.confirmed), coming: w((d) => d.status === 'due' && !d.confirmed), answered: w((d) => /offer|declined|sent/.test(d.status)) } });
    if (n === 'pricing_settings_save_v1') { Object.assign(s.set, J(a.p_changes)); return ok({ ok: true }); }
    if (n === 'booking_policy_set_v1') { s.fees[{ deposit_required: 'deposit', early_fee_per_hour: 'early', late_fee_per_hour: 'late' }[a.p_key]] = a.p_value; return ok({ ok: true }); }
    if (n === 'guest_offer_save_v1') { s.offers.push({ ...a.p_offer, id: 'n1', active: true }); return ok({ ok: true }); }
    if (n === 'guest_offer_switch_v1') { s.offers.find((x) => x.id === a.p_id).active = a.p_on; return ok({ ok: true }); }
    if (n === 'booking_discount_decide_v1') { if (s.answer) return ok(s.answer); s.disc.find((x) => x.id === a.p_id).status = { refund: 'due', offer: 'offer', no: 'declined', reopen: 'waiting' }[a.p_answer]; return ok({ ok: true }); }
    if (n === 'booking_discount_sent_v1') { s.disc.find((x) => x.id === a.p_id).status = 'sent'; return ok({ ok: true }); }
    if (n === 'publish_rate_card_v1') { s.card = { base: a.p_base, tiers: a.p_tiers }; return ok({ ok: true }); } return ok(null);
  };
  s.from = () => { const q = { then: (ok, no) => Promise.resolve({ data: [], error: null }).then(ok, no), upsert: () => q }; for (const k of ['select', 'eq', 'in', 'order', 'limit']) q[k] = () => q; return q; };
  s.wrote = () => s.calls.filter((c) => /_(save|switch|set|decide|sent)_v1$|publish/.test(c[0])); return s;
}
function screen(o = {}) {
  const srv = server(o), on = {}, store = o.store || {}, titles = [], win = { PR_LIB: L, scrollTo() {}, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } };
  vm.runInNewContext(read('pricing/PR_offers.js') + read('pricing/PR_pricing.js'), { window: win, Promise, setTimeout, clearTimeout, Date, JSON, Math, Number, String, Array, Object, isFinite, document: { activeElement: null } });
  const parts = {}, el = { innerHTML: '', contains: () => false, addEventListener: (k, f) => { on[k] = f; }, removeEventListener() {}, querySelector: (q) => (parts[q] ||= {}) };
  win.PR_Pricing.mount(el, { role: srv.role, sub: o.sub || '', client: srv, propertyId: PROP, today: TODAY, now: () => 1766543000000, setSub() {}, setTitle: (t) => titles.push(t), toast() {}, tierWhen: (t) => ({ returning: 'from the 2nd stay', regular: '4 stays or 10 nights', vip: '7 stays or 20 nights' })[t], pub: (p) => Promise.resolve(p === 'availability' ? [] : { security_deposit: 800 }) });
  const act = (a, v) => on.click({ target: { closest: () => ({ disabled: false, getAttribute: (k) => (k === 'data-pr' ? a : k === 'data-v' ? v : null) }) } });
  const type = (id, value) => on.input({ target: { id, value } });
  return { srv, el, act, type, parts, titles, store, S: () => win.PR_Pricing._state(), text: () => el.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
}

test('what comes off a stay is the server\u2019s sum, to the peso', () => {
  const ns = (n) => L.quote(CARD, [], '2027-01-11', L.add('2027-01-11', n)).nights, off = (x) => x.off;
  assert.deepEqual([2, 3].map((n) => off(L.tierOff(3, ns(n), 1300))), [102, 153]); assert.deepEqual([2, 3, 7].map((n) => off(L.tierOff(5, ns(n), 1300))), [170, 255, 532]);
  const free = L.offerOff(offer({ kind: 'free', amount: null, stay_nights: 7, pay_nights: 6, weekdays: ALL }), ns(7), 1300); assert.deepEqual([free.off, free.held, free.raw], [1491, true, 1513], '7 for 6 stops at the lowest price, 9,100');
  assert.equal(off(L.offerOff(offer({ weekdays: ALL }), ns(3), 1300)), 507); assert.equal(off(L.offerOff(offer({ weekdays: ALL }), ns(28), 1300)), 0, '28 nights are the host\u2019s to price'); assert.equal(off(L.offerOff(offer({ min_nights: 4, weekdays: ALL }), ns(3), 1300)), 0);
  const own = L.quote(CARD, [{ first_night: '2027-01-11', last_night: '2027-01-12', nightly_rate: 2000 }], '2027-01-11', '2027-01-13').nights; assert.equal(off(L.tierOff(5, own, 1300)), 0, 'a night with his own price never gets a discount');
  assert.equal(L.quote({ ...CARD, auto: { '2027-01-09': 1960 } }, [], '2027-01-08', '2027-01-10').total, 1691 + 1862, 'Automatic moves the night, the stay discount still comes off');
});

test('Suggest and Automatic: the weekend nights he picked, a holiday takes the bigger raise, inside the limits', () => {
  const p = (d, r = {}) => L.suggest(d, { card: CARD, rules: { won: 1, w: 10, wd: [6], hon: 1, h: 0, lon: 0, l: 10, bon: 0, b: 5, hol: [{ n: 'Fiesta', a: '01-08', b: '01-09' }], ...r }, lim: { lo: 1300, hi: 2400 }, today: TODAY, taken: {} }).p;
  assert.deepEqual([p('2027-01-08'), p('2027-01-09'), p('2027-01-16')], [1780, 1960, 1960]); assert.deepEqual([p('2027-01-08', { h: 15 }), p('2027-01-09', { h: 15 })], [2050, 2050]); assert.equal(p('2027-01-09', { w: 50 }), 2400);
});

test('a promotion is checked to its last night, also where a lower rate starts months in', () => {
  const x = { card: { ...CARD, upcoming: [{ effective_from: '2027-04-01', base: 1400, tiers: CARD.tiers }] }, promos: [], lo: 1000, today: TODAY, costs: COSTS, taken: {} }, o = offer({ amount: 5, weekdays: ALL, first_night: '2027-01-04', last_night: '2027-04-10' });
  assert.equal(L.offerCheck({ ...o, last_night: '2027-02-28' }, x).bad, null); const c = L.offerCheck(o, x); assert.ok(c.bad, 'the nights in April'); assert.ok(c.bad.a >= '2027-04-01', c.bad.a);
});

test('the warnings: a loss first, then less than Airbnb, and a safer figure', () => {
  const x = { card: CARD, promos: [], lo: 1300, today: TODAY, costs: COSTS, taken: {} };
  assert.deepEqual([L.worth(800, 1, COSTS).kind, L.worth(1335, 1, COSTS).kind, L.worth(1602, 1, COSTS).kind, L.worth(1335, 1, null)], ['lose', 'less', '', null]);
  assert.equal(L.offerCheck(offer(), x).bad, null); const wk = offer({ amount: 25, weekdays: [5, 6] }), c = L.offerCheck(wk, x); assert.deepEqual([c.bad.w.kind, c.bad.n, c.bad.now], ['less', 1, 1335]); assert.deepEqual([L.safer(wk, x).amount, L.safer(wk, x).ex.now], [10, 1602]);
  assert.equal(L.offerCheck(offer({ amount: 60, weekdays: ALL }), { ...x, lo: 500 }).bad.w.kind, 'lose');
});

test('every group starts closed with its figure on the row; a warning still shows there and on the calendar', async () => {
  const s = screen({ sub: 'rates', offers: [offer(), offer({ id: 'o2', name: 'Weekend saver', amount: 25, weekdays: [5, 6] })] }); await settle();
  assert.doesNotMatch(s.el.innerHTML, /<details class="PR_R"[^>]* open/); for (const w of [/Nightly rate 2 nights or more: 5% to 25% off ₱1,780/, /Guest tiers Regular 3% you confirm, VIP 5% by itself/, /Fees and deposit Early ₱100, late ₱200 an hour ₱800/, /Promotions Weekend saver earns less than Airbnb 2 on/]) assert.match(s.text(), w);
  s.act('tab', 'calendar'); assert.match(s.text(), /Weekend saver earns less than Airbnb/); s.act('alert', 'rates|pro'); assert.match(s.el.innerHTML, /id="PR_R_pro"[^>]* open/); assert.deepEqual(s.srv.wrote(), []);
});

test('the discounts knob: one tap, one setting, Undo puts it back; with it off no promotion is warned about', async () => {
  const s = screen({ sub: 'rates', offers: [offer({ name: 'Weekend saver', amount: 25, weekdays: [5, 6] })] }); await settle(); s.act('disc'); await settle();
  assert.deepEqual(s.srv.wrote().map((c) => c[1].p_changes), [{ discounts_on: false }]); assert.match(s.text(), /Only the nights discount stays/); assert.doesNotMatch(s.text(), /earns less than Airbnb/); s.act('undo'); await settle(); assert.equal(s.srv.set.discounts_on, true);
});

test('a new promotion: nothing leaves without a name and a discount; the server gets it whole', async () => {
  const s = screen({ sub: 'rates' }); await settle(); s.act('ofnew'); assert.deepEqual(s.titles, ['New promotion']); s.act('ofsave'); assert.match(s.text(), /3 letters or more/); assert.match(s.text(), /Type a discount between 1 and 90%/);
  s.type('PF_name', 'Quiet nights saver'); s.type('PF_amt', '10'); s.type('PF_a', '2027-01-05'); s.type('PF_b', '2027-02-28'); for (const d of ['2', '3', '5', '6', '0']) s.act('ofday', d);
  assert.match(s.text(), /Thu Pays first: ₱1,780 ₱1,602 Thu and Fri Pays first: ₱3,382 ₱3,213 Thu to Sat Pays first: ₱5,073 ₱4,904/); assert.match(s.text(), /Every stay still covers its costs/); assert.deepEqual(s.srv.wrote(), []); s.act('ofsave'); await settle();
  const o = s.srv.wrote()[0][1].p_offer; assert.deepEqual([o.name, o.kind, o.amount, o.stay_nights, o.first_night, o.last_night, o.weekdays, o.audience, o.min_nights, o.tell_guests], ['Quiet nights saver', 'pct', 10, null, '2027-01-05', '2027-02-28', [1, 4], 'everyone', 1, true]); assert.match(s.text(), /Quiet nights saver is on/); assert.equal(s.titles.at(-1), 'Pricing');
});

test('a free night for a number of days says when it ends and that it is held at the lowest price; 25% on weekends offers a safer figure and quieter nights', async () => {
  const s = screen({ sub: 'rates' }); await settle(); s.act('ofnew'); s.act('ofkind', 'free'); s.act('ofwhen', 'days'); s.type('PF_days', '90'); assert.equal(s.parts['#PF_end'].innerHTML.trim(), 'Ends by itself on 23 Mar 2027'); assert.match(s.parts['#PF_prev'].innerHTML, /7 nights would come to ₱9,078, or ₱1,297 a night\. Your lowest is ₱1,300, so the guest pays ₱9,100/);
  s.type('PF_pay', '7'); assert.match(s.parts['#PF_prev'].innerHTML, /pay for fewer nights/);
  s.act('ofkind', 'pct'); s.type('PF_amt', '25'); for (const d of ['1', '2', '3', '4', '0']) s.act('ofday', d); assert.match(s.text(), /earn less than on Airbnb Guest pays for 1 night ₱1,335 Airbnb would leave you about ₱1,500 Less for you, each night ₱165/); assert.match(s.text(), /Fridays and Saturdays already sell 9 times out of 10/); assert.match(s.text(), /Move it to Mon and Tue/); s.act('ofuse', '10'); assert.match(s.text(), /covers its costs/);
});

test('a promotion that loses money needs a second tap', async () => {
  const s = screen({ sub: 'rates', set: { lo: 500 } }); await settle(); s.act('ofnew'); s.type('PF_name', 'Too cheap'); s.type('PF_amt', '60'); assert.match(s.parts['#PF_prev'].innerHTML, /You would lose money/); s.act('ofsave'); await settle(); assert.deepEqual(s.srv.wrote(), []); assert.match(s.parts['#PF_go'].innerHTML, /Tap again to start at a loss/); s.act('ofsave'); await settle(); assert.equal(s.srv.wrote().length, 1);
});

test('a discount waits for his yes: the words, the three answers, Undo; money sent back takes two taps', async () => {
  const s = screen({ sub: 'confirm', disc: [disc(), disc({ id: 'd2', booking_id: 'b2', guest: 'Sample Guest E', confirmed: false })] }); await settle(); assert.match(s.el.innerHTML, /id="PR_R_conf"[^>]* open/);
  s.act('dopen', 'd1'); assert.match(s.text(), /Regular 3% is ₱153\. Give it\? 4 stays so far\. They paid the standard price\. After it you still earn ₱420 more than on Airbnb\. Refund ₱153 Offer it myself Not this time/);
  s.act('dask', 'no|d2'); await settle(); assert.match(s.text(), /They keep the standard price/); s.act('undo'); await settle(); assert.equal(s.srv.disc[1].status, 'waiting');
  s.act('dask', 'refund|d1'); await settle(); assert.match(s.text(), /Now send ₱153 yourself, then tap Mark sent/); assert.doesNotMatch(s.el.innerHTML, /data-pr="undo"/, 'the booking has its line already'); const n = s.srv.wrote().length; s.act('dsent', 'd1'); await settle(); assert.equal(s.srv.wrote().length, n); s.act('dsent', 'd1'); await settle(); assert.equal(s.srv.disc[0].status, 'sent');
});

test('Automatic shows its first changes and starts only with Turn on; Undo goes back to Suggest', async () => {
  const s = screen(); await settle(); s.act('mode', 'auto'); assert.match(s.text(), /between ₱1,300 and ₱2,400/); assert.match(s.text(), /First changes tonight In the next 60 days 2 nights Weekend nights 9 to 16 Jan 2027 ₱1,960/); await settle(); assert.deepEqual(s.srv.wrote(), []); s.act('autono'); assert.doesNotMatch(s.text(), /Turn on Automatic/);
  s.act('mode', 'auto'); s.act('autoon'); await settle(); assert.equal(s.srv.set.mode, 'auto'); s.act('next'); assert.match(s.el.innerHTML, /Sat 9 Jan, ₱1,960/); s.act('undo'); await settle(); assert.equal(s.srv.set.mode, 'suggest');
});

test('limits, rules and tiers are a draft until Put it live; only what changed is sent; a lowest price under the cost takes a second tap', async () => {
  const s = screen({ sub: 'advisor' }); await settle(); s.type('PR_elo', '800'); assert.match(s.parts['#PR_lwarn'].innerHTML, /You would lose money[^]*Lost on each one-night stay[^]*₱30[^]*Use ₱1,300 instead/); s.act('publish'); await settle(); assert.deepEqual(s.srv.wrote(), []); assert.match(s.parts['#PR_go'].innerHTML, /Tap again to save at a loss/); s.act('uselo', '1300'); assert.match(s.el.innerHTML, /id="PR_live" hidden/);
  s.type('PR_ehi', '2,200'); s.act('wday', '5'); s.type('PR_ereg', '4'); assert.match(s.parts['#PR_pub'].innerHTML, /₱2,400 → ₱2,200[^]*Weekend nights[^]*Sat → Fri and Sat[^]*3% → 4%/); s.act('publish'); await settle();
  assert.deepEqual(s.srv.wrote()[0][1].p_changes, { hi: 2200, weekend: { on: true, pct: 10, days: [5, 6] }, tiers: { returning: { on: false, pct: 0 }, regular: { on: true, pct: 4 }, vip: { on: true, pct: 5 } } }); s.act('undo'); await settle(); assert.deepEqual([s.srv.set.hi, s.srv.set.weekend.days, s.srv.set.tiers.regular.pct], [2400, [6], 3]);
  s.type('PR_evip', '8'); assert.match(s.parts['#PR_pub'].innerHTML, /more than the most a tier can get, 5%/); s.act('publish'); await settle(); assert.equal(s.srv.set.tiers.vip.pct, 5); s.type('PR_elo', '2300'); assert.match(s.parts['#PR_pub'].innerHTML, /has to sit between the limits/);
});

test('fees and the deposit: the owner changes them, an admin reads them; when one step fails the steps before it are put back', async () => {
  const s = screen({ sub: 'rates' }); await settle(); s.type('PR_edep', '1,000'); assert.match(s.parts['#PR_pub'].innerHTML, /₱800 → ₱1,000/); s.act('publish'); await settle(); assert.deepEqual(s.srv.wrote().map((c) => [c[1].p_key, c[1].p_value]), [['deposit_required', 1000]]); assert.match(s.text(), /guest guide use the new amounts/);
  const a = screen({ sub: 'rates', role: 'admin' }); await settle(); assert.doesNotMatch(a.el.innerHTML, /id="PR_edep"/); assert.match(a.text(), /Only the owner can change these/);
  const f = screen({ sub: 'rates', fail: { booking_policy_set_v1: (x) => x.p_key === 'late_fee_per_hour' } }); await settle(); f.type('PR_ehi', '2200'); f.type('PR_eearly', '150'); f.type('PR_elate', '250'); f.act('publish'); await settle(); assert.deepEqual([f.srv.set.hi, f.srv.fees], [2400, { deposit: 800, early: 100, late: 200 }]); assert.match(f.text(), /Nothing was published/); assert.match(f.el.innerHTML, /id="PR_elate"[^>]*value="250"/, 'what he typed stays');
});

test('limits kept on this phone come up once as changes, never by themselves; finance reads and changes nothing', async () => {
  const store = { cs_pricing_v1: '{"lo":"1500","hi":"2400"}' }, s = screen({ sub: 'advisor', store }); await settle(); assert.match(s.text(), /1 change, not live yet Lowest price ₱1,300 → ₱1,500 These were kept on this phone/); assert.deepEqual(s.srv.wrote(), []); s.act('discard'); assert.match(store.cs_pricing_v1, /"moved":1/); const again = screen({ sub: 'advisor', store }); await settle(); assert.match(again.el.innerHTML, /id="PR_live" hidden/);
  const fin = screen({ role: 'finance' }); await settle(); assert.match(fin.text(), /Limits Never past these ₱1,300 to ₱2,400/); assert.doesNotMatch(fin.el.innerHTML, /PR_elo|PR_live|data-pr="disc"/);
});

test('a price of his own under Airbnb is warned about with a safer one; under the cost it takes two taps; no costs on record, no warning', async () => {
  const s = screen({ set: { lo: 500 } }); await settle(); s.act('next'); s.act('day', '2027-01-09'); s.type('PR_val', '1335'); assert.match(s.parts['#PR_bad'].innerHTML, /less than on Airbnb[^]*₱165[^]*Saturdays already sell 9 times out of 10[^]*Use ₱1,500 instead/); s.type('PR_val', '800'); s.act('save'); await settle(); assert.equal(s.srv.calls.some((c) => c[0] === 'save_rate_promotion_v1'), false); assert.match(s.parts['#PR_btn'].innerHTML, /Tap again to save at a loss/); s.act('save'); await settle(); assert.equal(s.srv.calls.some((c) => c[0] === 'save_rate_promotion_v1'), true);
  const n = screen({ costs: { ...COSTS, stay: null } }); await settle(); n.act('next'); n.act('day', '2027-01-09'); n.type('PR_val', '1335'); assert.doesNotMatch(n.parts['#PR_bad'].innerHTML, /Airbnb/);
});

test('Today: one row for the discounts that wait, for the owner and admin only', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const b = await boot({ role, hash: '#home', handlers: { ...baseHandlers(role), booking_discounts_v1: () => ({ data: { ok: true, waiting: [disc(), disc({ id: 'd2', label: 'Stay 7, pay 6', amount: 1491 })] } }) } }); await settle(); const h = b.els['v-home'].innerHTML;
    assert.equal(/href="#pricing\/confirm"/.test(h), role !== 'finance', role); if (role !== 'finance') assert.match(h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), /2 discounts to confirm Regular 3% ₱153, Stay 7, pay 6 ₱1,491/);
  }
});

test('every raise and cut starts switched off, so Automatic has nothing to move: a year of nights keeps the standard rate', () => {
  const src = read('pricing/PR_pricing.js').match(/var RULES = (\{[^}]*\})/)[1], r = vm.runInNewContext('(' + src + ')'); assert.deepEqual([r.won, r.hon, r.lon, r.bon], [0, 0, 0, 0]);
  const o = { card: CARD, rules: { ...r, wd: [6], ln: 2, hol: L.HOL }, lim: { lo: 1300, hi: 2400 }, today: TODAY, taken: { [L.add(TODAY, 5)]: 1 } }; assert.deepEqual(L.range(TODAY, L.add(TODAY, 365)).filter((d) => L.suggest(d, o).m), []);
});

test('with every raise and cut off the screens say no price will change, on Suggest and on Automatic, and the calendar offers no idea', async () => {
  const s = screen({ set: { weekend: { on: false, pct: 10, days: [6] }, holiday: { on: false, pct: 0 } } }); await settle();
  assert.match(s.text(), /Dynamic pricing No raise or cut is on Suggest/); assert.match(s.text(), /No ideas yet: every raise and cut is off/); assert.doesNotMatch(s.text(), /Could be higher|suggested/);
  s.act('mode', 'auto'); assert.match(s.text(), /Once a raise or cut is on, prices update by themselves/); assert.match(s.text(), /No price will change Every raise and cut is off/); assert.doesNotMatch(s.text(), /First changes tonight|Weekend nights|1,960/);
  s.act('autoon'); await settle(); assert.equal(s.srv.set.mode, 'auto'); s.act('next'); assert.match(s.el.innerHTML, /Sat 9 Jan, ₱1,780/); assert.match(s.text(), /No price will change/);
});

test('a discount that changed since the list was read is never given at the old amount; a rate that starts later has to fit the limits too', async () => {
  const s = screen({ sub: 'confirm', disc: [disc()] }); await settle(); s.srv.answer = { ok: false, outcome: 'changed', amount: 102, label: 'Regular 2%' }; s.act('dask', 'refund|d1'); await settle(); assert.match(s.text(), /It has changed\. Regular 2% is now ₱102, so look again\. Nothing was given yet\./); assert.doesNotMatch(s.text(), /Now send/);
  s.srv.answer = { ok: false, outcome: 'gone' }; s.act('dask', 'refund|d1'); await settle(); assert.match(s.text(), /This discount no longer applies, so nothing was given\./);
  const l = screen({ sub: 'advisor' }); await settle(); l.S().card.upcoming = [{ effective_from: '2027-02-01', base: 2500, tiers: [] }]; l.type('PR_elo', '1350'); assert.match(l.parts['#PR_pub'].innerHTML, /The rate from 1 Feb[^<]*, ₱2,500, has to sit between the limits too\./);
});
