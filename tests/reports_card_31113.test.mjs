// 3.11.13 (owner 25 Dec: "remove the card - report still owed ... modify the top up to indicate how many report were not yet sent"):
// one staff Today card counts every report not sent yet (the missing list and the reports paid ahead, each check-out once), three rows and "Show all N".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CS, read, boot, baseHandlers } from './_a_harness.mjs';
const require = createRequire(import.meta.url);

test('reportsDue: missing and owed merged, one row per check-out, newest first, nothing capped; owed from today on and missing past 7 days left out', () => {
  const miss = [{ checkout_date: '2026-12-19', checkin_date: '2026-12-16' }, { checkout_date: '2026-12-10', checkin_date: '2026-12-08' }, { checkout_date: 'x' }, null];
  const owed = [{ date: '2026-10-14' }, { date: '2026-10-19' }, { date: '2026-10-17' }, { date: '2026-12-19' }, { date: '2026-12-25' }, { date: '2026-12-26' }, { date: 'bad' }];
  assert.deepEqual(CS.reportsDue(miss, owed, '2026-12-25'), [
    { checkout_date: '2026-12-19', checkin_date: '2026-12-16', days_late: 6 },
    { checkout_date: '2026-10-19', checkin_date: '', days_late: 67 },
    { checkout_date: '2026-10-17', checkin_date: '', days_late: 69 },
    { checkout_date: '2026-10-14', checkin_date: '', days_late: 72 }]);
  assert.deepEqual(CS.reportsDue(null, null, '2026-12-25'), []);
  assert.deepEqual(CS.reportsDue(miss, owed, 'nope'), []);
  assert.equal(CS.reportsDue(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => ({ checkout_date: d })), [], '2026-12-25').length, 5);
});

const today = async (missing, owed) => {
  const app = await boot({ role: 'cleaner', hash: '#home', winInit: (w) => { w.C_PaidNotice = require('../pay/C_paid-notice.js'); },
    handlers: baseHandlers('cleaner', {
      staff_reports_missing_v1: () => (missing ? { error: null, data: { ok: true, missing } } : { error: { message: 'absent' }, data: null }),
      staff_pay_candidates_v1: () => ({ error: null, data: { ok: true, reports_owed: owed, missing_reports: [] } }) }) });
  for (let i = 0; i < 3; i++) await app.flush(); return app;
};
const card = (h) => (/<section class="card glass F_span S_miss"[^]*?<\/section>/.exec(h) || [''])[0];

test('cleaner Today: 4 reports (one missing, three paid ahead) in one card, 3 rows then Show all 4; no word about pay; no Reports still owed card', async () => {
  const app = await today([{ checkout_date: '2026-10-13', checkin_date: '2026-10-10' }], [{ date: '2026-08-14', ref: 'R1', status: 'paid' }, { date: '2026-08-17', ref: 'R1', status: 'paid' }, { date: '2026-08-19', ref: 'R1', status: 'paid' }]);
  const h = app.els['v-home'].innerHTML, c = card(h);
  assert.match(c, /data-open="0"/); assert.match(c, /4 cleaning reports are not sent yet/); assert.match(c, /The details you remember are enough\./);
  assert.deepEqual([...c.matchAll(/data-miss="([^"]+)"/g)].map((m) => m[1]), ['2026-10-13', '2026-08-19', '2026-08-17', '2026-08-14'], 'newest first');
  const hrefs = [...c.matchAll(/href="([^"]+)" data-miss="([^"]+)"/g)];
  assert.equal(hrefs.length, 4); for (const m of hrefs) assert.ok(m[1].endsWith('#door/checklist/' + m[2]) || m[1].endsWith('?stay=' + m[2]), 'each row opens the checklist on its own check-out: ' + m[1]); // framed (#door/checklist/<date>) or the stand-alone door (?stay=<date>)
  assert.equal((c.match(/class="S_missRow S_missX"/g) || []).length, 1, 'the 4th row waits under Show all');
  assert.match(c, /<button class="S_missMore" type="button" data-act="miss-more" data-n="4" aria-expanded="false">Show all 4/);
  assert.match(c, /Stay 10-13 Oct/); assert.match(c, /Wed 19 Aug check-out[^]*Turnover clean/);
  assert.doesNotMatch(h, /S94_owed|Reports still owed|[Pp]aid ahead|already paid|data-C-owed/);
  await app.click({ 'data-act': 'miss-more' });
  const c2 = card(app.els['v-home'].innerHTML);
  assert.match(c2, /data-open="1"/); assert.match(c2, /aria-expanded="true">Show fewer/);
});

test('one report: "One cleaning report is not sent yet", no Show all; a date both missing and owed counts once; owed alone shows even when the missing read is absent', async () => {
  let c = card((await today([{ checkout_date: '2026-10-13', checkin_date: '2026-10-10' }], [{ date: '2026-10-13', ref: 'R1', status: 'paid' }])).els['v-home'].innerHTML);
  assert.match(c, /One cleaning report is not sent yet/); assert.doesNotMatch(c, /S_missMore|S_missX/); assert.match(c, /Stay 10-13 Oct/);
  c = card((await today(null, [{ date: '2026-10-01', ref: 'R1', status: 'paid' }, { date: '2026-09-28', ref: 'R1', status: 'requested' }])).els['v-home'].innerHTML);
  assert.match(c, /2 cleaning reports are not sent yet/); assert.doesNotMatch(c, /S_missMore/);
  c = card((await today([], [{ date: '2026-10-15', ref: 'R1', status: 'paid' }])).els['v-home'].innerHTML);
  assert.equal(c, '', 'a paid-ahead clean for today is not done yet');
});

test('source: the card counts live (never a typed number), Show all opens in place, the quiet owed read stays, What\u2019s new says it', () => {
  const app = read('app.js'), css = read('styles.css'), lib = read('lib.js');
  assert.doesNotMatch(app, /function S94_owedRow/); assert.doesNotMatch(app, /S94_owedRow\(\)/);
  assert.match(app, /n === 1 \? 'One cleaning report is not sent yet' : n \+ ' cleaning reports are not sent yet'/);
  assert.match(app, /window\.C_PaidNotice\.mountOwed\(document\.createElement\('div'\), \{ client: sb, demo: DEMO, quiet: true, onMissing:/, 'the meter reminder still reads the owed answer');
  assert.match(css, /\.S_miss\[data-open="0"\] \.S_missX \{ display: none; \}/);
  const card = app.slice(app.indexOf('function S_missCard'), app.indexOf('function M2_meterDue'));
  assert.doesNotMatch(card, /'[^']*\b(paid|late|overdue|owed|forgot|missed)\b[^']*'/i);
  assert.ok(CS.A_whatsNew('cleaner', {}).some((i) => i.title === 'Cleaning reports in one card (3.11.13)'));
  assert.ok(!CS.A_whatsNew('admin', {}).some((i) => /Cleaning reports in one card/.test(i.title)));
  assert.match(lib, /function reportsDue\(missing, owed, today\)/);
});

test('checklist: a check-out older than the 30-day look-back moves the cleaning date once, from today\u2019s untouched form', () => {
  const h = read('checklist/index.html');
  assert.match(h, /else if \(!K_wantStay\.moved && want < dateStr && dateStr === todayManila\(\) && !el\('lastGuestName'\)\?\.value\) \{\s*K_wantStay\.moved = true;/);
  assert.match(h, /de\.value = want; de\.dispatchEvent\(new Event\('input'\)\); de\.dispatchEvent\(new Event\('change'\)\);/);
});
