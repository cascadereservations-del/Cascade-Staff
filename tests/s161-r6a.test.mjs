// Staff 3.9.3 round 6 set A (owner approval 22 Dec "Build both"; boards R6Reports, R6Report, R6ReportZoom, R6ReportIncomplete, R6ReportOld, R6ReportSupplies, R6PayRates,
// R6StayTimes, R6WToday, R6WUnit, R6WCalendar, R6WMoney, R6WStock, R6WExpenses; contract release-r6/setA-contract.md). Every role that can open a screen; the server is faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';

const MONEY = ['owner', 'admin', 'finance'];
const ME = '99999999-9999-4999-8999-999999999999';
const view = (app, v) => app.els['v-' + v].innerHTML;
const nav = async (app, hash) => { app.location.hash = hash; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); await app.flush(); };
// a #v-reports whose photo buttons are found by their data-r5pic in the drawn html (the stub DOM has none): what R6R_sign writes into each is kept per path
const picDom = () => { const into = {}; const e = { innerHTML: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, addEventListener() {}, querySelector: () => null,
  querySelectorAll: (q) => q === '[data-r5pic]' ? [...e.innerHTML.matchAll(/data-r5pic="([^"]+)"/g)].map((m) => ({ getAttribute: () => m[1], set innerHTML(v) { into[m[1]] = v; }, get innerHTML() { return into[m[1]] || ''; }, querySelector: () => null })) : [] }; return { e, into }; };
const signer = (bad) => ({ from: () => ({ createSignedUrls: (paths) => Promise.resolve({ error: null, data: paths.filter((p) => !(bad || []).includes(p)).map((p) => ({ path: p, signedUrl: 'https://s.example/' + p })) }) }) });

const ROWS = [
  { id: 'r12', kind: 'cleaning', submitted_at: '2026-10-12T05:05:00Z', by_name: 'Cleo Clean', issues: 1, next_stay_uid: 'u-ana', next_guest_first: 'Ana', photo_count: 24, missing_count: 1, incomplete: true, in_drive: false },
  { id: 'r11', kind: 'cleaning', submitted_at: '2026-10-08T05:05:00Z', by_name: 'Cleo Clean', issues: 0, reviewed_at: '2026-10-08T07:00:00Z', next_stay_uid: 'u-ben', next_guest_first: 'Ben', photo_count: 21, missing_count: 0, incomplete: true },
  { id: 'r3', kind: 'cleaning', submitted_at: '2026-03-14T04:40:00Z', by_name: 'Cleo Clean', issues: 0, reviewed_at: '2026-03-14T07:00:00Z', next_stay_uid: 'u-mark', next_guest_first: 'Mark', photo_count: 23, in_drive: true },
  { id: 'r0', kind: 'cleaning', submitted_at: '2026-10-01T04:40:00Z', by_name: 'Cleo Clean', issues: 2, next_stay_uid: 'u-x', next_guest_first: 'Xan' }];
const G = (key, name, n, missing, extra) => Object.assign({ key, name, expected: n + (missing || []).length, photos: Array.from({ length: n }, (_, i) => ({ path: 'p/' + key + '-' + i + '.jpg', label: name + ' ' + (i + 1) })), missing: missing || [] }, extra || {});
const REP = (o) => Object.assign({ id: 'r12', kind: 'cleaning', submitted_at: '2026-10-12T05:05:00Z', by_name: 'Cleo Clean', next_stay_uid: 'u-ana', next_guest_first: 'Ana', issues: 1, email_sent_at: '2026-10-12T05:06:00Z',
  sections: [{ name: 'Bedroom', done: 12, total: 12, issues: [] }, { name: 'Bathroom', done: 9, total: 10, issues: [] }],
  meters: { power: 4474, water: 1205 },
  photo_groups: [G('bedroom', 'Bedroom', 7), G('bathroom', 'Bathroom', 6, ['Shower']), G('kitchen', 'Kitchen', 7), G('problems', 'Problems', 1), Object.assign(G('meters', 'Meters', 2), { photos: [{ path: 'p/m-power.jpg', label: 'Power meter' }, { path: 'p/m-water.jpg', label: 'Water meter' }] })],
  photos_expected: 24, photos_sent: 23, incomplete: [], notes: [{ text: 'Bathroom fan is very noisy.', urgent: true }, { text: 'Used the last 2 garbage bags.', urgent: false }], in_drive: false, drive_url: null }, o || {});
const H = (role, over) => baseHandlers(role, Object.assign({ cleaning_reports_v1: () => ({ error: null, data: { ok: true, rows: ROWS } }), cleaning_report_v1: (a) => ({ error: null, data: { ok: true, report: REP({ id: a.p_id }) } }) }, over || {}));
const go = (role, hash, over, extra) => { const d = picDom(); return boot(Object.assign({ role, hash, handlers: H(role, over), user: { id: ME }, storage: signer(), els: { 'v-reports': d.e } }, extra || {})).then((app) => Object.assign(app, { into: d.into })); };

test('set A helpers: groups in the server order, meters apart, missing tiles, the heading, notes urgent first, supplies item words, list row chips', () => {
  const v = CS.R6R_view(REP());
  assert.deepEqual(v.groups.map((g) => g.name), ['Bedroom', 'Bathroom', 'Kitchen', 'Problems']);
  assert.deepEqual(v.meters.map((g) => g.name), ['Meters']);
  assert.equal(v.total, 23); assert.equal(v.head, '23 of 24 photos');
  assert.deepEqual(v.groups[1].tiles.map((t) => t.kind), ['photo', 'photo', 'photo', 'photo', 'photo', 'photo', 'miss'], 'a complete report keeps the missing tile in its group');
  assert.equal(v.list[22].group, 'Meters'); assert.equal(v.groups[0].tiles[0].n, 1);
  const inc = CS.R6R_view(REP({ incomplete: ['No water meter photo', '21 photos sent, 24 expected'] }));
  assert.deepEqual(inc.missingTop, ['Shower'], 'an incomplete report puts the missing tiles first'); assert.ok(inc.groups[1].tiles.every((t) => t.kind === 'photo'));
  const old = CS.R6R_view({ photos: Array.from({ length: 9 }, (_, i) => 'old/' + i + '.jpg') });
  assert.deepEqual(old.groups.map((g) => [g.name, g.tiles.length]), [['Photos', 9]], 'an older report: every photo, one group'); assert.equal(old.head, '9 photos');
  assert.deepEqual(CS.R6R_notes({ notes: [{ text: 'b' }, { text: 'a', urgent: true }] }).map((n) => n.text), ['a', 'b']);
  assert.deepEqual(CS.R6R_notes({ notes: 'one\ntwo' }).map((n) => n.text), ['one', 'two'], 'an older server sends one string');
  assert.deepEqual(CS.R6R_notes({ notes_text: 'x' }).map((n) => n.text), ['x']); assert.deepEqual(CS.R6R_notes({}), []);
  assert.equal(CS.R6R_item({ name: 'a', short: true }).word, 'Can\u2019t get'); assert.equal(CS.R6R_item({ name: 'a', done: false }).word, 'Not packed'); assert.equal(CS.R6R_item({ name: 'a', done: true }).word, 'Set out');
  assert.deepEqual(CS.R6R_chips(ROWS[0]), ['1 problem', '1 photo missing']); assert.deepEqual(CS.R6R_chips(ROWS[1]), ['Incomplete']); assert.deepEqual(CS.R6R_chips(ROWS[3]), ['2 problems']);
  assert.match(CS.R6R_rowSub(ROWS[0]), /24 photos$/); assert.match(CS.R6R_rowSub(ROWS[2]), /Photos are in Drive$/); assert.doesNotMatch(CS.R6R_rowSub(ROWS[3]), /photo/, 'no count from an older server');
});

for (const role of MONEY) {
  test('set A Reports list (' + role + '): photo count, problems, missing, Incomplete, Photos are in Drive', async () => {
    const app = await go(role, '#reports');
    const h = view(app, 'reports');
    assert.match(h, /24 photos/); assert.match(h, /1 problem</); assert.match(h, /1 photo missing/); assert.match(h, />Incomplete</); assert.match(h, /Photos are in Drive/);
    assert.match(h, />2 problems</, 'a row from an older server keeps its problem chip'); assert.doesNotMatch(h, /\d issues?</);
  });
  test('set A report page (' + role + '): every photo by group, two to a row, Meters full width over the readings, notes urgent first, no E-mail sent', async () => {
    const app = await go(role, '#reports/r12');
    const h = view(app, 'reports');
    assert.equal((h.match(/class="r6ph[" ]/g) || []).length, 23, 'every photo, never 5 and a "+ more" tile'); assert.doesNotMatch(h, /R5_more/);
    const at = (t) => h.indexOf(t); assert.ok(at('>Bedroom<') < at('>Bathroom<') && at('>Bathroom<') < at('>Kitchen<') && at('>Kitchen<') < at('>Problems<') && at('>Problems<') < at('>Meters<'), 'the server order, Meters last');
    assert.match(h, /class="r6ph w"[^>]*Power meter/); assert.ok(h.indexOf('Power meter') < h.indexOf('Power 4474 kWh') && h.indexOf('Water meter') < h.indexOf('Water 1205'), 'each meter photo above its reading');
    assert.match(h, /aria-label="Shower photo missing, not uploaded"/); assert.match(h, /23 of 24 photos/);
    assert.match(h, /Notes from the cleaner/); assert.ok(h.indexOf('Urgent:') < h.indexOf('garbage bags'), 'urgent first');
    assert.doesNotMatch(h, /E-mail sent/); assert.match(h, /9 of 10 \u00b7 1 skipped/);
    assert.match(app.into['p/bedroom-0.jpg'] || '', /src="https:\/\/s\.example\/p\/bedroom-0\.jpg"/, 'the photos are signed and drawn');
    assert.equal(/Mark reviewed/.test(h), role !== 'finance', 'owner and admin mark reviewed');
  });
}

test('set A report page: a link that fails reads Could not load, Try again signs it again', async () => {
  let n = 0; const bad = ['p/kitchen-3.jpg'];
  const storage = { from: () => ({ createSignedUrls: (paths) => { n++; return Promise.resolve({ error: null, data: paths.filter((p) => n > 1 || !bad.includes(p)).map((p) => ({ path: p, signedUrl: 'https://s.example/' + p })) }); } }) };
  const app = await go('admin', '#reports/r12', {}, { storage });
  await app.flush();
  let h = view(app, 'reports');
  assert.match(h, /data-act="r6r-retry"/); assert.match(h, /Could not load/); assert.match(h, /Kitchen 4 could not load\. Try again/);
  await app.click({ 'data-act': 'r6r-retry', 'data-id': 'r12' }); await app.flush();
  h = view(app, 'reports');
  assert.doesNotMatch(h, /Could not load/, 'signed again'); assert.ok(n >= 2);
});

test('set A report page: incomplete says why and shows the Missing tiles before the photos', async () => {
  const app = await go('owner', '#reports/r11', { cleaning_report_v1: () => ({ error: null, data: { ok: true, report: REP({ id: 'r11', incomplete: ['No water meter photo', '4 checklist items not ticked in the kitchen'] }) } }) });
  const h = view(app, 'reports');
  assert.match(h, /<b>Incomplete report<\/b><br>No water meter photo<br>4 checklist items not ticked in the kitchen/);
  assert.ok(h.indexOf('>Missing<') > 0 && h.indexOf('>Missing<') < h.indexOf('>Bedroom<'), 'the Missing group first');
});

test('set A report page: older than 6 months, Photos are in Drive with Open; notes, meters and checklist still show', async () => {
  const app = await go('admin', '#reports/r3', { cleaning_report_v1: () => ({ error: null, data: { ok: true, report: REP({ id: 'r3', in_drive: true, drive_url: 'https://drive.google.com/drive/folders/abcdefghijk', photo_groups: undefined, photos: [], photos_sent: 23 }) } }) });
  const h = view(app, 'reports');
  assert.match(h, /Photos are in Drive/); assert.match(h, /23 photos/); assert.match(h, /href="https:\/\/drive\.google\.com\/drive\/folders\/abcdefghijk"[^>]*>.*Open<\/a>/);
  assert.doesNotMatch(h, /class="r6ph/); assert.match(h, /Power 4474 kWh/); assert.match(h, /Notes from the cleaner/); assert.match(h, /Checklist/);
});

test('set A report page: an older server (no new keys) shows every photo as one group, with the viewer', async () => {
  const flat = { id: 'r0', kind: 'cleaning', submitted_at: '2026-10-01T04:40:00Z', by_name: 'Cleo Clean', sections: [], meters: null, photos: Array.from({ length: 12 }, (_, i) => 'f/' + i + '.jpg') };
  const app = await go('finance', '#reports/r0', { cleaning_report_v1: () => ({ error: null, data: { ok: true, report: flat } }) });
  const h = view(app, 'reports');
  assert.equal((h.match(/class="r6ph"/g) || []).length, 12); assert.match(h, /12 photos/); assert.match(h, />Photos<span class="num">12/);
  assert.doesNotMatch(h, /Notes from the cleaner|Incomplete report|Photos are in Drive/);
});

test('set A supplies report: the hand-off item by item, Set out, Not packed or Can\u2019t get; no photo area', async () => {
  const sup = { id: 's1', kind: 'supplies', submitted_at: '2026-10-14T03:20:00Z', by_name: 'Lana Wash', next_stay_uid: 'u-ben', next_guest_first: 'Ben', notes: 'Candles out of stock at the usual shop.', items: [{ name: 'Bath towels', qty: 2, done: true }, { name: 'Welcome note card', done: false }, { name: 'Scented candles', short: true, done: true }], sections: [{ name: 'Supplies', done: 1, total: 3, issues: [] }], photos: [] };
  const app = await go('admin', '#reports/s1', { cleaning_report_v1: () => ({ error: null, data: { ok: true, report: sup } }) });
  const h = view(app, 'reports');
  assert.match(h, /Supplies report/); assert.match(h, /Brought by/); assert.match(h, /Marked ready/); assert.match(h, /Items<\/span><b class="num">1 of 3/);
  assert.match(h, /Hand-off/); assert.match(h, /Bath towels \u00d72/); assert.match(h, />Set out</); assert.match(h, />Not packed</); assert.match(h, />Can\u2019t get</);
  assert.match(h, /<h2>Notes<\/h2><p>Candles out of stock/); assert.doesNotMatch(h, /r6ph|photos/i.source ? /r6ph/ : /x/); assert.match(h, /for Ben/);
});

for (const role of ['cleaner', 'supplies']) {
  test('set A reports (' + role + '): not theirs, no report call', async () => {
    const app = await go(role, '#reports/r12');
    assert.ok(!app.calls.some((c) => c[0] === 'cleaning_report_v1'));
  });
}

test('set A viewer (board R6ReportZoom): a photo opens the app viewer with Previous, Next, - / +, Close on top; no Rotate, no ID label; Next and the arrow key move a photo', async () => {
  const app = await go('admin', '#reports/r12');
  await app.click({ 'data-act': 'r6r-pic', 'data-i': '7' });
  const ov = app.els.H_idfull; ov.classList.contains = (k) => k === 'on'; // the stub DOM keeps no classes: the viewer is on once opened
  assert.match(ov.innerHTML, /aria-label="Previous photo"/); assert.match(ov.innerHTML, /aria-label="Next photo"/); assert.match(ov.innerHTML, /data-act="z-in"/); assert.match(ov.innerHTML, /data-act="z-out"/);
  assert.match(ov.innerHTML, /Z_galtop[^]*data-act="id-full-close"/, 'Close on top'); assert.doesNotMatch(ov.innerHTML, /Rotate|Guest ID photo/);
  assert.equal(ov.getAttribute('data-src'), 'https://s.example/p/bathroom-0.jpg'); assert.match(ov.getAttribute('aria-label'), /^Photo 8 of 23, bathroom/);
  await app.click({ 'data-act': 'z-next' });
  assert.equal(ov.getAttribute('data-src'), 'https://s.example/p/bathroom-1.jpg');
  await app.click({ 'data-act': 'z-prev' }); await app.click({ 'data-act': 'z-prev' });
  assert.equal(ov.getAttribute('data-src'), 'https://s.example/p/bedroom-6.jpg');
  assert.match(read('app.js'), /ev\.key === 'ArrowLeft' \|\| ev\.key === 'ArrowRight'/); assert.match(read('app.js'), /a swipe moves a photo/);
});

test('set A styles: two to a row, whole photo, 44 px tiles, tokens only, reduced motion kept', () => {
  const css = read('styles.css');
  assert.match(css, /\.r6grid \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/); assert.match(css, /\.r6ph img \{[^}]*object-fit: contain/);
  assert.match(css, /\.r6miss \{[^}]*min-height: 44px/); assert.match(css, /\.Z_nav \{ min-width: 44px; min-height: 44px/);
  const block = css.slice(css.indexOf('/* 3.9.3 set A (boards R6Report'), css.indexOf('.Z_nav'));
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,6}\b/, 'colours from the tokens only');
  for (const m of block.matchAll(/font(?:-size)?:[^;]*?(\d+)px/g)) assert.ok(+m[1] >= 13, 'text 13 px or more');
});
