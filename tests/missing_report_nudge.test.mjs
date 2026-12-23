// missing_report_nudge (Dec 23): the Today card, the Needs you row and the checklist's ?stay= pick. Pure helpers + source checks; no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const CS = createRequire(import.meta.url)('../lib.js');
const ready = { payload: 1, tasks: 1, bookings: 1, notices: 1 };
const dec = [{ checkout_date: '2026-12-23', checkin_date: '2026-12-21' }, { checkout_date: '2026-12-21', checkin_date: '2026-12-19' }];

test('missingList: real dates, 0 to 7 days late, one per check-out, oldest first, at most 3', () => {
  assert.deepEqual(CS.missingList(dec.concat([{ checkout_date: '2026-12-21' }, { checkout_date: '2026-12-10' }, { checkout_date: 'x' }, null]), '2026-12-23'),
    [{ checkout_date: '2026-12-21', checkin_date: '2026-12-19', days_late: 2 }, { checkout_date: '2026-12-23', checkin_date: '2026-12-21', days_late: 0 }]);
  assert.deepEqual(CS.missingList(null, '2026-12-23'), []);
  assert.equal(CS.missingList(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'].map((d) => ({ checkout_date: d })), '2026-12-23').length, 3);
  assert.equal(CS.missingStay({ checkout_date: '2026-12-21', checkin_date: '2026-12-19' }), 'Stay 19-21 Dec');
  assert.equal(CS.missingStay({ checkout_date: '2026-12-21', checkin_date: '' }), '');
});
test('withStay: one stay= before any #, replacing an old one', () => {
  assert.equal(CS.withStay('https://x/checklist/', '2026-12-21'), 'https://x/checklist/?stay=2026-12-21');
  assert.equal(CS.withStay('https://x/checklist/?a=1#top', '2026-12-21'), 'https://x/checklist/?a=1&stay=2026-12-21#top');
  assert.equal(CS.withStay('https://x/c/?stay=2026-12-01', '2026-12-21'), 'https://x/c/?stay=2026-12-21');
  assert.equal(CS.withStay('https://x/c/', 'not-a-date'), 'https://x/c/');
});
test('Needs you: admin sees one row per check-out for the first 3 days (then the Follow-ups task takes over); staff see none here', () => {
  const a = CS.E_attention({ role: 'admin', today: '2026-12-23', ready, tasks: [], bookings: [], missing: dec.concat([{ checkout_date: '2026-12-19', checkin_date: '2026-12-17' }]) });
  assert.equal(a.phase, 'items');
  assert.deepEqual(a.sections.find((s) => s.key === 'miss').rows.map((r) => r.title), ['Cleaning report not in · 21 Dec check-out', 'Cleaning report not in · 23 Dec check-out']);
  const b = CS.A_board(a);
  assert.deepEqual(b.rows.map((r) => r.go), [{ kind: 'day', date: '2026-12-21' }, { kind: 'day', date: '2026-12-23' }]);
  assert.equal(b.n, a.n);
  assert.equal(CS.E_attention({ role: 'cleaner', today: '2026-12-23', ready, tasks: [], missing: dec }).n, 0);
  assert.equal(CS.E_attention({ role: 'admin', today: '2026-12-23', ready, tasks: [], bookings: [], missing: null }).phase, 'clear');
});
test('no blaming words in the cleaner card, the admin row or the push', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8'), lib = readFileSync(new URL('../lib.js', import.meta.url), 'utf8');
  const card = app.slice(app.indexOf('function S_missCard'), app.indexOf('function M2_meterDue'));
  const row = lib.slice(lib.indexOf('missing_report_nudge (Dec 23): a check-out with no cleaning report'), lib.indexOf('var bn = canBk'));
  for (const t of [card, row]) assert.doesNotMatch(t, /'[^']*\b(late|overdue|forgot|failed|missed|should have)\b[^']*'/i); // in the words the cleaner reads, not the code
  assert.match(card, /Send the report/);
  assert.match(app, /'#door\/checklist\/' \+ date/);
  assert.match(app, /doorStay \? CS\.withStay\(d\.url, doorStay\)/);
});
test('checklist: ?stay= picks that check-out once, only while nothing is chosen', () => {
  const h = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8');
  assert.match(h, /function K_wantStay\(\)/);
  assert.match(h, /if \(want && sel\.value === ''\) \{\s*const ix = _stayOptions\.findIndex\(b => b\.kind === 'checkout' && b\.checkout_date === want\);/);
});
