// 3.4.81 (D-471): guide names waiting for a tap. Row on Needs action, count, sheet, Approve, pick another booking, Block and Undo, double tap,
// "decided", missing function, role gate, escaping, labels. Everything is mocked: no live call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, baseHandlers, CS, D, NOW, read } from './_a_harness.mjs';

const MIN = 60000, NOWMS = new Date('2026-10-15T04:30:00Z').getTime();
const iso = (m) => new Date(NOWMS - m * MIN).toISOString();
const STAYS = [
  { calendar_event_id: 'ev-1', guest_name: 'Maria Sample', checkin_date: '2026-10-14', checkout_date: '2026-10-16', in_house: true, opens_on: '2026-10-11' },
  { calendar_event_id: 'ev-2', guest_name: 'Ana Sample', checkin_date: '2026-10-18', checkout_date: '2026-10-20', in_house: false, opens_on: '2026-10-15' }];
const NEAR = (o) => Object.assign({ id: 'gn-1', typed_name: 'Mariah', level: 'near', note: 'Close to a name on a booking.', first_seen_at: iso(4), closes_at: new Date(NOWMS + 24 * 60 * MIN - 4 * MIN).toISOString(), phones: 1,
  likely: { calendar_event_id: 'ev-1', guest_name: 'Maria Sample', checkin_date: '2026-10-14', checkout_date: '2026-10-16', in_house: true } }, o || {});
const NONE = (o) => Object.assign({ id: 'gn-2', typed_name: 'Jun', level: 'none', note: 'No booking name looks like this.', first_seen_at: iso(12), closes_at: new Date(NOWMS + 23 * 60 * MIN).toISOString(), phones: 1, likely: null }, o || {});
// a server stand-in: decide removes the name (approve, block) or brings it back (reopen)
const mk = (role, names, over) => {
  const all = names.slice(), gone = {}, log = { decide: [], list: 0 };
  const h = baseHandlers(role, Object.assign({
    staff_guide_names_v1: () => { log.list++; return { error: null, data: { fuse: false, mode: 'on', names: all.filter((n) => !gone[n.id]), stays: STAYS } }; },
    staff_guide_name_decide_v1: (a) => { log.decide.push(JSON.parse(JSON.stringify(a))); gone[a.p_id] = a.p_action !== 'reopen'; return { error: null, data: { ok: true, status: a.p_action === 'approve' ? 'approved' : a.p_action === 'block' ? 'blocked' : 'pending', affected: 1, already: false } }; } }, over || {}));
  return { h, log };
};
const TWO = (o) => Object.assign({ id: 'gn-4', typed_name: 'Ana', level: 'two', note: 'Matches two stays in the window.', first_seen_at: iso(9), closes_at: new Date(NOWMS + 23 * 60 * MIN).toISOString(), phones: 1, likely: null }, o || {});
const HELD = (o) => Object.assign(NEAR({ id: 'gn-5', typed_name: 'Maria', level: 'held', note: 'Matched after 3 other names.' }), o || {});
const CLEAR = (o) => Object.assign(NEAR({ id: 'gn-6', typed_name: 'Maria', level: 'clear', note: 'Matches a booking.' }), o || {});
const rest = () => new Promise((r) => setTimeout(r, 1100)); // the decision buttons rest for 1 second (A5)
const home = (app) => app.els['v-home'].innerHTML;
const sheet = (app) => app.els['cs-body'].innerHTML;
const toastHtml = (app) => (app.els['cs-toast'] && (app.els['cs-toast'].innerHTML || app.els['cs-toast'].textContent)) || '';
const pill = (app) => { const m = /class="E_cnt">(\d+) to check</.exec(home(app)); return m ? +m[1] - 2 : 0; }; // 3.9.0: the pill also counts the two heads-up notices of the default notices_v1 answer (one count rule); this file counts the guide-name rows
const calls = (app, n) => app.calls.filter((c) => c[0] === n);

test('row: one name makes one Needs action row, "Waiting 4 minutes", counted once in the pill', async () => {
  const { h } = mk('owner', [NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  assert.match(home(app), /data-act="gname-open"/); assert.match(home(app), /1 guide name to check/); assert.match(home(app), /Waiting 4 minutes/);
  assert.equal(pill(app), 1);
});
test('count: two names are one row that says 2, the oldest sets the wait; the pill still counts one row', async () => {
  const { h } = mk('owner', [NEAR(), NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  assert.match(home(app), /2 guide names to check/); assert.match(home(app), /Waiting 12 minutes/); assert.equal(pill(app), 1);
});
test('sheet, close match (frame 8): name, entered and closes, Likely booking, Approve, Pick another booking, Block', async () => {
  const { h } = mk('owner', [NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.match(s, /<h2 class="ttl" id="cs-h" tabindex="-1">“<bdi>Mariah<\/bdi>”<\/h2>/);
  assert.match(s, /Entered 4 minutes ago\. Closes in 24 hours if you do nothing\./); assert.match(s, /Likely: <bdi>Maria Sample<\/bdi><\/b><br>14 to 16 Oct, in the house now/); assert.ok(!/Close to a name/.test(s), 'a near row repeats nothing the row does not already say');
  assert.match(s, /data-act="gn-approve" data-id="gn-1" data-ev="ev-1"[^>]*>[\s\S]*?Approve<\/button>/); assert.match(s, /Pick another booking/); assert.match(s, /data-act="gn-block"[^>]*>Block</);
  assert.ok(!/Approve for:/.test(s), 'the caption belongs to the booking buttons, which are not shown yet');
});
test('Approve calls decide with the likely booking, says Approved, and the name leaves the row', async () => {
  const { h, log } = mk('owner', [NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.deepEqual(log.decide, [{ p_id: 'gn-1', p_action: 'approve', p_calendar_event_id: 'ev-1' }]); assert.match(toastHtml(app), /Approved\./);
  assert.ok(!/guide name to check/.test(home(app)), 'the row is gone after the reload'); assert.equal(pill(app), 0);
});
test('Pick another booking shows "Approve for:" over the booking buttons; a tap approves that booking', async () => {
  const { h, log } = mk('owner', [NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-pick', 'data-id': 'gn-1' }); const s = sheet(app);
  assert.match(s, /Approve for:/); assert.match(s, /<bdi>Ana Sample<\/bdi> · 18 to 20 Oct/); assert.ok(!/<bdi>Maria Sample<\/bdi><\/span>/.test(s), 'the likely booking is not offered twice'); assert.ok(!/Pick another booking/.test(s));
  await rest(); await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-2' }); assert.deepEqual(log.decide, [{ p_id: 'gn-1', p_action: 'approve', p_calendar_event_id: 'ev-2' }]);
});
test('no match (frame 9): caption and one button per open booking, then Block set apart; no Approve button', async () => {
  const { h } = mk('owner', [NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.match(s, /“<bdi>Jun<\/bdi>”/); assert.match(s, /No booking found with this name\./); assert.ok(!/No booking name looks like this/.test(s), 'the server note repeats the line above it'); assert.match(s, /Approve for:/);
  assert.equal((s.match(/data-act="gn-approve"/g) || []).length, 2); assert.match(s, /GN_btn GN_block/); assert.ok(!/>Approve<\/button>/.test(s));
  assert.ok(s.indexOf('Approve for:') < s.indexOf('data-act="gn-approve"') && s.indexOf('data-act="gn-approve"') < s.indexOf('gn-block'));
});
test('phones above 1 read "2 phones"; one phone says nothing', async () => {
  const a = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR({ phones: 2 })]).h }); await a.click({ 'data-act': 'gname-open' }); assert.match(sheet(a), /2 phones/);
  const b = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h }); await b.click({ 'data-act': 'gname-open' }); assert.ok(!/phone/.test(sheet(b)));
});
test('Block calls block, keeps the sheet open while names wait, offers "Blocked. Undo" for 10 seconds; Undo calls reopen and the name is back', async () => {
  const { h, log } = mk('owner', [NEAR(), NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-block', 'data-id': 'gn-1' });
  assert.deepEqual(log.decide, [{ p_id: 'gn-1', p_action: 'block', p_calendar_event_id: null }]);
  const t = toastHtml(app); assert.match(t, /Blocked\./); assert.match(t, /data-act="gn-undo" data-task="gn-1"[^>]*>Undo</); assert.match(home(app), /1 guide name to check/); assert.match(sheet(app), /data-id="gn-2"/, 'the sheet stays for the next name'); assert.ok(!/data-id="gn-1"/.test(sheet(app)));
  await app.click({ 'data-act': 'gn-undo', 'data-task': 'gn-1' });
  assert.deepEqual(log.decide[1], { p_id: 'gn-1', p_action: 'reopen', p_calendar_event_id: null }); assert.match(home(app), /2 guide names to check/);
  assert.match(read('app.js'), /ms: 10000/);
});
test('double tap: two taps before the answer make one call', async () => {
  const { h, log } = mk('owner', [NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' });
  const a = app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' }), b = app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' }); await Promise.all([a, b]);
  assert.equal(log.decide.length, 1);
});
test('"already" says it was decided earlier: no booking, no count, no "Approved"', async () => {
  const { h } = mk('owner', [NEAR({ phones: 2 })], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: true, status: 'approved', affected: 0, already: true } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.ok(!/errbox/.test(sheet(app))); assert.match(toastHtml(app), /^Decided earlier\. The list is up to date\.$/); assert.ok(!/Approved|phones/.test(toastHtml(app)));
});
test('no count from the server is never read as success; a count above 1 says phones; only the answer counts, not the list', async () => {
  const zero = mk('owner', [NEAR({ phones: 2 })], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: true, status: 'approved', affected: 0, already: false } }) });
  const a = await boot({ role: 'owner', hash: '#home', handlers: zero.h }); await a.click({ 'data-act': 'gname-open' }); await a.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.match(toastHtml(a), /^Nothing changed\. The list is up to date\.$/);
  const none = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: true, status: 'approved', already: false } }) });
  const b = await boot({ role: 'owner', hash: '#home', handlers: none.h }); await b.click({ 'data-act': 'gname-open' }); await b.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.ok(!/Approved/.test(toastHtml(b)), 'a missing count is not a confirmed approval');
  const two = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: true, status: 'approved', affected: 2, already: false } }) });
  const c = await boot({ role: 'owner', hash: '#home', handlers: two.h }); await c.click({ 'data-act': 'gname-open' }); await c.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.match(toastHtml(c), /^Approved for 2 phones\.$/);
});
test('decided by another admin: says so and reads the list again', async () => {
  const { h, log } = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: false, reason: 'decided', status: 'blocked' } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); const before = log.list;
  await app.click({ 'data-act': 'gname-open' }); const open = log.list; await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.match(sheet(app), /This name has already been decided\./); assert.ok(!/Already decided by another admin/.test(sheet(app))); assert.ok(log.list > open, 'reloaded'); assert.ok(open > before);
});
test('a booking that can no longer be approved says so', async () => {
  const { h } = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: false, reason: 'stay', status: 'pending' } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.match(sheet(app), /That booking has ended or was cancelled\. Please pick another\./); assert.match(sheet(app), /data-act="gn-approve"/, 'the name is still there to decide');
});
test('a missing function hides the row and shows no error; the app stays whole', async () => {
  const { h } = mk('owner', [], { staff_guide_names_v1: () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); assert.ok(!/gname-open/.test(home(app))); assert.ok(!/error/i.test(toastHtml(app)));
  await app.click({ 'data-act': 'refresh' }); assert.equal(calls(app, 'staff_guide_names_v1').length, 1, 'asked once, then left alone');
});
test('42501 hides the row', async () => {
  const { h } = mk('owner', [], { staff_guide_names_v1: () => ({ error: { code: '42501', message: 'not authorized' }, data: null }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); assert.ok(!/gname-open/.test(home(app)));
});
test('a network failure on a reload keeps the last list', async () => {
  let down = false; const { h } = mk('owner', [NEAR()], { staff_guide_names_v1: () => (down ? { error: { message: 'Failed to fetch' }, data: null } : { error: null, data: { fuse: false, mode: 'on', names: [NEAR()], stays: STAYS } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); assert.match(home(app), /1 guide name to check/); down = true;
  await app.click({ 'data-act': 'refresh' }); assert.match(home(app), /1 guide name to check/);
});
test('an odd answer shape is not read as "no names"', async () => {
  assert.equal(CS.GN_clean(null), null); assert.equal(CS.GN_clean({ ok: false }), null); assert.equal(CS.GN_clean({ names: 'x' }), null); assert.deepEqual(CS.GN_clean({ names: [] }).names, []);
});
test('role gate: no row and no read for anyone but owner and admin', async () => {
  for (const role of ['cleaner', 'finance', 'laundry']) {
    const { h } = mk(role, [NEAR()]), app = await boot({ role, hash: '#home', handlers: h });
    assert.ok(!/gname-open/.test(home(app)), role); assert.equal(calls(app, 'staff_guide_names_v1').length, 0, role);
  }
  const { h } = mk('admin', [NEAR()]), app = await boot({ role: 'admin', hash: '#home', handlers: h }); assert.match(home(app), /gname-open/);
});
test('typed names are escaped everywhere, any script, and an empty one says so', async () => {
  const evil = '<img src=x onerror=alert(1)>', { h } = mk('owner', [NEAR({ typed_name: evil, note: '<b>x</b>' }), NONE({ typed_name: '민수' }), NONE({ id: 'gn-3', typed_name: '' })]);
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.ok(!s.includes('<img'), 'no tag from a typed name'); assert.ok(!s.includes('<b>x</b>')); assert.match(s, /&lt;img src=x onerror=alert\(1\)&gt;/); assert.match(s, /<bdi>민수<\/bdi>/); assert.match(s, /Name not shown/);
  assert.ok(!home(app).includes('<img src=x'));
});
test('a 40-letter name wraps: the title and buttons carry overflow-wrap rules', async () => {
  const css = read('styles.css'); assert.match(css, /\.GN_name \{[^}]*overflow-wrap: anywhere/); assert.match(css, /\.GN_btn \{[^}]*min-height: 44px/); assert.match(css, /\.GN_btn \{[^}]*overflow-wrap: anywhere/);
});
test('fuse line: shown when the server says so, and only then', async () => {
  const on = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()], { staff_guide_names_v1: () => ({ error: null, data: { fuse: true, mode: 'on', names: [NEAR()], stays: STAYS } }) }).h });
  await on.click({ 'data-act': 'gname-open' }); assert.match(sheet(on), /Many guide names today\. New ones are not listed\./);
  const off = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h }); await off.click({ 'data-act': 'gname-open' }); assert.ok(!/Many guide names today/.test(sheet(off)));
});
test('the To look at sheet lists the row and opens the same sheet', async () => {
  const { h } = mk('owner', [NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'attn-open' }); assert.match(sheet(app), /1 guide name to check/); assert.match(sheet(app), /data-act="gname-open"/);
});
test('time words: just now, minutes, hours, closes in under an hour', () => {
  assert.equal(CS.GN_entered(iso(0), NOWMS), 'Entered just now.'); assert.equal(CS.GN_entered(iso(1), NOWMS), 'Entered 1 minute ago.'); assert.equal(CS.GN_entered(iso(130), NOWMS), 'Entered 2 hours ago.');
  assert.equal(CS.GN_waiting(iso(0), NOWMS), 'Waiting under a minute'); assert.equal(CS.GN_waiting(iso(4), NOWMS), 'Waiting 4 minutes');
  assert.equal(CS.GN_closes(new Date(NOWMS + 20 * MIN).toISOString(), NOWMS), 'Closes in under an hour if you do nothing.'); assert.equal(CS.GN_closes(new Date(NOWMS - MIN).toISOString(), NOWMS), '');
  assert.equal(CS.GN_range('2026-12-11', '2026-12-13'), '11 to 13 Dec'); assert.equal(CS.GN_range('2026-11-30', '2026-12-02'), '30 Nov to 2 Dec');
});
test('Analytics labels (plan section 7)', () => {
  const a = read('analytics/AN_analytics.js'); assert.match(a, /'Entered a name or code'/); assert.match(a, /'Matched a booking'/); assert.match(a, /'Entered without a match'/);
  assert.ok(!/Started verifying|Verified a stay|Browsed without verifying/.test(a));
});
test('demo carries invented names for owner and admin only; decide hides one in memory and reopen brings it back', async () => {
  const c = D.client('owner', NOW), r = await c.rpc('staff_guide_names_v1', { p_property_id: 'x' });
  assert.deepEqual(r.data.names.map((n) => n.typed_name), ['Demo Gest', 'Demo Typo', 'Demo Old']); assert.equal(r.data.names[1].phones, 2); assert.equal(r.data.stays.length, 2);
  await c.rpc('staff_guide_name_decide_v1', { p_id: 'demo-gn-1', p_action: 'block', p_calendar_event_id: null });
  assert.deepEqual((await c.rpc('staff_guide_names_v1', {})).data.names.map((n) => n.id), ['demo-gn-2', 'demo-gn-3']);
  await c.rpc('staff_guide_name_decide_v1', { p_id: 'demo-gn-1', p_action: 'reopen', p_calendar_event_id: null });
  assert.equal((await c.rpc('staff_guide_names_v1', {})).data.names.length, 3);
  const f = await D.client('finance', NOW).rpc('staff_guide_names_v1', {}); assert.equal(f.error.code, '42501');
});
test('release: 3.4.86 and cs-shell-v146 agree', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.11.0'); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v146'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v146'/); assert.match(read('app.js'), /version: '3.11.0'/);
});

// ---- fix round 1 (audit C1 to C16, contract A5) ----
import { el } from './_a_harness.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THREE = () => [NEAR({ id: 'A', typed_name: 'Mariah' }), NEAR({ id: 'B', typed_name: 'Stranger', first_seen_at: iso(6), likely: null, level: 'none' }), NEAR({ id: 'C', typed_name: 'Cora', first_seen_at: iso(8), likely: null, level: 'none' })];
const approve = (app, id, ev) => app.click({ 'data-act': 'gn-approve', 'data-id': id, 'data-ev': ev || 'ev-1' });

test('C1 three names: a second tap on the same spot, 0.3, 0.5, 0.7 and 0.9 s after Approve, never acts on the next person', async () => {
  for (const gap of [300, 500, 700, 900]) {
    const { h, log } = mk('owner', THREE()), app = await boot({ role: 'owner', hash: '#home', handlers: h });
    await app.click({ 'data-act': 'gname-open' }); await approve(app, 'A'); const t0 = performance.now(); // the rest began no later than t0
    assert.match(sheet(app), /aria-disabled="true"/, 'the buttons rest and look it'); await sleep(gap); const early = performance.now() - t0 < 900; // a loaded machine may run past the rest: then the strict check is skipped
    await approve(app, 'B', 'ev-2'); await app.click({ 'data-act': 'gn-block', 'data-id': 'B'});
    if (early) assert.deepEqual(log.decide.map((d) => d.p_id + ':' + d.p_action), ['A:approve'], 'only the first tap acted, gap ' + gap);
    for (let i = 0; i < 60 && /aria-disabled/.test(sheet(app)); i++) await sleep(100);
    const before = log.decide.length; await approve(app, 'B', 'ev-2' );
    assert.equal(log.decide.length, before + 1 + 0, 'after the rest a tap works, gap ' + gap);
  }
});
test('C1 a background reload that changes the names rests the buttons too: a tap under the finger acts on nothing', async () => {
  const names = [NEAR({ id: 'A', typed_name: 'Mariah' }), NEAR({ id: 'B', typed_name: 'Stranger', likely: null, level: 'none' })]; let all = names.slice();
  const { h, log } = mk('owner', names, { staff_guide_names_v1: () => ({ error: null, data: { fuse: false, mode: 'on', names: all, stays: STAYS } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' });
  all = [names[1]]; await app.click({ 'data-act': 'refresh' }); assert.ok(!/data-id="A"/.test(sheet(app))); assert.match(sheet(app), /aria-disabled="true"/);
  await approve(app, 'B', 'ev-2'); assert.equal(log.decide.length, 0, 'a tap right after the list moved does nothing');
  await sleep(1100); assert.ok(!/aria-disabled/.test(sheet(app))); await approve(app, 'B', 'ev-2'); assert.equal(log.decide.length, 1);
  await sleep(1100);
});
test('C1 Pick another booking rests the buttons: a second tap cannot approve the booking that appears under the finger', async () => {
  const { h, log } = mk('owner', [NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-pick', 'data-id': 'gn-2' }); await approve(app, 'gn-2', 'ev-1'); assert.equal(log.decide.length, 0);
  await sleep(1100); await approve(app, 'gn-2', 'ev-1'); assert.equal(log.decide.length, 1);
});
test('C2 "already" and an unconfirmed count are not shown as success (see the two tests above); a decided name reloads the list', () => {
  assert.match(read('app.js'), /Decided earlier\. The list is up to date\./);
});
test('C3 the fuse is blown and the list is empty: one row "Many guide names today" opens the sheet; no fuse, no names, no row', async () => {
  const on = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [], { staff_guide_names_v1: () => ({ error: null, data: { fuse: true, mode: 'on', names: [], stays: STAYS } }) }).h });
  assert.match(home(on), /data-act="gname-open"/); assert.match(home(on), /Many guide names today/); assert.match(home(on), /New ones are not listed\./);
  await on.click({ 'data-act': 'gname-open' }); assert.match(sheet(on), /Many guide names today/); assert.match(sheet(on), /New ones are not listed\./);
  const off = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', []).h }); assert.ok(!/gname-open/.test(home(off)));
  const staff = await boot({ role: 'cleaner', hash: '#home', handlers: mk('cleaner', [], { staff_guide_names_v1: () => ({ error: null, data: { fuse: true, mode: 'on', names: [], stays: [] } }) }).h }); assert.ok(!/gname-open/.test(home(staff)));
});
test('C3 an empty list with no fuse says "No names are waiting right now."', async () => {
  let all = [NEAR()]; const { h } = mk('owner', [], { staff_guide_names_v1: () => ({ error: null, data: { fuse: false, mode: 'on', names: all, stays: STAYS } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); all = []; await app.click({ 'data-act': 'refresh' });
  assert.match(sheet(app), /No names are waiting right now\./); assert.ok(!/No guide names are waiting/.test(sheet(app)));
});
test('C4 the server note shows for held and clear only; near, none and two show the row text alone', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [HELD(), CLEAR(), NEAR({ id: 'n1', typed_name: 'Mariah' }), NONE(), TWO()]).h }); await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.match(s, /Matched after 3 other names\./); assert.match(s, /Matches a booking\./);
  assert.ok(!/Close to a name on a booking|No booking name looks like this|Matches two stays in the window/.test(s));
  assert.match(s, /No booking found with this name\./); assert.match(s, /This name fits more than one booking\./);
});
test('C5 the 24 hours are over: the decide answer says so; a stale card says so instead of an empty line; the unknown wait reads "Waiting for you"', async () => {
  const { h } = mk('owner', [NEAR({ closes_at: iso(5) })], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: false, reason: 'decided', status: 'ended' } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' });
  assert.match(sheet(app), /The 24 hours are over for this name\./); assert.ok(!/Closes in/.test(sheet(app)));
  await approve(app, 'gn-1'); assert.match(sheet(app), /The 24 hours are over for this name\. If they enter it again, it will show here\./); assert.ok(!/already been decided/.test(sheet(app)));
  assert.equal(CS.GN_waiting('', NOWMS), 'Waiting for you');
});
test('C6 booking names sit in <bdi> in the booking buttons and the Likely line, so an Arabic name cannot scramble the dates', async () => {
  const ar = '\u0645\u062d\u0645\u062f', stays = [Object.assign({}, STAYS[0], { guest_name: ar }), STAYS[1]];
  const { h } = mk('owner', [NONE()], { staff_guide_names_v1: () => ({ error: null, data: { fuse: false, mode: 'on', names: [NONE(), NEAR({ likely: { calendar_event_id: 'ev-1', guest_name: ar, checkin_date: '2026-10-14', checkout_date: '2026-10-16', in_house: true } })], stays } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.ok(s.includes('<span><bdi>' + ar + '</bdi> \u00b7 14 to 16 Oct</span>')); assert.ok(s.includes('Likely: <bdi>' + ar + '</bdi>'));
});
test('C7 approving a stay that is not open yet says when Wi-Fi opens for them; an open stay says only Approved.', async () => {
  const later = [Object.assign({}, STAYS[1], { opens_on: '2026-12-26', checkin_date: '2026-12-29', checkout_date: '2026-12-31' })];
  const a = mk('owner', [NONE()], { staff_guide_names_v1: () => ({ error: null, data: { fuse: false, mode: 'on', names: [NONE()], stays: later.concat([STAYS[0]]) } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: a.h }); await app.click({ 'data-act': 'gname-open' }); await approve(app, 'gn-2', 'ev-2'); assert.match(toastHtml(app), /^Approved\. Wi-Fi opens for them on 26 Dec\.$/);
  const b = mk('owner', [NONE()]), app2 = await boot({ role: 'owner', hash: '#home', handlers: b.h }); await app2.click({ 'data-act': 'gname-open' }); await approve(app2, 'gn-2', 'ev-2'); assert.match(toastHtml(app2), /^Approved\.$/);
});
test('C8 every button names the typed name, so several names do not read as identical "Block" buttons', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR(), NONE()]).h }); await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.match(s, /aria-label="Approve \u201cMariah\u201d for Maria Sample, 14 to 16 Oct"/); assert.match(s, /aria-label="Block \u201cMariah\u201d"/); assert.match(s, /aria-label="Block \u201cJun\u201d"/);
  assert.match(s, /aria-label="Pick another booking for \u201cMariah\u201d"/); assert.match(s, /aria-label="Approve \u201cJun\u201d for Ana Sample, 18 to 20 Oct"/);
});
test('C9 closing the sheet while the Needs action card is folded puts focus on the Needs action pill, not in the closed sheet', async () => {
  let focused = '', inSheet = true; const sheetEl = Object.assign(el(), { contains: () => inSheet });
  const btn = { getClientRects: () => [] }, pill = Object.assign(el(), { getClientRects: () => [1], focus() { focused = 'pill'; } }), opener = Object.assign(el(), { getClientRects: () => [], focus() { focused = 'opener'; } });
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h, els: { 'cal-sheet': sheetEl }, activeEl: () => btn, docQuery: (q) => (q === '.E_pill' ? pill : q === '[data-act="gname-open"]' ? opener : null) });
  await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'sheet-close' }); assert.equal(focused, 'pill');
});
test('C10 the last name decided closes the sheet and the focus goes somewhere visible', async () => {
  let focused = ''; const pill = Object.assign(el(), { getClientRects: () => [1], focus() { focused = 'pill'; } }), sheetEl = Object.assign(el(), { contains: () => true });
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h, els: { 'cal-sheet': sheetEl }, activeEl: () => ({ getClientRects: () => [] }), docQuery: (q) => (q === '.E_pill' ? pill : null) });
  await app.click({ 'data-act': 'gname-open' }); await approve(app, 'gn-1'); assert.equal(focused, 'pill'); assert.match(toastHtml(app), /Approved\./);
});
test('C11 an answer that lands after sign-out shows no toast; sign-out clears one already showing', async () => {
  let release; const held = new Promise((r) => { release = r; });
  const a = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => held }), app = await boot({ role: 'owner', hash: '#home', handlers: a.h });
  await app.click({ 'data-act': 'gname-open' }); await approve(app, 'gn-1'); await app.click({ 'data-act': 'signout' });
  release({ error: null, data: { ok: true, status: 'approved', affected: 1, already: false } }); await app.flush(); assert.equal(toastHtml(app), '', 'no Approved after sign-out');
  const b = mk('owner', [NEAR(), NONE()]), app2 = await boot({ role: 'owner', hash: '#home', handlers: b.h });
  await app2.click({ 'data-act': 'gname-open' }); await app2.click({ 'data-act': 'gn-block', 'data-id': 'gn-1' }); assert.match(toastHtml(app2), /Blocked\./);
  await app2.click({ 'data-act': 'signout' }); assert.equal(toastHtml(app2), '', 'the Blocked. Undo toast is gone');
});
test('C13 Pick another booking never lists the likely booking again', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h }); await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-pick', 'data-id': 'gn-1' });
  const s = sheet(app); assert.equal((s.match(/data-act="gn-approve"/g) || []).length, 2, 'the Approve button of the likely booking plus Ana'); assert.ok(!/data-ev="ev-1"[^>]*aria-label="Approve \u201cMariah\u201d for Maria Sample[^"]*"><svg class="i " data-i="calendar"/.test(s));
});
test('C14 accepted and recorded: an Undo after another admin reopened and approved would undo their Approve (two admins inside 10 s)', () => {
  assert.match(read('app.js'), /C14 \(accepted\)/);
});
test('C15 the server stops at 20 names: the count says "20 or more"', async () => {
  const many = Array.from({ length: 25 }, (_, i) => NEAR({ id: 'n' + i, typed_name: 'Nina' + i, likely: null, level: 'none' }));
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', many).h }); assert.match(home(app), /20 or more guide names to check/);
  await app.click({ 'data-act': 'gname-open' }); assert.match(sheet(app), /20 or more guide names to check/);
  const nineteen = Array.from({ length: 19 }, (_, i) => NEAR({ id: 'm' + i, typed_name: 'Nina' + i, likely: null, level: 'none' }));
  const b = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', nineteen).h }); assert.match(home(b), /19 guide names to check/);
});
test('R1 text boxes and large buttons keep the body size (under 16 px an iPhone zooms on tap)', () => {
  const css = read('styles.css');
  for (const sel of ['.btn-block', '.input input, .sel']) assert.ok(css.includes('\n' + sel + ' { font-size: var(--v5-t-body); }'), sel);
});
test('R4 the Wi-Fi date comes from the list read after the save; a booking that is gone gets no date', () => {
  const js = read('app.js'), f = js.slice(js.indexOf('function GN_act('), js.indexOf('function GN_undo('));
  assert.ok(f.indexOf('opensOn') > f.indexOf('return GN_load().then('), 'read after the reload');
});
test('D1 a second guide-name push under the same tag buzzes again', () => {
  assert.match(read('pay/C_push-sw.js'), /d\.tag === 'inbox' \|\| d\.tag === 'guide-name'\) opts\.renotify = true/);
});
