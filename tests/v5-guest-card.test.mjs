// v5 board 1 (15 Dec): the Calendar Now and Next cards end in action tiles and one inset group (Who is staying, Notes, Open guest card). Demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, baseHandlers, HOMEWITH, stayRow, read, TODAY } from './_a_harness.mjs';

const GID1 = '11111111-1111-4111-8111-111111111111', GID2 = '22222222-2222-4222-8222-222222222222';
const CUR = (o) => Object.assign({ uid: 'stay-1', guest_id: GID1, guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: '2026-10-17', nights: 5, guests: 2, notes: 'Likes the room cool | !! Allergic to feather pillows', source: 'direct' }, o || {});
const NXT = (o) => Object.assign({ uid: 'stay-2', guest_id: GID2, guest_name: 'Demo Guest Two', checkin_date: '2026-10-17', checkout_date: '2026-10-19', nights: 2, notes: null, source: 'airbnb' }, o || {});
const cal = async (role, cur, nxt) => (await boot({ role, hash: '#calendar/house', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-17'), stayRow('Demo Guest Two', '2026-10-17', '2026-10-19')], { current_guest: cur, next_guest: nxt }) }) })).els['v-calendar'].innerHTML;

test('owner: tiles for Message, Call, Door code and Note where each has a target; the inset group has Who is staying, Notes and Open guest card', async () => {
  const h = await cal('owner', CUR({ phone: '0917 555 0100', messenger: { psid: '1' }, arrival_ready: { id: true, paid: true, door_code: false } }), NXT());
  const now = h.slice(h.indexOf('id="house"'), h.indexOf('id="next"'));
  const tiles = now.match(/<div class="G5_tiles">([\s\S]*?)<\/div>/)[1];
  assert.deepEqual([...tiles.matchAll(/<span>([^<]+)<\/span><\/a>/g)].map((m) => m[1]), ['Message', 'Call', 'Door code']); // 3.10.0 (board R6MCalendar): the Note tile left
  assert.match(tiles, /class="G5_tile G5_on" href="https:\/\/business\.facebook\.com\/latest\/inbox\/all"/, 'Message is the one filled tile');
  assert.match(tiles, /<a class="G5_tile" href="tel:[^"]+" aria-label="Call 0917 555 0100">/);
  assert.doesNotMatch(tiles, /aria-label="Add a note"/); assert.match(now, new RegExp('href="#guests/' + GID1 + '/notes">Edit notes<'), '3.10.0: Edit notes under the notes');
  const grp = now.match(/<div class="G5_grp"[^>]*>([\s\S]*?)<\/div>/)[1];
  assert.deepEqual([...grp.matchAll(/<span class="G5_t">([^<]+)<\/span>/g)].map((m) => m[1]), ['Who is staying', 'Edit']); // 3.10.0 (board R6MCalendar): the Notes row left, one Edit row
  assert.match(grp, new RegExp('<a class="G5_row TC_gl" href="#guests/' + GID1 + '/stay" aria-label="2 guests, open the guest page to change the number">'));
  assert.doesNotMatch(grp, /<span class="G5_t">Notes<\/span>/);
  assert.match(grp, new RegExp('<a class="G5_row" href="#guests/' + GID1 + '">'));
  assert.equal((grp.match(/class="G5_chev"/g) || []).length, 2, 'one chevron per row');
});

test('fewer than two targets draws no tile row; a door code already set draws no Door code tile; no notes reads None yet', async () => {
  const h = await cal('admin', CUR({ notes: null, arrival_ready: { id: true, paid: true, door_code: true } }), NXT());
  const now = h.slice(h.indexOf('id="house"'), h.indexOf('id="next"'));
  assert.doesNotMatch(now, /G5_tiles|Door code<\/span>/, 'no target, so there is no tile row (3.10.0: no Note tile)');
  assert.doesNotMatch(now, /<span class="G5_t">Notes<\/span>|N_under/, '3.10.0 (board R6MCalendar): no notes, no notes block and no Notes row');
});

test('cleaner: no tiles, no inset group, no guest page links; the ID photo card is unchanged', async () => {
  const h = await cal('cleaner', CUR({ arrival_ready: { id: true, door_code: false } }), NXT());
  assert.doesNotMatch(h, /G5_tiles|G5_grp|G5_row|#guests\//);
  assert.match(h, /<h3 class="hd">Guest ID<\/h3>/);
});

test('the ID photo is never in the new rows: it stays in its own card, loaded from the signed URL path only', async () => {
  const h = await cal('owner', CUR({ id_photo_path: 'g/demo-1.jpg', phone: '0917 555 0100', messenger: { psid: '1' } }), NXT());
  const grp = h.match(/<div class="G5_grp"[\s\S]*?<\/div>/)[0], tiles = h.match(/<div class="G5_tiles">[\s\S]*?<\/div>/)[0];
  assert.doesNotMatch(grp + tiles, /demo-1\.jpg|<img/);
});

test('css: group radius 16, rows 48 px, inset separators, tiles 62 px; tokens only, no side stripe', () => {
  const css = read('styles.css');
  assert.match(css, /\.G5_grp \{ margin-top: 12px; background: var\(--v5-surf\); border-radius: 16px; overflow: hidden; \}/);
  assert.match(css, /a\.G5_row \{[^}]*min-height: 48px;/);
  assert.match(css, /a\.G5_row \+ a\.G5_row::before \{ content: ""; position: absolute; top: 0; left: 56px;/);
  assert.match(css, /\.G5_tile \{[^}]*min-height: 62px;[^}]*border-radius: 14px;/);
  const block = css.slice(css.indexOf('.G5_tiles {'), css.indexOf('.G5_chev {'));
  assert.doesNotMatch(block, /border-left|#[0-9a-fA-F]{3,6}\b/, 'tokens only, no side stripe');
  assert.ok(TODAY);
});
