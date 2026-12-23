// Staff 3.9.0, supplies rename (owner, 21 Dec): the laundry role is called supplies (word and function), and every person on a screen is the registered account's
// display name (staff_names_v2), never a role word. The server lands separately: the app reads 'laundry' and 'supplies' as one role, and falls back to the old
// server names (laundry_handoff_log_v1, cleaning_reports_v1 p_kind 'laundry') when the new ones are not there. Every name here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CS, P, D, read, root, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';
const require = createRequire(import.meta.url);

const SUP = 'Mama Ana Cruz', SUPF = 'Mama Ana', CLN = 'Rosa Diaz', CLNF = 'Rosa';
const NEXT = { uid: 'stay-2', guest_name: 'Ben Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'returning' };
const CUR = { uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'airbnb', tier: 'returning' };
const HOME = () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY, { uid: 'stay-1' }), stayRow('Ben Cruz', TODAY, '2026-10-18', { uid: 'stay-2' })], { current_guest: CUR, next_guest: NEXT });
const NAMES = (supName, extra) => () => ({ error: null, data: { ok: true,
  people: [{ user_id: 'u1', role: 'owner', display_name: 'Oona Lee' }, { user_id: 'u2', role: 'admin', display_name: 'Adam Tan' }, { user_id: 'u3', role: 'cleaner', display_name: CLN },
    supName ? { user_id: 'u4', role: 'supplies', display_name: supName } : { user_id: 'u4', role: 'supplies', display_name: null, needs_name: true }].concat(extra || []),
  by_role: { owner: ['Oona Lee'], admin: ['Adam Tan'], finance: [], inspector: [], cleaner: [CLN], supplies: supName ? [supName] : [], laundry: supName ? [supName] : [], maintenance: [] } } });
const REPS = (a) => ({ error: null, data: { ok: true, kind: a.p_kind, rows: a.p_kind === 'cleaning'
  ? [{ id: 'r1', kind: 'cleaning', stay_uid: 'stay-1', next_stay_uid: 'stay-2', next_guest_first: 'Ben', guest_first: 'Ana', submitted_at: '2026-10-15T04:05:00Z', by_name: CLN, issues: 0, reviewed_at: null }]
  : [{ id: 'h1', kind: 'supplies', stay_uid: 'stay-2', guest_first: 'Ben', submitted_at: '2026-10-15T02:40:00Z', by_name: SUP, issues: 0, reviewed_at: null }] } });
const PAYQ = () => ({ error: null, data: { ok: true, requests: [{ id: 'q1', status: 'requested', payee_name: SUP, total: 600, created_at: '2026-10-15T01:12:00Z' }], unrequested: [] } });
const PEOPLE = () => ({ error: null, data: { ok: true, stay_uid: 'stay-2', booker: { name: 'Ben Cruz', phone: null }, booker_staying: true, count: 2,
  people: [{ companion_id: null, name: 'Ben Cruz', is_lead: true, age_group: 'adult', phone: null, has_id: false }, { companion_id: 'c2', name: 'Rita Cruz', is_lead: false, age_group: 'adult', phone: null, has_id: false }] } });
const H = (role, over) => baseHandlers(role, Object.assign({ staff_home_v1: HOME, staff_names_v2: NAMES(SUP), cleaning_reports_v1: REPS, staff_pay_admin_list_v1: PAYQ, staff_stay_people_v1: PEOPLE }, over || {}));
const go = (role, hash, over) => boot({ role, hash, handlers: H(role, over) });
const view = (app, v) => app.els['v-' + v].innerHTML;
const text = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
// a role word standing where a person's name belongs
const ROLE_AS_NAME = /\b(?:[Tt]ell|by|[Ss]ent to|and) (?:the cleaner|laundry|the laundry|the supplies team|the cleaning team)\b|\b(?:The cleaner|Laundry|The supplies team|The cleaning team) (?:is told|sees|cleans|asked for|ready)\b|Prepare · (?:Laundry|Supplies|Cleaner) \d/;
const LAUNDRY_OK = /bring in the laundry/g; // washing linen itself, the only kept use on a screen

test('role: laundry and supplies are one role; the old value reads as supplies everywhere it is kept or compared', () => {
  assert.equal(CS.normRole('laundry'), 'supplies'); assert.equal(CS.normRole('supplies'), 'supplies'); assert.equal(CS.normRole('cleaner'), 'cleaner');
  for (const r of ['laundry', 'supplies']) {
    assert.equal(CS.isSupplies(r), true); assert.equal(CS.layoutForRole(r), 'staff'); assert.deepEqual(CS.tabKeys(r), ['home', 'stock']);
    assert.equal(CS.suppliesView(r, 'more', ''), 'home'); assert.equal(CS.RC_lane(r), 'L'); assert.equal(CS.RC_roleWord(r), 'Supplies'); assert.equal(CS.RC_otherRole(r), 'cleaner');
    assert.equal(CS.doorAllowed('manual', r), true); assert.equal(CS.doorAllowed('checklist', r), false); assert.equal(CS.accessVerdict({ role: r }).ok, true);
    const n = CS.A_whatsNew(r); assert.equal(n[0].title, 'Laundry is now called Supplies');
  }
  assert.equal(CS.RC_otherRole('cleaner'), 'supplies'); assert.equal(CS.isSupplies('cleaner'), false);
  assert.equal(CS.A_whatsNew('owner')[0].title, 'Laundry is now called Supplies (3.9.0)', 'a plain line in What\'s new for every role');
  const kept = {}; CS.rememberRole({ setItem: (k, v) => { kept[k] = v; } }, 'laundry'); assert.equal(kept.cs_role, 'supplies');
  assert.equal(CS.recalledRole({ getItem: () => 'laundry' }), 'supplies');
  const reqs = CS.RC_requests({ ok: true, requests: [{ id: 'a', requester_name: SUP, requester_role: 'laundry', items: [{ name: 'Towel', qty: 1 }], status: 'open' }] });
  assert.equal(reqs[0].role, 'supplies'); assert.equal(reqs[0].who, SUPF, 'a title stays with its name');
  assert.deepEqual(CS.RC_forLane(reqs, 'C', null, {}).map((r) => r.id), ['a'], 'the cleaner sets out what supplies asked for');
  assert.deepEqual(CS.RC_forLane(reqs, 'L', null, {}).map((r) => r.id), [], 'supplies does not prepare its own request');
  assert.equal(P.typeLabel('supplies'), 'Supplies run'); assert.equal(P.typeLabel('laundry'), 'Supplies run');
  assert.deepEqual(CS.R5_toReview([{ id: 'x', kind: 'supplies' }, { id: 'y', kind: 'laundry' }, { id: 'z', kind: 'cleaning' }]).map((r) => r.id), ['z'], 'a hand-off is never a report to review');
  assert.equal(D.roleFrom('?demo&role=laundry'), 'supplies'); assert.equal(D.build('laundry').access.role, 'supplies');
});

test('names: staff_names_v2 supplies, else the old laundry key; a title stays with its name; an account with no name is listed, never shown as a role word', () => {
  for (const key of ['supplies', 'laundry']) {
    const n = CS.S7_names(CS.N_rowsV2({ ok: true, people: [], by_role: { [key]: [SUP], cleaner: [CLN] } }));
    assert.equal(n.supplies, SUPF, key); assert.equal(n.staff, CLNF, key);
  }
  const p = CS.S7_names(CS.N_rowsV2({ ok: true, people: [{ user_id: 'u4', role: 'laundry', display_name: SUP }] })); assert.equal(p.supplies, SUPF);
  const nn = CS.S7_names(CS.N_rowsV2(NAMES(null)().data));
  assert.equal(nn.supplies, null); assert.deepEqual(nn.needs, [{ user_id: 'u4', role: 'supplies' }]);
  assert.equal(CS.S7_who(nn, 'supplies'), 'the supplies team'); assert.equal(CS.S7_who(nn, 'laundry'), 'the supplies team'); assert.equal(CS.S7_who({}, 'staff'), 'the cleaning team');
  assert.equal(CS.N_needSub('laundry'), 'Supplies account · shows as the supplies team'); assert.equal(CS.N_needSub('admin'), 'Admin account');
  assert.equal(CS.R5_first(SUP), SUPF); assert.equal(CS.R5_repBy({ by_name: SUP, submitted_at: '2026-10-15T02:40:00Z' }), SUPF + ' · sent 10:40 am');
  assert.equal(CS.N_rowsV2({ ok: true, people: [{ user_id: 'u9', role: 'cleaner' }] }), null, 'no display name and no needs_name: not an account to name');
  // supplies server: by_name is the registered name or null, never a role word; null shows the team
  assert.equal(CS.R5_repBy({ kind: 'supplies', by_name: null, submitted_at: '2026-10-15T02:40:00Z' }), 'Supplies team · sent 10:40 am');
  assert.equal(CS.R5_repBy({ kind: 'cleaning', by_name: null }), 'Cleaning team'); assert.equal(CS.R5_repBy({ kind: 'laundry', by_name: SUP }), SUPF);
  const A = require('../pay/C_admin-lib.js');
  assert.equal(A.lineText({ kind: 'supplies', date: '2026-10-12', type: 'supplies', amount: 300, guest: 'Ana' }).replace(/^\S+ \d+ \S+ · /, ''), 'Supplies run - Ana · ₱300');
  const old = {}; const ls = { getItem: () => JSON.stringify({ laundry: SUPF }), setItem: (k, v) => { old[k] = v; } };
  CS.N_set(null); assert.ok(CS.N_get(ls)); // names kept by an older build under "laundry"
});

// ------------------------------------------------------------------------------------------------ each role through the app
const ROLES = ['owner', 'admin', 'cleaner', 'supplies', 'laundry'];
const SCREENS = { owner: ['#home', '#more', '#calendar', '#reports', '#stay/stay-2'], admin: ['#home', '#more', '#calendar', '#reports', '#stay/stay-2'], cleaner: ['#home', '#more', '#calendar', '#stay/stay-2'], supplies: ['#home', '#calendar/next'], laundry: ['#home', '#calendar/next'] };
const VIEW_OF = (hash) => hash.replace(/^#/, '').split('/')[0];

test('every role: Today, More, Calendar, Reports and Who is staying draw; no laundry word, no role word in place of a name', async () => {
  const counts = {};
  for (const role of ROLES) for (const hash of SCREENS[role]) {
    const app = await go(role, hash); await app.flush();
    const h = view(app, VIEW_OF(hash)); assert.ok(h.length > 200, role + ' ' + hash + ' draws');
    const t = text(h), lw = (t.replace(LAUNDRY_OK, '').match(/laundry/gi) || []).length, rn = (t.match(new RegExp(ROLE_AS_NAME.source, 'g')) || []).length;
    counts[role + ' ' + hash] = [lw, rn];
    assert.equal(lw, 0, role + ' ' + hash + ': no laundry word: ' + (t.match(/.{40}laundry.{40}/i) || [''])[0]);
    assert.equal(rn, 0, role + ' ' + hash + ': a role word stands for a person: ' + (t.match(ROLE_AS_NAME) || [''])[0]);
    assert.doesNotMatch(h, /S7_laundry|data-k="laundry"/i, role + ' ' + hash + ': no laundry hook left in the page');
  }
  assert.equal(Object.keys(counts).length, 18);
});

test('the supplies person\'s registered name shows wherever that person is named: Prepare lanes, the cleaner\'s Tell, pay alerts, Reports, Needs you', async () => {
  for (const role of ['owner', 'admin']) {
    const h = view(await go(role, '#home'), 'home');
    assert.match(h, /<p class="AD_gl">Prepare · Mama Ana 0 of \d+ · Rosa 0 of \d+/, role + ': the lanes by name');
    assert.match(h, /class="card glass F_span R6_pay"[^]*<span class="t">Mama Ana · <span class="num">₱600<\/span>/, role + ': the pay row in Needs you keeps the title with the name (3.9.3)');
    assert.doesNotMatch(h, /Add a name for this account/, role + ': every account has a name');
  }
  for (const r of ['supplies', 'laundry']) {
    const s = view(await go(r, '#home'), 'home');
    assert.match(s, />Mark ready and tell Rosa<\/button>/, r); assert.match(s, /Rosa cleans at noon/, r);
  }
  const c = view(await go('cleaner', '#home'), 'home');
  assert.match(c, /Tell Mama Ana what’s short/);
  const app = await go('owner', '#reports'); await app.click({ 'data-act': 'r5-rkind', 'data-k': 'supplies' }); await app.flush();
  const rp = view(app, 'reports');
  assert.match(rp, /role="tab" data-act="r5-rkind" data-k="supplies" aria-selected="true"[^>]*>Supplies<\/button>/);
  assert.match(rp, /href="#reports\/h1"[^]*<span class="s">Mama Ana · sent 10:40 am<\/span>/, 'a hand-off row by name');
  assert.ok(app.calls.some((x) => x[0] === 'cleaning_reports_v1' && x[1].p_kind === 'supplies'));
});

test('needs_name (3.9.3, board R6Today): the owner and admin name the account in place; staff screens say the team word', async () => {
  for (const role of ['owner', 'admin']) {
    const h = view(await go(role, '#home', { staff_names_v2: NAMES(null) }), 'home'), ny = h.slice(h.indexOf('id="NY_card"'), h.indexOf('<span>Guests'));
    assert.match(ny, /<div class="card glass list F_span AD_names R6_names" role="group" aria-label="Accounts with no name">[^]*placeholder="Name this account"[^]*<span class="s">Supplies account<\/span>[^]*>Save<\/button>/, role);
    assert.match(ny, /id="NY_n" aria-label="4 things waiting">4</, role + ': counted in Needs you (3.11.0: the line says how many are urgent)');
    assert.match(h, /Prepare · Supplies 0 of/, role + ': the lane word until a name is saved');
  }
  const c = view(await go('cleaner', '#home', { staff_names_v2: NAMES(null) }), 'home');
  assert.match(c, /Tell the supplies team what’s short/); assert.doesNotMatch(c, /Add a name for this account|R6_ni/, 'staff never see the fix');
  const f = view(await go('finance', '#home', { staff_names_v2: NAMES(null) }), 'home'); assert.doesNotMatch(f, /Add a name for this account|R6_ni/);
});

test('3.9.0 never asks staff_names_v1; task_assignees_v1 only for owner and admin on a server without staff_names_v2', async () => {
  const MISSING = () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null });
  for (const role of ROLES) {
    const app = await go(role, '#home', { staff_names_v2: MISSING });
    assert.ok(!app.calls.some((x) => x[0] === 'staff_names_v1'), role);
    assert.equal(app.calls.some((x) => x[0] === 'task_assignees_v1'), role === 'owner' || role === 'admin', role);
  }
});

test('server names: supplies_handoff_log_v1, else laundry_handoff_log_v1; cleaning_reports_v1 supplies, else laundry; access role laundry reads as supplies', async () => {
  const MISSING = () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null });
  const TICK = { staff_prep_tick_v1: () => ({ error: null, data: { ok: true } }), prep_handoff_v1: () => ({ error: null, data: { ok: true } }) };
  for (const over of [{}, { supplies_handoff_log_v1: MISSING }]) {
    const app = await go('laundry', '#home', Object.assign({ supplies_handoff_log_v1: () => ({ error: null, data: { ok: true } }), laundry_handoff_log_v1: () => ({ error: null, data: { ok: true } }) }, TICK, over));
    await app.click({ 'data-act': 'rc-ready', 'data-stay': 'stay-2', 'data-v': '1' }); await app.flush();
    const s = app.calls.filter((x) => x[0] === 'supplies_handoff_log_v1'), l = app.calls.filter((x) => x[0] === 'laundry_handoff_log_v1');
    assert.equal(s.length, 1); assert.equal(l.length, over.supplies_handoff_log_v1 ? 1 : 0, 'the old name only when the new one is missing');
    assert.deepEqual(Object.keys(s[0][1]), ['p_stay_uid', 'p_items', 'p_note']);
    assert.equal(app.els['cs-toast'].textContent, 'Supplies ready. Rosa sees it on Today.');
  }
  const oldRep = (a) => (a.p_kind === 'supplies' ? { error: { code: '22023', message: 'bad kind' }, data: null } : REPS(a));
  const app = await go('admin', '#reports', { cleaning_reports_v1: oldRep }); await app.click({ 'data-act': 'r5-rkind', 'data-k': 'supplies' }); await app.flush();
  assert.deepEqual(app.calls.filter((x) => x[0] === 'cleaning_reports_v1').map((x) => x[1].p_kind), ['cleaning', 'supplies', 'laundry']);
  assert.match(view(app, 'reports'), /Mama Ana · sent 10:40 am/, 'a server from before the rename still lists the hand-offs');
  const lo = await go('laundry', '#home'); assert.equal(lo.els['v-home'].innerHTML.includes('S7_supplies'), true, 'the access answer laundry draws the supplies Today');
});

// ------------------------------------------------------------------------------------------------ what ships
const SHIPPED = () => { const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => { const p = d ? d + '/' + e.name : e.name;
  if (e.isDirectory()) return /^(\.git|node_modules|tests|docs|admin)$/.test(e.name) ? [] : walk(p); return /\.(js|mjs|html|css|json|webmanifest)$/.test(e.name) && p !== 'package-lock.json' ? [p] : []; });
  return walk(''); };
// Kept on purpose: the role's old value where the app compares or reads it ('laundry', keys and aliases), the server's own names (laundry_handoff_log_v1 until it is a
// wrapper, prep_handoff_v1 kinds laundry_ready and tell_laundry, the tour key cs_seen_laundry_v1), and words about washing linen itself (the laundry corner and its photo,
// bring in the laundry, pre-treat stains before laundry, a laundry sorting video), the board file names (R5Laundry, LaundryToday) and the What's new line that says the old name.
const KEPT = [/'laundry'/g, /\blaundry:/g, /\.laundry\b/g, /\|laundry(?=[|)])/g, /\blaundryView\b/g, /\bisLaundry\b/g, /laundry_handoff_log_v1|laundry_ready|tell_laundry|cs_seen_laundry_v1/g,
  /bring in the laundry/g, /laundry\.webp/g, /look-laundry/g, /[Ll]aundry corner/g, /stains before laundry/g, /Laundry Sorting/g, /Laundry is now called Supplies/g, /\(Supplies\|Laundry\)/g, /R5Laundry|LaundryToday/g];
const stripComments = (f, s) => /\.(js|mjs|css)$/.test(f) ? s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1') : s.replace(/<!--[\s\S]*?-->/g, '');
test('shipped files: no laundry word outside the kept list (role value, server names, washing linen); 3.9.0 never calls staff_names_v1', () => {
  const left = [];
  for (const f of SHIPPED()) { let s = stripComments(f, fs.readFileSync(path.join(root, f), 'utf8')); for (const re of KEPT) s = s.replace(re, ''); const m = s.match(/.{0,40}laundry.{0,40}/i); if (m) left.push(f + ': ' + m[0]); }
  assert.deepEqual(left, []);
  assert.doesNotMatch(read('app.js'), /rpc\('staff_names_v1'|ask\('staff_names_v1'\)/);
});

test('version stays 3.9.0 with cs-shell-v147; the What\'s new line says the rename in plain words', () => {
  assert.match(read('app.js'), /version: '3\.11\.0'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v147'/);
  assert.ok(CS.A_whatsNew('cleaner').some((x) => x.title === 'Laundry is now called Supplies (3.9.0)'));
});
