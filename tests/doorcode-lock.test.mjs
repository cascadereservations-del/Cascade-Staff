// 3.11.15 smart door codes (owner 25 Dec 2026: "What's in the lock is superior than any list"; door_lock_codes_20270206, PLAN-v2 sections 2 to 7):
// one state line from the lock's own list, "checked <time>" and the use line; a typed code checked on the lock; "Check the lock"; Send only from a fresh read;
// "Looks like Guest A's · Link"; the one-time house-code question; the Needs you rows from the lock list; the lock codes screen; the cleaner's words.
// Run: node --test tests/doorcode-lock.test.mjs. Fake data only (Guest A, 4821); a server in memory. Nothing here reaches a lock.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read } from './_a_harness.mjs';

const J = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const NOWISO = () => new Date(Date.now() - 10 * 60000).toISOString();
// the owner/admin answer with the lock's own word (staff_door_code_v1 after door_lock_codes_20270206)
const OWN = (lock, o) => Object.assign({ ok: true, code: '4821', kind: 'custom', generated_from: null, lock_name: 'Guest A 28-31 Dec', lock_status: 'on_lock', lock_error: null,
  valid_from: '2026-12-28T06:00:00Z', valid_to: '2026-12-31T04:00:00Z', test: 'ready', sent_at: null, sent_by_role: null, proposed: null, proposed_from: null, source: 'airbnb',
  required: false, lock_writes: false, auto_send_direct: false, lock: Object.assign({ first: 'Guest A', checked_at: NOWISO(), uses: { n: 0 } }, lock),
  send: { due: true, can: true, on_lock: true, stale: false, using: false } }, o || {});

function load() {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' };
  const ctx = vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('doorcode/DC_door.js'), ctx, { filename: 'DC_door.js' });
  return win.DC_Door;
}
function server(rec, o = {}) {
  const s = { calls: [], rec: rec ? J(rec) : null };
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]);
    if (n === 'staff_door_code_v1') return Promise.resolve({ data: J(s.rec), error: null });
    if (n === 'staff_door_code_set_v2') { s.rec.typed = { waiting: true }; s.rec.lock = Object.assign({}, s.rec.lock, { checking: true }); return Promise.resolve({ data: J(s.rec), error: null }); }
    if (n === 'staff_door_code_check_v1') return Promise.resolve({ data: o.check || { ok: true, checking: true, waked: true }, error: null });
    if (n === 'staff_door_lock_link_v1') return Promise.resolve({ data: Object.assign(J(s.rec), { linking: true }), error: null });
    if (n === 'staff_door_lock_house_v1') return Promise.resolve({ data: o.list || { ok: true, entries: [], needs: [], read: {} }, error: null });
    if (n === 'staff_door_lock_codes_v1') return Promise.resolve({ data: o.list || { ok: true, entries: [], needs: [], read: {} }, error: null });
    if (n === 'staff_door_code_sent_v1') return Promise.resolve({ data: o.sent || J(s.rec), error: null });
    if (n === 'staff_door_codes_missing_v1') return Promise.resolve({ data: { ok: true, stays: [], checkouts: [], changes: [] }, error: null });
    if (n === 'staff_door_code_peek_v1') return Promise.resolve({ data: o.peek, error: null });
    return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'no' } });
  };
  return s;
}
function hooks(D, s, o = {}) {
  const h = { draws: 0, toasts: [] };
  D.init({ rpc: s.rpc, role: () => o.role || 'admin', redraw: () => { h.draws++; }, toast: (m) => h.toasts.push(m), copy: () => Promise.resolve(), today: () => o.today || '2026-12-27', haptic: () => {},
    house: () => ({ checkin_time: '2:00 pm', checkout_time: '12:00 noon' }), from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) });
  return h;
}
const tap = async (D, act, uid, extra = {}) => { const a = Object.assign({ 'data-dc': act, 'data-dcu': uid }, extra); D._tap({ target: { closest: () => ({ getAttribute: (k) => (k in a ? a[k] : null) }) } }); await settle(); };
const STAY = { first: 'Demo', checkin_date: '2026-12-28', checkout_date: '2026-12-31', checkin_time: '14:00:00', source: 'airbnb' };
async function card(rec, o = {}) { const D = load(), s = server(rec, o), h = hooks(D, s, o); D.day('u1', STAY); await settle(); return { D, s, h, html: () => D.day('u1', STAY) }; }

test('3.11.15 on shell v161, What\u2019s new for owner/admin and for the cleaner, the demo states and the Door settings link', () => {
  const app = read('app.js'), lib = read('lib.js'), demo = read('demo.js');
  assert.match(app, /version: '3\.(11\.(1[56789]|2[0-9]|3[0-9])|1[2-9]\.\d+)'/); assert.match(app, /PC_SHELL = 'cs-shell-v1(6[123456789]|[78][0-9])'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v1(6[123456789]|[78][0-9])'/); assert.match(read('package.json'), /"version": "3\.(11\.(1[56789]|2[0-9]|3[0-9])|1[2-9]\.\d+)"/);
  assert.match(lib, /mgr \? \['Door codes read the lock \(3\.11\.15\)'/); assert.match(lib, /role === 'cleaner' \? \['Door codes read the lock \(3\.11\.15\)'/);
  for (const st of ['lk-on', 'lk-noend', 'lk-differs', 'lk-stillopen', 'lk-notfound', 'lk-unclear', 'lk-taken', 'lk-couldnt', 'lk-suggested', 'lk-link', 'lk-ask', 'lk-missing', 'lk-endsearly']) assert.ok(demo.includes("'" + st + "'"), st);
  assert.match(read('unlock/U_unlock.js'), /href="#doorcode\/lock-codes"/);
  assert.doesNotMatch(read('doorcode/DC_door.js') + demo, /\b09\d{9}\b|\+639/);
});

test('the state line: each lock word as PLAN-v2 says it; gateway offline added; checked and use lines', () => {
  const DD = load(); hooks(DD, server(null), { today: '2026-12-27' }); const L = DD.lib, d = (lock, o) => OWN(lock, o);
  assert.equal(L.lockLine(d({ state: 'on_lock' })).word, 'On the lock');
  assert.equal(L.lockLine(d({ state: 'no_end', delete_after: '2026-12-31T04:00:00Z' })).word, 'On the lock \u00b7 no end date');
  assert.match(L.lockLine(d({ state: 'no_end', delete_after: '2026-12-31T04:00:00Z' })).sub, /^Opens after check-out too\. Delete it in the TTLock app after 12:00 noon 31 Dec\.$/);
  assert.equal(L.lockLine(d({ state: 'window_differs', lock_from: '2026-12-28T06:00:00Z', lock_to: '2026-12-30T04:00:00Z', end_vs: 'before' })).word, 'On the lock \u00b7 lock times 2:00 pm 28 Dec to 12:00 noon 30 Dec');
  assert.equal(L.lockLine(d({ state: 'window_differs', end_vs: 'before', lock_from: '2026-12-28T06:00:00Z', lock_to: '2026-12-30T04:00:00Z' })).sub, 'Lock ends before check-out');
  assert.deepEqual([L.lockLine(d({ state: 'still_open' })).word, L.lockLine(d({ state: 'still_open' })).tone], ['Guest A checked out \u00b7 this code still opens the door', 'bad']);
  assert.equal(L.lockLine(d({ state: 'not_found' })).word, 'Not in the lock\u2019s list');
  assert.equal(L.lockLine(d({ state: 'unclear' })).word, 'Needs you \u00b7 two lock codes could be Guest A\u2019s');
  assert.equal(L.lockLine(d({ state: 'taken_over' })).word, 'On the lock \u00b7 updated from the lock');
  assert.match(L.lockLine(d({ state: 'couldnt_check', last_seen_at: '2026-12-27T01:00:00Z' })).word, /^Couldn\u2019t check the lock \u00b7 last seen on the lock 9:00 am/);
  assert.equal(L.lockLine(d({ state: 'suggested', proposed: '4821' }, { code: null })).word, 'Suggested 4821 \u00b7 not on the lock');
  assert.equal(L.lockLine(d({ state: 'suggested_link' }, { code: null })).word, 'Looks like Guest A\u2019s');
  assert.equal(L.lockLine(d({ state: 'ask' }, { code: null })).word, 'This lock code has no end date. Is it Guest A\u2019s?');
  assert.equal(L.lockLine(d({ state: 'on_lock', gateway_offline: true })).word, 'On the lock \u00b7 gateway offline, not confirmed at the door');
  assert.equal(L.useWords({ uses: { n: 0 } }), 'No use seen yet');
  assert.match(L.useWords({ uses: { n: 3, first_at: '2026-12-24T06:10:00Z', last_at: '2026-12-25T01:05:00Z' } }), /^Used 3 times \u00b7 first 24 Dec, 2:10 pm \u00b7 last 9:05 am 25 Dec$/);
  assert.equal(L.typedWords({ typed: { answer: 'house' } }), 'That\u2019s a house code. Use another.');
  assert.equal(L.typedWords({ typed: { answer: 'other', other_first: 'Guest B' } }), 'That\u2019s Guest B\u2019s code.');
});

test('card on the lock: one state line, checked and No use seen yet, Copy message and Sent; no three marks, no "To test", no "Waiting for the lock test"', async () => {
  const c = await card(OWN({ state: 'on_lock' }));
  const h = c.html(), t = text(h);
  assert.match(t, /^Door code 4821 On the lock checked \d{1,2}:\d{2} (am|pm|noon)[^\u00b7]* \u00b7 No use seen yet Send it to the guest Copy message/);
  assert.doesNotMatch(t, /To test|Waiting for the lock test|Test at room prep/);
  assert.doesNotMatch(h, /DC_marks/);
  assert.match(h, /data-dc="copy"/); assert.match(h, /data-dc="sent"/);
  assert.match(h, /Test on the keypad<\/span><span class="s">Optional/);
});

test('Send only from a read under an hour old: an older read checks the lock first; the card asks once by itself', async () => {
  const old = new Date(Date.now() - 2 * 3600000).toISOString();
  const c = await card(OWN({ state: 'on_lock', checked_at: old }, { send: { due: true, can: false, on_lock: true, stale: true, using: false } }));
  const h = c.html();
  assert.doesNotMatch(h, /data-dc="copy"/); assert.match(text(h), /Send it to the guest .*Check the lock Sent only from a check under an hour old\./);
  assert.equal(c.s.calls.filter((x) => x[0] === 'staff_door_code_check_v1').length, 1, 'one automatic check for an old read');
  c.html(); c.html(); await settle();
  assert.equal(c.s.calls.filter((x) => x[0] === 'staff_door_code_check_v1').length, 1, 'once a card open');
});

test('after check-in nothing is due: "Guest is using it" once a use is seen', async () => {
  const c = await card(OWN({ state: 'on_lock', uses: { n: 2, first_at: '2026-12-28T06:30:00Z', last_at: '2026-12-29T01:00:00Z' } }, { send: { due: false, can: false, on_lock: true, stale: false, using: true } }));
  assert.match(text(c.html()), /Guest is using it/); assert.doesNotMatch(c.html(), /data-dc="copy"/);
});

test('not in the lock\u2019s list: amber line with the TTLock hint and Check the lock; nothing to copy', async () => {
  const c = await card(OWN({ state: 'not_found', amber: true }, { lock_status: 'pending', send: { due: true, can: false, on_lock: false, stale: false, using: false } }));
  const h = c.html();
  assert.match(text(h), /Not in the lock\u2019s list Add it in the TTLock app; the app will pick it up\./); assert.match(h, /DC_sneed/);
  assert.doesNotMatch(h, /data-dc="copy"/);
  await c.D._tap({ target: { closest: () => ({ getAttribute: (k) => ({ 'data-dc': 'check', 'data-dcu': 'u1' })[k] ?? null }) } }); await settle();
  assert.deepEqual(c.s.calls.filter((x) => x[0] === 'staff_door_code_check_v1').at(-1), ['staff_door_code_check_v1', { p_stay_uid: 'u1' }]);
});

test('a typed code goes to set_v2 and the card says "Checking the lock..."; a refusal from the lock read in plain words', async () => {
  const c = await card(OWN({ state: 'on_lock' }));
  await tap(c.D, 'change', 'u1'); c.D._input({ target: { getAttribute: (k) => (k === 'data-dc-in' ? 'u1' : null), value: '3168' } });
  await tap(c.D, 'save', 'u1');
  assert.deepEqual(c.s.calls.filter((x) => /set_v/.test(x[0])).at(-1), ['staff_door_code_set_v2', { p_stay_uid: 'u1', p_code: '3168' }]);
  assert.match(text(c.html()), /Checking the lock\u2026/);
  c.s.rec = OWN({ state: 'on_lock' }, { typed: { answer: 'house', at: NOWISO(), answered_at: NOWISO() } }); c.D.need('u1', true); await settle();
  assert.match(text(c.html()), /That\u2019s a house code\. Use another\./);
});

test('nobody typed: "Looks like Guest A\u2019s" with one Link tap (no automatic takeover)', async () => {
  const c = await card(OWN({ state: 'suggested_link', suggestion: { pwd_id: 70002, name: 'Guest A 28-31', start_at: '2026-12-28T06:00:00Z', end_at: '2026-12-31T04:00:00Z' } }, { code: null, required: true, send: null }));
  const t = text(c.html());
  assert.match(t, /Needed Guest A arrives Mon 28 Dec, 2:00 pm Looks like Guest A\u2019s \u201cGuest A 28-31\u201d on the lock, until 12:00 noon 31 Dec/);
  await tap(c.D, 'link', 'u1', { 'data-dcp': '70002' });
  assert.deepEqual(c.s.calls.filter((x) => x[0] === 'staff_door_lock_link_v1').at(-1), ['staff_door_lock_link_v1', { p_stay_uid: 'u1', p_pwd_id: 70002 }]);
});

test('the one-time question: Yes links the entry; It\u2019s a house code adds it to the house list', async () => {
  const c = await card(OWN({ state: 'ask', ask: { pwd_id: 70001, name: 'Guest A' } }, { code: null, required: true, send: null, typed: { answer: 'ask' } }));
  assert.match(text(c.html()), /This lock code has no end date\. Is it Guest A\u2019s\? \u201cGuest A\u201d on the lock checked [^Y]+ Yes, Guest A\u2019s It\u2019s a house code Asked once\./);
  await tap(c.D, 'house', 'u1', { 'data-dcp': '70001' });
  assert.deepEqual(c.s.calls.filter((x) => x[0] === 'staff_door_lock_house_v1').at(-1), ['staff_door_lock_house_v1', { p_house: [70001], p_add: true }]);
  await tap(c.D, 'link', 'u1', { 'data-dcp': '70001' });
  assert.deepEqual(c.s.calls.filter((x) => x[0] === 'staff_door_lock_link_v1').at(-1), ['staff_door_lock_link_v1', { p_stay_uid: 'u1', p_pwd_id: 70001 }]);
});

test('a sent code the lock changed: the admin picks (Use the lock\u2019s code); the card is amber', async () => {
  const c = await card(OWN({ state: 'differs_sent', pwd_id: 70003 }, { sent_at: '2026-12-26T06:00:00Z', send: { due: false, can: false, on_lock: false, stale: false, using: false } }));
  const h = c.html();
  assert.match(text(h), /The lock has another code for Guest A than the one sent .*Use the lock\u2019s code/); assert.match(h, /DC_needc/);
});

test('the guest card row and the cleaner\u2019s words follow the lock', async () => {
  const D = load(), s = server(OWN({ state: 'no_end' })); hooks(D, s); D.guest('u1'); await settle();
  assert.deepEqual(J(D.guest('u1')), { code: '4821', word: 'On the lock \u00b7 no end date', tone: 'need', ic: 'alert' });
  s.rec = OWN({ state: 'still_open' }); D.need('u1', true); await settle();
  assert.equal(D.guest('u1').word, 'Checked out \u00b7 still opens');
  s.rec = OWN({ state: 'not_found', amber: true }, { lock_status: 'pending' }); D.need('u1', true); await settle();
  assert.deepEqual(J(D.guest('u1')), { code: '4821', word: 'Not in the lock\u2019s list', tone: 'need', ic: 'info', muted: true });
  const P = load().lib.peekWord;
  assert.deepEqual(J(P({ ok: true, code: '4821', lock: 'on_lock', sent: true })), { code: '4821', word: 'On the lock \u00b7 sent', tone: 'ok', ic: 'check' });
  assert.deepEqual(J(P({ ok: true, code: null, lock: 'not_found' })), { code: '', word: 'Not in the lock\u2019s list, tell admin', tone: 'need', ic: 'alert' });
});

test('Needs you: the lock list\u2019s rows (still opens after check-out, no end date, needs you, an old code), each with Check the lock', async () => {
  const list = { ok: true, read: {}, entries: [], needs: [
    { reason: 'still_open', stay_uid: 'u1', first: 'Guest A', pwd_id: 70001, name: 'Guest A', checkout_at: '2026-12-31T04:00:00Z' },
    { reason: 'unclear', stay_uid: 'u2', first: 'Guest B', checkout_at: '2027-01-03T04:00:00Z' },
    { reason: 'no_end', stay_uid: 'u3', first: 'Guest C', pwd_id: 70009, name: 'Guest C', checkout_at: '2027-01-05T04:00:00Z' },
    { reason: 'leftover', stay_uid: 'u4', first: 'Guest D', pwd_id: 70008, name: 'Guest D', checkout_at: '2026-12-25T04:00:00Z' }] };
  const D = load(), s = server(null, { list }); hooks(D, s); D.missing(); await settle();
  const rows = D.missing().filter((r) => r.kind === 'lock');
  assert.deepEqual(J(rows.map((r) => r.title)), ['Guest A checked out \u00b7 this code still opens the door', 'Guest B\u2019s door code needs you', 'Guest C\u2019s lock code has no end date', 'An old guest code still opens the door']);
  assert.match(text(D.rowHtml(rows[0], () => '')), /Delete it in the TTLock app: \u201cGuest A\u201d Check the lock/);
  assert.match(D.rowHtml(rows[3], () => ''), /data-dcl="check"/);
  const C = load(), sc = server(null, { list }); hooks(C, sc, { role: 'cleaner' }); assert.deepEqual(J(C.missing()), [], 'the cleaner gets none');
});

test('departing guest: the check-out day shows the card while the code still opens the door', async () => {
  const D = load(), s = server(OWN({ state: 'still_open', delete_after: '2026-12-27T04:00:00Z' }, { send: { due: false, can: false, on_lock: false, stale: false, using: true } })); hooks(D, s);
  D.dayOut('u1', STAY); await settle();
  const h = D.dayOut('u1', STAY);
  assert.match(text(h), /Guest A checked out \u00b7 this code still opens the door Delete it in the TTLock app\./); assert.match(h, /DC_badc/);
  s.rec = OWN({ state: 'on_lock' }); D.need('u1', true); await settle();
  assert.equal(D.dayOut('u1', STAY), null, 'nothing to say once it no longer opens');
});

test('the lock codes screen: the house ticks by entry id (no digits), guest codes without a tick, Link offers, Save sends the ticked ids', async () => {
  const list = { ok: true, read: { read_at: NOWISO(), failed: false, never: false, house_confirmed_at: null, checking: false }, needs: [], entries: [
    { pwd_id: 70004, name: 'Front door family', no_end: true, kind: 'unsorted', opens: true },
    { pwd_id: 70009, name: 'Spare for the cleaner', no_end: true, kind: 'house', opens: true },
    { pwd_id: 70001, name: 'Guest A', no_end: true, kind: 'guest', stay_uid: 'u1', first: 'Guest A', opens: true },
    { pwd_id: 70002, name: 'Guest B 28-31', no_end: false, start_at: '2026-12-28T06:00:00Z', end_at: '2026-12-31T04:00:00Z', kind: 'unsorted', opens: true, suggest: { stay_uid: 'u2', first: 'Guest B' } }] };
  const D = load(), s = server(null, { list }); hooks(D, s);
  const listeners = {}, el = { innerHTML: '', addEventListener: (k, f) => { listeners[k] = f; }, removeEventListener() {} };
  let title = ''; await D.mount(el, { sub: 'lock-codes', role: 'owner', setTitle: (t) => { title = t; } }); await settle();
  assert.equal(title, 'Lock codes');
  const t = text(el.innerHTML);
  assert.match(t, /4 codes on the lock \u00b7 checked/); assert.match(t, /Which of these are house codes\? Front door family Not a house code Spare for the cleaner House code: never given to a guest Guest A Guest A\u2019s code Guest/);
  assert.match(t, /Codes with dates Guest B 28-31 2:00 pm 28 Dec to 12:00 noon 31 Dec \u00b7 Looks like Guest B\u2019s Link/);
  // review fix: both cards carry the same padded class; ".card.list" (padding 0) would put the dated rows flush against the card edge
  assert.equal((el.innerHTML.match(/<section class="card glass DC_lcs">/g) || []).length, 2); assert.doesNotMatch(el.innerHTML, /class="card glass list DC_lcs"/);
  assert.doesNotMatch(el.innerHTML, /\b(4821|6390)\b/, 'no digits on the screen');
  assert.match(el.innerHTML, /data-dclh="70004"/); assert.doesNotMatch(el.innerHTML, /data-dclh="70001"/, 'a guest\u2019s code has no tick');
  const ev = (attrs, checked) => ({ target: { checked, closest: () => ({ checked, getAttribute: (k) => (k in attrs ? attrs[k] : null) }) } });
  listeners.click(ev({ 'data-dclh': '70004' }, true)); listeners.click(ev({ 'data-dcl': 'save' })); await settle();
  assert.deepEqual(s.calls.filter((x) => x[0] === 'staff_door_lock_house_v1').at(-1), ['staff_door_lock_house_v1', { p_house: [70004, 70009], p_add: false }]);
  const el2 = { innerHTML: '', addEventListener() {}, removeEventListener() {} }; await D.mount(el2, { sub: 'lock-codes', role: 'cleaner' });
  assert.match(el2.innerHTML, /Only the owner and admins/);
});

test('an older server (no lock in its answer): the old card stays as it was', async () => {
  const rec = OWN({}); delete rec.lock; delete rec.send;
  const c = await card(rec);
  assert.match(c.html(), /DC_marks/);
  await tap(c.D, 'change', 'u1'); c.D._input({ target: { getAttribute: (k) => (k === 'data-dc-in' ? 'u1' : null), value: '5937' } }); await tap(c.D, 'save', 'u1');
  assert.ok(c.s.calls.some((x) => x[0] === 'staff_door_code_set_v1'), 'set_v1 on an older server');
});

// ---- 3.11.15 review fixes (25 Dec): fake data only (Guest A, 4821)
test('review fix: lock times that differ are amber with their own words on the guest card, never green "On the lock · sent"; Ended on the lock', async () => {
  const D = load(), s = server(OWN({ state: 'window_differs', end_vs: 'before', lock_from: '2026-12-28T06:00:00Z', lock_to: '2026-12-30T04:00:00Z' }, { sent_at: '2026-12-26T06:00:00Z' })); hooks(D, s);
  D.guest('u1'); await settle();
  assert.deepEqual(J(D.guest('u1')), { code: '4821', word: 'Lock ends before check-out', tone: 'need', ic: 'alert' });
  s.rec = OWN({ state: 'window_differs', end_vs: 'after' }); D.need('u1', true); await settle();
  assert.equal(D.guest('u1').word, 'Lock ends after check-out');
  s.rec = OWN({ state: 'window_differs', start_late: true }); D.need('u1', true); await settle();
  assert.equal(D.guest('u1').word, 'Lock starts after check-in');
  s.rec = OWN({ state: 'ended_on_lock', lock_to: '2026-12-29T04:00:00Z', amber: true }); D.need('u1', true); await settle();
  assert.deepEqual(J(D.guest('u1')), { code: '4821', word: 'Ended on the lock', tone: 'need', ic: 'alert', muted: true });
  const L = D.lib.lockLine(OWN({ state: 'ended_on_lock', lock_to: '2026-12-29T04:00:00Z' }));
  assert.deepEqual([L.word, L.tone], ['Ended on the lock \u00b7 12:00 noon 29 Dec', 'need']);
});

test('review fix: a lock entry starting after check-in: no Copy message; the card says the lock\u2019s times don\u2019t cover check-in', async () => {
  const c = await card(OWN({ state: 'window_differs', start_late: true }, { send: { due: true, can: false, on_lock: false, stale: false, using: false } }));
  const h = c.html();
  assert.doesNotMatch(h, /data-dc="copy"/); assert.match(text(h), /Not sent yet: the lock\u2019s times don\u2019t cover check-in\. Change them in the TTLock app, then check the lock\. Check the lock/);
});

test('review fix: Needs you rows for a code no longer on the lock and one ending on the lock before check-out (red tile)', async () => {
  const list = { ok: true, read: {}, entries: [], needs: [
    { reason: 'missing', stay_uid: 'u1', first: 'Guest A', checkout_at: '2026-12-31T04:00:00Z' },
    { reason: 'ends_early', stay_uid: 'u2', first: 'Guest B', pwd_id: 70021, name: 'Guest B', checkout_at: '2027-01-03T04:00:00Z' }] };
  const D = load(), s = server(null, { list }); hooks(D, s); D.missing(); await settle();
  const rows = D.missing().filter((r) => r.kind === 'lock');
  assert.deepEqual(J(rows.map((r) => r.title)), ['Guest A\u2019s code is no longer on the lock', 'Guest B\u2019s code ends on the lock before check-out']);
  assert.match(text(D.rowHtml(rows[1], () => '')), /Check-out 12:00 noon 3 Jan\. Extend it in the TTLock app: \u201cGuest B\u201d\. Check the lock/);
  const tiles = []; D.rowHtml(rows[0], (t) => { tiles.push(t); return ''; }); assert.deepEqual(tiles, ['bad']);
});

test('review fix (owner 25 Dec 10:58): a guest\u2019s no-end code shows the planned end-date step as text only, no button', async () => {
  const c = await card(OWN({ state: 'no_end', delete_after: '2026-12-31T04:00:00Z' }));
  const h = c.html();
  assert.match(h, /<p class="DC_snote">After lock writes are on, the app can give it an end date\.<\/p>/);
  assert.doesNotMatch(h, /data-dc="(set_end|end)"/, 'no write path now');
  const d = await card(OWN({ state: 'on_lock' }));
  assert.doesNotMatch(d.html(), /DC_snote/, 'only on the no-end state');
});

test('review fix: on a turnover day the departing guest\u2019s still-open card is drawn beside the arriving one (only that card, its own title and id)', async () => {
  const D = load(), s = server(OWN({ state: 'still_open' }, { send: { due: false, can: false, on_lock: false, stale: false, using: true } })); hooks(D, s);
  D.dayOut('u1', STAY, true); await settle();
  const h = D.dayOut('u1', STAY, true);
  assert.match(h, /<h3 class="LC_lbl">Door code \u00b7 Guest A, checked out<\/h3>/); assert.match(h, /id="DC_card_out"/); assert.doesNotMatch(h, /id="DC_card"/);
  s.rec = OWN({ state: 'on_lock' }, { checkout: { held_at: NOWISO() } }); D.need('u1', true); await settle();
  assert.equal(D.dayOut('u1', STAY, true), null, 'lock only: no question card, nothing once it no longer opens');
  const app = read('app.js');
  assert.match(app, /var dcLo = !!dcU \|\| ds\.out\.checkout_date < p\.today/); assert.match(app, /if \(dcX\) html \+= dcX;/);
});

test('review fix: a timed entry not tied to a stay can be ticked as a house code; Save sends it', async () => {
  const list = { ok: true, read: { read_at: NOWISO(), failed: false, never: false, house_confirmed_at: NOWISO(), checking: false }, needs: [], entries: [
    { pwd_id: 70006, name: 'Spare one', no_end: false, start_at: '2026-11-28T06:00:00Z', end_at: '2027-02-25T04:00:00Z', kind: 'unsorted', opens: true }] };
  const D = load(), s = server(null, { list }); hooks(D, s);
  const listeners = {}, el = { innerHTML: '', addEventListener: (k, f) => { listeners[k] = f; }, removeEventListener() {} };
  await D.mount(el, { sub: 'lock-codes', role: 'admin', setTitle() {} }); await settle();
  assert.match(el.innerHTML, /data-dclh="70006"/); assert.match(el.innerHTML, /data-dcl="save"/);
  const ev = (attrs, checked) => ({ target: { checked, closest: () => ({ checked, getAttribute: (k) => (k in attrs ? attrs[k] : null) }) } });
  listeners.click(ev({ 'data-dclh': '70006' }, true)); listeners.click(ev({ 'data-dcl': 'save' })); await settle();
  assert.deepEqual(s.calls.filter((x) => x[0] === 'staff_door_lock_house_v1').at(-1), ['staff_door_lock_house_v1', { p_house: [70006], p_add: false }]);
});
