// Staff 3.4.87 (owner 2026-12-15, mockup v10): "Settled in" and the loyalty tier are one line of coloured text above the name, no pill backgrounds,
// on the Today Now card, the Next card and the Calendar guest card; and a companion typed as the booker's first name is not listed again ("Dan Sahak · with Dan").
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const GUEST = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: TODAY, checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 2, repeat: true, stay_count: 2, tier: 'returning', tier_line: null, notes: null, id_photo_path: null }, o || {});
const home = async (cur, nxt, role = 'cleaner') => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17')], { current_guest: cur, next_guest: nxt || null }) }) })).els['v-home'].innerHTML;
const cardOf = (h, cls) => { const i = h.indexOf(cls); return i < 0 ? '' : h.slice(i, h.indexOf('</section>', i)); };

// 3.8.3 lane E retired: Now card: one text line "Settled in · Returning, 2nd stay" above the name, no pill | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

// 3.8.3 lane E retired: Next card: "Arrives ... · VIP, 8 stays" as green and gold text above the name', asyn | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

// 3.8.3 lane E retired: a guest with no known tier gets the state alone, no separator', async () => { | the classic Now/Up next card is no longer drawn for any role (staff Today is the board CleanerToday; admin uses AD_gcard)

test('Calendar guest card: Settled in as text in the Now header, the tier as text under the name', async () => {
  const cal = (await boot({ role: 'owner', hash: '#calendar/house', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-13', '2026-10-17')], { current_guest: GUEST({ tier: 'regular', stay_count: 5 }) }) }) })).els['v-calendar'].innerHTML;
  assert.match(cal, /<span class="cap up">Now<\/span><div class="TC_st"><span class="TC_s TC_sn"><svg[^>]*><\/svg><span>Settled in<\/span><\/span><\/div><\/div>/);
  assert.match(cal, /<\/h3><\/div><\/div><div class="TC_st G_tier"><button class="TC_tier TC_t-regular"[^>]*><svg[^>]*><\/svg><span>Regular, 5 stays<\/span>/);
});

test('CSS: text colours from the tokens, no background on the line, a 44 px tap target on the tier', () => {
  const css = read('styles.css');
  assert.match(css, /\.TC_sn \{ color: var\(--info\); \} \.TC_sx \{ color: var\(--ok\); \}/);
  assert.match(css, /button\.TC_tier \{[^}]*background: none;[^}]*\}/);
  assert.match(css, /button\.TC_tier::after \{ content: ""; position: absolute; left: 50%; top: 50%; width: max\(100%, 44px\); height: 44px;/);
  assert.doesNotMatch(/\.TC_st \{[^}]*\}/.exec(css)[0], /background|border-radius/);
  for (const t of ['first', 'returning', 'regular', 'vip']) assert.match(css, new RegExp('\\.TC_t-' + t + ' \\{ color: var\\('));
});

test('staying: a one-word companion that is the booker\'s first name is the booker, not "with Dan"', () => {
  const v = (names, comp, bk = 'Dan Sahak') => CS.stayingView({ uid: 'u', guest_name: bk, staying: { names }, companions: comp }, null);
  assert.deepEqual(v('', [{ name: 'Dan' }]).others, [], 'record companion "Dan" under booker "Dan Sahak"');
  const typed = v('Dan', []); assert.equal(typed.mode, 'booker'); assert.equal(typed.main, 'Dan Sahak'); assert.deepEqual(typed.others, []);
  assert.deepEqual(v('Dan, Mia', []).others, ['Mia'], 'other names stay');
  assert.deepEqual(v('', [{ name: 'Dana' }]).others, ['Dana'], 'a different name that only starts the same stays');
  const other = v('Mia Cruz', [{ name: 'Mia' }, { name: 'Dan' }]); assert.equal(other.main, 'Mia Cruz'); assert.deepEqual(other.others, []); assert.equal(other.bookerLine, 'Dan Sahak');
});

test('release pins: 3.4.87 and cs-shell-v147', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.11.0'); assert.match(read('app.js'), /version: '3.11.0'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v147'/);
});
