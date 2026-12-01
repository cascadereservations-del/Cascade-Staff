// Staff 3.4.73 (lane U): Today and Calendar. The Calendar agenda is one list in time order under Now, Next, Later; the Next card on Today opens in full
// only for an arrival today or tomorrow, or when nobody is in the house. Names are invented; every expectation is computed by hand from the dates below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, stayRow, TODAY } from './_a_harness.mjs';

// TODAY = 2026-10-15; the window is 14 days, so nights 15 to 28 Oct count.
const NOW = stayRow('Mira Tolen', '2026-10-13', '2026-10-17');
const NEXT = stayRow('Orrin Vale', '2026-10-17', '2026-10-19');
const L1 = stayRow('Pell Ashby', '2026-10-22', '2026-10-24');
const L2 = stayRow('Quin Doran', '2026-10-26', '2026-10-28');

test('agenda order: Now, then Next, then Later by day; open and blocked nights sit in Later at their date', () => {
  const blocks = CS.blockedLines ? [] : [];
  const r = CS.T_agendaGroups([NOW, NEXT, L1, L2], TODAY, 14, NEXT, NOW, blocks);
  assert.equal(r[0].group, 'now'); assert.equal(r[0].st.guest_name, 'Mira Tolen');
  assert.equal(r[1].group, 'next'); assert.equal(r[1].st.guest_name, 'Orrin Vale');
  const later = r.slice(2);
  assert.ok(later.length && later.every((e) => e.group === 'later'));
  const days = later.map((e) => e.day); assert.deepEqual(days, days.slice().sort(), 'Later is in date order');
  // by hand: open 19 to 21 Oct (3 nights, no block here), Pell 22, open 24 to 25 (2 nights), Quin 26, open 28 (1 night)
  assert.deepEqual(later.map((e) => [e.kind, e.day]), [['open', '2026-10-19'], ['stay', '2026-10-22'], ['open', '2026-10-24'], ['stay', '2026-10-26'], ['open', '2026-10-28']]);
  assert.deepEqual(later.filter((e) => e.kind === 'open').map((e) => e.nights), [3, 2, 1]);
});

test('agenda order: a stay comes before a block and an open night on the same day; with no Now or Next there is only Later', () => {
  const r = CS.T_agendaGroups([L1], TODAY, 14, null, null, [{ from: '2026-10-22', to: '2026-10-22', extra: true }]);
  assert.ok(r.every((e) => e.group === 'later'));
  assert.equal(r[0].kind, 'open', 'the 15th to the 21st is free and comes first');
  const same = r.filter((e) => e.day === '2026-10-22').map((e) => e.kind);
  assert.deepEqual(same.slice(0, 2), ['stay', 'block']);
});

test('Next card rule: collapsed for an arrival two or more days out with someone in the house; open for today, tomorrow, or an empty house', () => {
  const g = (d) => ({ guest_name: 'Orrin Vale', checkin_date: d, checkout_date: CS.addDays ? CS.addDays(d, 2) : d });
  const cur = { guest_name: 'Mira Tolen', checkin_date: '2026-10-13', checkout_date: '2026-10-17' };
  assert.equal(CS.T_nextOpen({ current_guest: cur, next_guest: g('2026-10-17') }, TODAY), false, 'two days out');
  assert.equal(CS.T_nextOpen({ current_guest: cur, next_guest: g('2026-10-16') }, TODAY), true, 'tomorrow');
  assert.equal(CS.T_nextOpen({ current_guest: cur, next_guest: g('2026-10-15') }, TODAY), true, 'today');
  assert.equal(CS.T_nextOpen({ current_guest: null, next_guest: g('2026-10-22') }, TODAY), true, 'nobody in the house');
  assert.equal(CS.T_nextOpen({ current_guest: cur, next_guest: null }, TODAY), false, 'no next guest');
  assert.equal(CS.T_nextOpen(null, TODAY), false);
});

test('Today source: arrival blocker first, weather closed by default, Next card gated by T_nextOpen, Calendar keeps the guest cards', () => {
  const app = read('app.js');
  assert.match(app, /errBanner\(\) \+ \(BD\.top \? BD\.html : ''\) \+ H_alertsCard\(\)/, 'blocker is drawn first');
  assert.match(app, /state\.wxOpen === true \? ' open' : ''/, 'weather opens only on a tap');
  assert.match(app, /CS\.T_nextOpen\(/); assert.match(app, /id="TC_cards"/); assert.match(app, /TC_agenda\(p, ng, cg\)/);
});

test('house rules: the Today-Calendar CSS block uses tokens only and 44 px targets', () => {
  const css = read('styles.css'), a = css.indexOf('/* ---- Today-Calendar 3.4.73'), b = css.indexOf('/* ---- s110:');
  assert.ok(a > 0 && b > a);
  const blk = css.slice(a, b).replace(/\/\*[^]*?\*\//g, '');
  assert.doesNotMatch(blk, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'no raw colour');
  assert.doesNotMatch(blk, /font(-size)?:[^;]*\b\d+(\.\d+)?px/, 'no px font');
  assert.match(blk, /min-height:\s*(44|48|52)px/);
});
