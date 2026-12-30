// v7 server marks (migration 20261215000000_v7_today_marks): request answers, Prepare ticks and room ready, behind feature detection. An older server keeps the
// device-only behaviour silently; demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, D, boot, HOMEWITH, baseHandlers, stayRow, TODAY, NOW, read } from './_a_harness.mjs';

const NEXT = (o) => Object.assign({ uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'returning', notes: '2026-10-10: Request: check in at 9:00 am', id_photo_path: null }, o || {});
const CUR = () => ({ uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'returning', notes: null, id_photo_path: null });
const HOME = () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY), stayRow('Demo Guest Two', TODAY, '2026-10-18')], { current_guest: CUR(), next_guest: NEXT() });
const MISSING = () => ({ error: { code: 'PGRST202', message: 'Could not find the function public.staff_stay_marks_v1 in the schema cache' }, data: null });
const V7 = /^staff_(stay_marks|prep_tick|request_answer|room_ready)_v1$/;
const v7calls = (app) => app.calls.filter((c) => V7.test(c[0]));

test('V7_absent: a missing function, table or column means an older server; a refusal or a network error does not', () => {
  for (const code of ['PGRST202', '42P01', '42703', '42883', 'PGRST204', 'PGRST205']) assert.equal(CS.V7_absent({ code }), true, code);
  assert.equal(CS.V7_absent({ message: 'relation "staff_stay_marks" does not exist' }), true);
  assert.equal(CS.V7_absent({ code: '42501', message: 'not authorized' }), false);
  assert.equal(CS.V7_absent({ message: 'Failed to fetch' }), false);
  assert.equal(CS.V7_absent(null), false);
});

test('V7_marks: ticks, yes or no answers and a dated room ready; anything malformed is left out; roomOk only when the server sent the field', () => {
  const m = CS.V7_marks({ ok: true, ticks: { a: true, b: false, c: 1 }, answers: { k1: 'yes', k2: 'maybe', k3: 'no' }, room_ready: { day: TODAY, at: '2026-10-15T05:00:00Z' } });
  assert.deepEqual(m, { ticks: { a: 1, c: 1 }, answers: { k1: 'yes', k3: 'no' }, room: { day: TODAY, at: '2026-10-15T05:00:00Z' }, roomOk: true });
  assert.deepEqual(CS.V7_marks({ ok: true, ticks: [1, 2], answers: 'x', room_ready: null }), { ticks: {}, answers: {}, room: null, roomOk: true });
  assert.equal(CS.V7_marks({ ok: true }).roomOk, false);
  assert.equal(CS.V7_marks({ ok: true, room_ready: { day: 'today' } }).room, null);
  assert.equal(CS.V7_marks({ ok: false, reason: 'not_authorized' }), null);
  assert.equal(CS.V7_marks(null), null);
});

test('fallback: an older server (PGRST202) keeps the checklist link, asks once, then sends nothing more; a Yes still collapses the card on the device', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { staff_home_v1: HOME, staff_stay_marks_v1: MISSING, staff_request_answer_v1: MISSING, staff_prep_tick_v1: MISSING, staff_room_ready_v1: MISSING }) });
  assert.equal(v7calls(app).length, 1, 'one read, then the app stops asking');
  await app.click({ 'data-act': 'v7-ans', 'data-stay': 'stay-2', 'data-k': '2026-10-10|check in at 9:00 am', 'data-v': 'yes' });
  assert.match(app.els['v-home'].innerHTML, /You said yes\./);
  assert.equal(v7calls(app).length, 1, 'no write after the server said the function is missing');
  const c = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: HOME, staff_stay_marks_v1: MISSING }) });
  assert.match(c.els['v-home'].innerHTML, /<a class="btn btn-secondary btn-block S7_rbtn" href="https:\/\/[^"]+"[^>]*>[^]*?Mark the room ready/, 'the checklist link stays (3.11.21: on the Room ready card)');
  assert.doesNotMatch(c.els['v-home'].innerHTML, /data-act="v7-room"|Not saved/);
});

test('fallback: no handler at all (empty answer) is treated the same, silently', async () => {
  const c = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: HOME }) });
  assert.match(c.els['v-home'].innerHTML, /<a class="btn btn-secondary btn-block S7_rbtn" href="https:/); // 3.11.21: the Room ready card
});

test('with the migration: the server answer wins on this device; Yes is saved with staff_request_answer_v1', async () => {
  const marks = () => ({ error: null, data: { ok: true, ticks: {}, answers: { '2026-10-10|check in at 9:00 am': 'no' }, room_ready: null } });
  const app = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { staff_home_v1: HOME, staff_stay_marks_v1: marks, staff_request_answer_v1: () => ({ error: null, data: { ok: true } }) }) });
  assert.match(app.els['v-home'].innerHTML, /You said no\./, 'the answer read from the server');
  assert.deepEqual(v7calls(app)[0], ['staff_stay_marks_v1', { p_stay_key: 'stay-2', p_day: TODAY }]);
  await app.click({ 'data-act': 'v7-ans', 'data-stay': 'stay-2', 'data-k': '2026-10-10|check in at 9:00 am', 'data-v': 'yes' });
  assert.deepEqual(v7calls(app).pop(), ['staff_request_answer_v1', { p_stay_key: 'stay-2', p_request_key: '2026-10-10|check in at 9:00 am', p_answer: 'yes' }]);
});

test('with the migration: Mark room ready is one tap with an Undo; a failed save goes back and says Not saved', async () => {
  let fail = false;
  const h = baseHandlers('cleaner', { staff_home_v1: HOME, staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: {}, answers: {}, room_ready: null } }),
    staff_room_ready_v1: (a) => (fail ? { error: { code: 'XX000', message: 'boom' }, data: null } : { error: null, data: { ok: true, room_ready: a.p_ready ? { day: a.p_day, at: 'x' } : null } }) });
  const app = await boot({ role: 'cleaner', hash: '#home', handlers: h });
  assert.match(app.els['v-home'].innerHTML, /<button class="btn btn-secondary btn-block S7_rbtn" type="button" data-act="v7-room" data-v="1">[^]*?Mark the room ready/); // 3.11.21: the Room ready card
  await app.click({ 'data-act': 'v7-room', 'data-v': '1' });
  assert.deepEqual(v7calls(app).pop(), ['staff_room_ready_v1', { p_day: TODAY, p_ready: true }]);
  assert.match(app.els['v-home'].innerHTML, /S7_rr-done[^]*?<h2 class="S7_h2">Ready for [^<]+<\/h2>[^]*?data-act="v7-room" data-v="">Undo room ready<\/button>/); assert.match(app.els['v-home'].innerHTML, /S7_todo[^]*?<a class="S7_link" href="https:[^>]*>Cleaning report not sent yet\? Open it<\/a>/, 'the unsent report keeps its link'); assert.doesNotMatch(app.els['v-home'].innerHTML, /data-primary="start-cleaning"/);
  fail = true;
  await app.click({ 'data-act': 'v7-room', 'data-v': '' });
  assert.match(app.els['v-home'].innerHTML, /S7_rr-done/, 'the undo did not save, so the room stays ready');
  assert.match(JSON.stringify(Object.values(app.els).map((e) => e.textContent)), /Not saved\. Try again\./);
});

test('demo: the four calls answer from memory; answers are refused for staff; a room ready shows in the next read', async () => {
  const sb = D.client('cleaner', NOW);
  assert.deepEqual((await sb.rpc('staff_stay_marks_v1', { p_stay_key: 'stay-2', p_day: TODAY })).data, { ok: true, ticks: {}, answers: {}, room_ready: null, checked: { in: null, out: null } }); // s140: checked in and out, for every role (as the server)
  assert.deepEqual((await sb.rpc('staff_prep_tick_v1', { p_stay_key: 'stay-2', p_item_id: 'w', p_done: true })).data, { ok: true });
  assert.equal((await sb.rpc('staff_request_answer_v1', { p_stay_key: 'stay-2', p_request_key: 'k', p_answer: 'yes' })).error.code, '42501');
  await sb.rpc('staff_room_ready_v1', { p_day: TODAY, p_ready: true });
  const r = (await sb.rpc('staff_stay_marks_v1', { p_stay_key: 'stay-2', p_day: TODAY })).data;
  assert.deepEqual([r.ticks, r.room_ready.day], [{ w: true }, TODAY]);
  const o = D.client('owner', NOW);
  await o.rpc('staff_request_answer_v1', { p_stay_key: 'stay-2', p_request_key: 'k', p_answer: 'no' });
  assert.deepEqual((await o.rpc('staff_stay_marks_v1', { p_stay_key: 'stay-2' })).data.answers, { k: 'no' });
});

test('the migration file: one table with row level security and no policy, four functions granted to authenticated only, nothing applied; the TODOs are gone', () => {
  const sql = read('docs/migrations/20261215000000_v7_today_marks.sql');
  assert.match(sql, /create table if not exists public\.staff_stay_marks/);
  assert.match(sql, /alter table public\.staff_stay_marks enable row level security;/);
  assert.doesNotMatch(sql, /create policy/i);
  for (const f of ['staff_stay_marks_v1', 'staff_prep_tick_v1', 'staff_request_answer_v1', 'staff_room_ready_v1']) assert.match(sql, new RegExp('create or replace function public\\.' + f + '\\([^)]*\\)\\s+returns jsonb[^$]*security definer set search_path = public'), f);
  assert.match(sql, /grant execute on function [^;]* to authenticated;/);
  const app = read('app.js');
  assert.doesNotMatch(app, /V7_TODO_(DECISION_SAVE|PREP_SERVER|ROOM_READY)/);
  assert.ok((app.match(/20261215000000_v7_today_marks/g) || []).length >= 3);
});
