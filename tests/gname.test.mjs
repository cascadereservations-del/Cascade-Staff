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
const NEAR = (o) => Object.assign({ id: 'gn-1', typed_name: 'Mariah', level: 'near', note: '', first_seen_at: iso(4), closes_at: new Date(NOWMS + 24 * 60 * MIN - 4 * MIN).toISOString(), phones: 1,
  likely: { calendar_event_id: 'ev-1', guest_name: 'Maria Sample', checkin_date: '2026-10-14', checkout_date: '2026-10-16', in_house: true } }, o || {});
const NONE = (o) => Object.assign({ id: 'gn-2', typed_name: 'Jun', level: 'none', note: '', first_seen_at: iso(12), closes_at: new Date(NOWMS + 23 * 60 * MIN).toISOString(), phones: 1, likely: null }, o || {});
// a server stand-in: decide removes the name (approve, block) or brings it back (reopen)
const mk = (role, names, over) => {
  const all = names.slice(), gone = {}, log = { decide: [], list: 0 };
  const h = baseHandlers(role, Object.assign({
    staff_guide_names_v1: () => { log.list++; return { error: null, data: { fuse: false, mode: 'on', names: all.filter((n) => !gone[n.id]), stays: STAYS } }; },
    staff_guide_name_decide_v1: (a) => { log.decide.push(JSON.parse(JSON.stringify(a))); gone[a.p_id] = a.p_action !== 'reopen'; return { error: null, data: { ok: true, status: a.p_action === 'approve' ? 'approved' : a.p_action === 'block' ? 'blocked' : 'pending', affected: 1, already: false } }; } }, over || {}));
  return { h, log };
};
const home = (app) => app.els['v-home'].innerHTML;
const sheet = (app) => app.els['cs-body'].innerHTML;
const toastHtml = (app) => (app.els['cs-toast'] && (app.els['cs-toast'].innerHTML || app.els['cs-toast'].textContent)) || '';
const pill = (app) => { const m = /class="E_cnt">(\d+) to look at</.exec(home(app)); return m ? +m[1] : 0; };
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
  assert.match(s, /Entered 4 minutes ago\. Closes in 24 hours if you do nothing\./); assert.match(s, /Likely: Maria Sample<\/b><br>14 to 16 Oct, in the house now/);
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
  assert.match(s, /Approve for:/); assert.match(s, /Maria Sample · 14 to 16 Oct/); assert.match(s, /Ana Sample · 18 to 20 Oct/); assert.ok(!/Pick another booking/.test(s));
  await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-2' }); assert.deepEqual(log.decide, [{ p_id: 'gn-1', p_action: 'approve', p_calendar_event_id: 'ev-2' }]);
});
test('no match (frame 9): caption and one button per open booking, then Block set apart; no Approve button', async () => {
  const { h } = mk('owner', [NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); const s = sheet(app);
  assert.match(s, /“<bdi>Jun<\/bdi>”/); assert.match(s, /No booking found with this name\./); assert.match(s, /Approve for:/);
  assert.equal((s.match(/data-act="gn-approve"/g) || []).length, 2); assert.match(s, /GN_btn GN_block/); assert.ok(!/>Approve<\/button>/.test(s));
  assert.ok(s.indexOf('Approve for:') < s.indexOf('data-act="gn-approve"') && s.indexOf('data-act="gn-approve"') < s.indexOf('gn-block'));
});
test('phones above 1 read "2 phones"; one phone says nothing', async () => {
  const a = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR({ phones: 2 })]).h }); await a.click({ 'data-act': 'gname-open' }); assert.match(sheet(a), /2 phones/);
  const b = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h }); await b.click({ 'data-act': 'gname-open' }); assert.ok(!/phone/.test(sheet(b)));
});
test('Block calls block, closes the sheet, offers "Blocked. Undo" for 10 seconds; Undo calls reopen and the name is back', async () => {
  const { h, log } = mk('owner', [NEAR(), NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-block', 'data-id': 'gn-1' });
  assert.deepEqual(log.decide, [{ p_id: 'gn-1', p_action: 'block', p_calendar_event_id: null }]);
  const t = toastHtml(app); assert.match(t, /Blocked\./); assert.match(t, /data-act="gn-undo" data-task="gn-1"[^>]*>Undo</); assert.match(home(app), /1 guide name to check/);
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
test('"already" from the server is a quiet success, not an error', async () => {
  const { h, log } = mk('owner', [NEAR()], { staff_guide_name_decide_v1: (a) => ({ error: null, data: { ok: true, status: 'approved', affected: 0, already: true } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.ok(!/errbox/.test(sheet(app)));
});
test('decided by another admin: says so and reads the list again', async () => {
  const { h, log } = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: false, reason: 'decided', status: 'blocked' } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); const before = log.list;
  await app.click({ 'data-act': 'gname-open' }); const open = log.list; await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.match(sheet(app), /Already decided by another admin\./); assert.ok(log.list > open, 'reloaded'); assert.ok(open > before);
});
test('a booking that can no longer be approved says so', async () => {
  const { h } = mk('owner', [NEAR()], { staff_guide_name_decide_v1: () => ({ error: null, data: { ok: false, reason: 'stay', status: 'pending' } }) });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'gname-open' }); await app.click({ 'data-act': 'gn-approve', 'data-id': 'gn-1', 'data-ev': 'ev-1' });
  assert.match(sheet(app), /That booking can no longer be approved\. Choose another\./); assert.match(sheet(app), /data-act="gn-approve"/, 'the name is still there to decide');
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
  await on.click({ 'data-act': 'gname-open' }); assert.match(sheet(on), /Many names today\. New ones are not listed\./);
  const off = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [NEAR()]).h }); await off.click({ 'data-act': 'gname-open' }); assert.ok(!/Many names today/.test(sheet(off)));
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
  const a = read('analytics/AN_analytics.js'); assert.match(a, /'Entered a name'/); assert.match(a, /'Matched a booking'/); assert.match(a, /'Entered without a match'/);
  assert.ok(!/Started verifying|Verified a stay|Browsed without verifying/.test(a));
});
test('demo carries invented names for owner and admin only; decide hides one in memory and reopen brings it back', async () => {
  const c = D.client('owner', NOW), r = await c.rpc('staff_guide_names_v1', { p_property_id: 'x' });
  assert.deepEqual(r.data.names.map((n) => n.typed_name), ['Mariah', 'Jun']); assert.equal(r.data.names[1].phones, 2); assert.equal(r.data.stays.length, 2);
  await c.rpc('staff_guide_name_decide_v1', { p_id: 'demo-gn-1', p_action: 'block', p_calendar_event_id: null });
  assert.deepEqual((await c.rpc('staff_guide_names_v1', {})).data.names.map((n) => n.id), ['demo-gn-2']);
  await c.rpc('staff_guide_name_decide_v1', { p_id: 'demo-gn-1', p_action: 'reopen', p_calendar_event_id: null });
  assert.equal((await c.rpc('staff_guide_names_v1', {})).data.names.length, 2);
  const f = await D.client('finance', NOW).rpc('staff_guide_names_v1', {}); assert.equal(f.error.code, '42501');
});
test('release: 3.4.81 and cs-shell-v107 agree', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.4.81'); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v107'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v107'/); assert.match(read('app.js'), /version: '3\.4\.81'/);
});
