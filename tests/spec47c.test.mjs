// SPEC-47c (Staff 3.4.14): Today card layout. Face beside name + chip only, one time line, initial placeholder until the face is located. Hand-computed values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, baseHandlers, TODAY, el } from './_a_harness.mjs';

const BOX = { x: 0.1, y: 0.2, w: 0.2, h: 0.4, src: 'vision' };
const GUEST = (o) => Object.assign({ guest_name: 'Ana Reyes', checkin_date: TODAY, checkout_date: '2026-10-16', checkout_time: '12:00', checkin_time: '14:00', nights: 1, tier: 'regular', tier_line: 'Late check-out when free; a long benefits line that must run the full card width', notes: null, notable: [], id_photo_path: 'g/1.jpg' }, o || {});
// 3.8.3: the admin Today draws AD_gcard; an arrival today with nobody in the house draws no card there (see spec47), so the admin guest arrives tomorrow
const tmrw = (g) => Object.assign({}, g, { checkin_date: CS.addDays(TODAY, 1), checkout_date: CS.addDays(g.checkout_date, 1) });
const home = async (g, role = 'admin') => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([], { next_guest: role === 'admin' ? tmrw(g) : g }) }) })).els['v-home'].innerHTML;

test('header (3.4.73): the face is first and 48 px beside the pill, name and tier chip; Good to know, then the perks, full width under it', async () => {
  const h = await home(GUEST({ id_face_box: BOX }));
  const top = /<div class="TC_top TC_left"><span class="TC_ph"><button class="T_face T_small"[^>]*data-facepx="64"[^>]*><\/button>(?:<span class="TC_tick"[^>]*><svg[^>]*><\/svg><\/span>)?<\/span><div class="TC_id">([\s\S]*?)<\/div><\/div>/.exec(h);
  assert.ok(top, 'TC_top = the face, then the id column (name, dates)');
  assert.match(top[1], /^<h3 class="AD_nm"><a class="TC_nlink" href="#calendar\/next">Ana Reyes<\/a><\/h3><p class="AD_ds num">[^<]*<\/p>$/); // 3.8.3: the chip is above the face; the tier button sits under the time line
  const after = h.slice(h.indexOf(top[0]) + top[0].length);
  assert.doesNotMatch(h, /A_more|Open guest card/, 'v7: no Open guest card link, the name opens it'); assert.match(after, /aria-label="Prepare before arrival"/, 'v7: the perks are Prepare tasks under the card');
});
test('one time line: the Next pill says when, the Stay tile says the dates and nights, month said once; 2 months kept; Out for a guest in the house', async () => {
  const flat = (t) => t.replace(/ /g, ' ');
  const a = flat(await home(GUEST(), 'cleaner')); assert.match(a, /<div class="TC_st"><span class="TC_s TC_sx"><svg[^>]*><\/svg><span>Arrives today 2:00 pm<\/span><\/span>/); assert.match(a, /<span class="T_tk">Stay<\/span><span class="T_tv num">15 → 16 Oct · 1 night<\/span>/);
  assert.match(flat(await home(GUEST({ checkout_date: '2026-11-02', nights: 18 }), 'cleaner')), /<span class="T_tv num">15 Oct → 2 Nov · 18 nights<\/span>/);
  const inHouse = (await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([], { current_guest: GUEST({ checkin_date: '2026-10-13', checkout_date: '2026-10-17', nights: 4 }) }) }) })).els['v-home'].innerHTML;
  assert.match(flat(inHouse), /<strong class="A_key">Out 17 Oct, 12:00 noon<\/strong><\/p>/, '3.4.86: no nights on the Out line'); assert.doesNotMatch(inHouse, /T_dates/);
});
test('placeholder: null box and src none give the initial on the tier class, never the ID; no tier = neutral; no photo = nothing', async () => {
  for (const [tier, cls] of [['returning', ' T_returning'], ['regular', ' T_regular'], ['vip', ' T_vip'], [null, '']]) {
    const h = await home(GUEST({ tier, id_face_box: null, guest_name: '  élodie' }));
    assert.match(h, new RegExp('<button class="T_face T_ph T_small' + cls + '" type="button" data-act="id-full" data-idpath="g/1.jpg"[^>]*aria-label="Show the ID photo full screen">É</button>')); assert.doesNotMatch(h, /data-facepath/);
  }
  assert.match(await home(GUEST({ id_face_box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2, src: 'none' } }), 'cleaner'), /<span class="T_face T_ph T_small T_regular"[^>]*aria-hidden="true">A<\/span>/);
  assert.match(await home(GUEST({ id_face_box: undefined })), /T_ph/); assert.match(await home(GUEST({ guest_name: null })), /aria-label="Show the ID photo full screen">G<\/button>/);
  assert.doesNotMatch(await home(GUEST({ id_photo_path: null })), /T_face/);
});
test('face for vision: the photo box carries data-facepath and the box; the cleaner gets the picture only', async () => {
  assert.match(await home(GUEST({ id_face_box: BOX })), /<button class="T_face T_small" type="button" data-act="id-full" data-facepath="g\/1.jpg" data-facebox="\[0\.1,0\.2,0\.2,0\.4,&quot;v&quot;\]"/);
  assert.match(await home(GUEST({ id_face_box: BOX }), 'cleaner'), /<span class="T_face T_small" data-facepath="g\/1.jpg" data-facebox=/);
});
test('turnover card with no turnover: one line under the label', async () => {
  const app = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([], { current_guest: GUEST({ checkin_date: '2026-10-13', checkout_date: '2026-10-17' }) }) }) });
  assert.match(app.els['v-home'].innerHTML, /<h2 class="S7_h">A quiet day<\/h2><p class="S7_sub">No clean today\.<\/p>/); // 3.7.0: the staff Today says it on To do today (no Turnover card) // the next-out form is pinned in shell-v5 (19 Oct, 12:00 noon)
});
test('css: tier-coloured placeholder in the same 88 px slot, 10 px rhythm, name one step smaller and fluid, key time 500 weight', () => {
  const css = read('styles.css');
  assert.match(css, /\.T_ph \{[^}]*font: 700 2rem\/1 var\(--v5-font-display\)/); assert.match(css, /\.T_ph\.T_vip \{ background: var\(--v5-tier-vip-w\); color: var\(--v5-tier-vip-t\); \}/);
  assert.match(css, /\.A_card\.T_card \{ row-gap: 10px; padding-bottom: 8px; \}/); assert.match(css, /\.A_card\.T_card \.A_name \{ font-size: clamp\(1\.375rem, 1\.3075rem \+ 0\.3vw, 1\.54rem\); line-height: 1\.2; \}/);
  assert.match(css, /strong\.A_key \{ font-weight: 500;/);
});

test('untiered returning guest: the tag says it once beside the name (s115)', async () => {
  const h = await home(GUEST({ tier: null, tier_line: null, repeat: true, stay_count: 3, id_face_box: BOX }), 'cleaner');
  const row = /<div class="TC_st">([\s\S]*?)<\/div><div class="T_namerow">/.exec(h); assert.ok(row, '3.4.87: the tier is on the status line above the name');
  assert.match(row[1], /<button class="TC_tier TC_t-returning"/); assert.doesNotMatch(row[1], /pill/);
  assert.equal((h.match(/Returning, 3rd stay/g) || []).length, 1, 'shown once');
});
test('owner tap on the initial loads the photo once and opens the full view; the cleaner gets a bare span', async () => {
  let signs = 0; const full = el(), attrs = {}; full.setAttribute = (k, x) => { attrs[k] = x; }; full.getAttribute = (k) => attrs[k] || null; full.querySelector = () => ({ className: '', textContent: '' });
  class U extends URL { static createObjectURL() { return 'blob:c/1'; } static revokeObjectURL() {} }
  const boot1 = (role) => boot({ role, hash: '#home', els: { H_idfull: full }, ctxExtra: { URL: U },
    storage: { from: () => ({ createSignedUrl: () => { signs++; return Promise.resolve({ data: { signedUrl: 'https://signed.test/x' }, error: null }); } }) },
    foldFetch: (u) => Promise.resolve(/signed/.test(String(u)) ? { ok: true, blob: () => Promise.resolve({}) } : { ok: false }),
    handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([], { next_guest: tmrw(GUEST({ id_face_box: null })) }) }) });
  const app = await boot1('owner'); await app.flush();
  assert.match(app.els['v-home'].innerHTML, /<button class="T_face T_ph T_small T_regular" type="button" data-act="id-full" data-idpath="g\/1.jpg"/); assert.doesNotMatch(app.els['v-home'].innerHTML, /data-facepath/); assert.equal(signs, 0, 'rendering downloads nothing');
  const btn = { getAttribute: (k) => (k === 'data-act' ? 'id-full' : k === 'data-idpath' ? 'g/1.jpg' : null), hasAttribute: (k) => k === 'data-act', querySelector: () => null };
  for (const fn of app.listeners.click || []) fn({ target: { closest: () => btn } });
  await new Promise((r) => setTimeout(r, 30)); assert.equal(signs, 1, 'one photo load'); assert.equal(attrs['data-src'], 'blob:c/1', 'the full view opened on the loaded photo');
  const cl = await boot1('cleaner'); assert.match(cl.els['v-home'].innerHTML, /<span class="T_face T_ph T_small T_regular"[^>]*aria-hidden="true">A<\/span>/); assert.doesNotMatch(cl.els['v-home'].innerHTML, /data-idpath/);
});
test('time line breaks only between the day and the time (3.4.86, beside the 120 px photo): every number is joined to its unit', async () => {
  const h = (await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([], { current_guest: GUEST({ checkin_date: '2026-10-13', checkout_date: '2026-10-17', nights: 4 }) }) }) })).els['v-home'].innerHTML;
  const line = /<p class="sub num T_when">([\s\S]*?)<\/p>/.exec(h)[1];
  const txt = line.replace(/<[^>]+>/g, ''); assert.equal(txt.replace(/ /g, ' '), 'Out 17 Oct, 12:00 noon'); assert.deepEqual(txt.split(' '), ['Out 17 Oct,', '12:00 noon'], 'one break point: after the day');
});
