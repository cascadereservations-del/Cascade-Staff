// s105 fix round: Today card layout (name, key line and ID pill beside the face), tier ribbon colours in both themes, next-arrival prep, and the review fixes in lib.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, baseHandlers, TODAY } from './_a_harness.mjs';

const GUEST = (o) => Object.assign({ guest_name: 'Ana Reyes', checkin_date: '2026-10-13', checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 4, repeat: true, stay_count: 3, tier: 'returning', tier_line: null, notes: null, id_photo_path: 'g/1.jpg', id_face_box: { x: 0.1, y: 0.2, w: 0.2, h: 0.4, src: 'vision' } }, o || {});
const house = async (cur, extra, role = 'cleaner') => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([], Object.assign({ current_guest: cur }, extra || {})) }) })).els['v-home'].innerHTML;
const plus = (n) => CS.addDays(TODAY, n);

test('layout: the name, the key day/time line and the ID pill are inside .T_id beside the face; Good to know and perks follow full width', async () => {
  const h = await house(GUEST());
  const m = /<div class="TC_top TC_right"><(?:button|span) class="T_face[^>]*>[\s\S]*?<div class="TC_id">([\s\S]*?<\/p>)<\/div><\/div>/.exec(h); assert.ok(m, '3.4.73: the face (left) then the id column'); // 3.8.3: ends at the key line's </p> (it used to end at the "Your pay" slot divs lane A removed)
  const id = m[1]; const pl = id.indexOf('Settled in'), a = id.indexOf('A_name'), w = id.indexOf('T_when');
  assert.ok(pl >= 0 && pl < a && a < w, 'the pill, then the name, then the time line');
  assert.match(id, /Out.17.Oct,.12:00.noon<\/strong><\/p>/, '3.4.86: no nights after the Out line; the Stay tile has them');
  assert.equal((h.match(/ID on file/g) || []).length, 1, 'said once');
  assert.ok(h.indexOf('T_face') < h.indexOf('T_perks'), 'perks come after the whole header');
  const none = await house(GUEST({ id_photo_path: null, id_face_box: null }));
  const nowTop = none.slice(none.indexOf('class="TC_top TC_right"'), none.indexOf('class="TC_btns"')); assert.ok(nowTop.length > 0, 'the Now card top is found'); assert.match(nowTop, /No ID yet/, 'the ID pill under the name column of the Now card');
});

test('chip: one tier chip per guest, a first stay gets its own (s119 v4)', async () => {
  for (const [t, words] of [['returning', 'Returning'], ['regular', 'Regular'], ['vip', 'VIP']]) {
    const h = await house(GUEST({ tier: t })); assert.match(h, new RegExp('<button class="TC_tier TC_t-' + t + '" type="button" data-act="tiers-open" data-tier="' + t + '">[\\s\\S]*?' + words));
  }
  assert.match(await house(GUEST({ tier: null, repeat: false, stay_count: 1 })), /<button class="TC_tier TC_t-first" type="button" data-act="tiers-open" data-tier="first">[\s\S]*?First stay/);
});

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

test('s109 up next: the incoming guest is its own card under the in-house one for every role, first stays too, within 14 days; nothing when nobody is in the house', async () => {
  const nx = (o) => GUEST(Object.assign({ guest_name: 'Ben Cruz', checkin_date: plus(1), checkout_date: plus(3), tier: 'regular', id_photo_path: null }, o));
  const cur = GUEST({ checkin_date: plus(-1), checkout_date: plus(1), tier: null, repeat: false });
  for (const role of ['admin', 'cleaner']) {
    const h = await house(cur, { next_guest: nx() }, role);
    if (role === 'admin') { // 3.8.3: the admin Today draws AD_gcard (Now, then Next); the staff Today keeps the TC cards
      assert.match(h, /<section class="card glass A_card F_span T_card T_tier-regular AD_gc AD_next" aria-label="Next arrival">[\s\S]*?Next · arrives tomorrow[\s\S]*?<h3 class="AD_nm"><a class="TC_nlink" href="#calendar\/next">Ben Cruz<\/a><\/h3>[\s\S]*?Regular/);
      assert.match(h.slice(h.indexOf('AD_next')), /aria-label="Prepare before arrival"[\s\S]*Regular perks[\s\S]*Chocolate and 2 extra water/); assert.doesNotMatch(h, /id="T_tiers"/, '3.8.0: the tier guide (with every tier\'s list) is on More');
      assert.ok(h.indexOf('AD_now') < h.indexOf('AD_next'), 'the guest in the house comes first');
    } else {
      assert.match(h, /<section class="card glass A_card F_span T_card T_tier-regular T_upnext TC_card TC_next" aria-label="Next arrival">[\s\S]*?Arrives tomorrow[\s\S]*?<h3 class="TC_nname nm3"><a class="TC_nlink" href="#calendar\/next">Ben Cruz<\/a><\/h3>[\s\S]*?Regular/);
      assert.match(h.slice(h.indexOf('T_upnext')), /Get ready for Ben[\s\S]*aria-label="Prepare before arrival"[\s\S]*Chocolate and 2 extra water[\s\S]*Set saved preferences/); // 3.7.0: the cleaner's list is the Get ready card under the guest cards
      assert.ok(h.indexOf('T_now') < h.indexOf('T_upnext'), 'the guest in the house comes first');
    }
    if (role === 'cleaner') assert.doesNotMatch(h.slice(h.indexOf('T_upnext')), /tel:|T_call/);
  }
  { const fs1 = await house(cur, { next_guest: nx({ tier: null, repeat: false, stay_count: 1 }) }); assert.match(fs1, /T_tier-first T_upnext[\s\S]*?First stay/, 'first stay'); assert.doesNotMatch(fs1.slice(fs1.indexOf('T_upnext'), fs1.indexOf('T_tiers')), /freebie|Kit Kat/, 'D-360: no freebie for a first stay (the s111 Guest tiers card below lists every tier)'); }
  { const h = await house(cur, { next_guest: nx({ tier: null, repeat: undefined, stay_count: undefined }) }); assert.doesNotMatch(h.slice(h.indexOf('T_upnext'), h.indexOf('T_tiers')), /First stay|T_chip/, 'an unknown tier is not called a first stay (the guest in the house has its own tag)'); }
  assert.match(await house(cur, { next_guest: nx({ checkin_date: plus(3), checkout_date: plus(5) }) }), /T_upnext/, 'three days away');
  assert.doesNotMatch(await house(cur, { next_guest: nx({ checkin_date: plus(15), checkout_date: plus(17) }) }), /T_upnext/, 'over 14 days away');
  assert.equal(CS.nextPrep({ current_guest: null, next_guest: nx() }, TODAY), null, 'nobody in the house: the Today card is already the arrival card');
});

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
  assert.doesNotMatch(h, /W_card|not available/); assert.doesNotMatch(h, /Out.\d+.\w+,/); assert.match(h, /<strong class="A_key">Out.12:00.noon<\/strong> · \d+.→.\d+.\w+.·.4.nights/);
});
