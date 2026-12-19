// s105 fix round: Today card layout (name, key line and ID pill beside the face), tier ribbon colours in both themes, next-arrival prep, and the review fixes in lib.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, baseHandlers, TODAY } from './_a_harness.mjs';

const GUEST = (o) => Object.assign({ guest_name: 'Ana Reyes', checkin_date: '2026-10-13', checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 4, repeat: true, stay_count: 3, tier: 'returning', tier_line: null, notes: null, id_photo_path: 'g/1.jpg', id_face_box: { x: 0.1, y: 0.2, w: 0.2, h: 0.4, src: 'vision' } }, o || {});
const house = async (cur, extra, role = 'cleaner') => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([], Object.assign({ current_guest: cur }, extra || {})) }) })).els['v-home'].innerHTML;
const plus = (n) => CS.addDays(TODAY, n);

// 3.8.3 lane E retired: layout: the name, the key day/time line and the ID pill are inside .T_id beside the | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

// 3.8.3 lane E retired: chip: one tier chip per guest, a first stay gets its own (s119 v4)', async () => { | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
test('chip tokens: defined in light and both dark blocks, text 4.5:1 on its own background (s119 v4), styles.css holds no raw colour for it', () => {
  const tk = read('tokens.css'), css = read('styles.css');
  assert.equal(tk.split('--v5-rib-returning-bg:').length - 1, 3, 'light, media dark, data-theme dark');
  for (const t of ['returning', 'regular', 'vip']) {
    const vals = [...tk.matchAll(new RegExp('--v5-rib-' + t + '-bg: (#[0-9A-F]{6}); --v5-rib-' + t + '-fg: (#[0-9A-F]{6}); --v5-rib-' + t + '-bar: (#[0-9A-F]{6});', 'g'))];
    assert.equal(vals.length, 3, t);
    for (const [, bg, fg, bar] of vals) { assert.ok(ratio(bg, fg) >= 4.5, t + ' text ' + ratio(bg, fg).toFixed(2)); assert.ok(ratio(bg, bar) >= 2.5, t + ' bar ' + ratio(bg, bar).toFixed(2)); }
    assert.match(css, new RegExp('\\.T_badge\\.p-tier-' + t + ' \\{ background: var\\(--v5-rib-' + t + '-bg\\); color: var\\(--v5-rib-' + t + '-fg\\); border-left-color: var\\(--v5-rib-' + t + '-bar\\); \\}'));
  }
  assert.doesNotMatch(css, /\.T_ribbon/, 'the ribbon is gone (T_badge rules stay for the Guest tiers table)');
  for (const [n, c] of [['t1', ''], ['t2', ' T_c-returning'], ['t3', ' T_c-regular'], ['t4', ' T_c-vip']]) assert.equal(tk.split('--v5-' + n + '-bg:').length - 1, 3, n + ' in all three blocks');
});

// 3.8.3 lane E retired: s109 up next: the incoming guest is its own card under the in-house one for every ro | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

test('goodToKnow: guest count ignores the main guest own companion row', () => {
  assert.equal(CS.goodToKnow({ guest_name: 'Ana Reyes', companions: [{ name: ' ana reyes ' }, { name: 'Ben' }] }, true).guests, 2);
  assert.equal(CS.goodToKnow({ guest_name: 'Ana Reyes', companions: [{ name: 'Ana Reyes' }] }, true).guests, null);
  assert.equal(CS.goodToKnow({ guest_name: 'Ana', companions: [{ name: 'Ben' }, { name: 'Cy' }] }, true).guests, 3);
});

test('goodToKnow: ID state prefers arrival_ready, and an unlinked stay without a photo says nothing', () => {
  const a = CS.goodToKnow({ arrival_ready: { id: true } }, true); assert.deepEqual([a.id, a.idKnown], [true, true]);
  const b = CS.goodToKnow({ guest_id: null }, false); assert.deepEqual([b.id, b.idKnown], [false, false]);
  assert.equal(CS.goodToKnow({ guest_id: 'abc' }, false).idKnown, true); assert.equal(CS.goodToKnow({}, false).idKnown, true);
});

test('wxCard watch window edges with a fixed clock: start passed and end not passed is any time, end passed is over; NaN temp is no reading', () => {
  const at = (hm) => Date.parse('2026-10-15T' + hm + ':00+08:00');
  const p = { weather: { fetched_at: new Date(at('16:50')).toISOString(), current: { temp: 29, description: 'Light rain', rain_prob: 80, today_high: 32, today_low: 26 } } };
  const v = { weather: { watch: { text: 'Rain watch, 2 to 5 pm', peak: 80 }, hours: [{ label: '3 pm', pct: 80 }] } };
  const a = CS.wxCard(p, v, at('16:59')); assert.deepEqual([a.soon, a.action], [true, 'Rain may start any time. Bring towels and mats in now.']);
  const b = CS.wxCard(p, v, at('17:01')); assert.deepEqual([b.soon, b.action], [false, '']);
  const c = CS.wxCard(p, v, at('14:00')); assert.deepEqual([c.soon, c.action], [true, 'Bring towels and mats in before 2 pm'], 'start not passed: unchanged');
  assert.equal(CS.wxCard({ weather: { current: { temp: 'abc' } } }, null), null);
});

test('Today: no weather reading draws no Weather card; a past check-out date falls back to the stay dates line', async () => {
  const h = await house(GUEST({ checkin_date: plus(-5), checkout_date: plus(-1), nights: 4 }), { weather: null });
  assert.doesNotMatch(h, /W_card|not available/); assert.doesNotMatch(h, /Out.\d+.\w+,/);  // 3.8.3: the classic stay-dates line is retired with the classic card
});
