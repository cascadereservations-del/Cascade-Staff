// v7 Today (15 Dec, boards 7 and 7b): the pure V7_ helpers in lib.js and the admin Next card through the app harness. Hand-computed values, demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const NOTES = '2026-10-05: ! Issue: [turnover 2026-10-05] Replace the stained bedding || 2026-10-10: !! Allergic to feather pillows | Request: check in at 9:00 am | Likes the room cool || 2026-10-11: Request: extra towels [addressed 2026-10-12]';
const NEXT = (o) => Object.assign({ uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'vip', stay_count: 8, notes: NOTES, id_photo_path: null, guest_id: null }, o || {});
const CUR = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'returning', notes: null, id_photo_path: null }, o || {});

test('V7_isSafety and V7_alerts: a !! or !!! mark or the word allerg; addressed notes never; each said once', () => {
  assert.equal(CS.V7_isSafety({ mark: 2, text: 'Gate sticks' }), true);
  assert.equal(CS.V7_isSafety({ mark: 0, text: 'Allergic to cats' }), true);
  assert.equal(CS.V7_isSafety({ mark: 1, text: 'Likes tea' }), false);
  assert.deepEqual(CS.V7_alerts(NEXT(), 'admin'), [{ text: 'Allergic to feather pillows', mark: '!!', allergy: true }]);
  assert.deepEqual(CS.V7_alerts({ notes: '!!! Gate code changed | !!! Gate code changed' }, 'admin'), [{ text: 'Gate code changed', mark: '!!!', allergy: false }]);
  assert.deepEqual(CS.V7_alerts({ notes: null }, 'admin'), []);
});

test('V7_requests: open Request notes only, keyed by date and words', () => {
  assert.deepEqual(CS.V7_requests(NEXT(), 'admin').map((r) => [r.key, r.text]), [['2026-10-10|check in at 9:00 am', 'check in at 9:00 am']]);
  assert.deepEqual(CS.V7_requests({ notes: 'Likes tea' }, 'admin'), []);
});

test('V7_ring: ID, Paid, Door code and Room; an unknown fact is left out; the first missing one is the line', () => {
  const r = CS.V7_ring({ id: true, paid: true, door_code: true }, false);
  assert.deepEqual([r.done, r.total, r.line], [3, 4, 'Room not cleaned yet']);
  assert.deepEqual(r.items.map((x) => x.word), ['ID', 'Paid', 'Door code', 'Room']);
  assert.deepEqual(CS.V7_ring({ id: null, paid: false, door_code: null, owed: 500, paid_amount: 500 }, null).items.map((x) => [x.key, x.ok, x.miss]), [['paid', false, 'Part paid']]);
  assert.equal(CS.V7_ring({ id: true, paid: true, door_code: true }, true).line, 'All ready');
  assert.equal(CS.V7_ring(null, null), null);
});

test('V7_timeline: 12:00 noon out and 2:00 pm in over 8 am to 4 pm; a 9 to 3 water notice sits at 12.5% for 75%; now at 8:25 is 5.2%', () => {
  const t = CS.V7_timeline({ outMin: 720, inMin: 840, notices: [{ type: 'water', start: '09:00', end: '15:00' }], nowMin: 505 });
  assert.deepEqual([t.from, t.to], [480, 960]);
  assert.deepEqual(t.segs, [{ kind: 'stay', left: 0, width: 50 }, { kind: 'clean', left: 50, width: 25 }, { kind: 'in', left: 75, width: 25 }]);
  assert.deepEqual(t.notices, [{ type: 'water', left: 12.5, width: 75, label: 'No water 9 to 3' }]);
  assert.equal(t.now, 5.2);
  assert.equal(CS.V7_timeline({ outMin: 720, inMin: 840, nowMin: null }).now, null);
  assert.equal(CS.V7_timeline({ outMin: 840, inMin: 720 }), null, 'a window that runs backwards draws nothing');
  assert.equal(CS.V7_timeline({ outMin: 720, inMin: 840, notices: [{ type: 'power', start: '17:30', end: null }] }).to, 1140, 'a notice with no end counts one hour and widens the span to whole hours');
});

test('V7_prepare: tasks only (water and power notices on the stay, issue notes with a turnover marker, arrival perks); requests are not tasks', () => {
  const n = NEXT({ tier: 'returning', id_photo_path: 'g/1.jpg' }), ns = [{ id: 'w', type: 'water', date: TODAY, start: '09:00', end: '15:00' }, { id: 'p', type: 'power', date: '2026-10-17', start: '13:00', end: '16:00' }, { id: 'late', type: 'power', date: '2026-10-25', start: '13:00' }, { id: 'r', type: 'rain', date: TODAY }];
  const t = CS.V7_prepare(n, ns, TODAY, 'admin');
  assert.deepEqual(t.map((x) => [x.src, x.tag, x.title]), [
    ['water', 'Water notice, today', 'Fill the water drums before 9:00 am'],
    ['power', 'Power notice, Sat 17 Oct', 'Check the emergency lights before 1:00 pm'],
    ['issue', 'Last turnover, 5 Oct', 'Replace the stained bedding']].concat(CS.tierPerks('returning', { id: true, phase: 'arrival' }).map((p) => ['perk', 'Returning guest', p])));
  assert.equal(t[0].sub, 'No water 9:00 am to 3:00 pm, on the arrival day.');
  assert.ok(!t.some((x) => /9:00 am$/.test(x.title) && x.src !== 'water'), 'the request is not on the list');
  assert.deepEqual(CS.V7_prepare(null, ns, TODAY, 'admin'), []);
  const c = CS.V7_prepCount(t, { [t[0].id]: 1 });
  assert.deepEqual([c.done, c.total, c.line], [1, t.length, '1 of ' + t.length + ' done · check the emergency lights before 1:00 pm next']);
  assert.equal(CS.V7_prepCount(t, {}).line, '0 of ' + t.length + ' done · fill the water drums before 9:00 am first');
  assert.equal(CS.V7_dueToday(t, TODAY), true); assert.equal(CS.V7_dueToday(t.slice(1), '2026-10-14'), false);
  assert.equal(CS.V7_stayKey({ uid: 'stay-2' }), 'stay-2'); assert.equal(CS.V7_stayKey({ checkin_date: '2026-10-15' }), '2026-10-15'); assert.equal(CS.V7_stayKey(null), 'none');
});

const home = async (extra, role = 'admin', more) => (await boot({ role, hash: '#home', handlers: baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY), stayRow('Demo Guest Two', TODAY, '2026-10-18')], extra) }, more || {})) })).els['v-home'].innerHTML;

test('admin Today, turnover day: the answer card first, then the Next card (initials, ring, timeline), the leaving guest as one row, then the folded rows; no loyalty line, no Open guest card', async () => {
  const h = await home({ current_guest: CUR(), next_guest: NEXT({ arrival_ready: { id: true, paid: true, door_code: false } }) });
  const ask = h.indexOf('TC_ask'), card = h.indexOf('TC_next'), leave = h.indexOf('TC_leave'), rows = h.indexOf('TC_rows');
  assert.ok(ask > 0 && ask < card && card < leave && leave < rows, 'order: answer, Next, leaving row, rows');
  assert.match(h, /<b>Demo Guest Two<\/b> asks: check in at 9:00 am/);
  assert.match(h, /data-act="v7-ans"[^>]*data-v="yes">Yes<\/button>/);
  assert.match(h, /<span class="TC_ini" aria-hidden="true">DT<\/span>/);
  assert.match(h, /<div class="TC_alert TC_alertbig" role="note" aria-label="Allergy and safety"><p>[\s\S]*?Allergic to feather pillows/); assert.ok(h.indexOf('Allergic') < h.indexOf('US_card'), '3.8.0: the allergy strip sits under the utility alerts (PLAN 2.2)'); assert.equal((h.match(/aria-label="Allergy and safety"/g) || []).length, 1, 'said once, not again on the Next card');
  assert.match(h, /<b>2 of 3 ready<\/b><span class="TC_warnt">No door code yet<\/span>/);
  assert.match(h, /class="TC_tl" role="img" aria-label="Demo Guest One leaves noon, clean noon to 2 pm, guest in 2 pm"/);
  assert.match(h, /<a class="card A_card F_span TC_leave" href="#calendar\/house"[\s\S]*?<span class="num">Now · leaves 12:00 noon · night 3 of 3<\/span>/);
  assert.doesNotMatch(h, /T_now|T_prog|A_more|Open guest card/, 'the full Now card, the loyalty line and the Open guest card link are gone');
  assert.match(h, /<details class="TC_dis" data-tc="prep" data-def="0"><summary class="TC_lr">[\s\S]*?<b>Prepare<\/b><span>Laundry 0 of [0-9]+ · Cleaner 0 of [0-9]+/, 'Dec 18: folded for owner and admin by default, even on arrival day (they open it, and it stays the way they left it)');
  assert.match(h, /<details class="TC_dis" data-tc="who"[\s\S]*?<b>Who is staying<\/b>/);
  assert.match(h, /<details class="TC_dis" data-tc="notes"[\s\S]*?<b>Notes<\/b><span>4 notes · 1 allergy<\/span>/);
});

test('admin Today: a tap on Yes collapses the card to one line; Change opens it again; nothing is sent', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { staff_home_v1: () => HOMEWITH([], { next_guest: NEXT() }) }) });
  const k = { 'data-act': 'v7-ans', 'data-stay': 'stay-2', 'data-k': '2026-10-10|check in at 9:00 am' };
  const calls = app.calls.length;
  await app.click(Object.assign({ 'data-v': 'yes' }, k));
  assert.match(app.els['v-home'].innerHTML, /TC_asked[\s\S]*?You said yes\.[\s\S]*?data-v="">Change<\/button>/);
  await app.click(Object.assign({ 'data-v': '' }, k));
  assert.match(app.els['v-home'].innerHTML, /data-v="yes">Yes<\/button>/);
  assert.equal(app.calls.filter((c, i) => i >= calls && !/^(staff_home_v1|tasks_list_v1|notices_v1|current_staff_access)$/.test(c.name || c[0] || '')).filter((c) => /note|guest|detail/i.test(JSON.stringify(c))).length, 0, 'no server call');
});

test('staff never get the answer card or the ring; a Next card days away keeps to Prepare, Notes and House', async () => {
  const h = await home({ current_guest: CUR({ checkout_date: '2026-10-20' }), next_guest: NEXT({ checkin_date: '2026-10-20', checkout_date: '2026-10-22' }) }, 'cleaner');
  assert.doesNotMatch(h, /TC_ask|TC_ring/);
  const a = await home({ current_guest: CUR({ checkout_date: '2026-10-20' }), next_guest: NEXT({ checkin_date: '2026-10-20', checkout_date: '2026-10-22' }) });
  assert.match(a, /T_now/, 'the guest in the house keeps the Now card while the next arrival is days away');
  assert.doesNotMatch(a.slice(a.indexOf('T_upnext')), /data-tc="who"/);
});

test('the loyalty line left Today and lives on the Calendar guest card', async () => {
  const g = CUR({ checkout_date: '2026-10-17', tier: 'vip', stay_count: 8 });
  const cal = (await boot({ role: 'owner', hash: '#calendar/house', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-17')], { current_guest: g }) }) })).els['v-calendar'].innerHTML;
  assert.match(cal, /<p class="sub T_prog">Top tier<\/p>/);
  assert.doesNotMatch(await home({ current_guest: g }), /T_prog/);
});

test('staff Today, turnover day: the allergy alert first, the next guest with the photo and the cleaning window, Notes folded, Staying now card, Get ready folded, no House row', async () => {
  const h = await home({ current_guest: CUR({ notes: 'Left the spare key in the drawer' }), next_guest: NEXT() }, 'cleaner');
  const alert = h.indexOf('aria-label="Allergy and safety"'), todo = h.indexOf('aria-label="To do today"'), card = h.indexOf('aria-label="Next arrival"'), prep = h.indexOf('data-tc="prep"'), notes = h.indexOf('data-tc="notes"'), leave = h.indexOf('class="card A_card F_span S7_stay"');
  assert.ok(alert > 0 && alert < todo && todo < card && card < notes && notes < leave && leave < prep, 'order (3.8.3 board Today): alert, To do today, Next guest, Notes, Staying now, Get ready: ' + [alert, todo, card, notes, leave, prep]);
  assert.doesNotMatch(h, /data-tc="leave"/, '3.8.3: the Guest leaving fold became the Staying now card');
  assert.equal((h.match(/aria-label="Allergy and safety"/g) || []).length, 1, 'the alert is said once, above the card');
  assert.doesNotMatch(h, /aria-label="Today in the house"|TC_ask|TC_ring|TC_leave|data-tc="house7"/, 'no Now card, answer card, ring, leaving card or House row');
  assert.match(h, /<span class="TC_ini" aria-hidden="true">DT<\/span>/);
  assert.match(h, /class="TC_tl" role="img" aria-label="Demo Guest One leaves noon, clean noon to 2 pm, next guest in 2 pm"/);
  assert.match(h, /<details class="card A_card F_span S7_card S7_ready" data-tc="prep"/, "3.8.1 (owner): Get ready is its own card, closed by default");
  assert.match(h, /class="card A_card F_span S7_stay"[\s\S]*?Demo[\s\S]*?Leaves today/); // 3.8.3: the Staying now card replaces the Guest leaving fold
});

test('staff Today: Mark room ready sits in the action bar and opens the cleaning checklist; the laundry role and a day with no turnover get no bar', async () => {
  const h = await home({ current_guest: CUR(), next_guest: NEXT() }, 'cleaner');
  // 3.7.0: To do today carries Start cleaning and "Already done? Mark the room ready", so the staff Today has no glass bar
  assert.doesNotMatch(h, /V7_hasbar|V7_bar/);
  assert.match(h, /<a class="btn btn-primary btn-block S7_go" data-primary="start-cleaning" href="https:\/\/[^"]+"[^>]*>Start cleaning<\/a><a class="S7_link" href="https:\/\/[^"]+"[^>]*>Already done\? Mark the room ready<\/a>/);
  const quiet = (await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-20'), stayRow('Demo Guest Two', '2026-10-20', '2026-10-22')], { current_guest: CUR({ checkout_date: '2026-10-20' }), next_guest: NEXT({ checkin_date: '2026-10-20', checkout_date: '2026-10-22' }) }) }) })).els['v-home'].innerHTML;
  assert.doesNotMatch(quiet, /V7_bar/);
  assert.doesNotMatch(await home({ current_guest: CUR(), next_guest: NEXT() }, 'laundry'), /V7_bar/);
  assert.doesNotMatch(await home({ current_guest: CUR(), next_guest: NEXT() }), /V7_bar/, 'admin: no bar');
});

test('staff tab bar: Today, Calendar, Tasks and More; KPIs open from a More row with the same access', async () => {
  assert.deepEqual(CS.tabKeys('cleaner'), ['home', 'calendar', 'tasks', 'more']);
  assert.deepEqual(CS.tabKeys('owner'), ['home', 'calendar', 'tasks', 'kpis', 'more']);
  const m = (await boot({ role: 'cleaner', hash: '#more', handlers: baseHandlers('cleaner') })).els['v-more'].innerHTML;
  assert.match(m, /<div class="A_label">Figures and admin<\/div>[\s\S]*?href="#kpis"/);
  const o = (await boot({ role: 'owner', hash: '#more', handlers: baseHandlers('owner') })).els['v-more'].innerHTML;
  assert.doesNotMatch(o, /Key figures/);
});

test('v7 glass: a 14 px blur on the top bar, the tab bar and the action bar only, with a solid fallback (no backdrop filter, reduced transparency, more contrast); 48 px targets on Today', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8'), tok = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
  assert.match(tok, /--v5-blur: blur\(14px\) saturate\(170%\);/);
  assert.match(css, /\.V7_bar \{[^}]*backdrop-filter: var\(--v5-blur\);/);
  const sup = css.slice(css.indexOf('@supports not ((backdrop-filter'), css.indexOf('@media (prefers-contrast: more) { .card'));
  assert.match(sup, /@supports not[\s\S]*?\.V7_bar \{ background: var\(--v5-surf\); \}[\s\S]*?@media \(prefers-reduced-transparency: reduce\) \{[\s\S]*?\.V7_bar \{ -webkit-backdrop-filter: none; backdrop-filter: none; \}[\s\S]*?\.V7_bar \{ background: var\(--v5-surf\); \}/);
  assert.deepEqual([...css.matchAll(/^([^{@\n]*)\{[^}]*backdrop-filter: (?:var\(--v5-blur\)|blur\()/gm)].map((m) => m[1].trim()), ['.appbar, .tabbar', '.A_chipglass', '.V7_bar'], 'no card gets a blur');
  assert.match(css, /\.TC_next a\.TC_nlink \{ min-height: 48px; \}/); assert.match(css, /\.tab \{ min-height: 48px; \}/); assert.match(css, /\.V7_bar \.V7_rbtn \{ min-height: 48px; \}/);
});

test('v5 Calendar cards: Now is blue, Next is green (full tint, no side stripe), both with the Today photo block; the pills follow', async () => {
  const g = CUR({ checkout_date: '2026-10-17' }), n = NEXT({ checkin_date: '2026-10-17', checkout_date: '2026-10-19' });
  const cal = (await boot({ role: 'owner', hash: '#calendar/house', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-17'), stayRow('Demo Guest Two', '2026-10-17', '2026-10-19')], { current_guest: g, next_guest: n }) }) })).els['v-calendar'].innerHTML;
  assert.match(cal, /<div class="card glass G_now" id="house">[\s\S]*?<span class="cap up">Now<\/span><div class="TC_st"><span class="TC_s TC_sn"><svg[^>]*><\/svg><span>Settled in<\/span><\/span><\/div>[\s\S]*?<div class="TC_left G_face"><span class="TC_ph"><span class="TC_ini" aria-hidden="true">DO<\/span><\/span><div class="T_namerow T_gap">/);
  assert.match(cal, /<div class="card glass G_nx" id="next">[\s\S]*?<div class="TC_st"><span class="TC_s TC_sx"><svg[^>]*><\/svg><span>Arrives/); // 3.4.87: coloured text, no pill
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.card\.glass\.G_now \{ background: color-mix\(in oklab, var\(--v5-info-t\) 10%, var\(--v5-surf\)\); border-left: 0;/);
  assert.match(css, /\.card\.glass\.G_nx \{ background: color-mix\(in oklab, var\(--v5-ok-t\) 10%, var\(--v5-surf\)\); border-left: 0;/);
});
