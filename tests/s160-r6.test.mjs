// Staff 3.9.3 (round 6, boards R6TodayClosed, R6Today, R6Pay, R6PayItem, R6PayPaid, R6More, R6Calendar, R6Staff, R6Supplies; owner approval 22 Dec, his pick
// "Today and more"): the name line saves in place, Needs you is closed unless a pay request or a red item waits, Pay and expenses (from the Today Pay staff tile and
// More > Money), and the 12 visual fixes. Every role: owner, admin, finance, cleaner, supplies. The server functions are faked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY, NOTICES_RAW } from './_a_harness.mjs';

const ROLES = ['owner', 'admin', 'finance', 'cleaner', 'supplies'];
const MONEY = ['owner', 'admin', 'finance'];
const ME = '99999999-9999-4999-8999-999999999999';
const NAMES = (extra) => () => ({ error: null, data: { ok: true, people: [{ user_id: 'u-owner', role: 'owner', display_name: null, needs_name: true }, { user_id: 'u-admin2', role: 'admin', display_name: null, needs_name: true },
  { user_id: ME, role: 'admin', display_name: null, needs_name: true }, { user_id: 'u-sup', role: 'supplies', display_name: null, needs_name: true }, { user_id: 'u-cl', role: 'cleaner', display_name: 'Cleo Clean' }].concat(extra || []) } });
const NAMED = () => ({ error: null, data: { ok: true, people: [{ user_id: 'u-cl', role: 'cleaner', display_name: 'Cleo Clean' }, { user_id: 'u-sup', role: 'supplies', display_name: 'Lana Wash' }, { user_id: 'u-owner', role: 'owner', display_name: 'Oona Owner' }] } });
const REQ = (o) => Object.assign({ id: 'q1', ref: 'Q1REF', status: 'requested', payee_name: 'Cleo Clean', total: 1150, created_at: '2026-10-15T01:12:00Z',
  lines: [{ kind: 'clean', date: '2026-10-12', type: 'turnover', amount: 575, transport: 75, guest: 'Ana Reyes' }, { kind: 'clean', date: '2026-10-15', type: 'turnover', amount: 500, guest: 'Ben Cruz' }, { kind: 'claim', date: '2026-10-14', description: 'dish soap', amount: 75 }] }, o || {});
const PAID = (o) => Object.assign({ id: 'q0', ref: 'Q0REF', status: 'paid', payee_name: 'Cleo Clean', total: 1725, created_at: '2026-10-09T01:00:00Z', paid_at: '2026-10-10T08:40:00Z', paid_by_name: 'Adam Admin', bank_reference: 'BANK-777', has_proof: true,
  lines: [{ kind: 'clean', date: '2026-10-09', type: 'turnover', amount: 575 }] }, o || {});
const UNREQ = [{ payee_user_id: 'u-sup', payee_name: 'Lana Wash', total: 575, sessions: [{ id: 's1', date: '2026-10-13', type: 'supplies', base: 575 }], claims: [] }];
const LIST = (reqs) => () => ({ error: null, data: { ok: true, requests: reqs, unrequested: UNREQ } });
const MISSING = () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null });
const HIST = (o) => (a) => ({ error: null, data: Object.assign({ ok: true, month: a.p_month, open: [REQ()], requests: a.p_month === '2026-10-01' ? [PAID({ proof_path: 'cleaning-photos/proof-q0.jpg', lines: [{ kind: 'clean', date: '2026-10-09', type: 'turnover', amount: 575 }, { kind: 'claim', date: '2026-10-09', description: 'bleach', amount: 60, receipt_path: 'x/rc.jpg' }] })] : [PAID({ id: 'q-9', ref: 'Q9REF', total: 900, paid_at: '2026-09-20T03:00:00Z' })] }, o || {}) });
const EXP = (a) => ({ error: null, data: { ok: true, rows: a.p_filter === 'review'
  ? [{ id: 'e7', date: '2026-10-14', amount: 320, status: 'pending_review', title: 'Hardware: bulbs', by: 'Lana', created_at: '2026-10-14T02:00:00Z' }]
  : [{ id: 'e5', date: '2026-10-08', amount: 2140, status: 'confirmed', title: 'Electricity bill', method: 'gcash', created_at: '2026-10-08T02:00:00Z' },
    { id: 'e6', date: '2026-10-09', amount: 575, status: 'confirmed', source: 'cleaner_fee', title: 'Cleaning fee', notes: 'Cleaning fee - Cleo, 2026-10-09, Turnover. Pay request Q0REF.', created_at: '2026-10-10T08:41:00Z' }] } });
const H = (role, over) => baseHandlers(role, Object.assign({ staff_names_v2: NAMES(), staff_pay_admin_list_v1: LIST([REQ(), PAID()]), staff_pay_history_v1: HIST(), expenses_screen_v1: EXP }, over || {}));
const go = (role, hash, over, extra) => boot(Object.assign({ role, hash, handlers: H(role, over), user: { id: ME } }, extra || {}));
const view = (app, v) => app.els['v-' + v].innerHTML;
const nav = async (app, hash) => { app.location.hash = hash; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); await app.flush(); };
const nyCard = (h) => { const i = h.indexOf('id="NY_card"'); return i < 0 ? '' : h.slice(i, h.indexOf('</details>', i)); };
const ssStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };
const toggle = (app, open) => { for (const f of app.listeners.toggle) f({ target: { id: 'NY_card', open, classList: { contains: (k) => k === 'NY_card' }, getAttribute: () => null } }); };

// ------------------------------------------------------------------------------------------------ pure helpers
test('R6 helpers: the red keys, the open rule, who may name, the grey line, what a request pays', () => {
  const att = { sections: [{ key: 'risk', rows: [{ id: 'r1' }] }, { key: 'clash', rows: [{ id: 'c-near', near: true }, { id: 'c-far', near: false }] }, { key: 'overdue', rows: [{ id: 't1' }] }, { key: 'find', rows: [{ id: 'f1', red: true }, { id: 'f2' }] }, { key: 'inbox', rows: [{ id: 'i' }] }] };
  assert.deepEqual(CS.R6_nyRed(att), ['risk:r1', 'clash:c-near', 'overdue:t1', 'sys:f1'], 'at risk, a clash within 3 days, overdue, a red system check; never a far clash or a chat');
  const sig = CS.R6_nySig(['q1'], ['risk:r1']);
  assert.equal(CS.R6_nyAuto([], null), false, 'nothing red or waiting: closed');
  assert.equal(CS.R6_nyAuto(sig, null), true, 'a pay request or a red item: open');
  assert.equal(CS.R6_nyAuto(sig, sig.join('|')), false, 'closed by the person with these keys: stays closed');
  assert.equal(CS.R6_nyAuto(CS.R6_nySig(['q1', 'q2'], ['risk:r1']), sig.join('|')), true, 'a new pay request opens it again');
  assert.equal(CS.R6_mayName('me', 'owner', { user_id: 'x', role: 'owner' }), true);
  assert.equal(CS.R6_mayName('me', 'admin', { user_id: 'x', role: 'owner' }), false, 'an admin never names an owner');
  assert.equal(CS.R6_mayName('me', 'admin', { user_id: 'x', role: 'admin' }), false, 'nor another admin');
  assert.equal(CS.R6_mayName('me', 'admin', { user_id: 'me', role: 'admin' }), true, 'but names their own account');
  assert.equal(CS.R6_mayName('me', 'admin', { user_id: 'x', role: 'supplies' }), true);
  for (const r of ['finance', 'cleaner', 'supplies']) assert.equal(CS.R6_mayName('me', r, { user_id: 'me', role: r }), false, r + ' names nobody here');
  assert.equal(CS.R6_needGrey({ role: 'owner' }), 'Owner account'); assert.equal(CS.R6_needGrey({ role: 'laundry', login: 'mama' }), 'Supplies \u00b7 mama');
  assert.equal(CS.R6_what(REQ()), '2 cleans, 1 expense'); assert.equal(CS.R6_what(UNREQ[0]), '1 supplies run');
  assert.deepEqual(CS.NY_line({ pay: 2, report: 1, heads: 2, names: 2 }), { count: 7, line: '2 pay requests, report, 2 notices and 2 names' }, 'the board R6Today line');
  assert.deepEqual(CS.NY_line({ report: 1, heads: 2, names: 1 }), { count: 4, line: 'Report, 2 notices and a name' }, 'the board R6TodayClosed line');
  assert.equal(CS.R6_feeRef({ source: 'cleaner_fee', notes: 'Cleaning fee - X. Pay request Q0REF.' }), 'Q0REF'); assert.equal(CS.R6_feeRef({ source: 'manual', notes: 'Pay request Q0REF.' }), null);
  const lines = CS.R6_lines(REQ());
  assert.deepEqual(lines.map((l) => [l.title, l.sub, l.amount]), [['Turnover', '12 Oct \u00b7 before Ana', 500], ['Transport', '12 Oct', 75], ['Turnover', '15 Oct \u00b7 before Ben', 500], ['Expense: dish soap', '14 Oct', 75]], 'the board R6PayItem lines');
});

test('R6 groups: Waiting counts real requests only, To review and Not asked sit outside the total, Paid is the month without the ledger rows a request wrote', () => {
  const g = CS.R6_groups(LIST([REQ(), PAID()])().data, HIST()({ p_month: '2026-10-01' }).data, EXP({}).data.rows, EXP({ p_filter: 'review' }).data.rows, '2026-10');
  assert.deepEqual(g.waiting.map((x) => x.id), ['q1']); assert.equal(g.waitingTotal, 1150, 'only the pay request');
  assert.deepEqual(g.review.map((x) => x.id), ['e7']); assert.deepEqual(g.notAsked.map((x) => x.who), ['Lana Wash']);
  assert.deepEqual(g.paid.map((x) => x.id), ['q0', 'e5'], 'newest first; the Cleaning fee row of Q0REF is the request already');
  assert.equal(g.paidTotal, 1725 + 2140);
  const old = CS.R6_groups(LIST([REQ(), PAID()])().data, null, EXP({}).data.rows, [], '2026-10');
  assert.equal(old.history, false); assert.deepEqual(old.paid.map((x) => x.id), ['q0', 'e5'], 'an older server: the 14 days the list keeps, still no double count');
  assert.deepEqual(CS.R6_groups(LIST([PAID()])().data, null, [], [], '2026-09').paid, [], 'a request paid in October is not in September');
});

// ------------------------------------------------------------------------------------------------ 1 · the name line
test('item 1 (every role): the name row holds the field and Save, only for the accounts this person may name; the grey line says the kind of account', async () => {
  for (const role of ROLES) {
    const h = view(await go(role, '#home'), 'home'), card = nyCard(h);
    const rows = [...card.matchAll(/<input class="R6_ni" id="r6n-([^"]+)"/g)].map((m) => m[1]);
    if (role === 'owner') assert.deepEqual(rows, ['u-owner', 'u-admin2', ME, 'u-sup'], 'owner: every account with no name');
    else if (role === 'admin') assert.deepEqual(rows, [ME, 'u-sup'], 'admin: their own account and the staff accounts, never an owner or another admin');
    else assert.deepEqual(rows, [], role + ': no name rows');
    assert.doesNotMatch(h, /Add a name for this account/, role + ': the old link row is gone');
    if (role === 'owner') {
      assert.match(card, /placeholder="Name this account"[^>]*value=""><span class="s">Owner account<\/span><\/span><button class="btn btn-primary R6_ns" id="r6s-u-owner" type="button" data-act="r6-name" data-uid="u-owner" disabled>Save<\/button>/, 'Save is off while the field is empty');
      assert.match(card, /<span class="s">Supplies account<\/span>/);
    }
  }
  const css = read('styles.css');
  assert.match(css, /\.R6_ni \{[^}]*min-height: 44px;[^}]*font: 400 1rem\/1\.3/, 'the field is 1rem (16 px, no zoom) and 44 px tall'); assert.match(css, /\.R6_ns \{[^}]*min-height: 44px/);
});

test('item 1: typing turns Save on; one tap sends staff-users update with the name only; a refusal says so; a save reads the names again and the row leaves', async () => {
  for (const role of ['owner', 'admin']) {
    let named = false;
    const fn = { 'staff-users': (b) => (b.name === 'Fail Me' ? { data: { ok: false, error: 'owner_only' }, error: null } : (named = true, { data: { ok: true }, error: null })) };
    const app = await go(role, '#home', { staff_names_v2: () => (named ? NAMED() : NAMES()()) }, { fnHandlers: fn });
    app.input('r6n-u-sup', 'Fail Me'); await app.click({ 'data-act': 'r6-name', 'data-uid': 'u-sup' }); await app.flush();
    assert.deepEqual(app.calls.filter((c) => c[0] === 'fn:staff-users').pop()[1], { action: 'update', userId: 'u-sup', name: 'Fail Me' }, role + ': update, the user id and the name only');
    assert.match(view(app, 'home'), /<span class="R6_nerr" role="alert">That did not save\. Try again\.<\/span>/, role + ': a refusal says so');
    assert.match(view(app, 'home'), /id="r6n-u-sup"[^>]*value="Fail Me"/, role + ': the typed name stays');
    app.input('r6n-u-sup', '  Mama Ana  '); await app.click({ 'data-act': 'r6-name', 'data-uid': 'u-sup' }); await app.flush(); await app.flush();
    assert.deepEqual(app.calls.filter((c) => c[0] === 'fn:staff-users').pop()[1], { action: 'update', userId: 'u-sup', name: 'Mama Ana' }, role + ': the name is trimmed');
    assert.ok(app.calls.filter((c) => c[0] === 'staff_names_v2').length >= 2, role + ': the names are read again');
    assert.doesNotMatch(view(app, 'home'), /class="R6_ni"/, role + ': every account has a name now, so no row is left');
  }
  const app = await go('owner', '#home'); await app.click({ 'data-act': 'r6-name', 'data-uid': 'u-sup' }); await app.flush();
  assert.equal(app.calls.filter((c) => c[0] === 'fn:staff-users').length, 0, 'an empty name is never sent');
});

// ------------------------------------------------------------------------------------------------ 2 · Needs you
const QUIET_NAMES = { staff_names_v2: NAMED };
test('item 2 (owner, admin, finance): closed by default; open by itself for a waiting pay request, the pay requests first inside, one row each with its own Pay', async () => {
  for (const role of MONEY) {
    const closed = view(await go(role, '#home', Object.assign({ staff_pay_admin_list_v1: LIST([PAID()]) }, QUIET_NAMES)), 'home');
    assert.match(closed, /<details class="card glass A_card F_span NY_card" id="NY_card">/, role + ': the notices wait, but nothing red: closed');
    assert.doesNotMatch(closed, /P_alert/, role + ': no pay card above Needs you');
    const two = [REQ(), REQ({ id: 'q2', payee_name: 'Lana Wash', total: 600, created_at: '2026-10-15T03:05:00Z', lines: [{ kind: 'supplies', date: '2026-10-14', amount: 600 }] })];
    const h = view(await go(role, '#home', Object.assign({ staff_pay_admin_list_v1: LIST(two) }, QUIET_NAMES)), 'home'), card = nyCard(h);
    assert.match(h, /<details class="card glass A_card F_span NY_card" id="NY_card" open>/, role + ': a pay request opens it');
    assert.ok(card.indexOf('R6_pay') > 0 && card.indexOf('R6_pay') < card.indexOf('B_card'), role + ': the pay requests come first inside');
    assert.match(card, /Pay requests · since 9:12 am<\/span><b class="R6_payt">2 waiting · <span class="num">₱1,750<\/span>/, role);
    assert.match(card, /<span class="t">Cleo · <span class="num">₱1,150<\/span><\/span>/, role + ': the registered name, a title kept with it');
    assert.match(card, /2 cleans, 1 expense · 9:12 am[^]*<a class="btn btn-primary R6_pbtn" href="#payex\/q\/q1"[^>]*>Pay<\/a>/, role + ': its own Pay opens that request');
    assert.match(card, /1 supplies run · 11:05 am[^]*href="#payex\/q\/q2"/, role);
    const n = +card.match(/id="NY_n" aria-label="[^"]*">(\d+)</)[1], pill = +h.match(/<span class="E_lbl">(\d+) · Needs you<\/span>/)[1];
    assert.equal(n, 4, role + ': two pay requests and two notices'); assert.equal(pill, n, role + ': one count rule');
    assert.match(card, /<span id="NY_pre">2 are urgent<\/span>/, role + ': 3.11.0 (board TodayAfter)');
  }
  assert.match(read('styles.css'), /\.R6_pbtn \{[^}]*min-height: 44px/, 'Pay is a 44 px tap');
});

test('item 2: a red item opens it (an overdue task, a clash within 3 days); closed by the person it stays closed this visit until a new pay request comes', async () => {
  const overdue = { tasks_list_v1: () => ({ error: null, data: { ok: true, manager: true, today: TODAY, tasks: [{ source: 'follow_up_tasks', id: 't1', kind: 'reminder', title: 'Fix the gate latch', priority: 'normal', status: 'open', due_at: '2026-10-12T09:00:00Z', mine: true, blocks_arrival: false, detail: null, assignee_label: null, created_at: '2026-10-01T00:00:00Z' }] } }) };
  for (const role of ['owner', 'admin']) {
    const h = view(await go(role, '#home', Object.assign({ staff_pay_admin_list_v1: LIST([]) }, QUIET_NAMES, overdue)), 'home');
    assert.match(h, /id="NY_card" open>/, role + ': an overdue task opens it');
  }
  const clash = { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-16', '2026-10-18', { uid: 'a' }), stayRow('Ben Cruz', '2026-10-17', '2026-10-19', { uid: 'b' })]) };
  assert.match(view(await go('owner', '#home', Object.assign({ staff_pay_admin_list_v1: LIST([]) }, QUIET_NAMES, clash)), 'home'), /id="NY_card" open>/, 'a clash within 3 days opens it');
  const ss = ssStore(); let reqs = [REQ()];
  const app = await go('owner', '#home', Object.assign({ staff_pay_admin_list_v1: () => LIST(reqs)() }, QUIET_NAMES), { ss });
  assert.match(view(app, 'home'), /id="NY_card" open>/);
  toggle(app, false); assert.equal(ss.m.cs_ny_closed_v1, 'pay:q1', 'the keys it was closed with, for this visit');
  await app.click({ 'data-act': 'refresh' }); await app.flush();
  assert.match(view(app, 'home'), /<details class="card glass A_card F_span NY_card" id="NY_card">/, 'closed by the person: stays closed after a refresh');
  reqs = [REQ(), REQ({ id: 'q2' })]; await app.click({ 'data-act': 'refresh' }); await app.flush(); await app.flush();
  assert.match(view(app, 'home'), /id="NY_card" open>/, 'a new pay request opens it again');
  toggle(app, true); assert.equal(ss.m.cs_ny_closed_v1, undefined, 'opened by the person: the closed note goes');
});

test('item 2 (cleaner, supplies): no Needs you and no pay rows on the staff Today', async () => {
  for (const role of ['cleaner', 'supplies']) {
    const h = view(await go(role, '#home'), 'home');
    assert.doesNotMatch(h, /id="NY_card"|R6_pay|R6_ni|href="#payex/, role);
  }
});

// ------------------------------------------------------------------------------------------------ 3 · Pay and expenses
test('item 3 (owner, admin, finance): the Today tile and More > Money open Pay and expenses; Waiting, To review, Not asked (muted) and Paid with month arrows', async () => {
  for (const role of MONEY) {
    const app = await go(role, '#home');
    assert.match(view(app, 'home'), /<a class="rowi AD_owed" href="#payex">[^]*?<span class="t">Pay and expenses<\/span>/, role + ': 3.10.0 (board R6MTodayAdmin), the House row opens the new screen (the tile left)');
    await nav(app, '#more');
    assert.match(view(app, 'more'), new RegExp('<a class="rowi" href="#money">[^]*<span class="t">Money<\/span><span class="s">Log money, Bills, Expenses, Pay and expenses' + (role === 'finance' ? '' : ', Pay rates') + '<\/span>'), role + ': 3.10.0 (board R6MMore), More > Money, the Pay and expenses row is on the Money page');
    assert.doesNotMatch(view(app, 'more'), /pay\/admin\.html/, role + ': the old Pay staff row left More');
    await nav(app, '#payex');
    const h = view(app, 'payex');
    assert.match(h, /<a class="iconbtn" href="#more" aria-label="Back">[^]*<h1 class="ttl">Pay and expenses<\/h1>/, role + ': Back goes where it came from');
    assert.match(h, /data-k="waiting" aria-pressed="false">Waiting<\/button><button type="button" data-act="px-tab" data-k="paid" aria-pressed="false">Paid<\/button><button type="button" data-act="px-tab" data-k="all" aria-pressed="true">All/, role);
    assert.match(h, /<span class="cap up">Waiting<\/span><b class="num R6_tw">₱1,150<\/b>[^]*<span class="cap up">Paid in October<\/span><b class="num R6_tp">₱3,865<\/b>/, role + ': Waiting counts the request only; Paid is the month');
    const order = ['aria-label="Waiting"', 'aria-label="To review"', 'aria-label="Not asked"', 'aria-label="Paid in October 2026"'].map((k) => h.indexOf(k));
    assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), role + ': the board order');
    assert.match(h, /href="#payex\/q\/q1"[^]*<span class="t">Cleo Clean<\/span><ul class="R6B_for num" aria-label="What it pays"><li>Cleaning fee · check-out 12 Oct · ₱500<\/li><li>Transport · 12 Oct · ₱75<\/li><li>Cleaning fee · check-out 15 Oct · ₱500<\/li><li>dish soap · 14 Oct · ₱75<\/li><\/ul><span class="s num">2 cleans, 1 expense · 15 Oct<\/span><\/span><b class="R6_amt num">₱1,150<\/b>/, role + ': who, what it pays line by line (3.10.0, board R6MPayFor), when, how much');
    assert.match(h, /href="#expenses\/row\/2026-10\/e7"[^]*Hardware: bulbs<\/span><span class="s num">Lana · 14 Oct/, role + ': an expense to review opens its own detail');
    assert.match(h, /<div class="F_group R6_muted"><div class="A_label">Not asked<\/div>[^]*pay\/admin\.html\?u=u-sup[^]*1 supplies run · 13 Oct/, role + ': not asked yet, muted, opens that person on the pay page');
    assert.match(h, /aria-label="Next month" disabled>/, role + ': no month after this one');
    assert.doesNotMatch(h, /<span class="t">Cleaning fee<\/span>/, role + ': the ledger row a paid request wrote is not counted twice (3.10.0: the words Cleaning fee may name a request line)');
    const pc = app.calls.filter((c) => c[0] === 'staff_pay_history_v1'); assert.deepEqual(pc.pop()[1], { p_month: '2026-10-01' }, role);
    await app.click({ 'data-act': 'px-month', 'data-d': '-1' }); await app.flush();
    assert.ok(app.calls.some((c) => c[0] === 'staff_pay_history_v1' && c[1].p_month === '2026-09-01'), role + ': the arrow reads that month');
    assert.match(view(app, 'payex'), /<h2 class="dlg">September 2026<\/h2>[^]*₱900/, role + ': September paid');
    await app.click({ 'data-act': 'px-tab', 'data-k': 'waiting' });
    assert.doesNotMatch(view(app, 'payex'), /aria-label="Paid in/, role + ': Waiting hides Paid');
    await app.click({ 'data-act': 'px-tab', 'data-k': 'paid' });
    assert.doesNotMatch(view(app, 'payex'), /aria-label="Waiting"/, role + ': Paid hides Waiting');
  }
});

test('item 3: one request opens with its lines and the pay page\'s own Pay step; a paid one shows who paid, when, the reference and the screenshot', async () => {
  for (const role of MONEY) {
    const storage = { from: (b) => ({ createSignedUrl: (p) => Promise.resolve(b === 'cleaning-photos' ? { data: { signedUrl: 'https://signed.example/' + p }, error: null } : { error: { message: 'x' } }) }) };
    const app = await go(role, '#payex/q/q1', {}, { storage });
    const h = view(app, 'payex');
    assert.match(h, /<a class="iconbtn" href="#payex" aria-label="Back">[^]*<h1 class="ttl">Pay request<\/h1>/, role);
    assert.match(h, /Sent 15 Oct, 9:12 am · Ref Q1REF<\/span><h2 class="hd">Cleo Clean · <span class="num">₱1,150<\/span><\/h2><span><span class="pill p-warn">Waiting<\/span>/, role);
    assert.match(h, /What it pays[^]*Turnover[^]*12 Oct · before Ana[^]*₱500[^]*Transport[^]*₱75[^]*Expense: dish soap[^]*Total[^]*₱1,150/, role);
    assert.match(h, /<a class="btn btn-primary btn-block R6_payb" href="\.\/pay\/admin\.html\?req=q1#[^"]*">[^]*Pay ₱1,150<\/a>/, role + ': the existing Pay step, opened on this request');
    await nav(app, '#payex/q/q0'); await app.flush();
    const p = view(app, 'payex');
    assert.match(p, /<span class="pill p-ok">Paid<\/span>[^]*<div class="A_label">Payment<\/div>[^]*Paid by<\/span><span class="t">Adam Admin<\/span>[^]*When<\/span><span class="t num">10 Oct, 4:40 pm<\/span>[^]*Reference<\/span><span class="t num">BANK-777/, role);
    assert.match(p, /Payment screenshot<\/span><span class="R6_shot" data-r6pic="cleaning-photos\/proof-q0\.jpg"><button class="R6_picb"[^>]*><img src="https:\/\/signed\.example\/cleaning-photos\/proof-q0\.jpg"/, role + ': the screenshot, signed');
    assert.match(p, /What it paid[^]*Expense: bleach[^]*9 Oct · receipt<\/span><span class="R6_rc" data-r6pic="x\/rc\.jpg">/, role + ': the receipt');
    assert.doesNotMatch(p, /R6_payb/, role + ': nothing to pay');
  }
});

test('item 3: an older server (no staff_pay_history_v1) keeps working on the 14 days the list keeps; cleaner and supplies never reach the screen', async () => {
  const app = await go('owner', '#payex', { staff_pay_history_v1: MISSING });
  const h = view(app, 'payex');
  assert.match(h, /Paid in October<\/span><b class="num R6_tp">₱3,865<\/b>/, 'the paid request from the list plus the month\'s expenses, the fee row left out');
  assert.match(h, /href="#payex\/q\/q1"/);
  for (const role of ['cleaner', 'supplies']) {
    const s = await go(role, '#payex');
    assert.equal(s.location.hash, '#home', role + ': back to Today'); assert.equal(view(s, 'payex'), '', role + ': nothing drawn');
    assert.ok(!s.calls.some((c) => /staff_pay_history_v1|staff_pay_admin_list_v1/.test(c[0])), role + ': no pay read');
    assert.doesNotMatch(view(s, 'home'), /#payex/, role);
  }
  const f = await go('owner', '#payex', { staff_pay_admin_list_v1: () => ({ error: { message: 'boom' }, data: null }) });
  assert.match(view(f, 'payex'), /This could not load\. <button class="btn btn-ghost btn-sm" type="button" data-act="px-retry">Try again<\/button>/);
});

test('item 3: the pay page opens a request\'s Pay step (?req) or a person\'s work (?u); an expense row opens its month and detail', () => {
  const c = read('pay/C_admin.js');
  assert.match(c, /\[\?&\]req=\(\[0-9a-fA-F-\]\{36\}\)/); assert.match(c, /return openPay\(m\[1\]\)/); assert.match(c, /return openUnreq\(u\[1\]\)/); assert.match(c, /loadList\(\)\.then\(deepLink\)/);
  const e = read('expenses/E_expenses.js');
  assert.match(e, /\/\^row\\\/\(\\d\{4\}-\\d\{2\}\)\\\/\(\[0-9a-fA-F-\]\{36\}\)\$\/\.exec\(sub\)/); assert.match(e, /S\.month = rowSub\[1\]; S\.sheet = \{ kind: 'detail', id: rowSub\[2\] \}/);
  assert.match(read('index.html'), /<section class="view" id="v-payex"><\/section>/);
});

// ------------------------------------------------------------------------------------------------ 4 · the 12 visual fixes
test('item 4 (owner, admin, finance Today): no pull-down line, no How this works, Stay times on one line, no tick-for-them line, no empty Inbox row, no pay card', async () => {
  for (const role of MONEY) {
    const h = view(await go(role, '#home', { notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, inbox_open: 0 }) }), staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY, { uid: 'stay-1' }), stayRow('Ben Cruz', TODAY, '2026-10-18', { uid: 'stay-2' })], { current_guest: CUR, next_guest: NXT }), staff_stay_people_v1: PEOPLE }), 'home');
    assert.doesNotMatch(h, /pull down to refresh|A_ptrcap/, role);
    assert.match(h, /Thursday 15 October · updated /, role + ': the date line stays');
    assert.doesNotMatch(h, /US_how|How this works/, role);
    assert.doesNotMatch(h, /You can tick for them too\./, role);
    assert.doesNotMatch(h, /Check-in, check-out and fees in Edit booking/, role);
    if (role !== 'finance') assert.match(h, /<span class="t">Stay times<\/span><span class="s">Check-in and check-out times, late check-out<\/span>/, role + ' (set A board R6StayTimes words)');
    assert.doesNotMatch(nyCard(h), /<nav class="card glass list F_span" aria-label="Inbox">/, role + ': the empty Inbox row left Needs you');
    assert.doesNotMatch(h, /class="card A_card F_span P_alert"/, role);
  }
  const src = read('app.js');
  for (const k of ['US_how', 'A_ptrcap', 'RC_help', 'No number on file', 'slower phones', 'Swipe for the next month', 'How this works']) assert.ok(src.includes(k), k + ' is switched off, not deleted');
});

test('item 4 (More, Calendar): the summary lines fit one line; no slower-phones line; no calendar help line; the Warnings card only with a warning', async () => {
  for (const role of MONEY) {
    const m = view(await go(role, '#more'), 'more');
    assert.match(m, /<span class="AD_mh">Money, Inventory<\/span>/, role); // 3.10.0 (board R6MMore)
    assert.match(m, /<span class="AD_mh">Manual, guides, What’s new, tour<\/span>/, role);
    assert.match(m, /<span class="AD_mh">Look, phone check, sign out<\/span>/, role);
    assert.match(m, /<span class="t">Help<\/span><span class="s">Manual, guides, What’s new and the tour<\/span>/, role); // 3.10.0 (board R6MHelp): one Help row
    assert.doesNotMatch(m, /Cassy channels/, role + ': the channels are on the Cassy page');
    assert.doesNotMatch(m, /On by itself on slower phones/, role);
    const c = view(await go(role, '#calendar'), 'calendar');
    assert.doesNotMatch(c, /Swipe for the next month/, role); assert.doesNotMatch(c, /id="warnings"/, role + ': no warning, no card');
    const w = view(await go(role, '#calendar', { staff_home_v1: () => HOMEWITH([], { warnings: [{ kind: 'brownout', title: 'Brownout tomorrow', severity: 'warn' }] }) }), 'calendar');
    assert.match(w, /id="warnings"/, role + ': a warning shows the card');
  }
  for (const role of ['cleaner']) {
    const m = view(await go(role, '#more'), 'more');
    assert.match(m, /<span class="AD_mh">Look, phone check, sign out<\/span>/, role); assert.doesNotMatch(m, /slower phones|Pay and expenses/, role);
    assert.doesNotMatch(view(await go(role, '#calendar'), 'calendar'), /Swipe for the next month/, role);
  }
});

const CUR = { uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb' };
const NXT = { uid: 'stay-2', guest_name: 'Ben Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'vip', stay_count: 8 };
const PEOPLE = (a) => ({ error: null, data: a.p_stay_uid === 'stay-2'
  ? { ok: true, booker: { name: 'Mark Cruz' }, people: [{ companion_id: 'c0', name: 'Ben Cruz', is_lead: true }, { companion_id: 'c2', name: 'Rita Cruz', age_group: 'adult' }] }
  : { ok: true, booker: { name: 'Ana Reyes' }, people: [{ companion_id: null, name: 'Ana Reyes', is_lead: true, age_group: 'adult' }, { companion_id: 'c1', name: 'Mia Cruz', age_group: 'child' }] } });
test('item 4 (cleaner, supplies Today): no rabbit fold, no pull-down line, no "No number on file"; both lists say Who is staying', async () => {
  for (const role of ['cleaner', 'supplies']) {
    const h = view(await go(role, '#home', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY, { uid: 'stay-1' }), stayRow('Ben Cruz', TODAY, '2026-10-18', { uid: 'stay-2' })], { current_guest: CUR, next_guest: NXT }), staff_stay_people_v1: PEOPLE }), 'home');
    assert.doesNotMatch(h, /class="hownote"|How this works/, role + ': the rabbit stays, its fold leaves');
    assert.doesNotMatch(h, /pull down to refresh/, role); assert.doesNotMatch(h, /No number on file/, role);
    assert.doesNotMatch(h, /WHO IS STAYING/, role);
    const labels = (h.match(/<span class="S7_lab">Who is staying<\/span>/g) || []).length;
    assert.equal(labels, 2, role + ': Next guest and Staying now share one label');
  }
});

test('release 3.9.3: version pins, the shell cache, and no person\'s name in the new code', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.11.0'); assert.match(read('app.js'), /version: '3\.11\.0'/);
  assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v146'/); assert.match(read('app.js'), /PC_SHELL = 'cs-shell-v146'/);
  const lib = read('lib.js'), r6 = lib.slice(lib.indexOf('// ---- 3.9.3 round 6'), lib.indexOf('// ---- 3.9.0 round 5'));
  assert.ok(r6.length > 500); assert.doesNotMatch(r6, /Marifel|Saning|Honey|Lloyd|Suzanne/i, 'names come from the registered accounts');
});
