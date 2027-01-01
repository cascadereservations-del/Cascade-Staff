// 3.11.14 (owner 25 Dec 10:27 Manila, "Yes, reword them"): the staff-facing words about payments and reports on the Pay screen, in the paid notice
// and in the staff guide are plain and friendly. A payment still says what it covers (dates and amounts, neutral); no staff-facing text says
// "paid ahead" or "owed". Words only: amounts, pay rules and data are unchanged. Admin-only code (pay/C_admin*.js, the admin Pay and expenses
// lines in lib.js) keeps its own words and is not checked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { FakeEl, load, until } from './C_dom-harness.mjs';
const req = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const BANNED = /paid ahead|\bowed\b|still owe/i;
const visible = (h) => String(h).replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('3.11.14 on shell v160, with the What\u2019s new line for staff (not admin)', () => {
  const app = read('app.js'), lib = read('lib.js');
  // 3.11.15 (smart door codes, shell v161) follows: tests/doorcode-lock.test.mjs keeps the newest
  assert.match(app, /version: '3\.(11\.(1[456789]|2[0-9]|3[0-9])|1[2-9]\.\d+)'/); assert.match(app, /PC_SHELL = 'cs-shell-v1(6[0123456789]|[78][0-9])'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v1(6[0123456789]|[78][0-9])'/); assert.match(read('package.json'), /"version": "3\.(11\.(1[456789]|2[0-9]|3[0-9])|1[2-9]\.\d+)"/);
  assert.match(lib, /admin \? null : \['Clearer words about payments and reports \(3\.11\.14\)'/);
});

test('the paid sentences keep the dates and amounts, in neutral words, one for one report and each for more', () => {
  const T = req('../pay/C_paid-text.js');
  assert.equal(T.owedText([{ date: '2026-10-14', status: 'paid' }]), 'Your pay covers 14 Oct. When you have a moment, please send the cleaning report for it.');
  assert.equal(T.owedText([{ date: '2026-10-14', status: 'paid' }, { date: '2026-10-17', status: 'paid' }]), 'Your pay covers 14 Oct and 17 Oct. When you have a moment, please send the cleaning report for each.');
  assert.equal(T.owedText([{ date: '2026-10-17', status: 'requested' }]), 'Pay for 17 Oct is set up. When you have a moment, please send the cleaning report for it.');
  assert.equal(T.owedText([]), '');
  const one = T.noticeText({ first_name: 'Demo', total: 500, ref: 'DEMO0001', reports_owed: ['2026-10-14'] });
  assert.match(one, /we have sent PHP 500 to your account\. Reference: CASCADE-DEMO0001\. This payment covers 14 Oct\. When you have a moment, please send the cleaning report for it\. Please let us know/);
  const two = T.noticeText({ first_name: 'Demo', total: 1150, ref: 'DEMO0002', reports_owed: ['2026-10-14', '2026-10-17'] });
  assert.match(two, /PHP 1,150[\s\S]* This payment covers 14 Oct and 17 Oct\. When you have a moment, please send the cleaning report for each\./);
  assert.doesNotMatch(T.noticeText({ first_name: 'Demo', total: 500, ref: 'X' }), /covers|cleaning report/, 'no reports, no sentence');
  assert.equal(T.advanceLine({ date: '2026-10-14', guest: 'Demo Guest' }), '14 Oct turnover - Demo Guest (requested before the report)');
});

test('no staff-facing string in the changed files says "paid ahead" or "owed" (case-insensitive)', () => {
  const T = req('../pay/C_paid-text.js');
  global.window = global.window || {}; const N = req('../pay/C_paid-notice.js');
  const rows = [{ date: '2026-10-14', status: 'paid' }, { date: '2026-10-17', status: 'paying' }];
  const out = [T.owedText(rows), T.owedText(['2026-10-19']), T.advanceLine({ date: '2026-10-14' }), T.advanceLine({ checkout_date: '2026-10-14', guest: 'Demo' }),
    T.noticeText({ first_name: 'Demo', total: 650, ref: 'D', reports_owed: ['2026-10-14', '2026-10-17'] }), visible(N.owedHtml(rows, '#door/checklist'))];
  out.forEach((s) => assert.doesNotMatch(s, BANNED, s));
  assert.match(visible(N.owedHtml(rows, '#x')), /Cleaning reports not sent yet/);
  // every string literal of the staff files, attribute and key names aside (data-C-owed, C_owed, reports_owed are code, not words)
  for (const f of ['pay/C_paid-text.js', 'pay/C_paid-notice.js', 'pay/pay.js']) {
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"\\])\/\/.*$/, '$1')).join('\n');
    const lits = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1].replace(/\b(?:data-)?C[-_]owed\b/g, '').replace(/\w*_owed\w*/g, ''));
    lits.forEach((s) => assert.doesNotMatch(s, BANNED, f + ': ' + s));
  }
});

test('the staff Pay screen as drawn: no "paid ahead", "owed" or "already paid"; dates and amounts stay', async () => {
  const cands = { ok: true, payee_name: 'Demo', missing_reports: [], claims: [],
    sessions: [{ id: 's-1', date: '2026-10-24', type: 'turnover', base: 500, transport: 150 }],
    reports_owed: [{ date: '2026-10-14', ref: 'R1', status: 'paid' }, { date: '2026-10-17', ref: 'R1', status: 'paid' }, { date: '2026-10-19', ref: 'R2', status: 'requested' }],
    advance: [{ checkout_date: '2026-10-22', base: 500, transport: 150 }],
    requests: [{ total: 1150, ref: 'CASCADE-DEMO0002', status: 'paid', created_at: '2026-10-20T02:00:00Z', paid_at: '2026-10-20T06:00:00Z', lines: [{ kind: 'advance', date: '2026-10-14', guest: 'Demo Guest', amount: 500 }, { kind: 'advance', date: '2026-10-17', amount: 650 }] }] };
  const els = { pay: new FakeEl('pay'), 'C_push-slot': new FakeEl('C_push-slot') };
  const ctx = {
    console, setTimeout, setImmediate, Promise, JSON, Math, Object, Array, String, Number, Error, isNaN, parseInt, encodeURIComponent, crypto: globalThis.crypto,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Image: class {}, File: class {}, navigator: { userAgent: 'test' }, sessionStorage: null, location: { search: '', hash: '' },
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, createElement: () => ({}) }, scrollY: 0, scrollTo() {},
    fetch: async () => ({ json: async () => ({ ok: true }) }),
    supabase: { createClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) }, rpc: async (n) => (n === 'staff_pay_candidates_v1' ? { data: cands, error: null } : { data: null, error: { code: 'PGRST202' } }) }) },
  };
  ctx.self = ctx; ctx.window = ctx; ctx.addEventListener = () => {};
  load(['icons.js', 'lib.js', 'pay/pay-lib.js', 'pay/C_paid-text.js'], ctx);
  ctx.C_Push = { status: async () => ({ state: 'hidden' }), words: (x) => x };
  els.pay.querySelector = () => ({ addEventListener() {}, insertAdjacentHTML() {} });
  load(['pay/pay.js'], ctx);
  await until(() => /Your requests/.test(els.pay.innerHTML), 'pick with requests');
  const h = els.pay.innerHTML, t = visible(h);
  assert.doesNotMatch(t, BANNED); assert.doesNotMatch(t, /already paid/i);
  assert.match(t, /Wed 14 Oct · paid/); assert.match(t, /Mon 19 Oct · pay requested/); assert.match(t, /Thu 22 Oct · not paid yet/);
  assert.match(t, /14 Oct turnover - Demo Guest \(requested before the report\)/); assert.match(t, /17 Oct turnover \(requested before the report\)/);
  assert.match(t, /When you have a moment, please send each report\. The app will remind you\./);
  assert.match(t, /₱1,150/); assert.match(t, /₱650/);
});

test('the staff guide describes the one Today card and a payment before the report, with no "paid ahead" or "owed"', () => {
  const g = read('guide/staff/index.html');
  assert.doesNotMatch(visible(g), BANNED);
  assert.doesNotMatch(g, /Reports still owed/);
  assert.match(g, /One card counts every cleaning report not sent yet, for example <strong>2 cleaning reports are not sent yet<\/strong>\. Tap <strong>Send the report<\/strong> on each one when you have a moment\. More than three\? Tap <strong>Show all<\/strong> to see the rest\./);
  assert.equal((g.match(/One card counts every cleaning report not sent yet/g) || []).length, 2, 'the pin and its numbered key say the same');
  assert.match(g, /<aside class="callout note"><p><strong>A payment can come before the report\.<\/strong> Under <strong>Cleans with no report yet<\/strong> you can tick a clean and be paid for it now\./);
  assert.match(g, /\{"t":"Cleaning reports not sent yet","h":"s15-work"/);
});
