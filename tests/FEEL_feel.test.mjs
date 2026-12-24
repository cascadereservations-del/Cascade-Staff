// Feel fixes: haptic tap on ticks and steppers, tap the open tab to refresh and go to the top, scroll memory per tab,
// and the last Today (names and notes left out) painted at once from a 24 hour, version-keyed cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, el, baseHandlers, HOMEWITH, TODAY, NOW } from './_a_harness.mjs';

const VERSION = /version: '([\d.-]+)'/.exec(read('app.js'))[1];
const vib = () => { const calls = []; return { calls, vibrate: (p) => { calls.push(p); return true; } }; };
const store = (init) => { const m = Object.assign({}, init || {}); return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// a window whose scrollTo moves scrollY, and records every call
const scroller = () => { const log = [], sc = { log, win: null, init: (w) => { sc.win = w; w.innerHeight = 800; w.scrollTo = (x, y) => { if (x && typeof x === 'object') { log.push(x); w.scrollY = x.top; } else { log.push([x, y]); w.scrollY = y; } }; } }; return sc; };
const tabEl = (href) => { const a = {}; const t = el(); t.addEventListener = (type, fn) => { (a[type] ||= []).push(fn); }; t._fire = (type, ev) => (a[type] || []).forEach((f) => f(ev)); return t; };
const tabClick = (href, current) => { let prevented = false; const link = { getAttribute: (k) => (k === 'href' ? href : k === 'aria-current' ? (current ? 'page' : null) : null) }; return { ev: { button: 0, target: { closest: (s) => (s === 'a.tab' ? link : null) }, preventDefault() { prevented = true; } }, prevented: () => prevented }; };

const GUEST = { uid: 'stay-1', guest_name: 'Maria Santos', checkin_date: '2026-10-14', checkout_date: '2026-10-17', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', repeat: true, stay_count: 2, tier: 'gold',
  earlier_stays: [{ month: '2026-05', nights: 2, note: 'Maria liked it' }], notes: 'Allergic to feathers\nCall 0917 555 0101', id_photo_path: 'ids/maria-santos.jpg', id_photo_name: 'maria.jpg', id_face_box: { x: 0.1 },
  companions: [{ name: 'Juan Santos', has_photo: true }], phone: '+63 917 555 0101', email: 'maria@example.com', messenger: 'm.me/maria', guest_id: 'g-77',
  staying: { names: 'Maria Santos, Juan Santos', source: 'staff', suggestion: 'Juan', version: 1, guest_count: 2, booked_guests: 2 }, arrival_ready: { id: true, paid: true, door_code: '4821' } };
const HOME = () => ({ today: TODAY, generated_at: '2026-10-15T04:00:00Z', weather: null, current_guest: GUEST, next_guest: Object.assign({}, GUEST, { uid: 'stay-2', guest_name: 'Pedro Cruz', checkin_date: '2026-10-17', checkout_date: '2026-10-19', email: 'pedro@example.com' }),
  calendar: [{ guest_name: 'Maria Santos', checkin_date: '2026-10-14', checkout_date: '2026-10-17', status: 'confirmed', source: 'airbnb', uid: 'stay-1', phone: '0917' }, { guest_name: null, checkin_date: '2026-10-20', checkout_date: '2026-10-21', status: 'blocked', source: 'manual', block_reason: 'owner', block_label: 'Hold for Maria Santos' }],
  day_flags: [{ date: '2026-10-16', kind: 'brownout', label: 'Brownout, Maria asked', source: 'auto', id: null, note: 'from Maria' }, { date: '2026-10-18', kind: 'other', label: 'Pedro Cruz early', source: 'manual', id: 'f-2' }],
  warnings: [{ kind: 'verifier', title: 'Maria Santos stay runs past the block', severity: 'warn', key: 'v1' }] });
// what the server really sends: no odd extras, and no contact details for staff (the money and contact guard would block the page otherwise)
const FRESH = (role) => { const h = HOME(); delete h.calendar[0].phone; [h.current_guest, h.next_guest].forEach((g) => { g.arrival_ready = role === 'admin' ? { id: true, paid: true, door_code: true } : { id: true, door_code: true }; if (role !== 'admin') { delete g.phone; delete g.email; delete g.messenger; } }); return h; };
const META = (role) => ({ v: VERSION, user: 'ana@staff.cascade.invalid', pid: 'prop-1', role });
const SECRET = /Maria|Santos|Juan|Pedro|Cruz|0917|555|example\.com|m\.me|maria\.jpg|ids\/|Allergic|feathers|4821|g-77|liked it|face_box/;

// ------------------------------------------------------------------ 1. haptics
test('feel haptics: a Today prepare tick buzzes the short tap once', async () => {
  const v = vib();
  const app = await boot({ role: 'cleaner', hash: '#home', nav: v, ls: store(), handlers: baseHandlers('cleaner', { staff_prep_tick_v1: () => ({ error: null, data: { ok: true } }) }) });
  await app.click({ 'data-act': 'v7-tick', 'data-stay': 'stay-1', 'data-id': 'linen' });
  assert.deepEqual(v.calls, [[10]]);
});

test('feel haptics: the words the modules already use (success, ok) buzz as the tap; other words still buzz nothing; the switch still wins', () => {
  CS.E_hapticsSet(true); const v = vib(), env = { navigator: v, storage: store(), doc: { visibilityState: 'visible' } };
  assert.equal(CS.E_buzz('success', env), true); assert.equal(CS.E_buzz('ok', env), true); assert.equal(CS.E_buzz('nudge', env), false);
  assert.deepEqual(v.calls, [[10], [10]]); assert.deepEqual(CS.E_PATTERNS, { tap: [10], error: [30, 60, 30], edge: [6] });
  assert.equal(CS.E_buzz('success', { navigator: v, storage: store({ cs_haptics: '0' }) }), false);
});

test('feel haptics: every tick and plus/minus step in the modules and the cleaning checklist asks for the tap', () => {
  assert.match(read('stock/I_stock.js'), /if \(\/\^\(rm-tick\|al-tick\|lab-tick\|b-tick\|fl-sw\|gq-sw\|upd-sw\|step\)\$\/\.test\(act\)\) tapBuzz\(\);/);
  assert.match(read('stock/I_stock.js'), /function tapBuzz\(\) \{ if \(M && M\.opts && M\.opts\.haptic\) \{ try \{ M\.opts\.haptic\('tap'\);/);
  assert.match(read('stock/S110_supply.js'), /if \(act === 'inc' \|\| act === 'dec'\) \{ if \(S\.opts\.haptic\) \{ try \{ S\.opts\.haptic\('tap'\);/);
  const scan = read('expenses/E_scan.js'); assert.match(scan, /case 'tick': \{ var d = st\.dec\[i\]; if \(!d\) return; ctx\.buzz\('tap'\);/); assert.match(scan, /case 'qty-': case 'qty\+': if \(st\.sh\) \{ ctx\.buzz\('tap'\);/);
  assert.match(read('record/R_record.js'), /if \(\(a === 'send' \|\| a === 'tick'\) && S\.opts\.haptic\) \{ try \{ S\.opts\.haptic\('tap'\);/);
  const cl = read('checklist/index.html');
  assert.match(cl, /function CL_buzz\(p\) \{\s*try \{ if \(!\('vibrate' in navigator\) \|\| localStorage\.getItem\('cs_haptics'\) === '0' \|\| document\.visibilityState === 'hidden'\) return;/);
  assert.match(cl, /addEventListener\('change', \(e\) => \{ const t = e\.target; if \(e\.isTrusted && t && t\.type === 'checkbox'\) CL_buzz\(10\); \}, true\)/);
  assert.match(cl, /closest\('\.sus-step-btn'\) : null; if \(b && !b\.disabled\) CL_buzz\(10\);/);
  assert.doesNotMatch(cl, /if \(cb\.checked && 'vibrate' in navigator\) navigator\.vibrate\(10\);/, 'the old unguarded tick buzz is gone (no double buzz)');
});

// ------------------------------------------------------------------ 2 + 4. tabs
test('feel tabs: a tap on the open tab reads Today and Tasks again and goes smoothly to the top; instant with reduced motion', async () => {
  for (const reduced of [false, true]) {
    const sc = scroller(), tabbar = tabEl();
    const app = await boot({ role: 'admin', hash: '#tasks', reduced, els: { tabbar }, winInit: sc.init, ls: store(), handlers: baseHandlers('admin') });
    const before = app.calls.filter((c) => c[0] === 'staff_home_v1' || c[0] === 'tasks_list_v1').length;
    const tap = tabClick('#tasks', true); tabbar._fire('click', tap.ev); await app.flush();
    assert.equal(tap.prevented(), true, 'no navigation: the same screen refreshes');
    const after = app.calls.filter((c) => c[0] === 'staff_home_v1' || c[0] === 'tasks_list_v1').length;
    assert.equal(after - before, 2, 'one Today read and one Tasks read, as Try again does');
    assert.deepEqual(JSON.parse(JSON.stringify(sc.log[sc.log.length - 1])), { top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }
});

test('feel tabs: a tap on the open module tab (Key figures, the laundry Inventory) mounts it again with again set, and goes to the top', async () => {
  for (const [role, hash] of [['admin', '#kpis'], ['laundry', '#stock']]) {
    const sc = scroller(), tabbar = tabEl(), mounts = [], unmounts = [];
    const winInit = (w) => { sc.init(w); w.H_loadAsset = (m) => { w[m.global] = { mount(el, o) { mounts.push(o); }, unmount() { unmounts.push(1); } }; return Promise.resolve(); }; };
    const app = await boot({ role, hash, els: { tabbar }, winInit, ls: store(), handlers: baseHandlers(role) });
    await app.flush();
    assert.equal(mounts.length, 1, role + ': mounted once on open'); assert.equal(mounts[0].again, false);
    const tap = tabClick(hash, true); tabbar._fire('click', tap.ev); await app.flush();
    assert.equal(tap.prevented(), true);
    assert.equal(unmounts.length, 1, role + ': the open screen is put away'); assert.equal(mounts.length, 2, role + ': and mounted again');
    assert.equal(mounts[1].again, true, role + ': the module is told to read again');
    assert.equal(sc.win.scrollY, 0);
    tabbar._fire('click', tabClick('#calendar', false).ev); await app.flush(); assert.equal(mounts.length, 2, 'another tab remounts nothing');
  }
});

test('feel tabs: a module holding a change back (canLeave false) is not remounted by the tap; Inventory reads again when told', async () => {
  const tabbar = tabEl(), mounts = [];
  const winInit = (w) => { w.H_loadAsset = (m) => { w[m.global] = { mount(el, o) { mounts.push(o); }, unmount() {}, canLeave: () => false }; return Promise.resolve(); }; };
  const app = await boot({ role: 'admin', hash: '#kpis', els: { tabbar }, winInit, ls: store(), handlers: baseHandlers('admin') });
  await app.flush(); tabbar._fire('click', tabClick('#kpis', true).ev); await app.flush();
  assert.equal(mounts.length, 1);
  assert.match(read('stock/I_stock.js'), /if \(!M\.demo && \(opts\.again \|\| !\(K\.items && K\.at && nowMs\(\) - K\.at < 60000\)\)\) load\(\);/);
});

test('feel tabs: a tap on another tab, or on the open tab from its sub-page, is plain navigation (no refresh, no preventDefault)', async () => {
  const tabbar = tabEl();
  const app = await boot({ role: 'admin', hash: '#tasks', els: { tabbar }, ls: store(), handlers: baseHandlers('admin') });
  const n0 = app.calls.length;
  const other = tabClick('#calendar', false); tabbar._fire('click', other.ev); await app.flush();
  assert.equal(other.prevented(), false); assert.equal(app.calls.length, n0);
  app.location.hash = '#calendar/notices';
  const sub = tabClick('#calendar', true); tabbar._fire('click', sub.ev); await app.flush();
  assert.equal(sub.prevented(), false, 'the link itself goes back to the tab');
});

test('feel tabs: each tab keeps its scroll place, put back once the page is tall enough; tapping the open tab forgets it', async () => {
  const sc = scroller(), tabbar = tabEl(), de = { scrollHeight: 1000 };
  const app = await boot({ role: 'admin', hash: '#home', els: { tabbar }, docExtra: { documentElement: de }, winInit: sc.init, ls: store(), handlers: baseHandlers('admin') });
  const go = async (h) => { app.location.hash = h; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); };
  sc.win.scrollY = 640; // the person scrolled Today
  await go('#tasks'); assert.deepEqual(sc.log[sc.log.length - 1], [0, 0], 'a tab seen for the first time opens at the top');
  sc.win.scrollY = 120; // and scrolled Tasks a little
  sc.log.length = 0; await go('#home');
  assert.deepEqual(sc.log, [[0, 0]], 'the page is too short for 640 yet (1000 - 800 = 200): nothing jumps');
  de.scrollHeight = 2400; await wait(300); // the reads landed and the page grew
  assert.deepEqual(sc.log[sc.log.length - 1], [0, 640], 'Today is back where it was');
  sc.log.length = 0; await go('#tasks'); assert.deepEqual(sc.log[sc.log.length - 1], [0, 120], 'Tasks is back where it was, at once (tall enough)');
  // tapping the open tab: to the top, and the place is forgotten
  const tap = tabClick('#tasks', true); tabbar._fire('click', tap.ev); await app.flush();
  assert.equal(sc.win.scrollY, 0); await go('#home'); sc.log.length = 0; await go('#tasks');
  assert.deepEqual(sc.log, [[0, 0]], 'after the tap, Tasks opens at the top');
});

test('feel tabs: a scroll by the person before the place can be put back wins', async () => {
  const sc = scroller(), de = { scrollHeight: 900 };
  const app = await boot({ role: 'admin', hash: '#home', docExtra: { documentElement: de }, winInit: sc.init, ls: store(), handlers: baseHandlers('admin') });
  const go = async (h) => { app.location.hash = h; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); };
  sc.win.scrollY = 700; await go('#tasks'); await go('#home');
  sc.win.scrollY = 50; de.scrollHeight = 3000; sc.log.length = 0; await wait(300);
  assert.deepEqual(sc.log, [], 'no jump under the finger');
});

// ------------------------------------------------------------------ 5. the last Today
test('feel cache: the stripped Today keeps dates, counts, weather and flags, and no guest name, phone, e-mail, ID photo, note, door code or warning', () => {
  const out = CS.FC_stripHome(HOME()), json = JSON.stringify(out);
  assert.doesNotMatch(json, SECRET);
  for (const k of ['phone', 'email', 'messenger', 'id_photo_path', 'id_photo_name', 'id_face_box', 'guest_id']) assert.equal(json.indexOf('"' + k + '"'), -1, k + ' is never saved');
  const g = out.current_guest;
  assert.equal(g.guest_name, 'Guest'); assert.equal(g.notes, ''); assert.deepEqual(g.companions, []); assert.equal(g.staying.names, ''); assert.equal(g.staying.suggestion, null);
  assert.deepEqual([g.uid, g.checkin_date, g.checkout_date, g.nights, g.tier, g.staying.booked_guests], ['stay-1', '2026-10-14', '2026-10-17', 3, 'gold', 2]);
  assert.deepEqual(g.arrival_ready, { id: true, paid: true, door_code: false }, 'only true flags; a code is never kept');
  assert.deepEqual(CS.FC_stripHome(Object.assign(HOME(), { current_guest: Object.assign({}, GUEST, { arrival_ready: { id: true } }) })).current_guest.arrival_ready, { id: true }, 'a flag the read did not have (staff never get paid) is not added');
  assert.deepEqual(g.earlier_stays, [{ month: '2026-05', nights: 2 }]);
  assert.deepEqual(out.warnings, []); assert.equal(out.calendar[0].guest_name, 'Guest'); assert.equal('guest_name' in out.calendar[1], false); assert.equal(out.calendar[1].block_label, 'Blocked', 'a block\'s own words can name a guest: a generic word stands in');
  assert.equal('block_label' in out.calendar[0], false, 'no label is made up for a row that had none');
  assert.deepEqual(out.day_flags, [{ date: '2026-10-16', kind: 'brownout', source: 'auto', id: null, label: 'Brownout' }, { date: '2026-10-18', kind: 'other', source: 'manual', id: 'f-2', label: 'Note' }], 'a typed flag label is replaced by its kind\'s word');
  assert.equal(CS.FC_stripHome(null), null); assert.equal(CS.FC_stripHome({}), null);
});

test('feel cache: read back only for the same version, person, property, role and Manila day, for 24 hours at most; anything else is removed', () => {
  const st = store(), t0 = NOW.getTime(), m = META('admin');
  assert.equal(CS.FC_save(st, m, { home: CS.FC_stripHome(HOME()) }, t0), true);
  assert.equal(CS.FC_save(st, m, { badge: { today: TODAY, due: 3, late: true } }, t0), true);
  const r = CS.FC_read(st, m, t0 + 3600000, TODAY); assert.equal(r.home.today, TODAY); assert.deepEqual(r.badge, { today: TODAY, due: 3, late: true });
  assert.equal(CS.FC_read(st, m, t0 + 3600000, '2026-10-16'), null, 'a new day: the old Today is not shown');
  assert.ok(st.m[CS.FC_KEY], 'a new day keeps the record (it is replaced by the next read)');
  assert.ok(CS.FC_read(st, m, t0 + 24 * 3600000, TODAY), 'exactly 24 hours is still fine');
  assert.equal(CS.FC_read(st, m, t0 + 24 * 3600000 + 1, TODAY), null); assert.equal(st.m[CS.FC_KEY], undefined, 'older than 24 hours: removed');
  for (const other of [Object.assign({}, m, { v: '9.9.9' }), Object.assign({}, m, { role: 'cleaner' }), Object.assign({}, m, { user: 'ben@staff.cascade.invalid' }), Object.assign({}, m, { pid: 'prop-2' })]) {
    CS.FC_save(st, m, { home: CS.FC_stripHome(HOME()) }, t0);
    assert.equal(CS.FC_read(st, other, t0 + 1000, TODAY), null); assert.equal(st.m[CS.FC_KEY], undefined, 'a new version, person, property or role removes it');
  }
  assert.equal(CS.FC_save(st, Object.assign({}, m, { user: '' }), { home: {} }, t0), false, 'nobody signed in: nothing saved');
  st.m[CS.FC_KEY] = '{not json'; assert.equal(CS.FC_read(st, m, t0, TODAY), null);
  assert.equal(CS.FC_save(null, m, { home: {} }, t0), false); assert.equal(CS.FC_read(null, m, t0, TODAY), null);
});

test('feel cache in the app: a read saves the stripped Today and the badge; sign-out removes them', async () => {
  const ls = store();
  const app = await boot({ role: 'admin', hash: '#home', ls, handlers: baseHandlers('admin', { staff_home_v1: () => ({ error: null, data: HOME() }), tasks_list_v1: () => ({ error: null, data: { ok: true, manager: true, today: TODAY, tasks: [{ source: 'follow_up_tasks', id: 'a', kind: 'reminder', title: 'Call Maria Santos', priority: 'normal', status: 'open', due_at: '2026-10-14T09:00:00Z', mine: true, blocks_arrival: false, detail: 'maria@example.com', assignee_label: null, created_at: '2026-10-01T00:00:00Z' }] } }) }) });
  const raw = ls.m[CS.FC_KEY]; assert.ok(raw, 'saved');
  assert.doesNotMatch(raw, SECRET); assert.doesNotMatch(raw, /Call|title|detail/, 'no task titles or details, only the counts');
  const c = JSON.parse(raw); assert.equal(c.v, VERSION); assert.equal(c.role, 'admin'); assert.equal(c.pid, 'prop-1'); assert.deepEqual(c.badge, { today: TODAY, due: 1, late: true });
  await app.click({ 'data-act': 'signout' });
  assert.equal(ls.m[CS.FC_KEY], undefined, 'sign-out removes the cache');
});

test('feel cache in the app: on open the last Today paints at once (Guest in place of the name), then the read replaces it; the badge shows before the tasks arrive', async () => {
  for (const role of ['admin', 'cleaner']) {
    const ls = store(); CS.FC_save(ls, META(role), { home: CS.FC_stripHome(FRESH(role)), badge: { today: TODAY, due: 2, late: false } }, NOW.getTime() - 3600000);
    let answer; const slow = new Promise((r) => { answer = r; });
    const app = await boot({ role, hash: '#home', ls, handlers: baseHandlers(role, { staff_home_v1: () => slow, tasks_list_v1: () => new Promise(() => {}) }) });
    const h = app.els['v-home'].innerHTML;
    assert.doesNotMatch(h, /T_sk1/, role + ': no skeleton while the read is out'); assert.match(h, /Guest/); assert.doesNotMatch(h, SECRET);
    assert.match(app.els.tabbar.innerHTML, /aria-label="2 due">2</, role + ': the last Tasks badge');
    answer({ error: null, data: FRESH(role) }); await app.flush();
    assert.match(app.els['v-home'].innerHTML, /Maria|Pedro/, role + ': the real names arrive with the read');
  }
});

test('feel cache in the app: a cache from another role, an older version or yesterday is not shown (skeleton) and the wrong-role one is removed', async () => {
  const cases = [[META('cleaner'), TODAY, true], [Object.assign(META('admin'), { v: '0.0.1' }), TODAY, true], [META('admin'), '2026-10-14', false]];
  for (const [meta, day, gone] of cases) {
    const ls = store(); const home = CS.FC_stripHome(Object.assign(HOME(), { today: day })); CS.FC_save(ls, meta, { home }, NOW.getTime() - 60000);
    const app = await boot({ role: 'admin', hash: '#home', ls, handlers: baseHandlers('admin', { staff_home_v1: () => new Promise(() => {}), tasks_list_v1: () => new Promise(() => {}) }) });
    assert.match(app.els['v-home'].innerHTML, /T_sk1/);
    if (gone) assert.equal(ls.m[CS.FC_KEY], undefined);
  }
});

test('feel cache: kept where the sign-in is kept; the demo writes nothing', async () => {
  const src = read('app.js');
  assert.match(src, /function FC_store\(\) \{ return store\(trustOn \? 'localStorage' : 'sessionStorage'\); \}/);
  const ls = store(); await boot({ role: 'admin', hash: '#home', demo: true, ls, handlers: baseHandlers('admin') });
  assert.equal(ls.m[CS.FC_KEY], undefined);
});

test('feel cache in the app: a cached Today that would fail the money and contact guard for this role is not shown and is removed', async () => {
  const ls = store(); CS.FC_save(ls, META('cleaner'), { home: CS.FC_stripHome(FRESH('admin')) }, NOW.getTime() - 60000); // carries arrival_ready.paid, which staff never get
  const app = await boot({ role: 'cleaner', hash: '#home', ls, handlers: baseHandlers('cleaner', { staff_home_v1: () => new Promise(() => {}), tasks_list_v1: () => new Promise(() => {}) }) });
  assert.match(app.els['v-home'].innerHTML, /T_sk1/); assert.equal(ls.m[CS.FC_KEY], undefined);
});
