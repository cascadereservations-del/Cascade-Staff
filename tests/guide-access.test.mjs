// Guide access (lane C): the lib helpers that clean and word the new guide-name fields, the Staff phones answer, and the Needs row. Pure; every value is hand-computed.
// Manila is UTC+8. 2026-12-05 is a Saturday.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS } from './_a_harness.mjs';

const T = (s) => Date.parse(s);
const name = (o) => Object.assign({ id: 'n1', typed_name: 'Jun', level: 'none', note: '', first_seen_at: '2026-12-05T01:00:00Z', closes_at: '2026-12-06T01:00:00Z', phones: 2, likely: null }, o || {});

test('GN_clean: an answer from a server without the new fields reads exactly as before', () => {
  const v = CS.GN_clean({ names: [name()], stays: [], fuse: false, mode: 'on' });
  assert.equal(v.names.length, 1); assert.equal(v.names[0].passUntil, ''); assert.equal(v.names[0].passN, 0); assert.equal(v.names[0].closed, false); assert.deepEqual(v.requests, []);
});
test('GN_clean: pass_until, pass_n, closed and requests are read; bad values fall back', () => {
  const v = CS.GN_clean({ names: [name({ pass_until: '2026-12-05T07:10:00Z', pass_n: 2, closed: true }), name({ id: 'n2', pass_until: 'soon', pass_n: 5, closed: 'true' }), name({ id: 'n3', pass_n: 'x' }), name({ id: 'n4', pass_n: 1 })],
    requests: [{ id: 'r1', name: 'Jun\u0007 X', created_at: '2026-12-05T07:10:00Z' }, { id: 'r1', name: 'dup' }, { name: 'no id' }, null] });
  assert.deepEqual(v.names.map((n) => [n.passUntil, n.passN, n.closed]), [['2026-12-05T07:10:00Z', 2, true], ['', 0, false], ['', 0, false], ['', 1, false]]); // closed only for the literal true; 5 and 'x' are not a pass count
  assert.deepEqual(v.requests, [{ id: 'r1', name: 'Jun  X', created: '2026-12-05T07:10:00Z' }]);
});
test('GN_clean: at most 20 live names, closed ones fill what the live ones leave of 30, 5 requests, no duplicate ids', () => {
  const live = Array.from({ length: 25 }, (_, i) => name({ id: 'l' + i })), shut = Array.from({ length: 14 }, (_, i) => name({ id: 'c' + i, closed: true }));
  const v = CS.GN_clean({ names: live.concat(shut, [name({ id: 'l0' })]), requests: Array.from({ length: 8 }, (_, i) => ({ id: 'q' + i, name: 'P' + i })) });
  assert.equal(CS.GN_live(v.names).length, 20); assert.equal(CS.GN_earlier(v.names).length, 10); assert.equal(v.requests.length, 5);
  // GC-8: 5 live and 30 closed from the server (live first, 30 in all) keeps 25 closed, not 10
  const w = CS.GN_clean({ names: Array.from({ length: 5 }, (_, i) => name({ id: 'l' + i })).concat(Array.from({ length: 30 }, (_, i) => name({ id: 'c' + i, closed: true }))) });
  assert.equal(CS.GN_live(w.names).length, 5); assert.equal(CS.GN_earlier(w.names).length, 25);
});
test('GN_clean: not the contract shape is null, never an empty list', () => {
  assert.equal(CS.GN_clean(null), null); assert.equal(CS.GN_clean({ ok: false }), null); assert.equal(CS.GN_clean({ names: 'x' }), null); assert.equal(CS.GN_clean([]), null);
});
test('GN_live and GN_earlier split on closed, in order', () => {
  const v = CS.GN_clean({ names: [name({ id: 'a' }), name({ id: 'b', closed: true }), name({ id: 'c' })] });
  assert.deepEqual(CS.GN_live(v.names).map((n) => n.id), ['a', 'c']); assert.deepEqual(CS.GN_earlier(v.names).map((n) => n.id), ['b']);
});

test('GN_devices: staff, guests and the three switches; only literal true is on', () => {
  const v = CS.GN_devices({ staff: [{ id: 's1', name: 'Jun', status: 'requested', created_at: '2026-12-05T07:10:00Z', last_used_at: null }, { id: 's2', name: 'Ana', status: 'active', created_at: 'x', last_used_at: '2026-12-05T01:00:00Z' }, { id: 's3', name: 'Old', status: 'removed' }, { id: 's1', status: 'active' }],
    guests: [{ id: 'g1', guest_name: 'Maria S\u0001', proof: 'strong', last_used_at: null, last_checkout: '2026-11-20' }, { id: 'g2', guest_name: 'Ana', proof: 'weird' }], flags: { pass24: true, staff_dev: 'yes', guest_dev: false } });
  assert.deepEqual(v.staff.map((x) => [x.id, x.status]), [['s1', 'requested'], ['s2', 'active']]); // a removed row and a repeated id are dropped
  assert.deepEqual(v.guests.map((x) => [x.guest, x.proof, x.lastCheckout]), [['Maria S', 'strong', '2026-11-20'], ['Ana', 'soft', '']]);
  assert.deepEqual(v.flags, { pass24: true, staff_dev: false, guest_dev: false }); assert.equal(v.single, false);
});
test('GN_devices: caps of 40 staff and 30 guests; another property; missing flags are all off; wrong shape is null', () => {
  const v = CS.GN_devices({ staff: Array.from({ length: 50 }, (_, i) => ({ id: 's' + i, name: 'N', status: 'active' })), guests: Array.from({ length: 45 }, (_, i) => ({ id: 'g' + i, guest_name: 'G' })) });
  assert.equal(v.staff.length, 40); assert.equal(v.guests.length, 30); assert.deepEqual(v.flags, { pass24: false, staff_dev: false, guest_dev: false });
  assert.equal(CS.GN_devices({ staff: [], guests: [], single_property: true, flags: {} }).single, true);
  assert.equal(CS.GN_devices(null), null); assert.equal(CS.GN_devices({ ok: false }), null); assert.equal(CS.GN_devices({ staff: [] }), null);
});

test('GN_time: Manila time, am and pm, midnight and noon', () => {
  assert.equal(CS.GN_time('2026-12-05T07:10:00Z'), 'Sat 5 Dec, 3:10 pm');
  assert.equal(CS.GN_time('2026-12-05T16:30:00Z'), 'Sun 6 Dec, 12:30 am'); // 00:30 Manila, next day
  assert.equal(CS.GN_time('2026-12-05T04:00:00Z'), 'Sat 5 Dec, 12:00 pm');
  assert.equal(CS.GN_time('2026-12-05T01:05:00Z'), 'Sat 5 Dec, 9:05 am');
  assert.equal(CS.GN_time(''), ''); assert.equal(CS.GN_time(null), ''); assert.equal(CS.GN_time('nope'), '');
});
test('GN_passLine: only a live pass says anything', () => {
  const now = T('2026-12-05T01:00:00Z');
  assert.equal(CS.GN_passLine('2026-12-05T07:10:00Z', now), 'Guide open until Sat 5 Dec, 3:10 pm.');
  assert.equal(CS.GN_passLine('2026-12-05T01:00:00Z', now), ''); assert.equal(CS.GN_passLine('2026-12-04T01:00:00Z', now), ''); assert.equal(CS.GN_passLine('', now), ''); assert.equal(CS.GN_passLine(null, now), '');
});
test('GN_passLabel: first, second, none after two, none with the switch off or unknown', () => {
  assert.equal(CS.GN_passLabel(0, true), 'Allow 24 hours'); assert.equal(CS.GN_passLabel(1, true), 'Allow 24 more hours'); assert.equal(CS.GN_passLabel(2, true), '');
  assert.equal(CS.GN_passLabel(0, false), ''); assert.equal(CS.GN_passLabel(0, undefined), ''); assert.equal(CS.GN_passLabel(0, 'true'), '');
});
test('GN_asked: the request time is in the line (plan 6)', () => {
  const now = T('2026-12-05T07:13:00Z');
  assert.equal(CS.GN_asked('2026-12-05T07:10:00Z', now), 'Asked 3 minutes ago (Sat 5 Dec, 3:10 pm).');
  assert.equal(CS.GN_asked('2026-12-05T07:12:40Z', now), 'Asked just now (Sat 5 Dec, 3:12 pm).');
  assert.equal(CS.GN_asked('2026-12-05T04:13:00Z', now), 'Asked 3 hours ago (Sat 5 Dec, 12:13 pm).');
  assert.equal(CS.GN_asked('', now), '');
});
test('GN_dayOf and GN_lastUsed: Manila days, today, yesterday, a date, never', () => {
  const now = T('2026-12-05T07:13:00Z'); // 15:13 Manila, Sat 5 Dec
  assert.equal(CS.GN_dayOf('2026-12-02T10:00:00Z'), '2 Dec'); assert.equal(CS.GN_dayOf('x'), '');
  assert.equal(CS.GN_lastUsed('2026-12-05T01:00:00Z', now), 'today');
  assert.equal(CS.GN_lastUsed('2026-12-04T10:00:00Z', now), 'yesterday');
  assert.equal(CS.GN_lastUsed('2026-12-02T23:00:00Z', now), '3 Dec'); // 07:00 Manila on the 3rd
  assert.equal(CS.GN_lastUsed('2026-12-04T15:59:00Z', now), 'yesterday'); // 23:59 Manila on the 4th
  assert.equal(CS.GN_lastUsed('2026-12-04T16:00:00Z', now), 'today'); // 00:00 Manila on the 5th
  assert.equal(CS.GN_lastUsed(null, now), 'never');
});

const READY = { payload: true, tasks: true, bookings: true, notices: true };
const base = (role, o) => Object.assign({ role, today: '2026-12-05', ready: READY, tasks: [], clashDays: [], bookings: 0, inbox: null, warnings: [], notices: [] }, o || {});
test('Needs row: staff phone requests make their own row only when no guide name needs a look', () => {
  const only = CS.E_attention(base('owner', { sreq: 2 })), row = only.sections.find((s) => s.key === 'gname').rows[0];
  assert.equal(row.title, '2 phones to remember'); assert.equal(row.go.kind, 'sphones'); assert.equal(row.n, 2);
  const one = CS.E_attention(base('owner', { sreq: 1 })).sections.find((s) => s.key === 'gname').rows[0]; assert.equal(one.title, '1 phone to remember');
  const both = CS.E_attention(base('owner', { sreq: 3, gname: [CS.GN_clean({ names: [name()] }).names[0]] })).sections.find((s) => s.key === 'gname').rows[0];
  assert.equal(both.go.kind, 'gname'); assert.match(both.title, /1 guide name to check/);
  assert.equal(CS.E_attention(base('owner', { sreq: 0 })).sections.length, 0);
  assert.equal(CS.E_attention(base('cleaner', { sreq: 2 })).sections.length, 0); // not owner or admin: no row
});
