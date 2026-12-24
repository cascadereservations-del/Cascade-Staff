// Staff 3.8.3 lane C: More > Turnover opens the Turnover card, pull down to refresh on Today, no tier text / ring / timeline on the admin guest cards, the Needs you chip counts the board's four types.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';

const CUR = { uid: 's1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'returning', guest_id: '11111111-1111-1111-1111-111111111111' };
const NXT = { uid: 's2', guest_name: 'Ben Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'vip', stay_count: 8 };
const H = (role) => baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY), stayRow('Ben Cruz', TODAY, '2026-10-18')], { current_guest: CUR, next_guest: NXT }) });

test('More: a Turnover row opens the Turnover card in a sheet (owner, admin, finance)', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const app = await boot({ role, hash: '#more', handlers: H(role) }); await app.flush();
    assert.match(app.els['v-more'].innerHTML, /data-act="turnover-open"[^>]*>[\s\S]*?<span class="t">Turnover<\/span>/, role);
    await app.click({ 'data-act': 'turnover-open' });
    assert.match(app.els['cs-body'].innerHTML, /<h2 class="ttl" id="cs-h" tabindex="-1">Turnover<\/h2>[\s\S]*aria-label="Turnover today"/, role + ': the same card as before');
  }
  assert.equal((read('app.js').match(/function A_turnoverCard\(/g) || []).length, 1, 'one render function');
});

test('pull down to refresh: wired on touch events, a 64 px threshold, the same reads as the old Refresh button, no button in the admin hero', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: H('admin') }); await app.flush();
  const fire = (t, y, x = 100) => (app.listeners[t] || []).forEach((fn) => fn({ touches: t === 'touchend' ? [] : [{ clientY: y, clientX: x }] }));
  const reads = () => app.calls.filter((c) => c[0] === 'staff_home_v1').length;
  let n = reads();
  fire('touchstart', 100); fire('touchmove', 140); fire('touchend'); await app.flush(); assert.equal(reads(), n, 'a short pull does nothing');
  fire('touchstart', 100); fire('touchmove', 180); fire('touchend'); await app.flush(); assert.equal(reads(), n + 1, 'a pull past 64 px reads Today again');
  fire('touchstart', 100); fire('touchmove', 60); fire('touchend'); await app.flush(); assert.equal(reads(), n + 1, 'an upward drag is a normal scroll');
  const h = app.els['v-home'].innerHTML; assert.match(h, /class="A_chipglass A_rfdesk"[^>]*data-act="refresh"/, 'the hero Refresh button is there, shown by CSS for a mouse only (fix D)'); assert.doesNotMatch(h, /pull down to refresh/); /* 3.9.3 (board R6Today): the line left the date line; the pull itself stays */
  const src = read('app.js'), css = read('styles.css');
  assert.match(src, /Release to refresh/); assert.ok(src.includes("Refreshing\\u2026")); assert.match(src, /\{ passive: true \}/); assert.match(css, /prefers-reduced-motion: reduce\) \{ \.PTR\[data-busy\]/);
});

test('admin guest cards: no ready ring or timeline on Now or Next; no tier text on Now', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: H('admin') }); await app.flush();
  const h = app.els['v-home'].innerHTML; assert.ok(h.includes('AD_now') && h.includes('AD_next'), 'both cards drawn');
  const cards = h.slice(h.indexOf('AD_gc'));
  assert.doesNotMatch(cards, /V7_ring|V7_time|class="T_ring|TC_tl/); assert.doesNotMatch(h.slice(h.indexOf("AD_now"), h.indexOf("AD_next")), /TC_tier/);
});

test('Needs you (3.9.0): one count for the chip, the number and the line: the board rows, the reports to review and the notices; a pay request has its own card', () => {
  const src = read('app.js'), fn = src.slice(src.indexOf('function NY_count()'), src.indexOf('function AD_heads()'));
  assert.match(fn, /CS\.NY_fromBoard\(CS\.A_board\(E_att\(\)\)\.all\)/); assert.match(fn, /CS\.NY_line\(o\)/);
  assert.deepEqual(JSON.parse(JSON.stringify(CS.NY_line({ report: 1, heads: 2 }))), { count: 3, line: 'Report and 2 notices' });
  assert.deepEqual(JSON.parse(JSON.stringify(CS.NY_fromBoard([{ group: 'pay' }, { more: true }]))), {});
});
