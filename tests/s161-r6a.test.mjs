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

// ------------------------------------------------------------------------------------------------ board R6PayRates
const RATES = (sup) => ({ error: null, data: Object.assign({ ok: true, today: TODAY, in_force: { effective_from: '2026-09-23', regular_rate: 500, general_rate: 800, transport_rate: 100, note: 'Opening rate' }, next: null,
  history: [{ effective_from: '2026-09-23', regular_rate: 500, general_rate: 800, transport_rate: 100, note: 'Opening rate' }] }, sup === undefined ? {} : { roles: { supplies: sup, laundry: sup } }) });
const NOSUP = { in_force: null, next: null, history: [] };
for (const role of ['owner', 'admin']) {
  test('set A Pay rates (' + role + '): cleaning fee per stay, Supplies No rate yet, one form with Cleaner or Supplies, no explainer paragraphs', async () => {
    const app = await go(role, '#payrates', { admin_pay_rates_v1: () => RATES(NOSUP), admin_add_role_pay_rate_v1: (a) => ({ error: null, data: { ok: true, id: 'x', role: 'supplies', effective_from: a.p_effective_from, rate: a.p_rate } }) });
    let h = view(app, 'payrates');
    assert.match(h, /₱500 cleaning fee per stay · ₱800 per deep clean · same fee for a mid-stay clean · ₱100 transport when ticked/);
    assert.match(h, /Cleaner · since/); assert.match(h, /Supplies <span class="pill p-warn">No rate yet<\/span>/); assert.match(h, /Per supplies run/);
    assert.doesNotMatch(h, /The staff app and payment requests use these rates|It starts on the date you pick/);
    assert.match(h, /role="radiogroup"/); assert.match(h, /Cleaning fee per stay \(PHP\)/); assert.match(h, /You will confirm before it saves/);
    await app.click({ 'data-act': 'rate-who', 'data-v': 'supplies' });
    h = view(app, 'payrates');
    assert.match(h, /data-v="supplies" aria-checked="true"/); assert.match(h, /Per supplies run \(PHP\)/); assert.match(h, /Add supplies rate/); assert.doesNotMatch(h, /r-regular/);
    app.input('r-run', '250'); app.input('r-note', 'First supplies rate');
    await app.click({ 'data-act': 'rate-save' }); await app.click({ 'data-act': 'rate-confirm' }); await app.flush();
    const c = app.calls.find((x) => x[0] === 'admin_add_role_pay_rate_v1');
    assert.ok(c, 'saved with the live supplies rate function'); assert.deepEqual([c[1].p_role, c[1].p_rate, c[1].p_note, c[1].p_effective_from], ['supplies', 250, 'First supplies rate', TODAY]);
    assert.ok(!app.calls.some((x) => x[0] === 'admin_add_pay_rate_v1'));
  });
}
test('set A Pay rates: the supplies rate in force and its history line; an older server (no roles) keeps the cleaner form alone', async () => {
  let app = await go('owner', '#payrates', { admin_pay_rates_v1: () => RATES({ in_force: { effective_from: '2026-10-01', rate: 250, note: 'Per run' }, next: null, history: [{ effective_from: '2026-10-01', rate: 250, note: 'Per run' }] }) });
  let h = view(app, 'payrates');
  assert.match(h, /Supplies · ₱250 per supplies run/); assert.match(h, /Show 1 earlier rate/);
  await app.click({ 'data-act': 'rates-more' }); h = view(app, 'payrates');
  assert.ok(h.indexOf('Supplies · ₱250 per supplies run · Per run') < h.indexOf('Cleaner · ₱500 cleaning fee per stay'), 'newest first, each with its role');
  app = await go('admin', '#payrates', { admin_pay_rates_v1: () => RATES() });
  h = view(app, 'payrates');
  assert.doesNotMatch(h, /radiogroup|No rate yet/); assert.match(h, /Add rate</);
  assert.equal(CS.R6_runProblem({ from: TODAY, run: '0', note: 'abc' }, TODAY, TODAY), 'The supplies run rate is between 1 and 10,000.');
  assert.equal(CS.R6_runProblem({ from: TODAY, run: '250.5', note: 'ab' }, TODAY, TODAY), 'Say why (a few words), for the audit history.');
  assert.equal(CS.R6_runProblem({ from: TODAY, run: '250.5', note: 'abc' }, TODAY, TODAY), '');
});
for (const role of ['finance', 'cleaner', 'supplies']) {
  test('set A Pay rates (' + role + '): not theirs', async () => {
    const app = await go(role, '#payrates', { admin_pay_rates_v1: () => RATES(NOSUP) });
    assert.ok(!app.calls.some((x) => x[0] === 'admin_pay_rates_v1')); assert.doesNotMatch(view(app, 'payrates') || '', /Add a new rate/);
  });
}

test('set A pay rule: Pay and expenses leaves a clean with no fee (fee_amount 0) out of Not asked yet; a person with only such cleans is not listed', () => {
  const list = { ok: true, requests: [], unrequested: [
    { payee_user_id: 'u-cl', payee_name: 'Cleo Clean', total: 1075, sessions: [{ id: 's1', date: '2026-10-12', type: 'turnover', base: 500, transport: 75 }, { id: 's2', date: '2026-10-13', type: 'turnover', base: 500, fee_amount: 0 }], claims: [] },
    { payee_user_id: 'u-x', payee_name: 'Xan', total: 0, sessions: [{ id: 's3', date: '2026-10-13', type: 'turnover', base: 0, fee_amount: 0 }], claims: [] },
    { payee_user_id: 'u-old', payee_name: 'Old Server', total: 500, sessions: [{ id: 's4', date: '2026-10-11', type: 'turnover', base: 500 }], claims: [] }] };
  const g = CS.R6_groups(list, null, [], [], '2026-10');
  assert.deepEqual(g.notAsked.map((x) => [x.who, x.what, x.amount]), [['Cleo Clean', '1 clean', 575], ['Old Server', '1 clean', 500]]);
});

// ------------------------------------------------------------------------------------------------ board R6StayTimes (Edit booking, booking/BK_booking.js with the demo server)
import fs from 'node:fs';
import vm from 'node:vm';
const BKNOW = Date.parse('2026-12-01T02:00:00Z'), PID = '0b9c0e0e-0000-4000-8000-000000000001';
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
function bkLoad(role, times) {
  const mk = () => { const e = { children: [], attrs: {}, innerHTML: '', id: '', style: {}, _on: new Set() }; e.classList = { add: (c) => e._on.add(c), remove: (c) => e._on.delete(c), contains: (c) => e._on.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); }; e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null); e.removeAttribute = (k) => { delete e.attrs[k]; }; e.appendChild = (c) => { e.children.push(c); return c; }; e.querySelector = () => null; e.focus = () => {}; return e; };
  const body = mk(); const find = (n, id) => (n.id === id ? n : n.children.reduce((a, c) => a || find(c, id), null));
  const win = {}, calls = [], changed = [];
  const sandbox = { window: win, document: { body, createElement: mk, getElementById: (id) => find(body, id), addEventListener() {}, activeElement: null }, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, console, navigator: {} };
  win.ICON = (n) => '<i class="i ' + n + '"></i>';
  for (const f of ['booking/BK_lib.js', 'booking/BK_booking.js']) vm.runInNewContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sandbox, { filename: f });
  const L = win.BK_lib, B = win.BK_Booking; L._setClock(() => BKNOW); L.demoReset(); L.demoSetRole(role);
  const client = { rpc(name, args) { calls.push([name, JSON.parse(JSON.stringify(args))]); return Promise.resolve({ data: JSON.parse(JSON.stringify(L.demoRpc(name, args))), error: null }); } };
  B.setHost(() => ({ client, role, propertyId: PID, toast() {}, navigate() {}, onChanged: () => changed.push(1), closeSheet() {}, stayTimes: times }));
  const click = (a, v) => B._on('click', { target: { closest: () => ({ tagName: 'BUTTON', getAttribute: (k) => (k === 'data-bk' ? a : k === 'data-v' ? (v == null ? null : String(v)) : null) }) } });
  const input = (n, value) => B._on('change', { type: 'change', target: { value, getAttribute: (k) => (k === 'data-bkf' ? n : null) } });
  return { L, B, calls, changed, click, input, html: () => (find(body, 'bk-body') || { innerHTML: '' }).innerHTML };
}
const TIMES = (o) => () => Object.assign({ ci: 840, co: 720, inMin: 840, outMin: 720, arrives: { first: 'Ben', at: 840 }, leaves: null }, o || {});

for (const role of ['owner', 'admin']) {
  test('set A stay times (' + role + ', Airbnb): check-in and check-out times in 30-minute steps, 2 hours late, Fee collected by Airbnb, the same-day arrival, Save times', async () => {
    const t = bkLoad(role, TIMES()); t.B.open({ bookingId: t.L.ID.air }); await settle();
    let h = t.html();
    assert.match(h, /Check-in time/); assert.match(h, /Check-out time/); assert.match(h, /data-bkf="tci" disabled/, 'the guest is inside: the check-in time is kept');
    assert.match(h, /<option value="660"[^>]*>11:00 am<\/option>/); assert.match(h, /<option value="1080"[^>]*>6:00 pm<\/option>/); assert.match(h, /<option value="750"[^>]*>12:30 pm<\/option>/);
    assert.match(h, /data-bk="tm-save" disabled/); assert.match(h, /Change in Airbnb/);
    t.input('tco', '840'); h = t.html();
    assert.match(h, /2 hours late<\/b> \u00b7 Fee collected by Airbnb/); assert.match(h, /Ben checks in that day at 2:00 pm/); assert.doesNotMatch(h, /Add the fee/);
    t.click('tm-save'); await settle();
    const c = t.calls.find((x) => x[0] === 'booking_times_set_v1');
    assert.ok(c); assert.equal(c[1].p_uid, 'airbnb-demo-1'); assert.equal(c[1].p_checkout_time, '14:00'); assert.equal(c[1].p_checkin_time, null, 'the house time goes as null');
    assert.equal(c[1].p_property_id, PID); assert.ok(c[1].p_idempotency_key.length >= 16);
    h = t.html(); assert.match(h, /Times saved/); assert.match(h, /2:00 pm \u00b7 late/); assert.equal(t.changed.length, 1);
  });
}

test('set A stay times (direct): the fee the app works out, Add the fee opens the charge prefilled', async () => {
  const t = bkLoad('owner', TIMES({ arrives: null })); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.input('tco', '840'); const h = t.html();
  assert.match(h, /2 hours \u00d7 ₱200 = ₱400 due/); assert.match(h, /data-bk="tm-fee" data-v="late"|data-v="late"[^>]*data-bk="tm-fee"/); assert.doesNotMatch(h, /checks in that day/);
  t.click('tm-fee', 'late'); await settle();
  const c = t.html(); assert.match(c, /Add a charge/); assert.match(c, /Late check-out to 2:00 pm/);
});

test('set A stay times: staff and finance see no times; the guest card row reads Check-in and check-out times, late check-out', async () => {
  for (const role of ['finance']) { const t = bkLoad(role, TIMES()); t.B.open({ bookingId: t.L.ID.air }); await settle(); assert.doesNotMatch(t.html(), /Check-out time/); }
  assert.match(read('app.js'), /'Check-in and check-out times, late check-out'/); assert.match(read('app.js'), /o\.stayTimes = function \(uid, ci, co\)/);
});

// ------------------------------------------------------------------------------------------------ weak screens (boards R6WToday, R6WUnit, R6WCalendar, R6WMoney, R6WStock, R6WExpenses)
const NOW_GUEST = (notes) => stayRow('Ana Reyes', '2026-10-14', '2026-10-17', { uid: 'u-ana', guest_id: '11111111-1111-4111-8111-111111111111', source: 'airbnb', notes, id_photo_path: 'ids/ana.jpg', repeat: true, stay_count: 2, tier: 'returning' });
const HOME_G = (notes) => () => { const g = NOW_GUEST(notes); return HOMEWITH([g], { current_guest: g }); };
const NOTES = '!! Severe shellfish allergy, no seafood snacks\n!! Prefers the quiet side of the bed\n!! Mirror in the bathroom is loose';
for (const role of MONEY) {
  test('set A Today (' + role + ', board R6WToday): the first card no longer slides under the hero; only real allergy and safety notes are red', async () => {
    const app = await go(role, '#home', { staff_home_v1: HOME_G(NOTES) });
    const h = view(app, 'home');
    assert.match(h, /class="A_body AD_body R6_flat/);
    const al = (h.match(/aria-label="Allergy and safety">[^]*?<\/div>/) || [''])[0];
    assert.match(al, /shellfish allergy/); assert.doesNotMatch(al, /quiet side|Mirror/);
    assert.ok(h.indexOf('id="US_card"') < 0 || h.indexOf('Coming up') < 0 || h.indexOf('Coming up') < h.indexOf('id="US_card"'), 'Unit status stays below Coming up');
  });
  test('set A Unit status (' + role + ', board R6WUnit): one short word under each step', async () => {
    const app = await go(role, '#home', { staff_home_v1: HOME_G('') });
    const h = view(app, 'home'), subs = [...h.matchAll(/<span class="US_s num[^"]*"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
    assert.deepEqual(subs, ['Ana', 'Sat 17', 'next', '']);
  });
  test('set A Calendar guest card (' + role + ', board R6WCalendar): Guest ID is one row with Show; no Earlier line, no tier progress line, no ID help lines', async () => {
    const app = await go(role, '#calendar/house', { staff_home_v1: HOME_G('') });
    const h = view(app, 'calendar');
    if (!/id="house"/.test(h)) return; // no guest card for this role
    assert.doesNotMatch(h, /class="sub T_prog"/);
    if (!CS.canSeeGuestContact(role)) { assert.match(h, /<h3 class="hd">Guest ID<\/h3>/, role + ' keeps the photo card (D-302), as staff do'); return; }
    assert.match(h, /class="card glass list R6C_id"[^]*Guest ID[^]*on file/); assert.doesNotMatch(h, /Check the face and the name against the guest at the door|Companions you add show in the admin guest page/);
    assert.doesNotMatch(h, /<div class="idphoto" data-idpath=/, 'no big ID card'); assert.match(h, /data-act="id-full" data-idshow="ids\/ana\.jpg"[^>]*>Show</);
  });
}
test('set A helpers: the strict safety list and the short Unit status words keep the 3.9.2 words when off', () => {
  const g = NOW_GUEST(NOTES);
  assert.deepEqual(CS.V7_alerts(g, 'admin', true).map((x) => x.text), ['Severe shellfish allergy, no seafood snacks']);
  assert.equal(CS.V7_alerts(g, 'admin').length, 3, 'without the switch every important note stays red');
  const st = { today: '2026-10-15', cg: { guest_name: 'Ana Reyes', checkin_date: '2026-10-14', checkout_date: '2026-10-17', nights: 3 }, nowMin: 600, outMin: 720, inMin: 840 };
  assert.deepEqual(CS.US_state(Object.assign({ short: true }, st)).stops.map((s) => s.sub), ['Ana', 'Sat 17', 'next', '']);
  assert.deepEqual(CS.US_state(st).stops.map((s) => s.sub), ['Ana · night 2 of 3', 'Sat 17 Oct', 'after check-out', '']);
  const to = Object.assign({}, st, { cg: Object.assign({}, st.cg, { checkout_date: '2026-10-15' }), ng: { guest_name: 'Ben Cruz', checkin_date: '2026-10-15' }, short: true });
  assert.ok(CS.US_state(to).stops.every((s) => !/ · /.test(s.sub)), 'no two-part line on a turnover day either');
});

test('set A Money (board R6WMoney): one title, the month card, plain rows with the app icons, Pay and expenses', async () => {
  const win = { CS, ICON: (n) => '<svg data-i="' + n + '"></svg>' }; win.window = win;
  vm.runInContext(read('money/MN_money.js'), vm.createContext(win));
  const box = { innerHTML: '', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  win.MN_Money.mount(box, { sub: '', propertyId: 'prop-1', navigate() {}, onChange() {}, toast() {}, haptic() {}, payUrl: '', payWait: 2, r6: true, role: 'owner', client: { rpc: () => Promise.resolve({ error: null, data: { ok: true } }) } });
  await settle();
  const h = box.innerHTML;
  assert.doesNotMatch(h, /✕ Close|🧾|🛒|💸|👤|📅|🕘/); assert.match(h, /<div class="A_label">Log money<\/div>/, '3.10.0 (board R6MMoney): the log rows sit under a Log money label'); assert.match(h, /MN6_sum/); assert.match(h, /<span class="t">Pay a bill<\/span>/);
  assert.match(h, /href="#payex"[^]*Pay and expenses/); assert.match(h, /data-i="calendar"[^]*Reading date/); assert.match(h, /data-i="clock"[^]*See all/);
  assert.match(read('app.js'), /payWait: state\.payWait \|\| 0, r6: R6_OFF/);
});
test('set A Stock (board R6WStock): chips wrap, Last bought on its own line, a small Update this group', () => {
  const css = read('stock/I_stock.css'), js = read('stock/I_stock.js');
  assert.match(css, /\.I_r6 \.I_chips \{ flex-wrap: wrap; overflow: visible/); assert.match(css, /\.I_r6 \.I_lb \{ display: block; white-space: normal; \}/); assert.match(css, /\.I_r6 \.I_gupd \{ width: auto; align-self: flex-end; min-height: 44px; \}/);
  assert.match(js, /opts\.r6\) el\.classList\.add\('I_r6'\)/); assert.match(js, /<span class="I_s2t I_lb">/);
});
test('set A Expenses (board R6WExpenses): Needs review first, a gap under the header, Add expense and Scan after the list covering nothing', async () => {
  class El { constructor() { this.html = ''; this.l = {}; this.q = {}; } set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; } addEventListener(t, f) { (this.l[t] ||= []).push(f); } removeEventListener() {} querySelector(s) { return (this.q[s] ||= { disabled: undefined, scrollIntoView() {} }); } }
  const win = { ICON: (n) => '<i data-ic="' + n + '"></i>', CS: { PF_pickPair: CS.PF_pickPair }, CSPay: {} }; win.window = win;
  const ctx = { window: win, navigator: { onLine: true }, Intl, Date, Promise, JSON, Math, console, setTimeout, clearTimeout, Uint8Array, atob, URL: { createObjectURL: () => 'b', revokeObjectURL() {} }, Blob: class {} };
  vm.createContext(ctx); vm.runInContext(read('expenses/E_expenses.js'), ctx);
  const ROW = (o) => Object.assign({ id: 'r1', date: '2026-10-12', amount: '1200.00', category: 'supplies', label: 'Supplies', payee: 'Hardware', status: 'confirmed', chip: 'manual', locked: false, created_at: '2026-10-12T02:00:00Z', receipt_can: { add: true } }, o);
  const SCR = { ok: true, month: '2026-10-01', total: 7010, count: 2, prev_total: 41200, basis: null, pending: { count: 1, total: 540 }, by_category: [{ category: 'supplies', label: 'Supplies', txn_type: 'expense', total: 7010, count: 2 }],
    rows: [ROW(), ROW({ id: 'p1', status: 'pending_review', chip: 'telegram', amount: '540.00' })], unpriced: null, unlinked: 0, categories: [{ slug: 'supplies', label: 'Supplies' }], can_write: true, more: false };
  for (const r6 of [true, false]) {
    const el = new El();
    win.E_Expenses.mount(el, { client: { rpc: () => Promise.resolve({ data: SCR, error: null }) }, role: 'admin', sub: '', propertyId: 'p', navigate() {}, toast() {}, haptic() {}, r6 });
    await settle(10);
    const h = el.innerHTML;
    if (r6) { assert.ok(h.indexOf('id="E_review"') < h.indexOf('Spent this month'), 'Needs review first'); assert.match(h, /class="E_page E_r6"/); assert.match(h, /E_sticky[^"]*E_r6foot/); }
    else { assert.ok(h.indexOf('id="E_review"') > h.indexOf('Spent this month'), 'off: the 3.9.2 order'); assert.doesNotMatch(h, /E_r6/); }
    win.E_Expenses.unmount && win.E_Expenses.unmount();
  }
  assert.match(read('expenses/E_expenses.css'), /\.E_sticky\.E_r6foot \{ position: static; background: none; \}/); assert.match(read('styles.css'), /#v-more \.H_more\.AD_more, #v-payex \.R6_body \{ padding-top: 12px; \}/);
});

test('23 Dec 2026 viewer: a photo that could not load is passed over; after 9 minutes a tap signs the links again and opens', async () => {
  const app = await go('admin', '#reports/r12', {}, { storage: signer(['p/bathroom-1.jpg']) });
  await app.click({ 'data-act': 'r6r-pic', 'data-i': '7' }); const ov = app.els.H_idfull; ov.classList.contains = (k) => k === 'on';
  assert.equal(ov.getAttribute('data-src'), 'https://s.example/p/bathroom-0.jpg');
  await app.click({ 'data-act': 'z-next' }); assert.equal(ov.getAttribute('data-src'), 'https://s.example/p/bathroom-2.jpg', 'the failed one is stepped over');
  await app.click({ 'data-act': 'z-prev' }); assert.equal(ov.getAttribute('data-src'), 'https://s.example/p/bathroom-0.jpg');
  const src = read('app.js'), again = src.slice(src.indexOf('function R6R_open('), src.indexOf('// a supplies hand-off'));
  assert.match(again, /if \(!u\) \{[^\n]*R6R_again\(id, function \(\) \{ if \(R6R_url\(v\.list\[i\]\.path\)\) R6R_open\(i\); \}\)/, 'an old link is signed again, then opened');
});
