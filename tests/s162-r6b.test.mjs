// Staff 3.10.0 round 6 set B (owner approval 22 Dec, "All 10" then "Build both"; boards R6Merges, R6MTodayAdmin, R6MMoney, R6MMore, R6MHub, R6MCassy, R6MCassyTpl,
// R6MHelp, R6MGuest, R6MGuestEdit, R6MCalendar, R6MCleaner, R6MProblem, R6MSupplies, R6MPayFor): the 11 merge rows plus T1 and T2 of the audit's section 4.
// Every role that can open a screen: owner, admin, finance, cleaner, supplies. The server is faked; every old address still lands somewhere sensible.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { CS, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY, NOTICES_RAW } from './_a_harness.mjs';

const ROLES = ['owner', 'admin', 'finance', 'cleaner', 'supplies'];
const MGR = ['owner', 'admin'];
const MONEY = ['owner', 'admin', 'finance'];
const ME = '99999999-9999-4999-8999-999999999999';
const GID = '0a1b2c3d-0000-4000-8000-000000000001';
const view = (app, v) => app.els['v-' + v].innerHTML;
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const nav = async (app, hash) => { app.location.hash = hash; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); await app.flush(); };
const BOOKINGS = [
  { id: 'b1', guest_name: 'Mark Cruz', checkin_date: '2026-10-28', checkout_date: '2026-10-30', expected_amount: '5000.00', candidate_amount: '5000.00', comparison_id: 'c1', receipt_sent: true, reference: 'GC1', receipt_image_path: 'r/1.jpg' },
  { id: 'b2', guest_name: 'Ben Cruz', checkin_date: '2026-10-31', checkout_date: '2026-11-03', expected_amount: '4100.00', candidate_amount: '3600.00', comparison_id: 'c2', receipt_sent: true },
  { id: 'b3', guest_name: 'Cara Sy', checkin_date: '2026-11-05', checkout_date: '2026-11-06', expected_amount: '2000.00', receipt_sent: false }];
const REQ = { id: 'q1', ref: 'CS-0418', status: 'requested', payee_name: 'Cleo Clean', total: 1150, created_at: '2026-10-15T01:12:00Z',
  lines: [{ kind: 'clean', date: '2026-10-15', checkin_date: '2026-10-12', checkout_date: '2026-10-15', type: 'turnover', amount: 575, transport: 75 }, { kind: 'clean', date: '2026-10-14', type: 'mid_stay', amount: 500 }, { kind: 'claim', date: '2026-10-14', description: 'Dish soap', amount: 75, receipt_path: 'x/r.jpg' }] };
const EXP = { ok: true, total: 7010, can_write: true, pending_all: { count: 2 }, rows: [] };
const H = (role, over) => baseHandlers(role, Object.assign({
  staff_inquiry_payments_v1: () => ({ error: null, data: BOOKINGS }),
  staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [REQ], unrequested: [] } }),
  expenses_screen_v1: () => ({ error: null, data: EXP }),
  notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, inbox_open: 2 }) })
}, over || {}));
// a module loader that records each mount (the module's global, the opts it got) and draws a marker
const modLoader = () => { const mounts = []; return { mounts, winInit: (w) => { w.H_loadAsset = (m) => { if (!w[m.global]) w[m.global] = { mount(el, o) { mounts.push({ global: m.global, o }); el.innerHTML = '<p>mounted ' + m.global + '</p>'; }, unmount() {} }; return Promise.resolve(); }; } }; };
const go = (role, hash, over, extra) => boot(Object.assign({ role, hash, handlers: H(role, over), user: { id: ME } }, extra || {}));
const houseBlock = (h) => { const i = h.indexOf('<span>House</span>'); return i < 0 ? '' : h.slice(i, h.indexOf('</div>', h.indexOf('TC_list', i)) + 6); };
const titles = (h) => [...h.matchAll(/<span class="t">([^<]+)<\/span>/g)].map((m) => m[1]);

test('set B helpers: booking rows (Confirm when the receipt matches, Review when it is short), the short date range, what a pay request pays', () => {
  const r = CS.R6B_bookRows(BOOKINGS);
  assert.deepEqual(r.map((x) => [x.id, x.name, x.btn]), [['b1', 'Mark Cruz', 'confirm'], ['b2', 'Ben Cruz', 'review'], ['b3', 'Cara Sy', '']]);
  assert.equal(r[0].sub, '28 to 30 Oct \u00b7 \u20b15,000 \u00b7 receipt matches'); assert.equal(r[1].sub, '31 Oct to 3 Nov \u00b7 \u20b14,100 \u00b7 \u20b1500 short'); assert.equal(r[2].sub, '5 to 6 Nov \u00b7 \u20b12,000 \u00b7 no receipt yet');
  assert.equal(CS.R6B_bookRows([{ id: 'x', expected_amount: '100', candidate_amount: '150', receipt_sent: true }])[0].btn, '', 'over: no button');
  assert.equal(CS.R6B_bookRows([{ id: 'x', receipt_sent: true, candidate_amount: '150' }])[0].btn, '', 'no amount to compare: no button');
  assert.deepEqual(CS.R6B_bookRows(null), []); assert.deepEqual(CS.R6B_bookRows([{ guest_name: 'no id' }, { id: '<b>' }]), [], 'a row with no usable id is left out');
  assert.ok(!JSON.stringify(r).includes('GC1') && !JSON.stringify(r).includes('r/1.jpg'), 'no reference or receipt path is kept');
  assert.equal(CS.R6B_range('2026-12-28', '2026-12-30'), '28 to 30 Dec'); assert.equal(CS.R6B_range('2026-12-31', '2027-01-03'), '31 Dec to 3 Jan');
  assert.deepEqual(CS.R6B_payFor(REQ), ['Cleaning fee \u00b7 stay 12 to 15 Oct \u00b7 \u20b1500', 'Transport \u00b7 15 Oct \u00b7 \u20b175', 'Mid-stay clean \u00b7 14 Oct \u00b7 \u20b1500', 'Dish soap \u00b7 receipt \u00b7 \u20b175']);
  assert.deepEqual(CS.R6B_payFor({ lines: [{ kind: 'supplies', date: '2026-10-13', amount: 575 }] }), ['Supplies run \u00b7 13 Oct \u00b7 \u20b1575']); assert.deepEqual(CS.R6B_payFor({}), []);
});

for (const role of MONEY) {
  test('row 1 + T1 admin Today (' + role + ', board R6MTodayAdmin): one row per place under House, no Shortcuts, booking rows with Confirm or Review, Unit status below the guests', async () => {
    const app = await go(role, '#home'), h = view(app, 'home'), hb = houseBlock(h);
    assert.ok(hb, role + ': House is drawn');
    const want = (role === 'finance' ? [] : ['Inbox']).concat(['Money', 'Pay and expenses', 'Reports', 'Inventory']);
    assert.deepEqual(titles(hb).filter((t) => want.includes(t) || /Bills|Owed to staff|Money this month/.test(t)), want, role + ': Inbox, Money, Pay and expenses, Reports, Inventory, in that order; no Bills or Owed to staff row');
    if (role !== 'finance') assert.match(hb, /href="#inbox"[^]*2 guests waiting for a reply/, role + ': Inbox with the waiting count');
    assert.match(hb, /href="#money"[^]*\u20b17,010 this month/, role + ': Money with the month');
    assert.match(hb, /href="#payex"[^]*1 request waiting \u00b7 \u20b11,150[^]*AD_paychip">Pay</, role + ': Pay and expenses, what waits, with Pay');
    assert.match(hb, /href="#reports"/); assert.match(hb, /href="#stock"/);
    assert.doesNotMatch(h, /aria-label="Shortcuts"|<span>Shortcuts<\/span>|AD_tile/, role + ': the shortcut tiles left');
    assert.ok(h.indexOf('<span>House</span>') < h.indexOf('U_today') || !h.includes('U_today'), role + ': Unlock stays after House');
    if (h.includes('id="US_card"')) { assert.ok(h.indexOf('id="US_card"') < h.indexOf('<span>House</span>'), role + ': Unit status above House'); assert.doesNotMatch(h, /class="US_rep"/, role + ': the report link left Unit status'); }
    // T1: one row per booking in Needs you
    const ny = h.slice(h.indexOf('id="NY_card"'), h.indexOf('</details>', h.indexOf('id="NY_card"')));
    assert.match(ny, /<span class="t">Mark Cruz<\/span><span class="s num">28 to 30 Oct \u00b7 \u20b15,000 \u00b7 receipt matches<\/span>/, role);
    assert.match(ny, /Ben Cruz[^]*\u20b1500 short/, role); assert.match(ny, /Cara Sy[^]*no receipt yet/, role); assert.doesNotMatch(ny, /3 bookings to confirm/, role + ': the one count row is replaced by the rows');
    if (role === 'finance') { assert.doesNotMatch(ny, /AD_bkb/, 'finance: no Confirm or Review (the dashboard confirms)'); }
    else {
      assert.match(ny, /<a class="btn btn-primary btn-sm AD_bkb" href="#bookings\/confirm\/b1" aria-label="Confirm Mark Cruz">Confirm<\/a>/, role);
      assert.match(ny, /<a class="btn btn-secondary btn-sm AD_bkb" href="#bookings\/b2" aria-label="Review Ben Cruz">Review<\/a>/, role);
      assert.ok(!/href="#bookings\/(confirm\/)?b3"[^>]*AD_bkb|AD_bkb[^>]*href="#bookings\/(confirm\/)?b3"/.test(ny), role + ': no button when no receipt was sent');
      assert.match(ny, /<a class="rowi" href="#bookings\/b1">/, role + ': the row opens the booking on Bookings');
    }
    assert.doesNotMatch(ny, /messages? to answer|Cleaning report to review/, role + ': the Inbox and the reports to review are House rows now');
    // T2: the pay request says what it pays, on Today
    assert.match(h, /class="R6B_for num"[^]*Cleaning fee \u00b7 stay 12 to 15 Oct \u00b7 \u20b1500[^]*Dish soap \u00b7 receipt \u00b7 \u20b175/, role + ': the pay request lines on Today');
  });
}

test('row 1: low stock is the Inventory row, not a Needs you row (admin layout); the staff Today keeps its own list', async () => {
  const low = { kind: 'inventory', title: 'Soap', detail: { item: 'Soap', qty: 1, unit: 'pcs', threshold: 3 } };
  const h = view(await go('owner', '#home', { staff_home_v1: () => HOMEWITH([], { warnings: [low] }) }), 'home');
  assert.doesNotMatch(h.slice(h.indexOf('id="NY_card"'), h.indexOf('</details>', h.indexOf('id="NY_card"'))), /Low stock/);
  assert.match(houseBlock(h), /<span class="t">Inventory<\/span>/);
});

test('row 1: the shortcut tiles are gone from the code path of the admin Today; the House rows and Unlock stay', () => {
  const app = read('app.js'); assert.match(app, /US_card\(\) \+ TC_house\(\) \+ U_todayCard\('Unlock'\) \+ AD_sys\(\)/); assert.doesNotMatch(app, /TC_house\(\) \+ U_todayCard\('Unlock'\) \+ AD_shortcuts\(\)/);
});

for (const role of MONEY) {
  test('row 2 + 3 Money page (' + role + ', board R6MMoney): In Money rows, then Log money; Transactions to review and Ops for owner and admin', async () => {
    const ld = modLoader(), app = await go(role, '#money', {}, { winInit: ld.winInit });
    const m = ld.mounts.find((x) => x.global === 'MN_Money'); assert.ok(m, role + ': the Money module mounts');
    const inm = m.o.inMoney(); const t = titles(inm.html);
    assert.deepEqual(t.filter((x) => !/Transactions|Ops/.test(x)), ['Bills', 'Expenses', 'Pay and expenses'].concat(role === 'finance' ? [] : ['Pay rates']), role);
    assert.equal(/Transactions to review/.test(inm.html) && /href="#money\/ops"/.test(inm.html), role !== 'finance', role + ': Manage parts for owner and admin only');
    assert.match(inm.html, /href="#money\/review"|^((?!money\/review).)*$/s); assert.equal(inm.review, 2, role + ': 2 expenses to review');
    assert.match(inm.html, /Pay and expenses<\/span><span class="s">1 request waiting \u00b7 \u20b11,150/);
    // the module draws them above Log money
    const win = { CS, ICON: (n) => '<svg data-i="' + n + '"></svg>' }; win.window = win; vm.runInContext(read('money/MN_money.js'), vm.createContext(win));
    const box = { innerHTML: '', addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
    win.MN_Money.mount(box, { sub: '', propertyId: 'prop-1', navigate() {}, onChange() {}, toast() {}, haptic() {}, payUrl: '', payWait: 1, r6: true, role, inMoney: m.o.inMoney, client: { rpc: () => Promise.resolve({ error: null, data: { ok: true } }) } });
    for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
    const h = box.innerHTML; assert.ok(h.indexOf('In Money') > 0 && h.indexOf('In Money') < h.indexOf('<div class="A_label">Log money</div>'), role + ': In Money, then Log money');
    assert.match(h, /2 to review/); assert.equal((h.match(/Pay and expenses/g) || []).length, 1, role + ': Pay and expenses once');
    assert.match(h, /Pay a bill[^]*Bought stock[^]*Other expense[^]*Reading date[^]*See all/);
  });
}

for (const role of ROLES) {
  test('row 3 Manage retired (' + role + '): no Manage row; its addresses land on the new homes', async () => {
    const more = view(await go(role, '#more'), 'more'); assert.doesNotMatch(more, /href="#manage"|<span class="t">Manage<\/span>/, role);
    const ld = modLoader(), app = await go(role, '#home', {}, { winInit: ld.winInit });
    const land = { '#manage': '#money', '#manage/today': '#home', '#manage/inquiries': '#bookings', '#manage/bookings': '#bookings/all', '#manage/money': '#money/review', '#manage/ops': '#money/ops' };
    for (const [from, to] of Object.entries(land)) {
      await nav(app, from);
      if (MGR.includes(role)) assert.equal(app.location.hash, to, role + ' ' + from);
      else assert.ok(!/^#manage/.test(app.location.hash) || app.location.hash === '#home', role + ' ' + from + ' -> ' + app.location.hash);
    }
    if (MGR.includes(role)) {
      for (const [hash, only, title] of [['#bookings', ['inquiries', 'bookings'], 'Bookings'], ['#money/review', ['money'], 'Transactions to review'], ['#money/ops', ['ops'], 'Ops'], ['#manage/kpis', ['kpis'], 'Key figures']]) {
        ld.mounts.length = 0; await nav(app, hash === '#bookings' ? '#bookings/all' : hash); await nav(app, hash);
        const m = ld.mounts.filter((x) => x.global === 'N_Manage').pop(); assert.ok(m, role + ' ' + hash + ' mounts Manage'); assert.deepEqual([...m.o.only], only, role + ' ' + hash);
        assert.equal(app.location.hash, hash, role + ': the address stays ' + hash);
        const v = Object.keys(app.els).find((k) => /^v-/.test(k) && app.els[k].innerHTML.includes('<h1 class="ttl">' + title + '</h1>')); assert.ok(v, role + ' ' + hash + ': titled ' + title);
      }
      await nav(app, '#bookings/confirm/b1'); assert.equal(ld.mounts.filter((x) => x.global === 'N_Manage').pop().o.sub, 'confirm/b1', role + ': Confirm on Today opens that booking');
    }
  });
}

test('row 3: the Manage module shows only the tabs it is given; one tab has no tab strip; #bookings/<id> and confirm/<id> open the booking once the list is read', async () => {
  const SRC = read('manage/N_manage.js');
  const load = () => { const win = {}; const ctx = { window: win, localStorage: { getItem: () => null, setItem() {} }, navigator: { onLine: true }, Intl, Date, Promise, JSON, Math, console, setTimeout, clearTimeout, Uint8Array, document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }, history: { replaceState() {} } }; vm.createContext(ctx); vm.runInContext(SRC, ctx); return win.N_Manage; };
  const el = () => ({ html: '', l: {}, set innerHTML(v) { this.html = v; }, get innerHTML() { return this.html; }, addEventListener(t, f) { (this.l[t] ||= []).push(f); }, removeEventListener() {}, querySelector: () => null });
  const client = { rpc: (n) => Promise.resolve(n === 'staff_inquiry_payments_v1' ? { data: BOOKINGS, error: null } : { data: null, error: { code: 'PGRST202', message: 'x' } }), storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'https://s/x' } }) }) } };
  const tick = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
  const M = load(), a = el(), nav = []; M.mount(a, { client, role: 'owner', sub: '', only: ['inquiries', 'bookings'], navigate: (h) => nav.push(h) }); await tick();
  assert.match(a.html, /data-n="inq-open" data-v="b1"/); assert.doesNotMatch(a.html, /data-v="today"|data-v="kpis"|data-v="money"/, 'only Inquiries and Bookings (Bookings shows once its own script is loaded)');
  const b = el(); M.mount(b, { client, role: 'owner', sub: '', only: ['money'], navigate() {} }); await tick(); assert.doesNotMatch(b.html, /class="N_seg/, 'one tab: no tab strip');
  const c = el(); M.mount(c, { client, role: 'owner', sub: 'confirm/b1', only: ['inquiries', 'bookings'], navigate() {} }); await tick(); assert.match(c.html, /role="dialog"[^]*Mark Cruz/, 'Confirm opens the confirm sheet of that booking');
  const d = el(); M.mount(d, { client, role: 'owner', sub: 'b2', only: ['inquiries', 'bookings'], navigate() {} }); await tick(); assert.match(d.html, /role="dialog"[^]*Ben Cruz/, 'Review opens that booking');
  const e = el(); M.mount(e, { client, role: 'owner', sub: 'all', only: ['inquiries', 'bookings'], navigate() {}, tabHash: (t) => '#x/' + t }); await tick(); assert.doesNotMatch(e.html, /aria-selected="true" data-n="tab" data-v="inquiries"/, '#bookings/all opens Bookings');
  const f = el(), fn = []; M.mount(f, { client, role: 'owner', sub: '', navigate: (h) => fn.push(h) }); await tick(); assert.match(f.html, /data-v="today"/, 'no only: the old six tabs, as before');
  assert.match(read('app.js'), /bookings: \{ src: 'manage\/N_manage\.js'[^\n]*only: \['inquiries', 'bookings'\], back: '#more'/);
});

for (const role of ['owner', 'admin', 'finance', 'cleaner']) { // supplies has Today and Inventory only (no More)
  test('rows 2-6 More (' + role + ', board R6MMore): Bookings beside Guests, one Cassy row, one Money row, Admin dashboard, one Help row', async () => {
    const h = view(await go(role, '#more'), 'more'), t = titles(h);
    assert.ok(!t.includes('Templates') || role === 'cleaner' || role === 'supplies' || !CS.canDraftReply(role), role + ': Templates is inside Cassy');
    assert.ok(!t.includes('Cassy reply') && !t.includes('Manage') && !t.includes('Log money') && !t.includes('Pay rates') && !t.includes('Expenses') && !t.includes('Cassy · Telegram OPS') && !t.includes('Cascade Manual'), role + ': ' + t.join(', '));
    assert.match(h, /href="#help"[^]*<span class="t">Help<\/span><span class="s">Manual, guides, What\u2019s new and the tour<\/span>/, role + ': one Help row');
    if (MGR.includes(role)) {
      assert.ok(t.indexOf('Guests') >= 0 && t.indexOf('Bookings') === t.indexOf('Guests') + 1, role + ': Bookings beside Guests');
      assert.match(h, /href="#bookings"[^]*Reservations and payments \u00b7 3 to confirm/, role);
      assert.match(h, /href="#reply"[^]*<span class="t">Cassy<\/span><span class="s">Draft a reply, templates, Telegram and ChatGPT<\/span>/, role);
    }
    if (MONEY.includes(role)) {
      assert.match(h, new RegExp('href="#money"[^]*<span class="t">Money</span><span class="s">Log money, Bills, Expenses, Pay and expenses' + (role === 'finance' ? '' : ', Pay rates') + '</span>'), role); /* finance has no Pay rates row in Money */
      assert.match(h, /href="#hub"[^]*Accounting, pricing, audit log, staff access/, role);
      assert.match(h, /<span class="AD_mh">Money, Inventory</, role + ': the group line names the board rows');
    }
    if (role === 'finance') assert.match(h, /Bookings to confirm/, 'finance keeps the dashboard pending bookings');
  });
}

test('row 4 Admin dashboard (board R6MHub): Accounting, Pricing, Audit log and staff access only; every other dashboard route stays valid', async () => {
  for (const role of MONEY) {
    const h = view(await go(role, '#hub'), 'hub');
    assert.match(h, /<h1 class="ttl">Admin dashboard<\/h1>/); assert.doesNotMatch(h, /Already in this app|Dashboard pages the app does not have/, role);
    const groups = [...h.matchAll(/<div class="A_label">([^<]+)<\/div>/g)].map((m) => m[1]); assert.deepEqual(groups, role === 'finance' ? ['Accounting', 'Pricing'] : ['Accounting', 'Pricing', 'Audit log and staff access'], role);
    assert.doesNotMatch(h, /<span class="t">(Bookings|Inquiries|Guests|Search|Stock counts|Cleaning|Work orders|Insights|System health)<\/span>/, role);
  }
  for (const r of ['bookings', 'bookings/inquiries', 'guests', 'search', 'inventory/counts', 'operations/work-orders', 'insights', 'settings/health', 'finance', 'pricing/advisor', 'settings/audit']) assert.ok(CS.A_hubRouteOk(r), r);
  assert.deepEqual(CS.A_hubGroups('cleaner'), []);
});

for (const role of ROLES) {
  test('row 6 Help page (' + role + ', board R6MHelp): the guides, What\u2019s new and the tour on one page; the search finds manual pages', async () => {
    const idx = JSON.parse(read('manual/index.json'));
    const app = await go(role, '#help', {}, { ctxExtra: {}, winInit: (w) => { w.fetch = (u) => Promise.resolve(/manual\/index\.json/.test(u) ? { ok: true, json: () => Promise.resolve(idx) } : { ok: false }); } });
    const h = view(app, 'help'); assert.match(h, /<h1 class="ttl">Help<\/h1>/); assert.match(h, /href="#more"/);
    for (const t of ['Cascade Manual', 'Quick guide', 'Guest tiers guide', 'What\u2019s new', 'Show the tour']) assert.ok(h.includes('<span class="t">' + t + '</span>'), role + ': ' + t);
    assert.match(h, /data-act="whatsnew"/); assert.match(h, /data-act="tour-open"/); assert.match(h, /data-act="tiers-open"/);
    assert.match(h, /<label for="hp-q">Search the manual and guides<\/label>/);
    for (const f of app.listeners.input || []) f({ target: { id: 'hp-q', value: 'turnover' } }); await app.flush();
    assert.match(app.els['hp-res'].innerHTML, /href="#door\/manual\/turnover-h"[^]*Do a turnover/, role + ': the manual search finds a page');
  });
}

test('row 6: the manual index is on the site, plain data, every id a safe anchor', () => {
  const idx = JSON.parse(read('manual/index.json')); const list = CS.H_manualIndex(idx);
  assert.ok(list.length >= 30 && list.length === idx.entries.length); assert.ok(list.every((e) => /^[\w.-]{1,80}$/.test(e.id) && e.title));
});

for (const role of ['owner', 'admin', 'finance', 'cleaner']) { // supplies has Today and Inventory only
  test('row 5 Cassy (' + role + ', boards R6MCassy, R6MCassyTpl): one page with Draft a reply and Templates; the channels sit under Templates; old #templates lands there', async () => {
    const ld = modLoader(), app = await go(role, '#reply', {}, { winInit: ld.winInit });
    const r = view(app, 'reply') + app.els['rp-body'].innerHTML;
    assert.match(r, /<h1 class="ttl">Cassy<\/h1>/, role); assert.match(r, /class="LC_seg RP_seg"[^]*href="#reply" aria-pressed="true"[^]*>Draft a reply<[^]*href="#reply\/templates" aria-pressed="false"[^]*>Templates</, role);
    assert.doesNotMatch(r, /How it goes|Copy a link or a detail, then paste it|Cassy writes the drafts in her own voice/, role + ': the How it goes card and help lines left');
    await nav(app, '#reply/templates');
    const t = view(app, 'templates'); assert.ok(ld.mounts.some((x) => x.global === 'T_Templates'), role + ': Templates mounts');
    assert.match(t, /<h1 class="ttl">Cassy<\/h1>/); assert.match(t, /href="#reply\/templates" aria-pressed="true"/); assert.match(t, /<div class="A_label">Channels<\/div>[^]*Cassy \u00b7 Telegram OPS[^]*Open Cassy on ChatGPT/, role);
    assert.equal(/Cassy \u00b7 Telegram Finance/.test(t), role !== 'cleaner', role + ': Finance for the admin layout');
    await nav(app, '#templates');
    if (role === 'cleaner') assert.equal(app.location.hash, '#templates', role + ': the staff Templates address is unchanged');
    else { assert.equal(app.location.hash, '#reply/templates', role + ': old #templates lands on the Cassy page'); }
  });
}

test('row 5: a Templates sub-address (from the inbox) keeps its Back to the thread and no Cassy segment', async () => {
  const ld = modLoader(), app = await go('owner', '#templates/from-inbox/abc', {}, { winInit: ld.winInit });
  assert.equal(app.location.hash, '#templates/from-inbox/abc'); assert.match(view(app, 'templates'), /href="#inbox\/abc"/); assert.doesNotMatch(view(app, 'templates'), /RP_seg/);
});

const CUR = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 5, repeat: true, stay_count: 2, tier: 'returning', notes: '2026-10-01: !! Allergic to feather pillows, please use the foam ones\n2026-10-02: Likes the room cool, AC at 24', id_photo_path: null, guest_id: GID }, o || {});
for (const role of ['owner', 'admin', 'cleaner']) {
  test('rows 7 + 8 Calendar guest card (' + role + ', board R6MCalendar): notes once, under the name; one Edit row; no Note tile, Notes row, Notes card, Edit booking or Add guest details', async () => {
    const app = await go(role, '#calendar/house', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', '2026-10-17', { uid: 'stay-1' })], { current_guest: CUR() }) });
    const h = view(app, 'calendar'), card = h.slice(h.indexOf('id="house"'));
    assert.match(card, /<h3 class="ttl[^"]*">Ana Reyes<\/h3><\/div><\/div><div class="N_card N_under R6B_notes"[^]*Allergic to feather pillows[^]*Likes the room cool/, role + ': the notes right under the name');
    assert.equal((card.match(/Allergic to feather pillows/g) || []).length, 1, role + ': once');
    assert.doesNotMatch(card, /<h3 class="hd">Notes<\/h3>|<span class="G5_t">Notes<\/span>|<span>Note<\/span>|Add guest details|>Edit booking</, role);
    if (MGR.includes(role)) { assert.match(card, /href="#guests\/0a1b2c3d-0000-4000-8000-000000000001\/notes">Edit notes</, role); assert.match(card, /<a class="G5_row" href="#guests\/0a1b2c3d-0000-4000-8000-000000000001"[^>]*>[^]*?<span class="G5_t">Edit<\/span>/, role + ': one Edit row'); }
    else { assert.doesNotMatch(card, /Edit notes|<span class="G5_t">Edit<\/span>/, 'cleaner: notes to read, no edit'); }
  });
}

test('row 7 guest page (boards R6MGuest, R6MGuestEdit): one Edit with Info, People and Booking; Fill from text is in Info; the people are on the page (3.11.0, board GuestAfter: the link reads Edit details, the people row Companions)', () => {
  const G = read('guests/G_guests.js');
  assert.match(G, /data-act="edit"' \+ G_off\(\) \+ '>Edit details<\/button>'/); assert.equal((G.match(/data-act="edit"' \+ G_off\(\) \+ '>/g) || []).length, 1, 'one of them');
  const seg = G.slice(G.indexOf('function G_editSeg()'), G.indexOf('function G_editHtml()'));
  assert.match(seg, /aria-pressed="true">Info<\/button>' \+ people \+ booking/); assert.match(seg, /href="#stay\/' [^\n]*>People<\/a>/); assert.match(seg, /data-act="stay-edit" aria-pressed="false">Booking</);
  assert.match(G, /'Fill from text, screenshot or photo<\/button>'/); assert.match(G, /G_pickLbl\('Replace ID photo', 'replace'/);
  assert.doesNotMatch(G, /addSlot/, 'no second big button at the page bottom');
  assert.match(G, /G_foldRow\('ppl', [^\n]*'People with ' [^\n]* : 'Companions', sub, body, '', 'G_who'\)/); assert.match(G, /'Add a person<\/button>/);
  assert.match(G, /S\.role === 'cleaner' \? '<div class="G_fr">/, 'Edit booking left This stay for owner and admin (it is Edit, Booking)');
});

test('row 9 + 10 cleaner Today (boards R6MCleaner, R6MProblem): Report a problem opens in the app; Send saves it through report-problem (Needs you and the team group); one pay button', async () => {
  const PAYC = { error: null, data: { ok: true, sessions: [{ id: 's1', date: '2026-10-14', type: 'turnover', base: 1335, transport: 0, guest: 'Ana' }], claims: [] } };
  const app = await go('cleaner', '#home', { staff_pay_candidates_v1: () => PAYC, staff_pay_my_requests_v1: () => ({ error: null, data: { ok: true, requests: [] } }) },
    { fnHandlers: { 'report-problem': () => ({ data: { ok: true, id: 'wo-1', created: true, posted: true }, error: null }) } });
  const h = view(app, 'home');
  assert.match(h, /data-act="ireq-open">[^]*Need supplies\?<\/button><button class="btn btn-secondary btn-block S7_need" type="button" data-act="prob-open" aria-haspopup="dialog">[^]*Report a problem<\/button>/);
  assert.doesNotMatch(h, /S7_link|>Open your pay page</, 'one pay button');
  await app.click({ 'data-act': 'prob-open' });
  const s = app.els['cs-body'].innerHTML;
  assert.match(s, /<h2 class="ttl" id="cs-h" tabindex="-1">Report a problem<\/h2>/); assert.match(s, /<label for="pb-t">What is wrong\?<\/label><textarea/); assert.match(s, /role="switch" data-act="prob-block" aria-checked="false"/);
  assert.match(s, /<button class="btn btn-primary btn-block PB_send" type="button" data-act="prob-send" aria-disabled="true">/, 'Send waits for the words');
  assert.match(s, /id="pb-file" type="file"[^]*>Add a photo|Add a photo<input class="sr" id="pb-file"/, 'a cleaner can add a photo');
  assert.match(s, /Goes to Needs you and the team Telegram group/);
  for (const f of app.listeners.input || []) f({ target: { id: 'pb-t', value: 'Bathroom fan is very noisy' } }); await app.click({ 'data-act': 'prob-block' });
  assert.doesNotMatch(app.els['cs-body'].innerHTML, /aria-disabled="true"[^>]*>[^<]*<[^>]*>[^<]*Send/);
  await app.click({ 'data-act': 'prob-send' }); await app.flush(); await app.flush();
  const sent = app.calls.filter((c) => c[0] === 'fn:report-problem');
  assert.equal(sent.length, 1, 'one call');
  assert.deepEqual({ ...sent[0][1], key: undefined }, { propertyId: sent[0][1].propertyId, text: 'Bathroom fan is very noisy', blocks: true, photoPath: null, key: undefined });
  assert.match(sent[0][1].key, /^[A-Za-z0-9_-]{16,120}$/, 'a key the server takes');
  assert.match(app.els['cs-toast'].innerHTML + app.els['cs-toast'].textContent, /Sent\. It is on Needs you and in the team group\./);
  assert.equal(app.els['cal-sheet'].getAttribute('aria-hidden'), 'true', 'the sheet closed');
});

test('row 9 (board R6MProblem): when report-problem cannot take it, the old way stays: copy it and open the team group', async () => {
  const app = await go('cleaner', '#home', {}, { fnHandlers: { 'report-problem': () => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code' } }) } });
  await app.click({ 'data-act': 'prob-open' });
  for (const f of app.listeners.input || []) f({ target: { id: 'pb-t', value: 'Dryer will not start' } });
  await app.click({ 'data-act': 'prob-send' }); await app.flush(); await app.flush();
  const s = app.els['cs-body'].innerHTML;
  assert.match(s, /It did not send\. Copy it and post it in the team group\./);
  assert.match(s, /<a data-act="prob-copy" data-copy="Problem: Dryer will not start" class="btn btn-primary btn-block PB_copy" href="[^"]+"/);
});

test('row 9 (board R6MProblem): Report a problem names no staff member and keeps one key per sheet', () => {
  const src = read('app.js'), body = src.slice(src.indexOf('function PB_copy'), src.indexOf('function S7_staffBody'));
  assert.match(body, /sb\.functions\.invoke\('report-problem'/);
  assert.match(body, /if \(!S\.pbKey\) S\.pbKey = /, 'a second tap never sends twice');
  assert.doesNotMatch(body, /Honey|Lloyd|Marifel|Mama/);
});

test('row 10: the cleaner pay card has one button: Ask for while something is left, else Open your pay page', () => {
  const app = read('app.js'), at = app.indexOf('function S7_payRow'), body = app.slice(at, app.indexOf('function S7_payPut'));
  assert.match(body, /m\.toAsk > 0 \? '<a class="btn btn-primary btn-block" href="' \+ esc\(H_payUrl\(\)\) \+ '">' \+ esc\('Ask for ' \+ A_peso\(m\.toAsk\)\) \+ '<\/a>' : lau \? '' : '<a class="btn btn-secondary btn-block" href="' \+ esc\(H_payUrl\(\)\) \+ '">Open your pay page<\/a>'/);
  assert.doesNotMatch(body, /S7_link/);
});

test('row 11 supplies Today (board R6MSupplies): Need supplies? is hidden; Tell admin what to buy opens the same request list', async () => {
  const h = view(await go('supplies', '#home', { staff_pay_candidates_v1: () => ({ error: null, data: { ok: true, sessions: [], claims: [] } }) }), 'home');
  assert.doesNotMatch(h, /Need supplies\?/); assert.match(h, /data-act="ireq-open">[^]*Tell admin what to buy<\/button>/); assert.doesNotMatch(h, /prob-open/, 'supplies: no Report a problem on this board');
});

for (const role of MONEY) {
  test('T2 Pay and expenses (' + role + ', board R6MPayFor): a waiting request lists what it pays, one line each with its amount', async () => {
    const h = view(await go(role, '#payex', { staff_pay_history_v1: () => ({ error: null, data: { ok: true, open: [REQ], requests: [] } }) }), 'payex');
    assert.match(h, /<ul class="R6B_for num" aria-label="What it pays"><li>Cleaning fee \u00b7 stay 12 to 15 Oct \u00b7 \u20b1500<\/li><li>Transport \u00b7 15 Oct \u00b7 \u20b175<\/li><li>Mid-stay clean \u00b7 14 Oct \u00b7 \u20b1500<\/li><li>Dish soap \u00b7 receipt \u00b7 \u20b175<\/li><\/ul>/, role);
  });
}

const OLD = ['#home', '#more', '#manage', '#manage/today', '#manage/inquiries', '#manage/money', '#manage/kpis', '#manage/bookings', '#manage/ops', '#money', '#bills', '#expenses', '#payrates', '#payex', '#templates', '#reply', '#hub', '#search', '#help', '#bookings', '#bookings/all', '#money/review', '#money/ops', '#stock', '#calendar', '#reports', '#guests'];
for (const role of ROLES) {
  test('every old and new address lands somewhere sensible (' + role + ')', async () => {
    const ld = modLoader(), app = await go(role, '#home', {}, { winInit: (w) => { ld.winInit(w); w.fetch = () => Promise.resolve({ ok: false }); } });
    for (const h of OLD) {
      await nav(app, h);
      const shown = Object.keys(app.els).filter((k) => /^v-/.test(k) && app.els[k].innerHTML && /<h1 class="ttl">|A_hero|A_body/.test(app.els[k].innerHTML));
      assert.ok(shown.length, role + ' ' + h + ': a screen is drawn (' + app.location.hash + ')');
      assert.ok(/^#[a-z]/.test(app.location.hash) || app.location.hash === h, role + ' ' + h + ' -> ' + app.location.hash);
      if (/^#manage(\/(today|inquiries|money|bookings|ops))?$/.test(h)) assert.doesNotMatch(app.location.hash, /^#manage(\/(?!kpis)|$)/, role + ' ' + h + ': Manage is retired');
    }
  });
}

test('set B house rules: the new CSS uses tokens only, 44 px taps, type tokens; the known-address list and the views carry the new screens', () => {
  const css = read('styles.css'), b = css.slice(css.indexOf('/* 3.10.0 round 6 set B'));
  assert.ok(b.length > 50); assert.doesNotMatch(b, /#[0-9a-f]{3,6}\b|rgb\(|font-size: \d/); assert.match(b, /\.AD_bkb \{ min-height: 44px/); assert.match(css, /\.LC_seg > button, \.LC_seg > a \{[^}]*min-height: 44px/); /* 3.11.0: the one switch style */
  const app = read('app.js'); assert.match(app, /'payex', 'help', 'bookings', 'mreview', 'mops'\]/); assert.match(app, /reports\|payex\|help\|bookings\)\/\.test\(location\.hash\)/);
  const idx = read('index.html'); for (const v of ['help', 'bookings', 'mreview', 'mops']) assert.ok(idx.includes('id="v-' + v + '"'), v);
  assert.doesNotMatch(app.slice(app.indexOf('function PB_sheet'), app.indexOf('function S7_staffBody')), /Honey|Lloyd|Marifel|Mama/, 'no staff name in the new code');
});
