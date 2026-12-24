// v7 (15 Dec): "[hidden]" in a stored note is a marker, never text. It is stripped from display everywhere notes render and keeps the note from the staff roles. Demo text only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const T = '2026-10-10: [hidden] Owner pays the deposit in cash || 2026-10-10: Likes tea || [hidden] 2026-10-11: !! Gate code changed || 2026-10-12: !! [hidden] Request: [turnover 2026-10-05] Broken lamp';

test('noteOf: [hidden] before or after the mark, the kind word or the date is a marker; the text never holds it; the string stores back byte for byte', () => {
  const l = CS.parseNoteList(T);
  assert.deepEqual(l.map((n) => [n.text, !!n.hidden]), [['Owner pays the deposit in cash', true], ['Likes tea', false], ['Gate code changed', true], ['Broken lamp', true]]);
  assert.deepEqual([l[2].mark, l[3].mark, l[3].kind, l[3].turn], [2, 2, 'request', '2026-10-05']);
  assert.equal(CS.serializeNotes(l), T);
  assert.ok(l.every((n) => !/\[hidden\]/i.test(n.text)));
  assert.equal(CS.serializeNotes(CS.parseNoteList('[hidden]')), '[hidden]', 'a lone marker is kept, not dropped');
});

test('noteVisible: owner, admin and finance read a hidden note; the staff roles and no role never do', () => {
  const n = CS.parseNoteList(T)[0];
  for (const r of ['owner', 'admin', 'finance']) assert.equal(CS.noteVisible(n, r), true, r);
  for (const r of ['cleaner', 'inspector', 'maintenance', 'laundry', undefined]) assert.equal(CS.noteVisible(n, r), false, String(r));
  assert.equal(CS.noteVisible(CS.parseNoteList(T)[1], 'cleaner'), true);
});

test('notesView and goodToKnow: hidden notes left out for staff, shown without the marker for admin', () => {
  assert.deepEqual(CS.notesView(T, true, 'cleaner').all.map((n) => n.text), ['Likes tea']);
  assert.deepEqual(CS.notesView(T, true, 'admin').all.map((n) => n.text).sort(), ['Broken lamp', 'Gate code changed', 'Likes tea', 'Owner pays the deposit in cash']);
  assert.deepEqual(CS.goodToKnow({ notes: T }, false, 'cleaner').notes, []);
  assert.deepEqual(CS.goodToKnow({ notes: T }, false, 'owner').notes.map((x) => x.p), ['Broken lamp', 'Gate code changed']);
  assert.deepEqual(CS.V7_alerts({ notes: T }, 'cleaner'), []);
});

test('notesEdit keeps a hidden note hidden', () => {
  const s = CS.notesEdit('2026-10-10: [hidden] Owner pays the deposit', 0, { text: 'Owner pays the deposit on arrival', date: '2026-10-10' }, TODAY);
  assert.equal(s, '2026-10-10: [hidden] Owner pays the deposit on arrival');
});

test('Today: no [hidden] marker prints anywhere; the cleaner never sees the hidden note, the owner sees it without the marker', async () => {
  const g = { uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', notes: '2026-10-10: !! [hidden] Owner pays the deposit in cash || 2026-10-10: ! Likes the room cool' };
  const html = async (role) => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest Two', TODAY, '2026-10-18')], { next_guest: g }) }) })).els['v-home'].innerHTML;
  const c = await html('cleaner'), o = await html('owner');
  assert.doesNotMatch(c, /\[hidden\]|Owner pays the deposit/); assert.match(c, /Likes the room cool/);
  assert.doesNotMatch(o, /\[hidden\]/); assert.doesNotMatch(o, /Owner pays the deposit in cash/, '3.9.3 set A board R6WToday: an important note that is no allergy or safety note is not red on Today');
  const oc = (await boot({ role: 'owner', hash: '#calendar/next', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest Two', TODAY, '2026-10-18')], { next_guest: g }) }) })).els['v-calendar'].innerHTML;
  assert.doesNotMatch(oc, /\[hidden\]/); assert.match(oc, /Owner pays the deposit in cash/, 'the owner reads it in the guest card notes');
});
