// Staff, Pricing part two: the monthly review of the figures behind the prices, its row on Today, the list of every figure, and the soft colours. MADE-UP figures; a server in memory answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read, boot, baseHandlers } from './_a_harness.mjs';
const require = createRequire(import.meta.url), L = require('../pricing/PR_lib.js'), A = require('../pricing/PR_advice.js'), J = (x) => JSON.parse(JSON.stringify(x));
const settle = async (ms = 0) => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); if (ms) await new Promise((r) => setTimeout(r, ms)); };
const plain = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const SUP = { k: 'sup', from: 100, to: 115, big: false }, CLEAN = { k: 'clean', from: 540, to: 600, big: false }, NET = { k: 'internet', label: 'Internet', n: 1, months: ['2026-10-01'], open: false };
const rev = (o = {}) => ({ ok: true, state: 'todo', on: '2026-12-01', next: '2027-01-01', from: '2026-09-01', to: '2026-11-30', figures: [SUP, CLEAN], missing: [NET], undo: false, src: { clean_on: '2026-06-01', site: { night: 1840, seen: '2026-12-23' }, power: { php: 11.7, on: '2026-12-01' }, limits_on: '2026-12-21', report: '2026-11-01' }, ...o });
const DESK = { ok: true, settings: { discounts_on: true, tiers: { returning: { on: false, pct: 0 }, regular: { on: true, pct: 3 }, vip: { on: true, pct: 5 } }, tier_max: 5, auto_tiers: ['vip'], lo: 1300, hi: 2400, mode: 'suggest', weekend: { on: false, pct: 10, days: [6] }, holiday: { on: false, pct: 0 }, soon: { on: false, pct: 10, days: 2 }, beside: { on: false, pct: 5 }, holidays: L.HOL }, costs: { from: '2026-09-01', to: '2026-11-30', stays: 9, nights: 20, stay: 640, night: 190, airbnb: 1500 }, auto_preview: {}, fees: { deposit: 800, early: 100, late: 200, can_edit: true }, offers: [], discounts: { waiting: [], to_send: [], coming: [], answered: [] } };

function screen(o = {}) {
  const srv = { set: { sup: '100' }, rev: o.rev === undefined ? rev() : o.rev, answer: null }, calls = [], on = {}, parts = {}, store = {}, seen = [], stays = []; for (let i = 0; i < 40; i++) stays.push({ a: L.add('2026-10-01', i), b: L.add('2026-10-02', i), ch: 'airbnb', on: '2026-09-01', paid: 1500, cut: false });
  const ev = () => ({ today: '2026-12-24', history_start: '2026-10-01', stays, held: [], maybe_closed: [], check: { nights: 40, paid: 60000 }, months: [], costs: { clean: Number(srv.set.clean) || 450, transport: Number(srv.set.clean) ? 0 : 90, clean_own: !!Number(srv.set.clean), supplies: 115, supplies_unpriced: 0, power_night: 190, fee: 0.15 }, settings: J(srv.set) });
  const rpc = (n, a) => { calls.push([n, a && J(a)]); const ok = (data) => Promise.resolve({ data: J(data) }), no = () => Promise.resolve({ error: { code: 'PGRST202', message: 'Could not find the function' } });
    if (n === 'get_rate_card_v1') return ok({ base: 1780, tiers: [], promotions: [], upcoming: [] }); if (n === 'pricing_desk_v1') return ok(DESK); if (n === 'price_advisor_evidence_v1') return ok(ev()); if (n === 'price_advisor_inputs_v1') return ok({ months: [], airbnb_fee: { rate: 0.1 }, expenses: { months_covered: 3, categories: [{ category: 'internet', total: 3000, rows: 2 }] } });
    if (n === 'pricing_review_v1') return srv.rev ? ok(srv.rev) : no(); if (n === 'price_advisor_settings_save_v1') { Object.assign(srv.set, a.p_settings); return ok(srv.set); }
    if (n === 'pricing_review_save_v1') { if (srv.answer) return srv.answer === 'error' ? Promise.resolve({ error: { message: 'offline' } }) : ok(srv.answer); const p = a.p_answer; if (p.undo) { srv.set = srv.old[0]; srv.rev = srv.old[1]; return ok({ ok: true, review: srv.rev, settings: srv.set }); } srv.old = [J(srv.set), J(srv.rev)]; for (const k in p.use || {}) srv.set[k] = String(p.use[k]);
      srv.rev.figures = srv.rev.figures.filter((f) => !((p.use || {})[f.k] || (p.keep || {})[f.k])); srv.rev.missing = srv.rev.missing.filter((m) => !(p.none || []).includes(m.k)); if (!srv.rev.figures.length && !srv.rev.missing.length) srv.rev.state = 'done'; return ok({ ok: true, review: srv.rev, settings: srv.set }); } return ok(null); };
  const win = { PR_LIB: L, PR_ADVICE: A, scrollTo() {}, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } }, client = { rpc, from: () => { const q = { then: (a, b) => Promise.resolve({ data: [] }).then(a, b) }; ['select', 'eq', 'in', 'order', 'limit'].forEach((k) => { q[k] = () => q; }); return q; } };
  vm.runInNewContext(read('pricing/PR_offers.js') + read('pricing/PR_review.js') + read('pricing/PR_pricing.js'), { window: win, Promise, setTimeout, clearTimeout, Date, JSON, Math, Number, String, Array, Object, isFinite, document: { activeElement: null } });
  const el = { innerHTML: '', contains: () => false, addEventListener: (k, f) => { on[k] = f; }, removeEventListener() {}, querySelector: (q) => (parts[q] ||= {}) };
  win.PR_Pricing.mount(el, { role: o.role || 'owner', sub: o.sub || 'review', client, propertyId: 'p', today: '2026-12-24', now: () => 0, toast() {}, onReview: (r) => seen.push(r.state), pub: () => Promise.resolve([]) });
  const act = (a, v) => on.click({ target: { closest: () => ({ disabled: false, getAttribute: (k) => (k === 'data-pr' ? a : k === 'data-v' ? v : null) }) } });
  return { srv, el, act, calls, seen, answer: (x) => act('rvw', JSON.stringify(x)), sent: () => calls.filter((c) => c[0] === 'pricing_review_save_v1').map((c) => c[1].p_answer), S: () => win.PR_Pricing._state(), text: () => plain(el.innerHTML) };
}

test('the review opens from Today with its lines closed, one button for the new figures, and what a night then costs', async () => {
  const s = screen(); await settle(); const t = s.text(), h = s.el.innerHTML; assert.match(h, /id="PR_R_rev" data-fold="r-rev" open/); assert.equal((h.match(/data-fold="q-[a-z]+" open/g) || []).length, 0);
  assert.match(t, /Monthly review 1 December 3 to do New figures from your records Supplies, a stay ₱100 → ₱115/); assert.match(t, /Cleaning and transport ₱540 → ₱600 Your usual cleaning cost ₱600, September to November\. The pay rate says ₱540\. Nobody’s pay changes\./);
  assert.match(t, /One night then costs you ₱905, not ₱830\. Use both new figures Missing bill Internet 1 month missing/); assert.equal((h.slice(h.indexOf('PR_R_rev'), h.indexOf('PR_R_chg')).match(/btn-primary/g) || []).length, 1, 'one main button'); assert.match(h, /href="#expenses\/add">Add the bill/);
  assert.match(t, /1 month missing October has no internet bill\. Until it is in, your monthly costs look too low\./); assert.doesNotMatch(t, /September to November\. (Without|Until)/);
  const of = async (m) => { const x = screen({ rev: rev({ figures: [], missing: [{ k: 'netflix', label: 'Netflix', open: false, ...m }] }) }); await settle(); return x.text(); };
  assert.match(await of({ n: 2, months: ['2026-09-01', '2026-11-01'] }), /September and November have no netflix bill\./i); assert.match(await of({ n: 1, months: [] }), /1 month missing I looked at September to November\. Until/, 'a late payment: no month is named'); assert.match(await of({ k: 'utilities', label: 'Power and water', n: 2, months: ['2026-10-01'] }), /2 bills missing October is missing power or water bills\./);
  assert.deepEqual(s.sent(), [], 'nothing is saved by looking');
});

test('one tap uses both, every cost follows, Undo puts both back; the last answer closes the month', async () => {
  const s = screen(); await settle(); s.answer({ use: { sup: 115, clean: 600 } }); await settle(); assert.deepEqual(s.sent(), [{ use: { sup: 115, clean: 600 } }]); assert.match(s.text(), /Both new figures are in use\. One night costs you ₱905\./); assert.match(s.text(), /What a stay costs you One night\. Two nights cost ₱1,095 ₱905/); assert.equal(s.S().desk.costs.stay, 715, 'the loss warnings too'); assert.equal(s.S().k.sup, '115');
  s.act('undo'); await settle(); assert.deepEqual(s.sent()[1], { undo: true }); assert.match(s.text(), /It is back as it was\./); assert.match(s.text(), /One night\. Two nights cost ₱1,020 ₱830/); assert.match(s.text(), /3 to do/);
  await settle(750); assert.equal(s.calls.filter((c) => c[0] === 'price_advisor_settings_save_v1').length, 0, 'the review saves it once, this phone does not save it again');
  s.answer({ use: { sup: 115, clean: 600 } }); await settle(); s.answer({ none: ['internet'] }); await settle(); assert.match(s.text(), /Noted, no bill\. Next review on 1 January\./); assert.match(s.text(), /Monthly review Next on 1 January Done/); assert.equal(s.seen.at(-1), 'done', 'Today hears it');
  s.act('rvrate'); await settle(); assert.match(s.text(), /follow the pay rate again/); assert.equal(s.S().rec.cost.clean + s.S().rec.cost.transport, 540);
});

test('a big jump is not in the button for all; a figure that moved again is not saved; a lost connection says so', async () => {
  const s = screen({ rev: rev({ figures: [{ k: 'sup', from: 100, to: 180, big: true }, CLEAN], missing: [{ k: 'prices', n: 7 }, { k: 'site', seen: '2026-11-01', n: 1 }, { k: 'utilities', label: 'Power and water', n: 2, open: true }] }) }); await settle(); const t = s.text(), h = s.el.innerHTML;
  assert.match(t, /A big jump\. Look at it first\..*Use ₱180 Keep ₱100/); assert.match(t, /Use the new figure Still missing Supplies 7 prices missing/); assert.match(h, /data-v="\{&quot;use&quot;:\{&quot;clean&quot;:600\}\}"[^>]*>Use the new figure/); assert.match(t, /costs you ₱890, not ₱830/); assert.match(t, /Airbnb price on the site Seen 1 Nov/); assert.match(t, /Power and water 2 bills missing/); assert.match(h, /href="#bills">Open Bills/); assert.match(h, /href="#stock"/);
  s.srv.answer = { ok: false, outcome: 'changed', review: rev({ figures: [], missing: [NET] }) }; s.answer({ use: { clean: 600 } }); await settle(); assert.match(s.text(), /A figure moved since you opened this\. The new list is here\./); assert.match(s.text(), /1 to do Missing bill/);
  s.srv.answer = 'error'; s.answer({ none: ['internet'] }); await settle(); assert.match(s.text(), /Nothing was saved\. Check the connection/); assert.match(s.text(), /1 to do/);
});

test('every figure and its source, in three groups; an older server and finance see no review', async () => {
  const s = screen({ sub: 'advisor' }); await settle(); const t = s.text(); assert.match(t, /Every figure and its source 13 figures Updates by itself Airbnb fee From the last 5 stays 15% Power, a night From the meter, last 90 days ₱190 Power price, a kWh From your last power bill, 1 December ₱11\.70 Monthly costs/);
  assert.match(t, /Checked in the monthly review Supplies, a stay The figure you set ₱100 Cleaning and transport The pay rate, since 1 June ₱540 Airbnb price on the site Seen 23 Dec ₱1,840 You set these Lowest and highest price Settings changed 21 Dec ₱1,300 to ₱2,400 Guest tiers Settings changed 21 Dec 3% and 5%/);
  for (const o of [{ rev: null }, { role: 'finance' }]) { const x = screen(o); await settle(); assert.doesNotMatch(x.text(), /Monthly review|Every figure/); assert.match(x.text(), /Advisor check/); if (o.role) assert.equal(x.calls.some((c) => c[0] === 'pricing_review_v1'), false); }
});

test('soft colours: a tinted icon per group on all three sections, amber on what waits, green on done and passed; the app\u2019s own colours only', async () => {
  const s = screen(); await settle(); let h = s.el.innerHTML; assert.equal((h.match(/class="PR_gi" style="--tile:var\(--v5-tile-/g) || []).length, 3); assert.match(h, /PR_ch todo">3 to do/); assert.match(h, /PR_ch ok">Passed/);
  s.act('tab', 'rates'); h = s.el.innerHTML; assert.equal((h.match(/class="PR_gi"/g) || []).length, 3); s.act('tab', 'calendar'); assert.equal((s.el.innerHTML.match(/class="PR_gi"/g) || []).length, 1);
  const css = read('pricing/PR_pricing.css'); for (const c of ['PR_gi', 'PR_ch']) for (const r of css.match(new RegExp('\\.' + c + '[^{]*\\{[^}]*\\}', 'g'))) assert.doesNotMatch(r.slice(r.indexOf('{')), /#[0-9a-f]{3}|rgba?\(|hsl/i, r);
});

test('Today: one row while the review waits, for the owner and admin, counted once', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const b = await boot({ role, hash: '#home', handlers: { ...baseHandlers(role), pricing_review_v1: () => ({ data: rev() }) } }), h = b.els['v-home'].innerHTML; assert.equal(/href="#pricing\/review"/.test(h), role !== 'finance', role);
    if (role !== 'finance') { assert.match(plain(h), /Monthly pricing review 2 new figures, 1 missing bill/); assert.match(plain(h), /pricing review/i); }
  }
  const b = await boot({ role: 'owner', hash: '#home', handlers: { ...baseHandlers('owner'), pricing_review_v1: () => ({ data: rev({ state: 'done', figures: [], missing: [] }) }) } }); assert.doesNotMatch(b.els['v-home'].innerHTML, /pricing\/review/);
});
