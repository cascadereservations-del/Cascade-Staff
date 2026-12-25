// Staff 3.8.3 fix F (cleanup): refresh re-reads the owed answer, no pull inside an overlay, the admin Check in button is guarded and shows its done state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';
const require = createRequire(import.meta.url);

const CUR = { uid: 's1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', guest_id: '11111111-1111-1111-1111-111111111111' };
const NXT = { uid: 's2', guest_name: 'Ben Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb' };
const H = (role, extra) => baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY), stayRow('Ben Cruz', TODAY, '2026-10-18')], { current_guest: CUR, next_guest: NXT }), ...extra });
const pull = (app) => { const fire = (t, y) => (app.listeners[t] || []).forEach((fn) => fn({ touches: t === 'touchend' ? [] : [{ clientY: y, clientX: 100 }] })); fire('touchstart', 100); fire('touchmove', 200); fire('touchend'); };

test('refresh: a pull re-reads the owed answer, so the report\u2019s row goes once it is sent (3.11.13: a row of the not-sent card)', async () => {
  let owed = [{ date: '2026-10-14', ref: 'R1', status: 'paid' }];
  const app = await boot({ role: 'cleaner', hash: '#home', winInit: (w) => { w.C_PaidNotice = require('../pay/C_paid-notice.js'); },
    handlers: baseHandlers('cleaner', { staff_pay_candidates_v1: () => ({ error: null, data: { ok: true, reports_owed: owed, missing_reports: [] } }) }) });
  await app.flush(); await app.flush(); assert.match(app.els['v-home'].innerHTML, /One cleaning report is not sent yet[^]*data-miss="2026-10-14"/);
  owed = []; pull(app); for (let i = 0; i < 4; i++) await app.flush();
  assert.doesNotMatch(app.els['v-home'].innerHTML, /S_miss|not sent yet/);
});

test('pull down: nothing happens while an overlay (ID photo, tour, day sheet, dialog) is open', async () => {
  let ovl = null;
  const app = await boot({ role: 'admin', hash: '#home', handlers: H('admin'), docQuery: () => ovl }); await app.flush();
  const reads = () => app.calls.filter((c) => c[0] === 'staff_home_v1').length, n = reads();
  ovl = {}; pull(app); await app.flush(); assert.equal(reads(), n, 'blocked under an overlay');
  ovl = null; pull(app); await app.flush(); assert.equal(reads(), n + 1, 'free again once it closes');
});

test('admin Check in: one write for two quick taps, then the card says Checked in', async () => {
  const early = new Date('2026-10-15T02:25:00Z'), calls = [];
  const app = await boot({ role: 'admin', hash: '#home', now: early, handlers: H('admin', { staff_stay_checked_v1: (a) => { calls.push(a); return { error: null, data: { ok: true, kind: a.p_kind, on: a.p_on, at: '2026-10-15T02:26:00Z', by: 'u-1' } }; } }) }); await app.flush();
  const h = app.els['v-home'].innerHTML, m = /data-act="ad-checkin" data-stay="([^"]*)"/.exec(h); assert.ok(m, 'Check in button drawn');
  const a = { 'data-act': 'ad-checkin', 'data-stay': m[1] }; await Promise.all([app.click(a), app.click(a)]); await app.flush();
  assert.equal(calls.length, 1); assert.equal(calls[0].p_kind, 'checked_in');
  const d = app.els['v-home'].innerHTML; assert.match(d, /disabled>[^]*?Checked in<\/button>/); assert.doesNotMatch(d, /data-act="ad-checkin"/);
});
