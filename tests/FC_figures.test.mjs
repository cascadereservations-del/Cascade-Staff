// Figures check (24 Dec 2026): the figures the app works out itself, against values worked out by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const CS = createRequire(import.meta.url)('../lib.js');

test('earned this month is the work done this month, whenever it was asked for or paid', () => {
  const mine = [{ status: 'paid', total: 1950, created_at: '2026-12-05T12:40:00Z', paid_at: '2026-12-06T01:24:00Z', months: { '2026-11': 1300, '2026-12': 650 } },
    { status: 'cancelled', total: 650, created_at: '2026-12-07T00:00:00Z', months: { '2026-12': 650 } }, { status: 'requested', total: 700, created_at: '2026-11-30T10:00:00Z', months: { '2026-11': 700 } }];
  const cands = { sessions: [{ base: 500, transport: 150, date: '2026-12-21' }, { base: 500, transport: 150, date: '2026-11-28' }], claims: [{ amount: 40, date: '2026-12-21' }] };
  const m = CS.S7_payMonth(cands, mine, '2026-12-24');
  assert.deepEqual([m.earned, m.paid, m.waiting, m.toAsk, m.known], [650 + 650 + 40, 1950, 700, 1340, true]);
});
test('earned is not claimed when the requests are unknown: a failed read, still loading, or an older server', () => {
  const c = { sessions: [], claims: [] };
  assert.equal(CS.S7_payMonth(c, 'bad', '2026-12-24').known, false); assert.equal(CS.S7_payMonth(c, null, '2026-12-24').known, false);
  assert.equal(CS.S7_payMonth(c, [{ status: 'paid', total: 650, paid_at: '2026-12-06T01:24:00Z' }], '2026-12-24').known, false); assert.equal(CS.S7_payMonth(c, [], '2026-12-24').known, true);
});
test('a payment just after midnight in Manila belongs to the new month', () => {
  const q = [{ status: 'paid', total: 650, paid_at: '2026-11-30T21:00:00Z', months: { '2026-11': 650 } }]; // 1 Dec 05:00 Manila
  assert.equal(CS.S7_payMonth({ sessions: [], claims: [] }, q, '2026-12-24').paid, 650);
});
test('what a person can still ask for holds the transport, as their own page asks it', () => {
  const u = { total: 1000, sessions: [{ base: 500, transport: 150 }, { base: 500, transport: null }], claims: [] };
  assert.equal(CS.AD_unreqTotal(u), 1150); assert.equal(CS.AD_owed({ ok: true, unrequested: [u] }).total, 1150); assert.equal(CS.AD_unreqTotal({ total: 'x' }), 0);
});
test('a bill past its due day says since when; one not due yet keeps its words', () => {
  const b = (kind, period, est) => ({ id: 'x', kind, label: 'L', status: 'due', est: 449, isEst: est, dueDay: 27, period, canPay: true, v2: true });
  assert.deepEqual([CS.billRow(b('netflix', '2026-11'), { today: '2026-12-24' }).sub, CS.billRow(b('netflix', '2026-11'), { today: '2026-12-24' }).late], ['November · overdue since 27 Nov', true]);
  assert.equal(CS.billRow(b('electric', '2026-11', true), { today: '2026-12-24' }).sub, 'Overdue since 27 Nov · estimate');
  assert.equal(CS.billRow(b('netflix', '2026-12'), { today: '2026-12-27' }).sub, 'December · due 27th'); assert.equal(CS.billRow(b('electric', '2026-12', true), { today: '2026-12-25' }).sub, 'Due 27th · estimate');
});
