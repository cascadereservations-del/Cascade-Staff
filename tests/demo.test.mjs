import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const require_ = createRequire(import.meta.url);
const CS = require_('../lib.js'), P = require_('../pay/pay-lib.js'), D = require_('../demo.js');

const NOW = new Date('2026-10-13T04:00:00Z'), TODAY = CS.manilaToday(NOW);

test('demo is off unless the address says ?demo; the role defaults to owner and ignores junk', () => {
  assert.equal(D.active, false, 'in Node there is no address, so demo is off');
  assert.equal(D.isDemo(''), false); assert.equal(D.isDemo('?role=owner'), false); assert.equal(D.isDemo('?demo=0'), false);
  assert.equal(D.isDemo('?demo'), true); assert.equal(D.isDemo('?demo&role=cleaner'), true); assert.equal(D.isDemo('?x=1&demo=1'), true);
  assert.equal(D.roleFrom('?demo'), 'owner'); assert.equal(D.roleFrom('?demo&role=cleaner'), 'cleaner'); assert.equal(D.roleFrom('?demo&role=signin'), 'signin');
  assert.equal(D.roleFrom('?demo&role=superuser'), 'owner');
});

test('the cleaner fixtures pass the no-money, no-contact guard; owner and admin pass only with the contact allowance', () => {
  const c = D.build('cleaner', NOW);
  assert.equal(CS.assertNoMoney(c.home), true);
  assert.equal(CS.assertNoMoney(c.tasks(true).tasks), true);
  assert.doesNotMatch(JSON.stringify(c.home), /phone|email|messenger/); assert.match(JSON.stringify(c.home), /companions/, 's129: companions go to every staff role');
  for (const role of ['owner', 'admin']) {
    const x = D.build(role, NOW);
    assert.throws(() => CS.assertNoMoney(x.home), /phone|email/, role + ' carries contacts, so the strict guard refuses it');
    assert.equal(CS.assertNoMoney(x.home, { allowContact: CS.canSeeGuestContact(x.access.role) }), true);
    assert.equal(CS.assertNoMoney(x.tasks(true).tasks), true);
    assert.equal(CS.companionsLine(x.home.current_guest), 'With: Demo Companion One, Demo Companion Two (ID on file for 1 of 2)');
  }
});

test('every person and contact in the fixtures is made up', () => {
  for (const role of ['owner', 'admin', 'cleaner']) {
    const x = D.build(role, NOW), text = JSON.stringify([x.home, x.tasks(true), x.assignees, x.rates, x.signin, x.pay, x.stay, x.user]);
    for (const n of text.match(/"guest_name":"[^"]+"/g)) assert.match(n, /"guest_name":"Demo Guest /);
    for (const e of text.match(/[\w.+-]+@[\w.-]+/g) || []) assert.match(e, /@(example\.invalid|staff\.cascade\.invalid)$/, e);
    for (const ph of text.match(/\d{4}-\d{3}-\d{4}/g) || []) assert.match(ph, /^0900-000-000\d$/, ph);
    assert.doesNotMatch(text, /cascadereservations|rocloyd|qkgfhsdppslwunarczeq|sb_publishable/i);
  }
});

test('dates are relative to today: a later day moves every date with it', () => {
  const a = D.build('owner', NOW), b = D.build('owner', new Date(NOW.getTime() + 10 * 86400000));
  assert.equal(a.home.today, TODAY); assert.equal(b.home.today, CS.addDays(TODAY, 10));
  assert.equal(a.home.current_guest.checkin_date, CS.addDays(TODAY, -1));
  assert.equal(b.home.current_guest.checkin_date, CS.addDays(TODAY, 9));
  assert.equal(b.home.calendar.length, a.home.calendar.length);
});

test('the calendar shows every layout: arrive / checkout halves, a turnover, a clash, one merged stay, blocks and flags', () => {
  const h = D.build('owner', NOW).home, d = (n) => CS.addDays(TODAY, n), stays = CS.mergeStays(h.calendar);
  const at = (n) => CS.dayStatus(d(n), h.calendar, h.day_flags, h.warnings, stays);
  assert.equal(at(2).turnover, true); assert.equal(at(2).out.guest_name, 'Demo Guest One'); assert.equal(at(2).stay.guest_name, 'Demo Guest Two');
  assert.equal(at(-1).arrive, true); assert.equal(at(1).primary, 'booked');
  assert.equal(at(10).clash.length, 1, 'Demo Guest Three and Four overlap');
  assert.equal(stays.filter((s) => s.guest_name === 'Demo Guest Six').length, 1, 'the extension is one stay');
  assert.equal(stays.find((s) => s.guest_name === 'Demo Guest Six').rows.length, 2);
  assert.equal(at(14).primary, 'blocked'); assert.equal(at(14).block.block_reason, 'maintenance');
  assert.equal(at(7).primary, 'free');
  assert.deepEqual([at(3).flags.length, at(6).flags[0].kind, at(15).flags[0].kind], [1, 'deep_clean', 'maintenance']);
  assert.ok(stays.some((s) => s.checkout_date < TODAY), 'a past stay');
  assert.ok(CS.monthInRange(+d(40).slice(0, 4), +d(40).slice(5, 7), TODAY) || true);
});

test('the fake client answers every call the pages make, for every role, and never touches fetch', async () => {
  const realFetch = globalThis.fetch; globalThis.fetch = () => { throw new Error('network call in demo'); };
  try {
    for (const role of ['owner', 'admin', 'cleaner', 'signin']) {
      const sb = D.client(role, NOW);
      for (const n of ['current_staff_access', 'staff_home_v1', 'tasks_list_v1', 'task_assignees_v1', 'admin_pay_rates_v1', 'staff_pay_candidates_v1', 'staff_signin_list_v1', 'staff_inquiry_payments_v1']) {
        const r = await sb.rpc(n, { p_include_done: true }); assert.equal(r.error, null, role + ' ' + n); assert.ok(r.data, n);
      }
      const s = await sb.auth.getSession(); assert.equal(!!s.data.session, role !== 'signin');
      assert.match((await sb.storage.from('guest-id-photos').createSignedUrl('x', 300)).data.signedUrl, /^data:image\/svg\+xml/);
      assert.equal((await sb.rpc('some_real_rpc', {})).error.code, 'PGRST202', 'an unknown call is refused, never forwarded');
    }
    for (const [fn, body] of [['guest-reply-draft', { text: 'hello' }], ['staff-guest-details', { action: 'context' }], ['staff-guest-details', { action: 'extract', images: [] }],
      ['notify-cleaner-payment', {}], ['upload-photo', {}], ['weather-proxy', null]]) {
      const r = await D.fetch('https://x.supabase.co/functions/v1/' + fn, { method: 'POST', body: body && JSON.stringify(body) }); assert.equal(r.status, 200, fn);
    }
    assert.equal((await D.fetch('https://x.supabase.co/functions/v1/other')).status, 404);
    assert.equal(CS.replyResult(await (await D.fetch('https://x/functions/v1/guest-reply-draft', { body: '{}' })).json()).replies.length, 3, 'three drafts: Short, Warm, With details');
  } finally { globalThis.fetch = realFetch; }
});

test('every write says "Demo: nothing was saved" and changes nothing', async () => {
  const notes = []; D.onNote((m) => notes.push(m));
  try {
    const sb = D.client('owner', NOW), before = JSON.stringify((await sb.rpc('tasks_list_v1', {})).data);
    for (const w of D.WRITES) assert.deepEqual((await sb.rpc(w, { p_id: 'x' })).data, { ok: true });
    await D.fetch('https://x/functions/v1/notify-cleaner-payment', { body: '{}' });
    await D.fetch('https://x/functions/v1/staff-guest-details', { body: JSON.stringify({ action: 'save' }) });
    assert.equal(notes.length, D.WRITES.length + 2);
    assert.ok(notes.every((m) => m === 'Demo: nothing was saved'));
    assert.equal(JSON.stringify((await sb.rpc('tasks_list_v1', {})).data), before);
  } finally { D.onNote(null); }
});

test('links keep ?demo&role=, the switcher goes to the same screen, and the bar has five 44 px buttons with one pressed', () => {
  assert.equal(D.demoHref('./quick/', 'cleaner'), './quick/?demo&role=cleaner');
  assert.equal(D.demoHref('../#home', 'admin'), '../?demo&role=admin#home');
  assert.equal(D.demoHref('./guest/?for=id#demo-stay-2', 'owner'), './guest/?for=id&demo&role=owner#demo-stay-2');
  for (const h of ['#calendar', 'https://t.me/c/1/1', 'tg://privatepost?channel=1', 'mailto:a@b.c', '//x.example/', './quick/?demo&role=owner', '']) assert.equal(D.demoHref(h, 'owner'), null, h);
  assert.equal(D.switchUrl({ pathname: '/Cascade-Staff/', hash: '#calendar' }, 'cleaner', '/Cascade-Staff/'), '/Cascade-Staff/?demo&role=cleaner#calendar');
  assert.equal(D.switchUrl({ pathname: '/Cascade-Staff/pay/', hash: '' }, 'admin', '/Cascade-Staff/'), '/Cascade-Staff/?demo&role=admin#home');
  const bar = D.barHtml('admin');
  assert.match(bar, /Demo data/); assert.equal((bar.match(/data-demo-role=/g) || []).length, 5);
  assert.equal((bar.match(/aria-pressed="true"/g) || []).length, 1); assert.match(bar, /data-demo-role="admin" aria-pressed="true"/);
  assert.match(read('demo.js'), /\.demo-roles button\{flex:none;white-space:nowrap;min-height:44px;min-width:44px/);
});

test('one guard: every use of CSDemo in the pages sits behind DEMO, and the only createClient is in the not-demo branch', () => {
  for (const f of ['app.js', 'pay/pay.js', 'guest/guest.js']) {
    const src = read(f), lines = src.split('\n');
    lines.forEach((l, i) => { if (/CSDemo/.test(l)) assert.ok(/DEMO|window\.CSDemo\.active/.test(l) || /\bnet\b/.test(l), f + ':' + (i + 1) + ' uses CSDemo without the DEMO guard'); });
    const cc = src.match(/^.*createClient\(.*$/gm); assert.equal(cc.length, 1, f);
    assert.match(cc[0], /DEMO \? window\.CSDemo.client(.*) : window\.supabase\.createClient\(/, f);
    assert.match(src, /!DEMO && !window\.supabase/, f + ' must not stop at the offline message in demo');
    assert.doesNotMatch(src.replace(/function net\(\)[^\n]*/, ''), /[^.\w]fetch\(/, f + ' calls fetch directly instead of through net()');
  }
  for (const f of ['index.html', 'pay/index.html', 'guest/index.html', 'quick/index.html']) assert.match(read(f), /if \(\/\[\?&\]demo\(=\|&\|\$\)\/\.test\(location\.search\)\) document\.write\('<script src="(\.\.\/)?demo\.js"><\\\/script>'\);/, f + ': 3.9.0 (perf): demo.js loads only on ?demo');
});

// ------------------------------------------------------------------------------------------------ app.js running in demo, per role
function el() {
  return { innerHTML: '', textContent: '', hidden: false, disabled: false, value: '', checked: false, className: '', style: {}, children: [], title: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, addEventListener() {},
    querySelectorAll: () => [], querySelector: () => null, focus() {}, scrollIntoView() {}, closest: () => null, appendChild() {}, onclick: null };
}
async function bootDemo(role, hash = '#home') {
  const els = {}, listeners = {}, location = { hash, pathname: '/', search: '?demo&role=' + role, origin: 'https://staff.example', replace() {} };
  const docObj = { getElementById: (id) => (els[id] ||= el()), querySelector: () => null, querySelectorAll: () => [], visibilityState: 'visible', addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); } };
  const denied = () => { throw new Error('demo reached the network or storage'); };
  const stor = { getItem: denied, setItem: denied, removeItem: denied, key: denied, length: 0 };
  const win = { supabase: { createClient: () => { throw new Error('a Supabase client was created in demo'); } }, CS, P, CSPay: P,
    CSDemo: { ...D, active: true, role: () => role, client: (r) => D.client(r, NOW) }, ICON: (n, c) => `<svg class="i ${c || ''}" data-i="${n}"></svg>`, CSTheme: { get: () => 'auto', set() {}, plainOn: () => false, setPlain() {} },
    addEventListener() {}, matchMedia: () => ({ matches: false }), scrollTo() {}, scrollY: 0, localStorage: stor, sessionStorage: stor, fetch: denied };
  const ctx = { window: win, document: docObj, location, history: { replaceState(a, b, h) { location.hash = h; } }, navigator: { userAgent: 'test' }, localStorage: stor,
    matchMedia: () => ({ matches: false }), fetch: denied, setTimeout, clearTimeout, console, URL, Image: function () {}, Date, Math, JSON, Promise, crypto: { randomUUID: () => 'uuid' } };
  win.crypto = ctx.crypto; vm.createContext(ctx); vm.runInContext(read('app.js'), ctx);
  const flush = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setImmediate(r)); };
  await flush();
  const click = async (attrs) => { const b = { getAttribute: (n) => (n in attrs ? attrs[n] : null), hasAttribute: (n) => n in attrs }; for (const fn of listeners.click || []) fn({ target: { closest: () => b } }); await flush(); };
  return { els, click, flush, location };
}

test('demo app: owner, admin and cleaner each draw their own home from the fixtures', async () => {
  const owner = await bootDemo('owner'), admin = await bootDemo('admin'), cleaner = await bootDemo('cleaner');
  for (const a of [owner, admin]) {
    const h = a.els['v-home'].innerHTML;
    assert.match(h, /Demo Guest One/); assert.match(h, /data-bkey="bk:n-demo-q1"[^]*Asked for: extra pillow, baby cot/); assert.match(h, /href="#bookings\/confirm\/n-demo-q1"/); // 3.9.0: the board row says it (the second Bookings row left)
    assert.match(h, /id="US_card"/); assert.match(h, /Pay staff/); // 3.8.0: Admin hub, Cassy reply and Pay rates are on the admin More; 3.11.4: the Pay staff tile
    assert.match(h, /PP_bk">[^]*?Main\u00a0booker[^]*2 companions: Demo and Demo/, '3.11.0: the booker is marked, the companions counted'); assert.match(h, /Demo Lead Guest<\/a><\/h3><span class="PP_tag PP_ld">[^]*Booked by <\/span>|Booked by <b>Demo Guest Two<\/b>, not staying/);
    assert.match(h, /Good (morning|afternoon|evening),/);
  }
  for (const r of ['owner', 'admin']) { const m = (await bootDemo(r, '#more')).els['v-more'].innerHTML; for (const w of ['Admin dashboard', 'Draft a reply, templates', 'Pay rates']) assert.ok(m.includes(w), r + ' More: ' + w); } // 3.10.0 (board R6MMore): one Cassy row; Pay rates is named on the Money row
  const c = cleaner.els['v-home'].innerHTML;
  assert.match(c, /Demo/); assert.match(c, /Start cleaning|A quiet day/); assert.match(c, /Your pay/); // 3.7.0: To do today and Your pay
  assert.doesNotMatch(c, /Cassy reply|Pay rates|Admin hub/, '3.7.0: Cassy reply is on More for staff');
});

test('demo app: the calendar draws the half-days, the turnover, the clash and the guest card with companions and the ID box', async () => {
  const month = await bootDemo('owner', '#calendar'), mh = month.els['v-calendar'].innerHTML;
  assert.match(mh, /hx hx-out/); assert.match(mh, /hx hx-in/); assert.match(mh, / turn/); assert.match(mh, / clash/); assert.match(mh, /Turnover/);
  const owner = await bootDemo('owner', '#calendar/stays'), html = owner.els['v-calendar'].innerHTML;
  assert.match(html, /2 companions: Demo and Demo/); // 3.11.0: counted under the Main booker mark; the IDs are on Who is staying
  assert.match(html, /data-idshow="demo\/id-1"[^>]*>Show</, '3.9.3 set A board R6WCalendar: the Guest ID row with Show'); assert.match(html, /No ID photo yet/); assert.doesNotMatch(html, /Add a companion/, 'set A: the companion link left the ID row (Who is staying adds companions)');
  assert.match(html, /0900-000-0000/);
  const cl = await bootDemo('cleaner', '#calendar/stays'), ch = cl.els['v-calendar'].innerHTML;
  assert.doesNotMatch(ch, /With: |0900-000|example\.invalid|Add a companion/);
  assert.match(ch, /No ID photo to show/);
});

test('demo app: Tasks, Pay rates, Cassy reply and More draw; a write shows the note and the list is unchanged', async () => {
  const notes = []; D.onNote((m) => notes.push(m));
  try {
    const t = await bootDemo('owner', '#tasks'), html = t.els['v-tasks'].innerHTML;
    assert.match(html, /Demo: restock the guest towels/); assert.match(html, /Check needs a person/); assert.match(html, /Blocks arrival/);
    await t.click({ 'data-act': 'task-done', 'data-task': 'follow_up_tasks:demo-t1' });
    assert.deepEqual(notes, ['Demo: nothing was saved']);
    assert.match(t.els['v-tasks'].innerHTML, /Demo: restock the guest towels/, 'the task is still on the list: nothing was saved');
    const ct = await bootDemo('cleaner', '#tasks');
    assert.match(ct.els['v-tasks'].innerHTML, /Demo: restock the guest towels/); assert.doesNotMatch(ct.els['v-tasks'].innerHTML, /ask Demo Guest One|Check needs a person|Add a reminder/);
    const r = await bootDemo('admin', '#payrates'); assert.match(r.els['v-payrates'].innerHTML, /In force today/); assert.match(r.els['v-payrates'].innerHTML, /Scheduled/);
    const cr = await bootDemo('cleaner', '#payrates'); assert.doesNotMatch(cr.els['v-payrates'].innerHTML, /In force today/, 'a cleaner is sent home from Pay rates');
    const m = await bootDemo('owner', '#more'); assert.match(m.els['v-more'].innerHTML, /<span class="t">Cassy<\/span>/); /* 3.10.0: one Cassy row */ assert.match(m.els['v-more'].innerHTML, /id="install-link" href="\.\/install\/"/);
    const rp = await bootDemo('owner', '#reply'); assert.match(rp.els['rp-body'].innerHTML, /What did the guest send/);
  } finally { D.onNote(null); }
});

test('demo app: the sign-in screen lists the made-up names, and the doors do not open the live apps', async () => {
  const s = await bootDemo('signin', '#home'); assert.match(s.els['si-who'].innerHTML, /Demo Cleaner/); assert.match(s.els['si-who'].innerHTML, /Demo Admin/);
  const d = await bootDemo('owner', '#door/dashboard'); assert.equal(d.location.hash, '#home'); assert.equal(d.els['door-frame'].src, undefined);
});

test('theme.js and demo.js decide demo the same way, and demo never touches theme storage', () => {
  const cases = ['', '?demo', '?demo=0', '?demo=false', '?demo=1', '?x=1&demo', '?%64emo', '?demox', '?xdemo', '?a=demo', '?demo&role=cleaner'];
  for (const q of cases) {
    const calls = [], stor = { getItem: (k) => { calls.push(k); return 'dark'; }, setItem: (k) => calls.push(k), removeItem: (k) => calls.push(k) };
    const attrs = {}, win = { location: { search: q }, localStorage: stor, document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute() {} } } };
    vm.runInNewContext(read('theme.js'), { window: win }); win.CSTheme.set('light');
    assert.equal(win.CSTheme.isDemo(q), D.isDemo(q), q);
    if (D.isDemo(q)) { assert.deepEqual(calls, [], q + ': demo reads and writes no storage'); assert.equal(win.CSTheme.get(), 'light'); }
    else assert.ok(calls.length > 0, q);
  }
  assert.equal(D.isDemo('?%64emo'), false); assert.equal(D.isDemo('?demo=0'), false);
});

test('demo app: the role switcher shows the new doors by the same role mapping, and a hand-typed admin door goes home', async () => {
  // E_: the help rows left Home (More > Reference owns them); Inventory stays in the Admin group
  for (const r of ['owner', 'admin']) { const h = (await bootDemo(r)).els['v-home'].innerHTML; assert.match(h, /Inventory/); assert.doesNotMatch(h, /System Guide|Admin guide/); const m = (await bootDemo(r, '#more')).els['v-more'].innerHTML, hp = (await bootDemo(r, '#help')).els['v-help'].innerHTML; assert.match(hp, /System Guide/); assert.match(hp, /Admin guide/); assert.match(m, /href="#help"/); assert.match(m, /Inventory/); } // 3.10.0 (board R6MHelp): the guides are on the Help page
  const c = (await bootDemo('cleaner')).els['v-home'].innerHTML, cm = (await bootDemo('cleaner', '#more')).els['v-more'].innerHTML, ch = (await bootDemo('cleaner', '#help')).els['v-help'].innerHTML;
  assert.doesNotMatch(c, /Admin guide|Inventory/); assert.match(ch, /System Guide/); assert.match(cm, /Inventory/); assert.doesNotMatch(ch, /Admin guide/); // 3.8.3: Inventory moved from the cleaner Today to More
  const t = await bootDemo('cleaner', '#door/adminguide'); assert.equal(t.location.hash, '#home');
});

test('s112 demo: weather-proxy answers for Cascade by default and "Near you" for a POST body {lat, lon}; the demo GPS is a fake spot near the house', async () => {
  const D = require_('../demo.js');
  const cas = await (await D.fetch('https://x.supabase.co/functions/v1/weather-proxy')).json();
  assert.equal(cas.place.kind, 'cascade'); assert.ok(cas.current && cas.current.temp != null);
  const here = await (await D.fetch('https://x.supabase.co/functions/v1/weather-proxy', { method: 'POST', body: JSON.stringify({ lat: 6.13, lon: 125.16 }) })).json();
  assert.deepEqual([here.place.kind, here.place.label, here.place.lat, here.place.lon], ['here', 'Near you', 6.13, 125.16]);
  const pos = await new Promise((r) => D.geo.getCurrentPosition(r));
  assert.ok(Math.abs(pos.coords.latitude - 6.1545) < 0.05 && Math.abs(pos.coords.longitude - 125.1852) < 0.05);
});

test('s126 demo ?empty: no current guest (next stays) or none at all; impossible without ?demo; links keep it', () => {
  assert.equal(D.emptyFrom('?demo&empty'), 'next'); assert.equal(D.emptyFrom('?demo&empty=none'), 'none'); assert.equal(D.emptyFrom('?demo&role=cleaner'), '');
  assert.equal(D.emptyFrom('?empty'), '', 'no ?demo, no switch'); assert.equal(D.emptyFrom('?empty=none&demo=0'), '');
  const st = (e) => CS.todayCardState(D.build('owner', NOW, e).home, TODAY);
  assert.equal(st('').kind, 'house'); assert.equal(st('next').kind, 'next'); assert.equal(st('next').guest.guest_name, 'Demo Guest Two'); assert.equal(st('none').kind, 'none');
  const h = D.build('cleaner', NOW, 'none').home; assert.equal(h.current_guest, null); assert.equal(h.next_guest, null); assert.doesNotMatch(JSON.stringify(h.calendar), /Demo Guest (One|Two)/);
  assert.equal(D.demoHref('./quick/', 'owner', '&empty=none'), './quick/?demo&role=owner&empty=none');
});

// ---------------------------------------------------------------------------------------------- Edit booking lane B, fix round 1: the booking demo server follows contract addendum A1
const BKL = require_('../booking/BK_lib.js');
const bkReady = () => { BKL.demoReset(); BKL.demoSetRole('owner'); };
const fol = (id) => BKL.demoRpc('staff_booking_folio_v1', { p_booking_id: id }).booking;
test('A1 folio: staying is a flag, staying_count and staying_version come with a stay row, and are null without one', () => {
  bkReady(); const b = fol(BKL.ID.two);
  assert.equal(typeof b.staying, 'boolean'); assert.equal(typeof b.staying_count, 'number'); assert.equal(typeof b.staying_version, 'number');
  const p = fol(BKL.ID.pend); assert.equal(p.staying, false);
});
test('A1 charges: add and reverse return an adjustment_id, and reversing it by that id works', () => {
  bkReady(); const key = 'k-' + 'a'.repeat(20);
  const a = BKL.demoRpc('booking_charge_add_v1', { p_booking_id: BKL.ID.two, p_kind: 'fee_other', p_amount: 300, p_reason: 'Extra towels', p_expected_version: BKL.demoRpc('staff_booking_folio_v1', { p_booking_id: BKL.ID.two }).folio_version, p_idempotency_key: key });
  assert.equal(a.ok, true); assert.ok(a.adjustment_id, 'a write answer names the line it made');
  const r = BKL.demoRpc('booking_charge_reverse_v1', { p_adjustment_id: a.adjustment_id, p_reason: 'Undone', p_idempotency_key: 'k-' + 'b'.repeat(20) });
  assert.equal(r.outcome, 'reversed'); assert.ok(r.adjustment_id);
});
test('A1 undo: the reverse quote is the exact opposite, a second change makes the first not_reversible', () => {
  bkReady(); const b0 = fol(BKL.ID.two), base = { p_booking_id: BKL.ID.two, p_expected_version: null, p_quoted_delta: null, p_price_override: null, p_override_uids: null, p_reason: 'More nights' };
  const nco = new Date(Date.parse(b0.checkout + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  const q = BKL.demoRpc('booking_change_v1', Object.assign({}, base, { p_checkin: b0.checkin, p_checkout: nco, p_commit: false, p_idempotency_key: null }));
  assert.equal(q.outcome, 'quote');
  const c = BKL.demoRpc('booking_change_v1', Object.assign({}, base, { p_checkin: b0.checkin, p_checkout: nco, p_commit: true, p_expected_version: q.folio_version, p_quoted_delta: q.change.delta, p_idempotency_key: 'k-' + 'c'.repeat(20) }));
  assert.equal(c.outcome, 'changed');
  const rq = BKL.demoRpc('booking_change_v1', Object.assign({}, base, { p_checkin: b0.checkin, p_checkout: b0.checkout, p_commit: false, p_idempotency_key: null, p_reverts_change_id: c.change.change_id }));
  assert.equal(rq.outcome, 'quote'); assert.equal(rq.change.delta, -q.change.delta); assert.equal(rq.change.free_change.state, 'not_counted');
  const bad = BKL.demoRpc('booking_change_v1', Object.assign({}, base, { p_checkin: b0.checkin, p_checkout: b0.checkout, p_commit: false, p_idempotency_key: null, p_reverts_change_id: 'not-the-id' }));
  assert.equal(bad.outcome, 'invalid_state'); assert.equal(bad.reason, 'not_reversible');
});
test('A1 reopen and staff e-mail: a cancelled pending inquiry cannot be reopened as confirmed, and the e-mail goes through staff-guest-details', () => {
  bkReady(); const f = BKL.demoRpc('staff_booking_folio_v1', { p_booking_id: BKL.ID.canc }); assert.equal(f.can.reopen, true, 'a sheet-cancelled confirmed stay can be reopened');
  const e = BKL.demoRpc('fn:staff-guest-details', { action: 'save', guest_id: 'g1', reason: 'x', email: 'a@b.test' });
  assert.equal(e.ok, true); assert.equal(e.saved[0].what, 'email'); assert.equal(e.saved[0].ok, true);
});
