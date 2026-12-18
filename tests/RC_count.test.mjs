// Staff 3.5.1, Dec 18 (owner: "Add both to 3.5.1"): one guest count everywhere, and the Packed heading on one line. Demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CS } from './_a_harness.mjs';

const today = '2026-12-18';
const bookedTwo = { uid: 'u-1', guest_name: 'Demo Guest', checkin_date: today, checkout_date: '2026-12-19', booked_guests: 2,
  staying: { names: [], booked_guests: 2 }, companions: [{ name: 'Demo Guest', has_photo: true }] };

test('stayGuestCount: booked for 2 with one name on record reads 2, the same number as the guest card', () => {
  assert.equal(CS.stayGuestCount(bookedTwo, today, true), 2);
  assert.equal(CS.stayGuestCount(bookedTwo, today, false), 2);
  assert.equal(CS.goodToKnow(bookedTwo, true).guests, 2, 'goodToKnow still gives the booked count');
});

test('stayGuestCount: more names on record than booked takes the names; the staff correction wins over the booking', () => {
  const more = Object.assign({}, bookedTwo, { booked_guests: 1, staying: { names: ['Demo Guest', 'Demo Friend', 'Demo Kid'], booked_guests: 1 } });
  assert.equal(CS.stayGuestCount(more, today, true), 3);
  const fixed = Object.assign({}, bookedTwo, { staying: { names: [], guest_count: 1, booked_guests: 2 } });
  assert.equal(CS.stayGuestCount(fixed, today, true), 1);
  assert.equal(CS.stayGuestCount({ uid: 'u-2', guest_name: 'X', booked_guests: 5 }, today, true), 3, 'clamped to 3 like the guest page');
  assert.equal(CS.stayGuestCount({}, today, true), null);
});

test('companionsLine: a booking for 2 with one person on record says 1 of 2', () => {
  assert.equal(CS.companionsLine(bookedTwo), 'With: Demo Guest (ID on file for 1 of 2)');
  assert.equal(CS.companionsLine({ companions: [{ name: 'Ana', has_photo: true }, { name: 'Ben', has_photo: false }] }), 'With: Ana, Ben (ID on file for 1 of 2)');
});

test('Today and the Calendar guest card read the same count from one place', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /cnt = CS\.stayGuestCount\(n, p\.today, CS\.canSeeGuestContact\(rl\)\)/);
  assert.match(app, /nG = CS\.stayGuestCount\(g, state\.payload && state\.payload\.today, true\)/);
  assert.doesNotMatch(app, /cnt = sv && sv\.main \? 1 \+ sv\.others\.length : gk\.guests/);
});

test('Packed heading: the word never breaks inside itself, 44px over each box, the 8px gap of the tick columns', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.RC_cols \{[^}]*gap: 8px;[^}]*\}/);
  assert.match(css, /\.RC_cols > span \{[^}]*width: 44px;[^}]*justify-content: center;[^}]*overflow-wrap: normal;[^}]*\}/);
  assert.doesNotMatch(css, /\.RC_cols[^{]*\{[^}]*white-space: nowrap/, 'no new no-wrap rule (the 200 percent text rule)');
  assert.match(css, /\.RC_col \{[^}]*width: 44px;/);
});
