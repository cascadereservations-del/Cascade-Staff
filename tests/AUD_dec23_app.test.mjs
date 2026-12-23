// App audit, 23 Dec 2026: faults that changed no screen. Demo names only; the clock is 12:30 pm on 15 Oct (Manila).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { boot, baseHandlers, TODAY } from './_a_harness.mjs';
import CS from '../lib.js';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const mem = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };

test('A Today tick the server did not take is put back and said; a taken one, and an older server without the function, keep it', async () => {
  const cases = [[() => ({ error: { message: 'Failed to fetch' }, data: null }), false], [() => ({ error: null, data: { ok: true } }), true], [() => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }), true]];
  for (const [h, kept] of cases) {
    const ls = mem(), app = await boot({ role: 'cleaner', hash: '#home', ls, handlers: baseHandlers('cleaner', { staff_prep_tick_v1: h }) });
    await app.click({ 'data-act': 'v7-tick', 'data-stay': 'stay-1', 'data-id': 'linen' }); await app.flush();
    const on = !!JSON.parse(ls.m['cs-prep-stay-1'] || '{}').linen, was = app.calls.find((c) => c[0] === 'staff_prep_tick_v1')[1].p_done;
    assert.equal(on, kept ? was : !was); if (!kept) assert.equal(app.els['cs-toast'].textContent, 'Not saved. Check your signal and try again.');
  }
});

test('A power notice keeps its hours and detail; a server that refuses the type gets the day flag as before', async () => {
  for (const refuse of [false, true]) {
    const app = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { ops_notice_add_v1: () => (refuse ? { error: { code: '22023', message: 'type_not_allowed' }, data: null } : { error: null, data: { id: 'n1' } }), calendar_day_flag_set_v1: () => ({ error: null, data: { ok: true } }) }) });
    await app.click({ 'data-act': 'notice-add-open', 'data-date': TODAY }); await app.click({ 'data-act': 'nkind', 'data-kind': 'power' }); app.input('n-title', 'Brownout in the village'); await app.click({ 'data-act': 'notice-add-save' }); await app.flush();
    assert.equal(app.calls.find((c) => c[0] === 'ops_notice_add_v1')[1].p_type, 'brownout'); assert.equal(app.calls.filter((c) => c[0] === 'calendar_day_flag_set_v1').length, refuse ? 1 : 0);
  }
  assert.deepEqual(CS.A_noticeAddArgs('p', { type: 'power', title: 'Brownout', date: TODAY, start: '13:00', hours: '3', detail: 'Feeder 4' }), { p_property_id: 'p', p_type: 'brownout', p_title: 'Brownout', p_date: TODAY, p_start_time: '13:00', p_duration_hours: 3, p_detail: 'Feeder 4' });
  assert.equal(CS.H_powerProblem({ type: 'power', title: 'Brownout', date: TODAY, hours: '90' }), 'Hours must be between 1 and 72.');
});

test('A first-time guest’s saved request is not headed From last stay', () => {
  const src = read('lib.js'); assert.match(src, /title: o\.mem && o\.mem\.last \? 'From last stay' : 'Saved for this guest'/);
});

test('The checklist offers a stay whose guest left early, once the check-out mark is read; without a mark the noon rule stands', async () => {
  const src = read('checklist/index.html'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const code = cut('function phInstant(', '// Sort key: the date the report') + cut('async function addCheckoutMarks(', 'async function loadCleanableBookings(');
  const now = Date.parse('2026-10-15T02:00:00Z'); // 10 am
  for (const [mark, offered] of [['2026-10-15T01:40:00Z', true], [null, false]]) {
    const asked = [], ctx = { SUPABASE_URL: 'https://x', CHECKOUT_HOUR_PH: '12:00:00', CHECKIN_HOUR_PH: '14:00:00', todayManila: () => TODAY, staffHeaders: async () => ({}),
      fetch: async (u, o) => { asked.push([u, o && o.body]); return { ok: true, json: async () => (/calendar_events/.test(u) ? [{ uid: 'ab@airbnb.com' }] : { ok: true, checked: { in: null, out: mark ? { at: mark } : null } }) }; } };
    vm.createContext(ctx); vm.runInContext(code, ctx);
    const b = { event_id: 'e1', kind: 'checkout', checkin_date: '2026-10-12', checkout_date: TODAY }; await ctx.addCheckoutMarks([b], now);
    assert.equal(ctx.stayReportableFrom(b) <= now, offered); assert.equal(JSON.parse(asked[1][1]).p_stay_key, 'abairbnbcom');
  }
});
