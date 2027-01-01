// 3.11.12 (owner 24 Dec, "Build it as drawn"): the Door code row on the Now and Next guest cards, Calendar and admin Today. Owner and admin only.
// Run: node --test tests/doorcode-guestcard.test.mjs. Fake data only (4821, Demo Guest Two); the answers have the shape of staff_door_code_v1. Nothing here reaches a lock.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { boot, baseHandlers, HOMEWITH, stayRow, read } from './_a_harness.mjs';

const J = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// one owner/admin answer, the shape of staff_door_code_v1 (door_code_read_v1 with p_manage)
const OWN = (o) => Object.assign({ ok: true, code: '4821', kind: 'generated', generated_from: 'phone', lock_name: 'Guest A 17-19 Oct', lock_status: 'on_lock', lock_error: null, on_lock_at: '2026-10-14T02:04:00Z',
  valid_from: '2026-10-17T06:00:00Z', valid_to: '2026-10-19T04:00:00Z', test_started_at: null, tested_at: null, test: 'ready', sent_at: null, sent_by_role: null, proposed: null, proposed_from: null,
  source: 'airbnb', required: false, lock_writes: true, auto_send_direct: false, history_n: 2 }, o || {});
// what the server gives once a stay's code was removed at check-out: it reads the active code only, so every field of the code is null; the entries still count
const GONE = (o) => OWN(Object.assign({ code: null, kind: null, generated_from: null, lock_name: null, lock_status: null, on_lock_at: null, valid_from: '2026-10-11T16:00:00Z', valid_to: '2026-10-17T04:00:00Z', history_n: 5 }, o || {}));
// every state the row can show, and the words of the drawing (states.png, 24 Dec)
const STATES = [
  ['no code yet', OWN({ code: null, lock_status: null, required: true, proposed: '4821', history_n: 0 }), '', 'Set the door code', 'need', 'alert'],
  ['held off the lock (lock test not passed)', OWN({ lock_status: 'pending', lock_writes: false, lock_error: 'Waiting for the lock test' }), '4821', 'Waiting for the lock test', 'todo', 'clock'],
  ['on its way to the lock', OWN({ lock_status: 'pending' }), '4821', 'Waiting for the lock', 'need', 'clock'],
  ['the lock did not take it', OWN({ lock_status: 'failed', lock_error: 'Lock offline' }), '4821', 'Not on the lock', 'need', 'alert'],
  ['on the lock, to send', OWN(), '4821', 'On the lock \u00b7 to send', 'need', 'clock'],
  ['direct, sends by itself', OWN({ source: 'direct', auto_send_direct: true }), '4821', 'Sends by itself', 'ok', 'check'],
  ['tested, to send', OWN({ tested_at: '2026-10-17T03:00:00Z' }), '4821', 'Tested \u00b7 to send', 'need', 'clock'],
  ['tested and sent', OWN({ tested_at: '2026-10-17T03:00:00Z', sent_at: '2026-10-16T06:00:00Z', sent_by_role: 'admin' }), '4821', 'Tested \u00b7 sent', 'ok', 'check'],
  ['on the lock and sent', OWN({ sent_at: '2026-10-16T06:00:00Z', sent_by_role: 'admin' }), '4821', 'On the lock \u00b7 sent', 'ok', 'check'],
  ['removed at check-out', GONE(), '', 'Removed at check-out', 'todo', 'minus'],
  ['guest already in, never had a code', GONE({ history_n: 0 }), '', 'No code, already in', 'todo', 'minus']];

// ---------------------------------------------------------------- DC_Door.guest, the words
function load() { const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' }; vm.runInContext(read('doorcode/DC_door.js'), vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent })); return win.DC_Door; }
async function row(rec, role = 'admin', o = {}) {
  const D = load(), calls = [];
  D.init({ rpc: (n, a) => { calls.push(n); return Promise.resolve(o.missing ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n } } : { data: J(rec), error: null }); }, role: () => role, redraw: () => {}, toast: () => {}, today: () => '2026-10-15',
    house: () => ({ checkin_time: '2:00 pm', checkout_time: '12:00 noon' }), from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) });
  const first = D.guest('u1'); await settle(); return { first, x: D.guest('u1'), calls };
}
for (const [name, rec, code, word, tone, ic] of STATES) {
  test('door code row: ' + name + ' = "' + word + '"' + (code ? ' with the digits' : ', no digits'), async () => {
    for (const role of ['owner', 'admin']) {
      const { first, x } = await row(rec, role);
      assert.equal(first, null, 'nothing before the answer');
      assert.deepEqual(J(x), { code, word, tone, ic }, role);
    }
  });
}
test('door code row: no row for any other role, switched off, or a server without the functions', async () => {
  for (const role of ['finance', 'cleaner', 'inspector', 'maintenance', 'supplies']) { const r = await row(OWN(), role); assert.equal(r.x, null, role); }
  assert.equal((await row({ ok: false, reason: 'off' })).x, null, 'switched off');
  assert.equal((await row(OWN(), 'admin', { missing: true })).x, null, 'not on this server');
  assert.equal((await row({ ok: false, reason: 'not_authorized' })).x, null);
});
// staff_door_code_v1 (Stay_At_CascadeGSC supabase/migrations/20270206000000_door_codes.sql, door_code_read_v1) reads the stay's active code only (removed_at is null):
// after check-out every field of the code is null, required is false (check-in day passed) and history_n counts the removed code's entries. It never gives lock_status 'removed'.
test('door code row: a removed code is read from the server shape, not from a lock_status the server never sends', () => {
  const src = read('doorcode/DC_door.js'); assert.doesNotMatch(src.slice(src.indexOf('function guest('), src.indexOf('function off(')), /'removed'/);
});
test('door codes: "to come" marks use the minus icon (not the dashboard grid)', () => {
  const src = read('doorcode/DC_door.js'); assert.match(src, /m\.tone === 'need' \? 'clock' : 'minus'\)/); assert.doesNotMatch(src, /function mk\(m\)[^\n]*'dash'/);
});

// ---------------------------------------------------------------- in the app: Calendar Now and Next, admin Today Now and Next
const GID1 = '11111111-1111-4111-8111-111111111111', GID2 = '22222222-2222-4222-8222-222222222222';
const CUR = (o) => Object.assign({ uid: 'stay-1', guest_id: GID1, guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: '2026-10-17', nights: 5, guests: 2, source: 'direct', phone: '0900 000 0000', arrival_ready: { id: true, paid: true, door_code: true } }, o || {});
const NXT = (o) => Object.assign({ uid: 'stay-2', guest_id: GID2, guest_name: 'Demo Guest Two', checkin_date: '2026-10-17', checkout_date: '2026-10-19', nights: 2, guests: 2, source: 'airbnb', phone: '0900 000 0001', messenger: { psid: '2' }, arrival_ready: { id: false, paid: true, door_code: false } }, o || {});
async function app(role, hash, recs, o = {}) {
  const h = baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-17', { uid: 'stay-1' }), stayRow('Demo Guest Two', '2026-10-17', '2026-10-19', { uid: 'stay-2', source: 'airbnb' })], { current_guest: CUR(), next_guest: NXT() }) },
    recs ? { staff_door_code_v1: (a) => ({ data: J(recs[a.p_stay_uid] || { ok: false, reason: 'stay_not_found' }), error: null }) } : {}));
  const a = await boot({ role, hash, handlers: h, winInit: o.noModule ? undefined : (win) => { vm.runInContext(read('doorcode/DC_door.js'), vm.createContext({ window: win, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, encodeURIComponent, decodeURIComponent })); } });
  await a.flush(); await a.flush(); return a;
}
const RECS = { 'stay-1': OWN({ code: '5307', tested_at: '2026-10-14T05:10:00Z', sent_at: '2026-10-13T07:00:00Z', sent_by_role: 'admin', source: 'direct' }), 'stay-2': OWN({ lock_status: 'pending', lock_writes: false, lock_error: 'Waiting for the lock test' }) };
const part = (h, id) => { const s = h.indexOf('id="' + id + '"'); return s < 0 ? '' : h.slice(s, id === 'house' ? h.indexOf('id="next"') : undefined); };

test('Calendar guest card: the Door code row is the first row, above Who is staying; digits in the code pill, the state under them; tap opens the stay\u2019s day', async () => {
  for (const role of ['owner', 'admin']) {
    const h = (await app(role, '#calendar/house', RECS)).els['v-calendar'].innerHTML;
    for (const [id, uid, digits, word, day] of [['next', 'stay-2', '4821', 'Waiting for the lock test', '2026-10-17'], ['house', 'stay-1', '5307', 'Tested \u00b7 sent', '2026-10-12']]) {
      const c = part(h, id), grp = c.match(/<div class="G5_grp"[^>]*>([\s\S]*?)<\/div>/);
      assert.ok(grp, role + ' ' + id + ': the group');
      assert.deepEqual([...grp[1].matchAll(/<span class="G5_t">([^<]+)<\/span>/g)].map((m) => m[1]), ['Door code', 'Who is staying', 'Edit'], role + ' ' + id);
      const r = grp[1].match(/<a class="G5_row DC_gl" href="([^"]+)" aria-label="([^"]+)">([\s\S]*?)<\/a>/);
      assert.ok(r, role + ' ' + id + ': one link row');
      assert.equal(r[1], '#calendar/' + day, 'opens that stay\u2019s day (the Door code card)');
      assert.equal(r[2], 'Door code ' + digits.split('').join(' ') + ', ' + word + '. Open the Door code card');
      assert.match(r[3], new RegExp('<span class="DC_pill DC_psm DC_glp num" aria-hidden="true">' + digits + '</span>'), 'the same blue code pill as the Door code card');
      assert.ok(text(r[3]).includes(word), word);
      assert.equal((r[3].match(/class="G5_chev"/g) || []).length, 1);
      // the old Door code chip, tile and button leave where the row shows
      assert.doesNotMatch(c, /Door code set|No door code|Door code to send|Waiting for the lock test<\/span><\/span><\/span><\/span>/);
      assert.doesNotMatch(c, /class="G5_tile"[^>]*>[^]*?<span>Door code<\/span>/, 'no Door code tile');
      assert.doesNotMatch(c, /class="btn btn-ghost btn-sm" href="#calendar\/[^"]+"><i class="ic-lock"><\/i>Door code<\/a>|Set the door code in Cassy/, 'no Door code button');
    }
  }
});
test('Calendar guest card: no row for other roles, while loading, switched off or on a server without it; the old chip and tile stay there', async () => {
  for (const role of ['finance', 'cleaner', 'inspector', 'maintenance', 'supplies']) {
    const a = await app(role, '#calendar/house', RECS), h = a.els['v-calendar'].innerHTML;
    assert.doesNotMatch(h, /DC_gl/, role); assert.ok(!a.calls.some((c) => c[0] === 'staff_door_code_v1' && /^stay-/.test(c[1].p_stay_uid) && role !== 'cleaner' && role !== 'supplies'), role + ': no read');
  }
  const off = (await app('owner', '#calendar/house', { 'stay-1': { ok: false, reason: 'off' }, 'stay-2': { ok: false, reason: 'off' } })).els['v-calendar'].innerHTML;
  assert.doesNotMatch(off, /DC_gl/, 'switched off');
  const none = (await app('owner', '#calendar/house', null, { noModule: true })).els['v-calendar'].innerHTML;
  assert.doesNotMatch(none, /DC_gl/, 'no module'); assert.match(part(none, 'next'), /Door code<\/span><\/a>|No door code|Door code/, 'the old Door code tile or chip stays');
  const absent = (await app('owner', '#calendar/house', null)).els['v-calendar'].innerHTML; // the harness answers an unknown function with nothing: an error, no row
  assert.doesNotMatch(absent, /DC_gl/);
});
test('admin Today: the Door code row in its own small group under the Arrival and Check-out lines, outside Details; other roles have none', async () => {
  for (const role of ['owner', 'admin']) {
    const h = (await app(role, '#home', RECS)).els['v-home'].innerHTML;
    for (const [cls, digits, word, day, line] of [['AD_now', '5307', 'Tested \u00b7 sent', '2026-10-12', 'Check-out:'], ['AD_next', '4821', 'Waiting for the lock test', '2026-10-17', 'Arrival:']]) {
      const s = h.indexOf('AD_gc ' + cls); assert.ok(s > 0, role + ' ' + cls); const c = h.slice(s, h.indexOf('</section>', s));
      const w = c.indexOf('<p class="AD_when num">' + line), g = c.indexOf('<div class="G5_grp DC_glg" role="group" aria-label="Door code">'), d = c.indexOf('<details class="AD_det"');
      assert.ok(w > 0 && g > w && d > g, role + ' ' + cls + ': under the ' + line + ' line, before Details');
      assert.match(c.slice(g, d), new RegExp('href="#calendar/' + day + '"[^>]*>[\\s\\S]*>' + digits + '</span>'));
      assert.ok(text(c.slice(g, d)).includes(word)); assert.doesNotMatch(c.slice(d), /DC_gl/, 'not inside Details');
    }
  }
  const fin = (await app('finance', '#home', RECS)).els['v-home'].innerHTML; assert.doesNotMatch(fin, /DC_gl/);
});
test('the row ships production-ready: no mock switches, demo states in the ?demo&door= pattern, version 3.11.12 on shell v158', () => {
  const app = read('app.js'), demo = read('demo.js');
  assert.doesNotMatch(app + demo + read('doorcode/DC_door.js') + read('doorcode/DC_door.css'), /MOCK|gc1/);
  for (const st of ['now-nocode', 'now-removed']) assert.ok(demo.includes("'" + st + "'"), st);
  assert.match(demo, /required: !r\.code && stay\.checkin_date >= t/, 'the demo works required out as the server does');
  // 3.11.13 (the door code safeguards, shell v159), 3.11.14 (pay words, shell v160) and 3.11.15 (smart door codes, shell v161) follow: tests/doorcode-lock.test.mjs keeps the newest
  assert.match(app, /version: '3\.(11\.(1[23456789]|2[0-9]|3[0-9])|1[2-9]\.\d+)'/); assert.match(app, /PC_SHELL = 'cs-shell-v1(5[89]|6[0123456789]|[78][0-9])'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v1(5[89]|6[0123456789]|[78][0-9])'/); assert.match(read('package.json'), /"version": "3\.(11\.(1[23456789]|2[0-9]|3[0-9])|1[2-9]\.\d+)"/);
  assert.match(read('lib.js'), /mgr \? \['Door code on the guest card \(3\.11\.12\)'/);
});

// ---------------------------------------------------------------- 3.11.12, owner 24 Dec: "staff should also see the door code for them to be able to test and assist the guest if needed"
// The cleaner role (by role, never by name): the same row on the Calendar Now and Next cards, view only, from staff_door_code_peek_v1 (Stay_At_CascadeGSC
// 20270206000200_door_code_staff_read.sql): {ok, slot, code, lock_status, lock_writes, tested, sent, sends_itself, required}; any other stay not_now_or_next.
const PEEK = (o) => Object.assign({ ok: true, slot: 'next', code: '4821', lock_status: 'on_lock', lock_writes: true, tested: false, sent: false, sends_itself: false, required: false }, o || {});
// codes go on the lock by hand while lock writes are off, so the app may hold none, or other digits than the lock: the cleaner's row never says more than the
// app knows (review 3.11.12: "Not confirmed on the lock", muted digits; "Not in the app yet, ask admin")
const NOTCONF = ['Not confirmed on the lock', 'todo', 'info'];
const PSTATES = [
  ['no code yet', PEEK({ code: null, lock_status: null, required: true }), '', 'Not in the app yet, ask admin', 'todo', 'info'],
  ['no code, already in', PEEK({ slot: 'now', code: null, lock_status: null }), '', 'Not in the app yet, ask admin', 'todo', 'info'],
  ['held off the lock (lock test not passed)', PEEK({ lock_status: 'pending', lock_writes: false }), '4821', ...NOTCONF, true],
  ['on its way to the lock', PEEK({ lock_status: 'pending' }), '4821', ...NOTCONF, true],
  ['the lock did not take it', PEEK({ lock_status: 'failed' }), '4821', ...NOTCONF, true],
  ['on the lock, not sent yet', PEEK(), '4821', 'On the lock \u00b7 not sent yet', 'todo', 'clock'],
  ['direct, sends by itself', PEEK({ sends_itself: true }), '4821', 'Sends by itself', 'ok', 'check'],
  ['tested and sent', PEEK({ tested: true, sent: true }), '4821', 'Tested \u00b7 sent', 'ok', 'check']];
async function prow(rec, role = 'cleaner', o = {}) {
  const D = load(), calls = [];
  D.init({ rpc: (n, a) => { calls.push([n, a]); return Promise.resolve(o.missing ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n } } : { data: J(rec), error: null }); }, role: () => role, redraw: () => {}, toast: () => {}, today: () => '2026-10-15' });
  const first = D.peek('u1'); await settle(); return { first, x: D.peek('u1'), calls };
}
for (const [name, rec, code, word, tone, ic, muted] of PSTATES) {
  test('cleaner door code row: ' + name + ' = "' + word + '"' + (code ? ' with the digits' + (muted ? ' (muted)' : '') : ', no digits'), async () => {
    const { first, x, calls } = await prow(rec);
    assert.equal(first, null, 'nothing before the answer');
    assert.deepEqual(J(x), muted ? { code, word, tone, ic, muted: true } : { code, word, tone, ic });
    assert.deepEqual(J(calls), [['staff_door_code_peek_v1', { p_stay_uid: 'u1' }]], 'one read, the peek only');
  });
}
test('cleaner door code row: refused (another stay), switched off or a server without it = no row; no other role reads the peek', async () => {
  for (const rec of [{ ok: false, reason: 'not_now_or_next' }, { ok: false, reason: 'off' }, { ok: false, reason: 'not_authorized' }]) assert.equal((await prow(rec)).x, null, rec.reason);
  assert.equal((await prow(PEEK(), 'cleaner', { missing: true })).x, null, 'not on this server');
  for (const role of ['owner', 'admin', 'supplies', 'finance', 'inspector', 'maintenance']) { const r = await prow(PEEK(), role); assert.equal(r.x, null, role); assert.equal(r.calls.length, 0, role + ': no call'); }
});
// staff never get a phone, a Messenger id or whether a stay is paid in the payload (the app blocks such a page), so the cleaner's cards carry none
const NOC = (g) => { const x = Object.assign({}, g); delete x.phone; delete x.messenger; delete x.arrival_ready; return x; };
const PRECS = { 'stay-1': PEEK({ slot: 'now', code: '5307', tested: true, sent: true }), 'stay-2': PEEK({ lock_status: 'pending', lock_writes: false }) };
async function capp(role, hash, o = {}) {
  const h = baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', '2026-10-17', { uid: 'stay-1' }), stayRow('Demo Guest Two', '2026-10-17', '2026-10-19', { uid: 'stay-2', source: 'airbnb' }), stayRow('Demo Guest Three', '2026-10-24', '2026-10-26', { uid: 'stay-3', source: 'airbnb' })], { current_guest: NOC(CUR()), next_guest: NOC(NXT()) }),
    staff_door_code_peek_v1: (a) => ({ data: J(role === 'cleaner' ? PRECS[a.p_stay_uid] || { ok: false, reason: 'not_now_or_next' } : { ok: false, reason: 'not_authorized' }), error: null }),
    staff_door_code_v1: () => ({ data: { ok: true, code: null, tested_at: null, test_started_at: null, test: null, test_day: false }, error: null }) });
  const a = await boot({ role, hash, handlers: h, winInit: (win) => { vm.runInContext(read('doorcode/DC_door.js'), vm.createContext({ window: win, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, encodeURIComponent, decodeURIComponent })); } });
  await a.flush(); await a.flush(); return a;
}
test('Calendar guest card, cleaner: the Door code row with the digits and the state, Now and Next; tap opens the day; no edit controls', async () => {
  const a = await capp('cleaner', '#calendar/house'), h = a.els['v-calendar'].innerHTML;
  for (const [id, digits, word, day, m] of [['next', '4821', 'Not confirmed on the lock', '2026-10-17', ' DC_glm'], ['house', '5307', 'Tested \u00b7 sent', '2026-10-12', '']]) {
    const c = part(h, id), grp = c.match(/<div class="G5_grp"[^>]*>([\s\S]*?)<\/div>/);
    assert.ok(grp, id + ': the group');
    assert.equal([...grp[1].matchAll(/<span class="G5_t">([^<]+)<\/span>/g)].map((m) => m[1])[0], 'Door code', id + ': the first row');
    const r = grp[1].match(/<a class="G5_row DC_gl" href="([^"]+)" aria-label="([^"]+)">([\s\S]*?)<\/a>/);
    assert.ok(r, id + ': one link row');
    assert.equal(r[1], '#calendar/' + day, 'opens that stay\u2019s day');
    assert.equal(r[2], 'Door code ' + digits.split('').join(' ') + ', ' + word + '. Open the day');
    assert.match(r[3], new RegExp('<span class="DC_pill DC_psm DC_glp' + m + ' num" aria-hidden="true">' + digits + '</span>'), id + (m ? ': muted digits' : ': plain digits'));
    assert.ok(text(r[3]).includes(word), word);
    assert.doesNotMatch(c, /data-dc="(use|save|change|sent|copy|allow|feature-off|feature-on)"|Change the code|Copy message|Allow check-in now|Door code history/, id + ': nothing to change');
  }
  const peeks = a.calls.filter((c) => c[0] === 'staff_door_code_peek_v1').map((c) => c[1].p_stay_uid);
  assert.deepEqual([...new Set(peeks)].sort(), ['stay-1', 'stay-2'], 'the peek is asked for the Now and Next stays only');
  assert.ok(!a.calls.some((c) => /^staff_door_code_(set|sent|allow|history)_v1$/.test(c[0])), 'no write, no history');
});
test('cleaner: the tap opens a day sheet with no owner door controls', async () => {
  const a = await capp('cleaner', '#calendar/2026-10-17'), h = a.els['v-calendar'].innerHTML + (a.els['sheet'] ? a.els['sheet'].innerHTML : '');
  assert.doesNotMatch(h, /id="DC_card"|data-dc="(use|save|change|sent|copy|allow|feature-off|feature-on)"/);
});
test('Calendar guest card: supplies, finance, inspector, maintenance still have no row', async () => {
  for (const role of ['supplies', 'finance', 'inspector', 'maintenance']) {
    const a = await capp(role, '#calendar/house'); assert.doesNotMatch(a.els['v-calendar'].innerHTML, /DC_gl/, role);
    assert.ok(!a.calls.some((c) => c[0] === 'staff_door_code_peek_v1'), role + ': no peek');
  }
});
test('admin Today stays owner and admin only; the cleaner What\u2019s new says what the row is for', async () => {
  assert.match(read('app.js'), /var dcg = mgr \? DC_gline\(g\) : ''/);
  assert.match(read('lib.js'), /role === 'cleaner' \? \['Door code on the guest card \(3\.11\.12\)'/);
  assert.match(read('demo.js'), /case 'staff_door_code_peek_v1': case/);
});

// review 3.11.12 (LOW): a departing guest's digits do not stay on screen. The peek is read again at the stay's check-out moment (one-off timer) and when the
// app comes back to the front; the server then answers not_now_or_next and the row goes.
test('cleaner door code row: read again at the check-out moment and on visibilitychange; gone once the server says not_now_or_next', async () => {
  const timers = [], listeners = {}, doc = { visibilityState: 'visible', addEventListener: (k, f) => { listeners[k] = f; } };
  const src = read('doorcode/DC_door.js'), win = {}, NOW = Date.parse('2026-10-15T02:00:00Z');
  vm.runInContext(src, vm.createContext({ window: win, document: doc, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: () => {}, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } static parse(x) { return Date.parse(x); } }, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, encodeURIComponent, decodeURIComponent }));
  const D = win.DC_Door; let answer = PEEK({ slot: 'now', code: '5307' }), reads = 0, draws = 0;
  D.init({ rpc: () => { reads++; return Promise.resolve({ data: J(answer), error: null }); }, role: () => 'cleaner', redraw: () => { draws++; }, toast: () => {}, today: () => '2026-10-15', house: () => ({ checkout_time: '12:00 PM' }) });
  D.peek('u1', { uid: 'u1', checkin_date: '2026-10-12', checkout_date: '2026-10-15', checkout_time: '11:00:00' }); await settle();
  assert.equal(D.peek('u1').code, '5307');
  const out = () => timers.filter((t) => t.ms > 60000); // the call time-outs are the other timers
  assert.equal(out().length, 1, 'one timer per stay');
  assert.equal(out()[0].ms, Date.parse('2026-10-15T11:00:00+08:00') - NOW + 1000, 'at the stay\u2019s own check-out (Manila), a second after');
  D.peek('u1'); assert.equal(out().length, 1, 'not set twice');
  answer = { ok: false, reason: 'not_now_or_next' };
  out()[0].f(); assert.ok(draws > 0, 'the timer redraws'); D.peek('u1'); await settle();
  assert.equal(D.peek('u1'), null, 'the departed guest\u2019s digits are gone');
  assert.equal(reads, 2);
  answer = PEEK({ code: '6150' }); doc.visibilityState = 'visible'; listeners.visibilitychange(); D.peek('u1'); await settle();
  assert.equal(D.peek('u1').code, '6150', 'read again when the app comes back to the front');
  assert.equal(D.lib.hh24('1:30 pm'), '13:30'); assert.equal(D.lib.hh24('12:00 AM'), '00:00'); assert.equal(D.lib.hh24('11:00:00'), '11:00'); assert.equal(D.lib.hh24('noon'), '');
});
