// Pins s100 (D-352) on the checklist: the follow-up card about an earlier report has a third answer. Dec 31 (owner): the report itself needs both meter photos, so its own offer to go without is gone.
// Runs the real code: the functions are cut out of checklist/index.html and evaluated with a thin stub page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a > 0 && b > a, from); return html.slice(a, b); };
const third0 = cut('function showNoMeterPhotoBox()', "/* Dec 31 (owner): both meter photos are required.");
const third = cut('function paintMeterFollowupCopy()', 'async function loadMeterFollowups()') + third0;

function world({ fetchImpl, state: st = {}, checkout = '2026-10-29' } = {}) {
  const els = {}, calls = [];
  const mk = () => ({ closest: () => ({ querySelector: () => ({ focus() {} }) }), querySelector: () => ({ innerHTML: '' }), hidden: false, disabled: false, value: '', textContent: '', classList: { add() {}, remove() {} }, focus() {}, scrollIntoView() {} });
  const E = (id) => (els[id] ||= mk());
  E('checkOutDate').value = checkout;
  const state = { phase: 1, cleaningType: 'turnover', meterPhotos: [null, null], meterPhotosSkipped: false, meterSkipRevealed: false, meterSkipAllowed: null, ...st };
  const ctx = {
    state, el: E, calls, navigator: { onLine: true }, PROPERTY_ID: 'prop-1', SUPABASE_URL: 'https://x',
    staffHeaders: async () => ({}), document: { querySelectorAll: () => ['a', 'b', 'c'].map(() => mk()), }, escapeHtml: (x) => String(x),
    fetch: async (url, o) => { const fn = String(url).split('/rpc/')[1]; const body = JSON.parse(o.body); calls.push({ fn, body }); return fetchImpl(fn, body); },
  };
  const api = new Function(...Object.keys(ctx), third +
    '\nreturn { reportNoMeterPhoto, showNoMeterPhotoBox };')(...Object.values(ctx));
  return { ctx, api, els, calls, state };
}
const ok = (v, status = 200) => ({ ok: status < 400, status, json: async () => v });

test('third follow-up answer: short reason is held back, each raised row is reported, ok hides the card', async () => {
  const w = world({ fetchImpl: () => ok({ ok: true }) });
  w.state.meterFollowups = [{ session_id: 's1' }, { session_id: 's2' }];
 
  w.els['mf-nophoto-why'] = { value: 'abc', focus() {} };
  await w.api.reportNoMeterPhoto();
  assert.equal(w.calls.length, 0);
  w.els['mf-nophoto-why'].value = '  Phone lost the photos  ';
  await w.api.reportNoMeterPhoto();
  assert.deepEqual(w.calls, [
    { fn: 'report_no_meter_photo_v1', body: { p_session_id: 's1', p_note: 'Phone lost the photos' } },
    { fn: 'report_no_meter_photo_v1', body: { p_session_id: 's2', p_note: 'Phone lost the photos' } },
  ]);
  assert.equal(w.els['meter-followup'].hidden, true);
  assert.deepEqual(w.state.meterFollowups, []);
});

test('third follow-up answer: a refusal shows its message; offline shows the did-not-save line', async () => {
  const w = world({ fetchImpl: () => ok({ ok: false, reason: 'neighbour_skipped', message: 'The stay next to this one also has no meter photo.' }) });
  w.state.meterFollowups = [{ session_id: 's1' }];
  w.els['mf-nophoto-why'] = { value: 'Phone lost the photos', focus() {} };
  await w.api.reportNoMeterPhoto();
  assert.equal(w.els['meter-followup-foot'].textContent, 'The stay next to this one also has no meter photo.');
  const off = world({ fetchImpl: () => { throw new TypeError('offline'); } });
  off.state.meterFollowups = [{ session_id: 's1' }];
  off.els['mf-nophoto-why'] = { value: 'Phone lost the photos', focus() {} };
  await off.api.reportNoMeterPhoto();
  assert.match(off.els['meter-followup-foot'].textContent, /^That did not save/);
});

test('S1: two rows, first saved, second refused: only the unanswered row is left and a retry writes only that one', async () => {
  let n = 0;
  const w = world({ fetchImpl: () => (++n === 1 ? ok({ ok: true }) : ok({ ok: false, message: 'The stay next to this one also has no meter photo.' })) });
  w.state.meterFollowups = [{ session_id: 's1', vision_verdict: 'mismatch' }, { session_id: 's2' }];
 
  w.els['mf-nophoto-why'] = { value: 'Phone lost the photos', focus() {} };
  await w.api.reportNoMeterPhoto();
  assert.deepEqual(w.state.meterFollowups, [{ session_id: 's2' }]);
  assert.equal(w.els['meter-followup-foot'].textContent, 'The stay next to this one also has no meter photo. The other report was saved.');
  assert.equal(w.els['meter-followup-list'].innerHTML.match(/<li>/g).length, 1);
  assert.notEqual(w.els['meter-followup']?.hidden, true);
  await w.api.reportNoMeterPhoto();
  assert.deepEqual(w.calls.map((c) => c.body.p_session_id), ['s1', 's2', 's2']);
});

// ── Fix round 2 ──
const NOTE = 'This number does not fit the readings before and after. It is kept for now and checked when the next meter photo comes in.';
const orderSrc = cut('const METER_ORDER_NOTE', 'function meterFindings(') + cut('function meterFindings(', '  // Photo provenance') + 'return out; }';
function findingsWorld(skipped, elec) {
  const vals = { electricMeterReading: String(elec), waterMeterReading: '', checkOutDate: '2026-10-29' };
  const state = { meterPhotosSkipped: skipped, meterPhotos: [{}, {}], prevElectricReading: 100, prevWaterReading: 0, nextReading: { electric: 200, water: 0 }, prevReadingDate: '2026-10-25' };
  const fn = new Function('state', 'el', 'todayManila', 'daysBetween', 'ELEC_KWH_PER_DAY_MAX', 'WATER_M3_PER_DAY_MAX', 'DIGIT_SLIP_FACTOR',
    orderSrc + '\nreturn { meterFindings, meterOrderRefuses, METER_ORDER_NOTE };');
  return fn(state, (id) => ({ value: vals[id] ?? '' }), () => '2026-10-29', () => 4, 99, 99, 50);
}

test('X1: a declared no-photo report with a reading below the earlier or above the later stay gets the calm note, not a refusal', () => {
  for (const v of [90, 250]) {
    const w = findingsWorld(true, v);
    assert.equal(w.meterOrderRefuses(['x']), false, 'gate does not refuse');
    assert.ok(w.meterFindings().includes('Electric: ' + NOTE), String(v));
    assert.ok(!w.meterFindings().some((f) => /does not run backwards|read the photo again|lower than|higher than/.test(f)));
  }
});

test('s104: with photos the same readings only get a gentle note and never refuse', () => {
  const lo = findingsWorld(false, 90), hi = findingsWorld(false, 250);
  assert.equal(lo.meterOrderRefuses(['x']), false);
  assert.equal(lo.meterFindings()[0], 'Electric: Last stay was 100 kWh, so this should be 100 or more. You can still send. An admin will check it.');
  assert.equal(hi.meterFindings()[0], 'Electric: The next stay was 200 kWh, so this should be 200 or less. You can still send. An admin will check it.');
});

test('s104 wiring: submit asks once in an in-app sheet, keyed on the readings; Yes always sends; no toast-only path, no window.confirm', () => {
  const gate = cut('const backwards = [', 'state.isSubmitting = true;');
  assert.match(gate, /state\.meterOrderConfirmedKey !== orderKey\) \{\s*openMeterOrderSheet\(backwards, orderKey\);\s*return;/);
  assert.match(gate, /\$\{m\.label\} \$\{v\} is lower than the last stay \(\$\{m\.prev\}\)\. Is the number right\?/);
  assert.doesNotMatch(gate, /showToast|confirm\(/);
  const sheet = cut('function openMeterOrderSheet', 'function meterFindings(');
  assert.match(sheet, /meter-order-send[\s\S]*meterOrderConfirmedKey = modal\.dataset\.key[\s\S]*proceedWithSubmission\(\)/);
  assert.match(sheet, /meter-order-fix[\s\S]*focus\(\)/);
  assert.doesNotMatch(sheet, /window\.confirm/);
  assert.match(html, /id="meter-order-fix"[^>]*>Fix the number</);
  assert.match(html, /id="meter-order-send"[^>]*>Yes, send it</);
  assert.match(html, /id="meter-order-modal" role="dialog" aria-modal="true"/);
});

test('s104: a follow-up row with resend_requested_at says Lloyd asked for a new photo', () => {
  const list = cut('function renderMeterFollowupList()', 'async function reportNoMeterPhoto()');
  assert.match(list, /r\.resend_requested_at \? 'An admin asked for a new photo of this meter'/);
});

test('F2/F3/F1b: partial save repaints head and copy; a later offline failure says the other was saved; success clears the box', async () => {
  const rows = [{ session_id: 's1', vision_verdict: 'mismatch' }, { session_id: 's2', vision_verdict: 'unreadable' }];
  const build = (fetchImpl) => {
    const els = {};
    const mk = () => ({ hidden: false, disabled: false, value: '', textContent: '', innerHTML: '', closest: () => null, focus() {}, querySelector: () => els.head || (els.head = { innerHTML: '' }) });
    const E = (id) => (els[id] ||= mk());
    E('mf-nophoto-why').value = 'phone lost them';
    const state = { meterFollowups: rows.slice() };
    const ctx = { state, el: E, escapeHtml: String, SUPABASE_URL: 'https://x', staffHeaders: async () => ({}), document: { querySelectorAll: () => [mk()] }, fetch: fetchImpl };
    const src = third;
    const api = new Function(...Object.keys(ctx), src + '\nreturn { reportNoMeterPhoto };')(...Object.values(ctx));
    return { els, state, api };
  };
  let n = 0;
  const w1 = build(async () => { if (n++ === 0) return ok([{ ok: true }]); throw new Error('offline'); });
  await w1.api.reportNoMeterPhoto();
  assert.match(w1.els['meter-followup-foot'].textContent, /you may be offline\. Try again when you have signal\. The other report was saved\.$/);
  assert.match(w1.els.head.innerHTML, /A meter photo needs another look/, 'head follows the remaining row, which does not block');
  const w2 = build(async () => ok([{ ok: true }]));
  await w2.api.reportNoMeterPhoto();
  assert.equal(w2.els['mf-nophoto-why'].value, '');
  assert.equal(w2.els['mf-nophoto-box'].hidden, true);
  assert.equal(w2.els['meter-followup'].hidden, true);
});

test('s103 (D-354): a meter mismatch never blocks a report; the card is never worded as blocking and names the report', () => {
  assert.doesNotMatch(html, /meterBlocked/);
  assert.doesNotMatch(html, /Answer this before the next report|has to be answered before the next turnover/);
  const paint = cut('function paintMeterFollowupCopy()', 'async function loadMeterFollowups()');
  assert.match(paint, /A meter photo needs another look/);
  assert.match(paint, /This is about an earlier report, not the one you are doing now\. You can still send today/);
  const list = cut('function renderMeterFollowupList()', 'async function reportNoMeterPhoto()');
  assert.match(list, /Report sent \$\{when\}/);
  assert.match(list, /Checkout \$\{co\}/);
});

// ── s103 round 2 (D-354): photos are judged against the checkout day; late and out-of-order reports only get a gentle note ──
const r2 = new Function(cut('const YMD_RE =', 'function renderMeterNudge()') + '\nreturn { photoDateNote, reportTimingNotes, photoStampText, manilaYmd };')();
const at = (ymd, hh = 12) => Date.parse(`${ymd}T${String(hh).padStart(2, '0')}:00:00+08:00`);

test('S2-2: a photo is judged against the checkout day (-1..+3 Manila), not the day it is sent', () => {
  assert.equal(r2.photoDateNote('Electric', at('2026-10-25'), '2026-10-21'), 'Electric: photo taken Oct 25 · the checkout was Oct 21. An admin will check it.');
  assert.doesNotMatch(r2.photoDateNote('Electric', at('2026-10-25'), '2026-10-21'), /Please|must|should/, 'a note, never a request');
  assert.equal(r2.photoDateNote('Water', at('2026-10-20'), '2026-10-21'), '', 'the day before the checkout is calm (D-462)');
  assert.match(r2.photoDateNote('Water', at('2026-10-19'), '2026-10-21'), /photo taken Oct 19/, 'checkout-2 is off');
  assert.equal(r2.photoDateNote('Water', at('2026-10-21'), '2026-10-21'), '');
  assert.equal(r2.photoDateNote('Water', at('2026-10-22'), '2026-10-21'), '');
  assert.equal(r2.photoDateNote('Water', at('2026-10-23'), '2026-10-21'), '', '+2 is calm');
  assert.equal(r2.photoDateNote('Water', at('2026-10-24'), '2026-10-21'), '', '+3 is calm');
  assert.match(r2.photoDateNote('Water', at('2026-10-25'), '2026-10-21'), /photo taken Oct 25/, '+4 is off');
  assert.equal(r2.photoDateNote('Water', Date.parse('2026-10-24T20:30:00Z'), '2026-10-21') !== '', true, '04:30 Manila on the 25th is outside');
  assert.equal(r2.photoDateNote('Water', at('2026-10-23'), ''), undefined, 'no checkout: the old rule applies');
  assert.equal(r2.photoDateNote('Water', null, '2026-10-21'), undefined);
});

test('S2-4: late and out-of-order are gentle notes; nothing for an on-time report', () => {
  assert.deepEqual(r2.reportTimingNotes('2026-10-30', '2026-10-31', []), []);
  assert.deepEqual(r2.reportTimingNotes('2026-10-31', '2026-10-31', []), []);
  const late = r2.reportTimingNotes('2026-10-29', '2026-10-31', []);
  assert.deepEqual(late, ['Thank you for sending this. When you can, please send the report on the checkout day - it keeps the meter readings easy to check.']);
  const stays = [{ kind: 'checkout', checkout_date: '2026-10-22' }, { kind: 'checkout', checkout_date: '2026-10-25' }, { kind: 'mid_stay', checkout_date: '2026-10-20' }];
  const both = r2.reportTimingNotes('2026-10-29', '2026-10-31', stays);
  assert.equal(both[1], 'There is an earlier stay without a report (checkout Oct 22). If you can, send that one first so the meter readings stay in order.');
  assert.deepEqual(r2.reportTimingNotes('2026-10-22', '2026-10-22', stays), [], 'the stay itself and later stays are not "earlier"');
  assert.deepEqual(r2.reportTimingNotes('', '2026-10-31', stays), []);
});

test('S2-1: the burned-in stamp says Photo time <file time>, and falls back to now when unknown or in the future', () => {
  assert.match(r2.photoStampText({ lastModified: at('2026-10-21', 9) }), /^Photo time .*2026.*09:00:00$/);
  assert.doesNotMatch(r2.photoStampText({}), /^Photo time/);
  assert.doesNotMatch(r2.photoStampText(null), /^Photo time/);
  assert.doesNotMatch(r2.photoStampText({ lastModified: Date.now() + 3 * 86400000 }), /^Photo time/);
  assert.ok(html.includes("meterPhotoMeta: [0, 1].map(i => state.meterPhotos[i])") && html.includes("meter: i === 0 ? 'electric' : 'water'"), 'the report carries each meter photo time and slot');
  assert.ok(html.includes('stamp: photoStampText(file)') && html.includes('const stamp = photoStampText(file);'));
  assert.doesNotMatch(html, /photoTimestamp/);
});

test('3.4.79: meter lines never tell or ask the cleaner to redo anything; Lloyd checks (D-461)', () => {
  const src = cut('function meterFindings(', '/* s103 round 2');
  assert.doesNotMatch(src, /Check with Lloyd|Please check the photo|Check the photo|one digit too many|is this today's reading|Is it the right one|Take a fresh|Use the original/);
  assert.equal(src.split('An admin will check it.`').length - 1, 9);
});

test('Dec 31: both meter photos are required, with no way round them on the report; the draft keeps takenAt', () => {
  assert.doesNotMatch(html, /id="meter-skip-|rpc\/can_skip_meter_photos/);
  assert.match(html, /v\('electricMeterReading'\) && v\('waterMeterReading'\) && state\.meterPhotos\[0\] && state\.meterPhotos\[1\]/);
  assert.match(html, /takenAt: p\.takenAt \? new Date\(p\.takenAt\)\.toISOString\(\) : null/);
});
