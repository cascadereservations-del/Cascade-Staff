// Staff 3.4.78 (D-461, lane M2): the quiet meter notes. Nothing here may block, ask, require or close anything.
// Runs the real code: the pure functions are cut out of checklist/index.html and evaluated; the Today row is checked through lib.js and the owed-card hook.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const html = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a > 0 && b > a, from); return html.slice(a, b); };
const region = cut('const YMD_RE =', 'function renderMeterNudge()');
const m2 = new Function(region + '\nreturn { exifTakenAt, meterTakenAt, meterPhotoTimeLines, meterSameLines, meterBackToBack, photoDateNote };')();
const at = (iso) => Date.parse(iso);

// A tiny Exif APP1 payload ("Exif\0\0" + TIFF) with DateTimeOriginal and, optionally, OffsetTimeOriginal.
function exif({ le = true, dto = '2025:11:23 11:40:05', offset = '+08:00' } = {}) {
  const b = []; const w16 = v => le ? b.push(v & 255, v >> 8) : b.push(v >> 8, v & 255);
  const w32 = v => le ? b.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255) : b.push((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255);
  b.push(...(le ? [0x49, 0x49] : [0x4D, 0x4D])); w16(42); w32(8);
  w16(1); w16(0x8769); w16(4); w32(1); w32(26); w32(0);                                   // IFD0 at 8: one entry, the Exif pointer
  const n = offset ? 2 : 1; w16(n);                                                       // ExifIFD at 26
  w16(0x9003); w16(2); w32(20); w32(26 + 2 + n * 12 + 4);
  if (offset) { w16(0x9011); w16(2); w32(7); w32(26 + 2 + n * 12 + 4 + 20); }
  w32(0);
  for (const ch of dto) b.push(ch.charCodeAt(0)); b.push(0);
  if (offset) { for (const ch of offset) b.push(ch.charCodeAt(0)); b.push(0); }
  return Uint8Array.from([0x45, 0x78, 0x69, 0x66, 0, 0, ...b]);
}

test('M2-1: Exif DateTimeOriginal is read (both byte orders) and the offset tag wins over the Manila default', () => {
  const want = Date.UTC(2025, 10, 23, 3, 40, 5);           // 11:40:05 at +08:00
  assert.equal(m2.exifTakenAt(exif({ le: true })), want);
  assert.equal(m2.exifTakenAt(exif({ le: false })), want);
  assert.equal(m2.exifTakenAt(exif({ offset: null })), want, 'no offset tag: Manila');
  assert.equal(m2.exifTakenAt(exif({ offset: '+00:00' })), Date.UTC(2025, 10, 23, 11, 40, 5));
  assert.equal(m2.exifTakenAt(exif({ dto: 'not a date at all!!' })), null);
  assert.equal(m2.exifTakenAt(new Uint8Array(10)), null);
  assert.equal(m2.exifTakenAt(null), null);
});

test('M2-2: takenAt is the Exif time when the phone wrote one, else the file time; the source says which', () => {
  const now = at('2025-11-24T00:00:00Z');
  assert.deepEqual(m2.meterTakenAt(at('2025-11-24T01:00:00Z'), at('2025-11-23T03:40:05Z'), now), { takenAt: at('2025-11-23T03:40:05Z'), source: 'photo_exif' });
  assert.deepEqual(m2.meterTakenAt(at('2025-11-23T05:00:00Z'), null, now), { takenAt: at('2025-11-23T05:00:00Z'), source: 'photo_file' });
  assert.deepEqual(m2.meterTakenAt(0, null, now), { takenAt: null, source: null });
  assert.equal(m2.meterTakenAt(at('2025-11-23T05:00:00Z'), at('2030-01-01T00:00:00Z'), now).source, 'photo_file', 'an Exif time in the future is ignored');
});

test('M2-3: photo-time line: calm on the checkout day and the day after, the note otherwise (Manila days)', () => {
  const co = '2025-11-23', L = (a, b) => m2.meterPhotoTimeLines([a && { label: 'Electric', takenAt: a }, b && { label: 'Water', takenAt: b }], co);
  const same = at('2025-11-23T11:40:00+08:00');
  const one = L(same, same + 60000);
  assert.deepEqual(one.lines, [{ ok: true, text: 'Photo taken Sun 23 Nov, 11:40 · matches the 23 Nov checkout' }]); assert.equal(one.off, false);
  assert.equal(L(at('2025-11-24T09:10:00+08:00')).lines[0].text, 'Photo taken Mon 24 Nov, 09:10 · the day after the 23 Nov checkout');
  const off = L(at('2025-11-28T10:00:00+08:00'), at('2025-11-28T10:01:00+08:00'));
  assert.deepEqual(off.lines, [{ ok: false, text: 'Photo taken Fri 28 Nov · the checkout was 23 Nov. Lloyd will check it.' }]); assert.equal(off.off, true);
  assert.equal(L(at('2025-11-22T20:00:00+08:00')).off, true, 'the day before the checkout is off');
  assert.equal(L(at('2025-11-24T00:30:00+08:00')).off, false, '00:30 Manila on the 24th is still the day after');
  assert.equal(L(at('2025-11-25T00:30:00+08:00')).off, true, '00:30 Manila on the 25th is two days after');
  const two = L(same, at('2025-11-28T10:00:00+08:00'));
  assert.equal(two.lines.length, 2); assert.match(two.lines[0].text, /^Electric: Photo taken Sun 23 Nov/); assert.match(two.lines[1].text, /^Water: Photo taken Fri 28 Nov .* Lloyd will check it\.$/); assert.equal(two.off, true);
  assert.deepEqual(L(null, null), { lines: [], off: false });
  assert.deepEqual(m2.meterPhotoTimeLines([{ label: 'Electric', takenAt: same }], ''), { lines: [], off: false }, 'no checkout known: no line');
});

test('M2-4: same-number note: the last reading in words, only when a previous reading exists and the number is typed', () => {
  const S = (e, we, pe, pw) => m2.meterSameLines([{ label: 'Electric', raw: e, prev: pe }, { label: 'Water', raw: we, prev: pw }]);
  assert.deepEqual(S('4623', '58.402', 4623, 58.214), [{ ok: false, text: 'Same as the last reading (4,623). Lloyd will check it.' }]);
  assert.equal(S('4641', '58.214', 4623, 58.214)[0].text, 'Water: Same as the last reading (58.214). Lloyd will check it.');
  assert.equal(S('4623', '58.214', 4623, 58.214).length, 2);
  assert.deepEqual(S('', '', 4623, 58.214), [], 'nothing typed');
  assert.deepEqual(S('0', '', 0, null), [], 'no previous reading on file');
  assert.deepEqual(S('4641', '58.402', 4623, 58.214), []);
});

test('M2-5: back to back: under 15 minutes since this phone sent a report, and never from a missing or future stamp', () => {
  const now = at('2025-11-23T12:00:00Z');
  assert.equal(m2.meterBackToBack(now - 14 * 60000 - 59000, now), true);
  assert.equal(m2.meterBackToBack(now - 15 * 60000, now), false);
  assert.equal(m2.meterBackToBack(now + 1000, now), false);
  assert.equal(m2.meterBackToBack(NaN, now), false);
  assert.equal(m2.meterBackToBack(0, now), false);
});

test('M2-6: the report carries the Exif source and the notes; the old findings stay in it; the screen list drops the two lines that are now notes', () => {
  assert.ok(html.includes("takenAtSource: ph.takenAtSource || (ph.takenAt ? 'photo_file' : null)"));
  assert.ok(html.includes("notes: (typeof meterQuietNotes === 'function' ? meterQuietNotes() : [])"));
  assert.ok(html.includes("findings: (typeof meterFindings === 'function' ? meterFindings() : []),"), 'the payload still gets every finding');
  assert.ok(html.includes('const findings = meterFindings(true);'));
  assert.ok(html.includes('if (val === m.prev && !forDisplay) {') && html.includes('if (dateNote && !forDisplay) out.push(dateNote);'));
  assert.ok(html.includes("takenAtSource: p.takenAtSource || null,") && html.includes("takenAtSource: meta.takenAtSource || (meta.takenAt ? 'photo_file' : null)"), 'the draft keeps the source; an old draft restores as the file time');
  assert.match(html, /ls\(METER_B2B_KEY, String\(Date\.now\(\)\)\);/, 'a sent report is remembered on this phone');
});

test('M2-7: nothing the new code adds can block: no disabled, required, confirm or closed window in it', () => {
  const code = cut('/* 3.4.78 (D-461): the quiet notes on the meter step.', 'function renderMeterNudge()').replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const bad of [/disabled/, /required/i, /confirm\(/, /alert\(/, /prompt\(/, /\.open\b/, /classList\.add\('open'\)/, /preventDefault/]) assert.doesNotMatch(code, bad, String(bad));
  const css = cut('/* ── 3.4.78 (D-461): the meter step in the v5 look', '/* ── The forgotten-photo allowance (2026-09-13)');
  assert.doesNotMatch(css.replace(/\/\*[^]*?\*\//g, ''), /#[0-9a-fA-F]{3,6}\b|rgba?\(|--warning-bg: *var\(--(?!v5-sunk)/, 'tokens only, no amber, no literal colour');
  const banner = cut('<div id="meter-b2b"', '<!-- Section B: Meter Readings -->');
  assert.match(banner, /aria-label="Dismiss"/); assert.doesNotMatch(banner, /required|disabled/);
});

test('M2-8: Today: a check-out 2 or more days ago with no report gives the reminder dates; the rest is ignored', () => {
  const CS = require('../lib.js');
  assert.deepEqual(CS.meterDueDates(['2025-11-23', '2025-11-30', '2025-12-01'], '2025-12-02'), ['2025-11-23', '2025-11-30']);
  assert.deepEqual(CS.meterDueDates(['2025-12-01', '2025-12-02'], '2025-12-02'), [], 'yesterday and today are not due yet');
  assert.deepEqual(CS.meterDueDates(['2025-11-20', '2025-11-21', '2025-11-22'], '2025-12-02'), ['2025-11-21', '2025-11-22'], 'two rows at most, the newest');
  assert.deepEqual(CS.meterDueDates(['2025-11-23', '2025-11-23', 'x', null, 5], '2025-12-02'), ['2025-11-23']);
  assert.deepEqual(CS.meterDueDates(null, '2025-12-02'), []); assert.deepEqual(CS.meterDueDates(['2025-11-23'], ''), []);
});

test('M2-9: the owed card hands the same answer to Today (no second request); the cleaner row is neutral and never a push', async () => {
  const N = require('../pay/C_paid-notice.js');
  const calls = []; let got = 'unset';
  const el = { hidden: true, innerHTML: '' };
  await N.mountOwed(el, { client: { rpc: (n) => { calls.push(n); return Promise.resolve({ data: { ok: true, reports_owed: [], missing_reports: ['2025-11-23'] }, error: null }); } }, onMissing: (l) => { got = l; } });
  assert.deepEqual(calls, ['staff_pay_candidates_v1']); assert.deepEqual(got, ['2025-11-23']);
  await N.mountOwed(el, { client: { rpc: () => Promise.resolve({ data: { ok: true, reports_owed: [] }, error: null }) }, onMissing: (l) => { got = l; throw new Error('a failing hook must not break the card'); } });
  assert.equal(got, undefined);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const fn = app.slice(app.indexOf('function M2_meterDue()'), app.indexOf('function H_check('));
  assert.match(fn, /role\(\) !== 'cleaner'/); assert.match(fn, /is still to send\./); assert.doesNotMatch(fn, /p-warn|pill|push|notify|sb\.rpc/);
  assert.ok(app.includes("S_sec('Turnover') + A_turnoverCard(true) + M2_meterDue())"));
});
