// Guide access (lane C): the Staff app on the live (non-demo) path with a recording fake client. Allow 24 hours, Earlier names, Show more, the Staff phones sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, baseHandlers } from './_a_harness.mjs';

const MIN = 60000, NOWMS = new Date('2026-10-15T04:30:00Z').getTime(), iso = (m) => new Date(NOWMS - m * MIN).toISOString(), fwd = (m) => new Date(NOWMS + m * MIN).toISOString();
const STAYS = Array.from({ length: 8 }, (_, i) => ({ calendar_event_id: 'ev-' + i, guest_name: 'Guest ' + 'ABCDEFGH'[i], checkin_date: '2026-10-' + (16 + i), checkout_date: '2026-10-' + (17 + i), in_house: false, opens_on: '2026-10-13' }));
const NONE = (o) => Object.assign({ id: 'gn-2', typed_name: 'Jun', level: 'none', note: '', first_seen_at: iso(12), closes_at: fwd(23 * 60), phones: 2, likely: null }, o || {});
const NEAR = (o) => Object.assign(NONE({ id: 'gn-1', typed_name: 'Mariah', level: 'near', phones: 1, likely: { calendar_event_id: 'ev-0', guest_name: 'Guest A', checkin_date: '2026-10-16', checkout_date: '2026-10-17', in_house: false } }), o || {});
const FLAGS = (o) => Object.assign({ pass24: true, staff_dev: true, guest_dev: true }, o || {});
const mk = (names, o) => {
  o = o || {}; const log = { decide: [], dev: [], devList: 0 }, st = { names: names.slice(), requests: o.requests || [], staff: o.staff || [], guests: o.guests || [], flags: o.flags || FLAGS() };
  const h = baseHandlers(o.role || 'owner', {
    staff_guide_names_v1: () => ({ error: null, data: { fuse: false, mode: 'on', names: st.names, stays: STAYS, requests: st.requests } }),
    staff_guide_devices_v1: () => { log.devList++; return o.devError ? { error: o.devError, data: null } : { error: null, data: { staff: st.staff, guests: st.guests, flags: st.flags } }; },
    staff_guide_name_decide_v1: (a) => { log.decide.push(JSON.parse(JSON.stringify(a))); if (o.decideAnswer) return { error: null, data: o.decideAnswer }; if (a.p_action === 'pass') { st.names = st.names.map((n) => (n.id === a.p_id ? Object.assign({}, n, { pass_until: fwd(24 * 60), pass_n: (n.pass_n || 0) + 1, closed: false }) : n)); return { error: null, data: { ok: true, status: 'pending', affected: 2, already: false, pass_until: fwd(24 * 60), pass_n: 1 } }; } st.names = st.names.filter((n) => n.id !== a.p_id); return { error: null, data: { ok: true, status: 'approved', affected: 1, already: false } }; },
    staff_guide_device_decide_v1: (a) => { log.dev.push(JSON.parse(JSON.stringify(a))); if (o.deviceAnswer) return { error: null, data: o.deviceAnswer }; st.staff = st.staff.filter((x) => x.id !== a.p_id || a.p_action === 'approve').map((x) => (x.id === a.p_id ? Object.assign({}, x, { status: 'active' }) : x)); st.requests = st.requests.filter((x) => x.id !== a.p_id); st.guests = st.guests.filter((x) => x.id !== a.p_id); return { error: null, data: { ok: true, status: a.p_action === 'approve' ? 'active' : 'removed', already: false } }; },
  });
  return { h, log, st };
};
const rest = () => new Promise((r) => setTimeout(r, 1100));
const sheet = (app) => app.els['cs-body'].innerHTML, home = (app) => app.els['v-home'].innerHTML;
const open = async (app) => { await app.click({ 'data-act': 'gname-open' }); return sheet(app); };

test('switch on: a name with no booking leads with Allow 24 hours, then "Or approve for:", then Block last', async () => {
  const { h } = mk([NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h }), s = await open(app);
  assert.match(s, /btn-primary GN_btn" type="button" data-act="gn-pass" data-id="gn-2"[^>]*>[\s\S]*?Allow 24 hours<\/button>/); assert.match(s, /Or approve for:/);
  assert.ok(s.indexOf('gn-pass') < s.indexOf('Or approve for:') && s.indexOf('Or approve for:') < s.indexOf('data-act="gn-block"'));
  assert.ok(!/Approve<\/button>/.test(s), 'no Approve without a likely booking');
});
test('switch on, close match: Approve is primary and full width, Allow 24 hours is secondary, Block is last and never beside Approve', async () => {
  const { h } = mk([NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h }), s = await open(app);
  assert.match(s, /btn-primary GN_btn" type="button" data-act="gn-approve"/); assert.match(s, /btn-secondary GN_btn" type="button" data-act="gn-pass"/);
  const i = (k) => s.indexOf(k); assert.ok(i('gn-approve') < i('gn-pass') && i('gn-pass') < i('gn-pick') && i('gn-pick') < i('gn-block'));
  assert.match(s, /GN_btn GN_block/);
});
test('switch OFF (or unknown): the sheet is exactly today\'s, no Allow button, no Staff phones button, no fold', async () => {
  for (const [label, over] of [['off', { flags: FLAGS({ pass24: false, staff_dev: false, guest_dev: false }) }], ['missing function', { devError: { code: 'PGRST202', message: 'could not find the function' } }]]) {
    const { h } = mk([NONE(), NEAR()], over), app = await boot({ role: 'owner', hash: '#home', handlers: h }), s = await open(app);
    assert.ok(!/gn-pass|Allow 24|Staff phones|Earlier names|24-hour pass/.test(s), label); assert.match(s, /No booking found with this name\./); assert.match(s, /Approve for:/);
  }
});
test('Allow 24 hours sends action pass with no booking, says so, keeps the name and shows the pass line and "more" label', async () => {
  const { h, log } = mk([NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h }); await open(app);
  await app.click({ 'data-act': 'gn-pass', 'data-id': 'gn-2' });
  assert.deepEqual(log.decide, [{ p_id: 'gn-2', p_action: 'pass', p_calendar_event_id: null }]);
  const s = sheet(app); assert.match(s, /Guide open until Fri 16 Oct, 12:30 pm\./); assert.ok(!/24-hour pass, ends/.test(s)); assert.ok(!/p-warn/.test(s), 'GC-5: a normal state is not an alarm colour'); assert.match(s, /Waiting for the guest/); assert.match(s, /pill p-neutral">24-hour pass<\/span>/); assert.match(s, /Allow 24 more hours/); assert.match(s, /You can allow 24 hours once more\./);
  assert.match((app.els['cs-toast'] && (app.els['cs-toast'].innerHTML || app.els['cs-toast'].textContent)) || '', /Allowed 24 hours for 2 phones\./);
});
test('ML-71: the new buttons rest for 1 second after a tap; a second tap inside it sends nothing', async () => {
  const { h, log } = mk([NONE()]), app = await boot({ role: 'owner', hash: '#home', handlers: h }); await open(app);
  await app.click({ 'data-act': 'gn-pass', 'data-id': 'gn-2' }); assert.match(sheet(app), /data-act="gn-pass"[^>]*aria-disabled="true"/);
  await app.click({ 'data-act': 'gn-pass', 'data-id': 'gn-2' }); assert.equal(log.decide.length, 1);
  await rest(); await app.click({ 'data-act': 'gn-pass', 'data-id': 'gn-2' }); assert.equal(log.decide.length, 2);
});
test('after two passes there is no Allow button; refusals say why (limit, cap, off)', async () => {
  const { h } = mk([NONE({ pass_n: 2 })]), app = await boot({ role: 'owner', hash: '#home', handlers: h }); assert.ok(!/gn-pass/.test(await open(app)));
  for (const [reason, re] of [['limit', /two passes/], ['cap', /Ten passes are live/], ['off', /switched off/]]) {
    const m = mk([NONE()], { decideAnswer: { ok: false, reason, status: 'pending' } }), a = await boot({ role: 'owner', hash: '#home', handlers: m.h }); await open(a);
    await a.click({ 'data-act': 'gn-pass', 'data-id': 'gn-2' }); assert.match(sheet(a), re, reason);
  }
});
test('Earlier names: folded, counted apart from the names to check, opens, and Allow 24 hours works there', async () => {
  const { h, log } = mk([NONE(), NONE({ id: 'gn-9', typed_name: 'Rene', phones: 1, closed: true, first_seen_at: iso(40 * 60), closes_at: iso(16 * 60) })]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  assert.match(home(app), /1 guide name to check/); let s = await open(app);
  assert.match(s, /Earlier names \(1\)/); assert.match(s, /aria-expanded="false"/); assert.ok(!/Rene/.test(s));
  await rest(); await app.click({ 'data-act': 'gn-earlier' }); s = sheet(app); assert.match(s, /aria-expanded="true"/); assert.match(s, /<bdi>Rene<\/bdi>/); assert.match(s, /The 24 hours are over for this name\./);
  await rest(); await app.click({ 'data-act': 'gn-pass', 'data-id': 'gn-9' }); assert.equal(log.decide[0].p_id, 'gn-9');
});
test('only Earlier names left: the sheet says no names wait, the row is gone, the fold is there', async () => {
  const { h } = mk([NONE({ closed: true })]), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  assert.ok(!/guide name to check/.test(home(app))); const s = await open(app); assert.match(s, /No names are waiting right now\./); assert.match(s, /Earlier names \(1\)/);
});
test('picking a booking shows five, then "Show more (3)"; one tap shows all eight', async () => {
  const { h } = mk([NEAR()]), app = await boot({ role: 'owner', hash: '#home', handlers: h }); await open(app);
  await app.click({ 'data-act': 'gn-pick', 'data-id': 'gn-1' }); let s = sheet(app), n = (s.match(/data-act="gn-approve"/g) || []).length;
  assert.equal(n, 1 + 5); assert.match(s, /Show more \(2\)/); // likely booking ev-0 is not repeated: 7 others, 5 shown, 2 more
  await rest(); await app.click({ 'data-act': 'gn-more', 'data-id': 'gn-1' }); s = sheet(app); assert.equal((s.match(/data-act="gn-approve"/g) || []).length, 1 + 7); assert.ok(!/Show more/.test(s));
});
test('Staff phones: button on the name sheet with the waiting count; the sheet lists request, remembered, guest phones with Remove', async () => {
  const m = mk([NONE()], { requests: [{ id: 'sp-1', name: 'Jun', created_at: iso(3) }], staff: [{ id: 'sp-1', name: 'Jun', status: 'requested', created_at: iso(3), last_used_at: null }, { id: 'sp-2', name: 'Ana', status: 'active', created_at: iso(24 * 60 * 2), last_used_at: iso(60) }],
    guests: [{ id: 'pg-1', guest_name: 'Maria Sample', proof: 'strong', last_used_at: iso(60), last_checkout: '2026-10-01' }] });
  const app = await boot({ role: 'owner', hash: '#home', handlers: m.h }); let s = await open(app); assert.match(s, /Staff phones \(1 waiting\)/);
  await app.click({ 'data-act': 'sphones-open' }); s = sheet(app);
  assert.match(s, /<h2 class="ttl" id="cs-h" tabindex="-1">Staff phones<\/h2>/); assert.match(s, /Waiting for you \(1\)/); assert.match(s, /<bdi>Jun<\/bdi> wants this phone remembered/);
  assert.match(s, /Asked 3 minutes ago \(Thu 15 Oct, 12:27 pm\)\./); assert.match(s, /Remembered \(1 of 12\)/); assert.match(s, /Added 13 Oct · last used today/); assert.match(s, /Guest phones \(1\)/);
  assert.match(s, /Remembered by booking · last used today · stay ended 1 Oct/); assert.equal((s.match(/data-act="sp-remove"/g) || []).length, 3); assert.match(s, /data-act="sp-approve" data-id="sp-1"/);
  assert.match(s, /To add a phone: on that phone, open the guest guide, tap Staff · Admin, enter the staff code and tap your name. It then shows here to approve\./);
});
test('Staff phones: Approve and Remove call the device decision; the lists reload', async () => {
  const m = mk([], { requests: [{ id: 'sp-1', name: 'Jun', created_at: iso(3) }], staff: [{ id: 'sp-1', name: 'Jun', status: 'requested', created_at: iso(3), last_used_at: null }], guests: [{ id: 'pg-1', guest_name: 'Maria Sample', proof: 'soft', last_used_at: null, last_checkout: '' }] });
  const app = await boot({ role: 'owner', hash: '#home', handlers: m.h }); assert.match(home(app), /1 phone to remember/); await app.click({ 'data-act': 'sphones-open' });
  await app.click({ 'data-act': 'sp-approve', 'data-id': 'sp-1' }); assert.deepEqual(m.log.dev, [{ p_id: 'sp-1', p_action: 'approve' }]); assert.match(sheet(app), /Remembered \(1 of 12\)/); assert.ok(!/Waiting for you/.test(sheet(app)));
  await rest(); await app.click({ 'data-act': 'sp-remove', 'data-id': 'pg-1' }); assert.deepEqual(m.log.dev[1], { p_id: 'pg-1', p_action: 'remove' }); assert.ok(!/Maria Sample/.test(sheet(app)));
});
test('Staff phones: refusals (cap, gone, off) are worded; a non-owner or admin sees nothing', async () => {
  for (const [reason, re] of [['cap', /Twelve staff phones/], ['gone', /already forgotten/], ['off', /switched off/]]) {
    const m = mk([], { requests: [{ id: 'sp-1', name: 'Jun', created_at: iso(3) }], staff: [{ id: 'sp-1', name: 'Jun', status: 'requested', created_at: iso(3) }], deviceAnswer: { ok: false, reason, status: 'requested' } }), a = await boot({ role: 'owner', hash: '#home', handlers: m.h });
    await a.click({ 'data-act': 'sphones-open' }); await a.click({ 'data-act': 'sp-approve', 'data-id': 'sp-1' }); assert.match(sheet(a), re, reason);
  }
  const m = mk([], { role: 'cleaner', requests: [{ id: 'sp-1', name: 'Jun', created_at: iso(3) }] }); const c = await boot({ role: 'cleaner', hash: '#home', handlers: m.h }); assert.ok(!/phone to remember/.test(home(c))); assert.equal(m.log.devList, 0);
});
test('Staff phones: a name typed by a phone is escaped', async () => {
  const m = mk([], { requests: [{ id: 'sp-1', name: '<img src=x onerror=1>', created_at: iso(3) }], staff: [{ id: 'sp-1', name: '<img src=x onerror=1>', status: 'requested', created_at: iso(3) }] });
  const app = await boot({ role: 'owner', hash: '#home', handlers: m.h }); await app.click({ 'data-act': 'sphones-open' }); assert.ok(!/<img/.test(sheet(app))); assert.match(sheet(app), /&lt;img/);
});
import { D, NOW } from './_a_harness.mjs';
test('demo: a pass counts 1, 2, then the limit; the name list carries the pass, a closed name and a request; phones decide in memory', async () => {
  const c = D.client('owner', NOW), pass = () => c.rpc('staff_guide_name_decide_v1', { p_id: 'demo-gn-2', p_action: 'pass', p_calendar_event_id: null });
  assert.equal((await pass()).data.pass_n, 1); assert.equal((await pass()).data.pass_n, 2); assert.deepEqual([(await pass()).data.ok, (await pass()).data.reason], [false, 'limit']);
  const n = (await c.rpc('staff_guide_names_v1', {})).data, jun = n.names.find((x) => x.id === 'demo-gn-2');
  assert.equal(jun.pass_n, 2); assert.ok(Date.parse(jun.pass_until) > Date.now()); assert.equal(n.names.find((x) => x.id === 'demo-gn-3').closed, true); assert.equal(n.requests.length, 1);
  const d1 = (await c.rpc('staff_guide_devices_v1', {})).data; assert.deepEqual(d1.flags, { pass24: true, staff_dev: true, guest_dev: true }); assert.equal(d1.staff.length, 3); assert.equal(d1.guests.length, 2);
  await c.rpc('staff_guide_device_decide_v1', { p_id: 'demo-sp-1', p_action: 'approve' }); await c.rpc('staff_guide_device_decide_v1', { p_id: 'demo-pg-2', p_action: 'remove' });
  const d2 = (await c.rpc('staff_guide_devices_v1', {})).data; assert.equal(d2.staff.find((x) => x.id === 'demo-sp-1').status, 'active'); assert.equal(d2.guests.length, 1); assert.equal((await c.rpc('staff_guide_names_v1', {})).data.requests.length, 0);
  assert.equal((await D.client('finance', NOW).rpc('staff_guide_devices_v1', {})).error.code, '42501');
});

// ---- fix round 1 (audit C1)
const more = (app) => app.els['v-more'].innerHTML, moreApp = (h) => boot({ role: 'owner', hash: '#more', handlers: h });
test('GC-1/GC-2: quiet state (no live name, no request) and a switch on: Guide access on More opens the sheet; Earlier names and Staff phones with Remove are reachable; Needs and pill count nothing', async () => {
  const m = mk([NONE({ id: 'gn-9', typed_name: 'Rene', closed: true })], { staff: [{ id: 'sp-2', name: 'Ana', status: 'active', created_at: iso(24 * 60 * 2), last_used_at: iso(60) }], guests: [{ id: 'pg-1', guest_name: 'Maria Sample', proof: 'soft', last_used_at: null, last_checkout: '' }] });
  const app = await moreApp(m.h); await app.flush();
  assert.match(more(app), /data-act="gname-open"[^>]*>[\s\S]*?Guide access/); assert.ok(!/class="count/.test(more(app).split('Guide access')[1].split('</button>')[0]), 'no count on the entry');
  await app.click({ 'data-act': 'gname-open' }); let s = sheet(app);
  assert.match(s, /No names are waiting right now\./); assert.match(s, /Earlier names \(1\)/); assert.match(s, /data-act="sphones-open"/); assert.ok(!/Staff phones \(/.test(s));
  await rest(); await app.click({ 'data-act': 'gn-earlier' }); assert.match(sheet(app), /<bdi>Rene<\/bdi>/); assert.match(sheet(app), /data-act="gn-approve"|data-act="gn-pass"/);
  await app.click({ 'data-act': 'sphones-open' }); s = sheet(app); assert.equal((s.match(/data-act="sp-remove"/g) || []).length, 2, 'Remove reachable for a staff phone and a guest phone');
  const h = await boot({ role: 'owner', hash: '#home', handlers: mk([NONE({ id: 'gn-9', closed: true })]).h });
  assert.ok(!/guide name(s)? to check|phones? to remember/.test(home(h)), 'earlier names and quiet entry add nothing to Needs');
});
test('GC-1/GC-2: the entry is hidden when all switches are off, when the flags are unknown, and for other roles; admin sees it too', async () => {
  for (const [label, over] of [['off', { flags: FLAGS({ pass24: false, staff_dev: false, guest_dev: false }) }], ['unknown', { devError: { code: 'PGRST202', message: 'could not find the function' } }], ['cleaner', { role: 'cleaner' }]]) {
    const m = mk([NONE()], over), app = await boot({ role: over.role || 'owner', hash: '#more', handlers: m.h }); await app.flush();
    assert.ok(!/Guide access|gname-open/.test(more(app)), label);
  }
  for (const f of [{ pass24: true, staff_dev: false, guest_dev: false }, { pass24: false, staff_dev: true, guest_dev: false }, { pass24: false, staff_dev: false, guest_dev: true }]) {
    const app = await boot({ role: 'admin', hash: '#more', handlers: mk([], { role: 'admin', flags: f }).h }); await app.flush(); assert.match(more(app), /Guide access/, JSON.stringify(f));
  }
});
test('GC-3: a closed (Earlier) name has no Block button; a live one still has', async () => {
  const { h } = mk([NONE(), NONE({ id: 'gn-9', typed_name: 'Rene', closed: true })]), app = await boot({ role: 'owner', hash: '#home', handlers: h }); await open(app);
  await rest(); await app.click({ 'data-act': 'gn-earlier' }); const s = sheet(app);
  assert.match(s, /data-act="gn-block" data-id="gn-2"/); assert.ok(!/data-act="gn-block" data-id="gn-9"/.test(s));
});
test('GC-4: staff phones switch off: waiting requests are not listed (the server would refuse Approve)', async () => {
  const m = mk([NONE()], { flags: FLAGS({ staff_dev: false }), staff: [{ id: 'sp-1', name: 'Jun', status: 'requested', created_at: iso(3) }, { id: 'sp-2', name: 'Ana', status: 'active', created_at: iso(60) }] });
  const app = await boot({ role: 'owner', hash: '#home', handlers: m.h }); await open(app); await app.click({ 'data-act': 'sphones-open' });
  assert.ok(!/Waiting for you|sp-approve/.test(sheet(app)));
});
test('GC-7: a waiting staff request keeps the Staff phones button even when the devices read failed', async () => {
  const m = mk([NONE()], { requests: [{ id: 'sp-1', name: 'Jun', created_at: iso(3) }], devError: { code: 'PGRST202', message: 'x' } }), app = await boot({ role: 'owner', hash: '#home', handlers: m.h });
  assert.match(await open(app), /Staff phones \(1 waiting\)/);
});
test('GC-6: a reload that changes the Staff phones list rests the sheet buttons for a second (ML-71)', async () => {
  const m = mk([NONE()], { staff: [{ id: 'sp-2', name: 'Ana', status: 'active', created_at: iso(60) }] }), app = await boot({ role: 'owner', hash: '#home', handlers: m.h }); await open(app);
  await app.click({ 'data-act': 'sphones-open' }); await rest(); m.st.staff = m.st.staff.concat([{ id: 'sp-3', name: 'Bo', status: 'requested', created_at: iso(1) }]);
  await app.click({ 'data-act': 'gname-open' }); assert.match(sheet(app), /data-act="gn-pass"[^>]*aria-disabled="true"/);
});
test('GC-8: the Earlier names label says "or more" when the server cap of 30 names is reached', async () => {
  const names = Array.from({ length: 30 }, (_, i) => NONE({ id: 'c' + i, typed_name: 'N' + i, closed: true })), { h } = mk(names), app = await boot({ role: 'owner', hash: '#home', handlers: h });
  assert.match(await open(app), /Earlier names \(30 or more\)/);
});
