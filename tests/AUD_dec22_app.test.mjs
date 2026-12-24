// App audit, 22 Dec 2026: the app.js faults that changed no screen. Demo names only; the clock is 12:30 pm on 15 Oct (Manila).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';
const LEFT = stayRow('Demo One', '2026-10-12', TODAY, { uid: 'stay-1', checkin_time: '14:00', checkout_time: '12:00' });
const NEXT = stayRow('Demo Two', TODAY, '2026-10-18', { uid: 'stay-2', checkin_time: '14:00', checkout_time: '12:00' });
const marks = (left) => ({ p_stay_key }) => ({ error: null, data: { ok: true, ticks: {}, checked: p_stay_key === 'stay-1' && left ? { in: null, out: { at: '2026-10-15T03:20:00Z', by_name: 'Demo Admin' } } : null } });
const open = (role, left, more) => boot({ role, hash: '#home', handlers: baseHandlers(role, Object.assign({
  staff_home_v1: () => HOMEWITH([LEFT, NEXT], { current_guest: null, next_guest: NEXT }), staff_stay_marks_v1: marks(left) }, more || {})) });
const home = (app) => app.els['v-home'].innerHTML;
const unit = (h) => h.slice(h.indexOf('id="US_card"'), h.indexOf('</section>', h.indexOf('id="US_card"')));

test('Unit status keeps the leaving stay after the check-out time, so Cleaning and Ready stay on it until the next guest is in', async () => {
  const us = unit(home(await open('admin', true)));
  assert.match(us, /Cleaning next/); assert.doesNotMatch(us, /Vacant/); assert.match(us, /data-act="us-set"/);
});

test('A recorded check-out shows on the cleaner and supplies Today with its time; without one the planned time stays', async () => {
  for (const role of ['cleaner', 'supplies']) {
    assert.match(home(await open(role, true)).replace(/\u00a0/g, ' '), /Demo left at 11:20 am/, role);
    assert.doesNotMatch(home(await open(role, false)), /left at/, role);
  }
});

test('A pay request someone opened but has not paid still counts as waiting', async () => {
  const rq = (status) => ({ staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [{ id: 'q1', status, payee_name: 'Demo Cleaner', total: 500, lines: [], created_at: '2026-10-15T01:00:00Z' }] } }) });
  const asked = home(await open('admin', true, rq('requested'))), opened = home(await open('admin', true, rq('paying'))), paid = home(await open('admin', true, rq('paid')));
  const card = (h) => /aria-label="Payment requests waiting"|class="R6_payt">\d+ waiting/.test(h); // 3.9.3: the requests sit inside Needs you
  assert.deepEqual([card(asked), card(opened), card(paid)], [true, true, false]);
});

test('Who is staying saves with the version the people answer gave, when Today has none', async () => {
  const app = await boot({ role: 'admin', hash: '#stay/stay-2', handlers: baseHandlers('admin', {
    staff_home_v1: () => HOMEWITH([LEFT, NEXT], { current_guest: null, next_guest: NEXT }),
    staff_stay_people_v1: () => ({ error: null, data: { ok: true, version: 4, guest_id: 'b0000000-0000-4000-8000-000000000003', booker: { name: 'Demo Two' }, booker_staying: true, names_set: true, people: [{ companion_id: 'c0', name: 'Demo Two', is_lead: true }, { companion_id: 'c1', name: 'Demo Pal' }] } }),
    set_stay_staying_v1: () => ({ error: null, data: { ok: true, version: 5 } }) }) });
  await app.click({ 'data-act': 'r5-sw', 'data-k': 'c1' });
  const c = app.calls.filter((x) => x[0] === 'set_stay_staying_v1').pop();
  assert.ok(c, 'saved'); assert.equal(c[1].p_expected_version, 4); assert.equal(c[1].p_names, 'Demo Two');
});

test('The cleaner\'s Guests button opens Who is staying for the current and next stay only, never the Edit booking sheet', async () => {
  const later = stayRow('Demo Three', '2026-10-20', '2026-10-22', { uid: 'stay-3', booking_id: 'b3' });
  for (const [day, uid, ok] of [[TODAY, 'stay-2', true], ['2026-10-20', 'stay-3', false]]) {
    const app = await boot({ role: 'cleaner', hash: '#calendar', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([LEFT, NEXT, later], { current_guest: null, next_guest: NEXT }) }) });
    await app.click({ 'data-act': 'day', 'data-date': day, 'data-day': day });
    const all = Object.values(app.els).map((e) => e.innerHTML).join(''); assert.match(all, day === TODAY ? /Demo Two/ : /Demo Three/, 'the day sheet is open');
    assert.doesNotMatch(all, /data-act="booking-edit"/); if (ok) assert.match(all, new RegExp('href="#stay/' + uid + '"')); else assert.doesNotMatch(all, new RegExp('#stay/' + uid));
  }
});
