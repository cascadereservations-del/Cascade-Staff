// Staff 3.11.4: the House area of Today in four groups of tiles (board H4HfiwjnVrEVaDx5qHB9ow page 3). Order and roles are held by s140-admin.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, baseHandlers } from './_a_harness.mjs';
const home = async (role, over) => (await boot({ role, hash: '#home', handlers: baseHandlers(role, over) })).els['v-home'].innerHTML;
const card = (d) => ({ get_rate_card_v1: () => d });

test('price per night: the base price, a promotion that covers tonight, and nothing invented when the card cannot be read', async () => {
  const c = { base: 1780, promotions: [{ first_night: '2026-12-24', last_night: '2026-12-31', nightly_rate: 2200 }] };
  assert.deepEqual(['2026-12-23', '2026-12-24', '2026-12-31', '2027-01-01'].map((d) => CS.HG_rate(c, d)), [1780, 2200, 2200, 1780]);
  for (const bad of [null, undefined, 'x', {}, { base: 0 }, { base: 'abc' }]) assert.equal(CS.HG_rate(bad, '2026-12-24'), 0);
  assert.match(await home('owner', card({ error: null, data: { base: 1780, promotions: [] } })), /Price per night<\/span><span class="s num">\u20b11,780 now</);
  for (const r of [{ error: { message: 'x' }, data: null }, { error: null, data: null }]) assert.match(await home('admin', card(r)), /Price per night<\/span><span class="s num">Set the price</);
});

test('the cleaner and supplies Today have none of the tiles; finance asks for no price', async () => {
  for (const role of ['cleaner', 'supplies']) assert.doesNotMatch(await home(role), /HG_/, role);
  const app = await boot({ role: 'finance', hash: '#home', handlers: baseHandlers('finance') }); assert.ok(!app.calls.some((c) => c[0] === 'get_rate_card_v1'));
});

test('a figure the app has not read is never stated: no "No one waiting" before the Inbox answers', async () => {
  assert.match(await home('owner', { notices_v1: () => ({ error: { message: 'x' }, data: null }) }), /Inbox<\/span><span class="s num">Guest messages</);
  assert.doesNotMatch(read('styles.css'), /AD_paychip/);
});
