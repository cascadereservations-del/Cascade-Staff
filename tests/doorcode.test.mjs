// Door codes (draft, doorcode/DC_door.js): the Door code card on the day (owner, admin), the cleaner's door step, one Needs you row per stay, the ready ring and the history screen.
// Run: node --test tests/doorcode.test.mjs. Fake data only (4821, Guest A); a server in memory with the shapes of the database draft (staff_door_code_v1 and friends). Nothing here reaches a lock.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { read, boot, baseHandlers, HOMEWITH, CS } from './_a_harness.mjs';

const J = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// one owner/admin answer, the shape of staff_door_code_v1
const OWN = (o) => Object.assign({ ok: true, code: '4821', kind: 'generated', generated_from: 'phone', lock_name: 'Guest A 28-31 Dec', lock_status: 'on_lock', lock_error: null, on_lock_at: '2026-12-26T02:04:00Z',
  valid_from: '2026-12-27T16:00:00Z', valid_to: '2026-12-31T04:00:00Z', test_started_at: null, tested_at: null, test: 'ready', sent_at: null, sent_by_role: null, proposed: null, proposed_from: null,
  source: 'airbnb', required: false, lock_writes: true, auto_send_direct: false }, o || {});

function load(o = {}) {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>' };
  const ctx = vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent });
  vm.runInContext(read('doorcode/DC_door.js'), ctx, { filename: 'DC_door.js' });
  return win.DC_Door;
}
// a server in memory: the stay's record, the refusals of the real one, every call written down
function server(rec, o = {}) {
  const s = { calls: [], rec: rec ? J(rec) : null, role: o.role || 'admin' };
  s.rpc = (n, a) => {
    s.calls.push([n, J(a)]);
    if (o.missing) return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + n } });
    if (o.off) return Promise.resolve({ data: { ok: false, reason: 'off' }, error: null });
    if (n === 'list_reply_templates_v1') return Promise.resolve({ data: [{ id: 't1', title: '3.1 Door Code Message', body: 'Hi {first_name}! Smart Lock PIN: {door_pin}\nArrive from {checkin_time}.\nThe code works until {checkout_time}.', airbnb_key: 'door_code' }], error: null });
    if (n === 'staff_door_code_v1') return Promise.resolve({ data: J(s.rec), error: null });
    if (n === 'staff_door_code_set_v1') {
      const c = a.p_code == null ? s.rec.proposed : a.p_code;
      if (c === '2580') return Promise.resolve({ data: { ok: false, reason: 'in_use' }, error: null });
      if (c === '1111') return Promise.resolve({ data: { ok: false, reason: 'weak' }, error: null });
      Object.assign(s.rec, { code: c, kind: a.p_code == null ? 'generated' : 'custom', proposed: a.p_code == null ? null : s.rec.proposed || '4821', sent_at: null, lock_status: s.rec.lock_writes ? 'pending' : 'pending' });
      return Promise.resolve({ data: J(s.rec), error: null });
    }
    if (n === 'staff_door_code_sent_v1') { s.rec.sent_at = a.p_sent ? '2026-12-27T06:00:00Z' : null; return Promise.resolve({ data: J(s.rec), error: null }); }
    if (n === 'staff_door_code_test_v1') { Object.assign(s.rec, { test: 'waiting', test_started_at: new Date().toISOString() }); return Promise.resolve({ data: J(s.rec), error: null }); }
    if (n === 'staff_door_code_history_v1') return Promise.resolve({ data: o.history || { ok: false, reason: 'invalid_input' }, error: null });
    return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'no' } });
  };
  return s;
}
function hooks(D, s, o = {}) {
  const h = { draws: 0, toasts: [], copied: [] };
  D.init({ rpc: s.rpc, role: () => o.role || s.role, redraw: () => { h.draws++; }, toast: (m) => h.toasts.push(m), copy: (t) => { h.copied.push(t); return Promise.resolve(); }, today: () => o.today || '2026-12-26',
    house: () => ({ checkin_time: '2:00 pm', checkout_time: '12:00 noon' }), from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) });
  return h;
}
const tap = async (D, act, uid, extra = {}) => { const a = Object.assign({ 'data-dc': act, 'data-dcu': uid }, extra); D._tap({ target: { closest: () => ({ getAttribute: (k) => (k in a ? a[k] : null) }) } }); await settle(); };
const STAY = { first: 'Guest', checkin_date: '2026-12-28', checkout_date: '2026-12-31', checkin_time: '14:00:00', source: 'airbnb' };
async function card(rec, o = {}) { const D = load(), s = server(rec, o), h = hooks(D, s, o); D.day('u1', STAY); await settle(); return { D, s, h, html: () => D.day('u1', STAY) }; }

// ---------------------------------------------------------------- the pure parts
test('door codes: one next step per state, three marks, and the verdict the ring and Needs you read', () => {
  const L = load().lib;
  assert.equal(L.step(OWN({ required: true, code: null, proposed: '4821' })), 'set');
  assert.equal(L.step(OWN({ lock_status: 'pending', lock_writes: false })), 'wait');
  assert.equal(L.step(OWN({ lock_status: 'failed' })), 'wait');
  assert.equal(L.step(OWN()), 'send', 'on the lock, nobody sent it');
  assert.equal(L.step(OWN({ source: 'direct', auto_send_direct: true })), '', 'direct, sends by itself: nothing to do');
  assert.equal(L.step(OWN({ source: 'direct', auto_send_direct: false })), 'send', 'direct by hand while the switch is off');
  assert.equal(L.step(OWN({ sent_at: '2026-12-27T06:00:00Z' })), '');
  assert.deepEqual(J(L.marks(OWN({ tested_at: '2026-12-28T05:40:00Z', sent_at: '2026-12-27T06:00:00Z' })).map((m) => [m.tone, m.word])), [['ok', 'On the lock'], ['ok', 'Tested'], ['ok', 'Sent']]);
  assert.deepEqual(J(L.marks(OWN({ lock_status: 'pending', lock_writes: false })).map((m) => [m.tone, m.word])), [['need', 'Waiting for the lock test'], ['todo', 'To test'], ['todo', 'To send']]);
  assert.deepEqual(J(L.marks(OWN()).map((m) => m.word)), ['On the lock', 'Test at room prep', 'To send']);
  assert.equal(L.marks(OWN({ source: 'direct', auto_send_direct: true }))[2].word, 'Sends by itself');
  assert.deepEqual(J(L.verdict(OWN({ required: true, code: null }))), { ok: false, step: 'set', miss: 'Door code to set' });
  assert.deepEqual(J(L.verdict(OWN())), { ok: false, step: 'send', miss: 'Door code to send' });
  assert.deepEqual(J(L.verdict(OWN({ lock_status: 'pending', lock_writes: false }))), { ok: false, step: 'wait', miss: 'Waiting for the lock test' });
  assert.equal(L.verdict({ ok: false, reason: 'off' }), null);
});

test('door codes: the Needs you row names the next step, one per stay, only when it is due', () => {
  const L = load().lib, x = { first: 'Guest', checkin_date: '2026-12-28', checkin_time: '14:00:00', source: 'airbnb' };
  assert.equal(J(L.needRow(OWN({ required: true, code: null }), x, '2026-12-26')).title, 'Set Guest\u2019s door code');
  assert.equal(L.needRow(OWN({ required: true, code: null }), x, '2026-12-26').sub, 'Arrives Mon 28 Dec 2:00 pm \u00b7 Airbnb');
  assert.equal(L.needRow(OWN(), x, '2026-12-26'), null, 'send: not due two days out');
  assert.equal(L.needRow(OWN(), x, '2026-12-27').title, 'Send Guest\u2019s door code');
  assert.equal(L.needRow(OWN(), x, '2026-12-27').sub, 'Arrives tomorrow 2:00 pm \u00b7 Airbnb');
  assert.equal(L.needRow(OWN({ sent_at: '2026-12-27T06:00:00Z' }), Object.assign({ roomReady: true }, x), '2026-12-28').title, 'Door code to test: Guest');
  assert.equal(L.needRow(OWN({ sent_at: '2026-12-27T06:00:00Z' }), Object.assign({ roomReady: false }, x), '2026-12-28'), null, 'no row before the room is ready');
  assert.equal(L.needRow(OWN({ lock_status: 'pending', lock_writes: false }), x, '2026-12-27'), null, 'waiting for the lock test: nothing the admin can do');
  assert.equal(L.needRow(OWN({ required: true, code: null }), x, '2027-01-02'), null, 'a stay already begun');
});

test('door codes: refusals and times in plain words; the message is the server template with the code filled', () => {
  const L = load().lib;
  assert.equal(L.why('in_use', '2580'), '2580 is taken. Try another.');
  assert.equal(L.why('weak'), 'Too easy to guess. Try another.');
  assert.equal(L.why('invalid'), 'Use 4 to 9 digits.');
  assert.equal(L.at('2026-12-28T06:12:00Z'), 'Mon 28 Dec, 2:12 pm');
  assert.equal(L.atShort('2027-01-01T04:00:00Z'), '1 Jan, 12:00 noon');
  assert.equal(L.works(OWN()), 'Works 28 Dec, 12:00 am to 31 Dec, 12:00 noon');
  assert.equal(L.span('2026-12-28', '2026-12-31'), '28 to 31 Dec');
  assert.equal(L.span('2026-12-30', '2027-01-02'), '30 Dec to 2 Jan');
  assert.deepEqual(J(L.fill('Hi {first_name}! PIN {door_pin} Wi-Fi {wifi_name}', { first_name: 'Guest', door_pin: '4821' })), { text: 'Hi Guest! PIN 4821 Wi-Fi {wifi_name}', missing: ['wifi_name'] });
});

// ---------------------------------------------------------------- the card
test('door codes card: no code yet = the Needed pill, one Use button, the field in a closed fold; Use saves the proposal', async () => {
  const c = await card(OWN({ required: true, code: null, proposed: '4821', proposed_from: 'phone', required: true, lock_status: 'pending' }));
  const h = c.html(), t = text(h);
  assert.match(h, /DC_needc/, 'the amber border while it is needed');
  assert.match(t, /^Door code Needed Guest arrives Mon 28 Dec, 2:00 pm Use 4821 Last 4 of the guest’s phone Type another code/);
  assert.doesNotMatch(t, /Save and put on the lock|Required|Proposed/);
  assert.match(h, /placeholder="4 digits"/);
  await tap(c.D, 'use', 'u1');
  assert.deepEqual(c.s.calls.find((x) => x[0] === 'staff_door_code_set_v1'), ['staff_door_code_set_v1', { p_stay_uid: 'u1', p_code: null }]);
  assert.ok(c.h.toasts.includes('Door code saved'));
});

test('door codes card: on the lock, not sent = the code and marks, Copy message and the Sent switch on top, the rest folded', async () => {
  const c = await card(OWN()), h = c.html(), t = text(h);
  assert.match(t, /^Door code 4821 On the lock Test at room prep To send Send it to the guest Copy message Sent to the guest See the message/);
  assert.match(t, /More about this code Works 28 Dec, 12:00 am to 31 Dec, 12:00 noon Change the code Door code history Door codes On\. .* Turn off door codes$/);
  assert.match(h, /href="#doorcode\/u1"/);
  assert.equal((h.match(/role="switch"/g) || []).length, 1, 'one Sent switch');
  await tap(c.D, 'copy', 'u1'); await settle();
  assert.deepEqual(c.h.copied, ['Hi Guest! Smart Lock PIN: 4821\nArrive from 2:00 pm.\nThe code works until 12:00 noon.']);
  await tap(c.D, 'sent', 'u1', { 'aria-checked': 'false' });
  assert.deepEqual(c.s.calls.find((x) => x[0] === 'staff_door_code_sent_v1'), ['staff_door_code_sent_v1', { p_stay_uid: 'u1', p_sent: true }]);
  const done = text(c.html());
  assert.match(done, /^Door code 4821 On the lock Test at room prep Sent More about this code/, 'sent: the next step leaves, the card settles to two rows');
  assert.match(done, /Sent to the guest Change the code Door code history Door codes On\. .* Turn off door codes$/, 'the switch moved into More about this code');
});

test('door codes card: the code ends at the stay\u2019s own check-out; an agreed late check-out shows on the card and in the message, not the house time', async () => {
  const c = await card(OWN({ valid_to: '2026-12-31T05:00:00Z' })), t = text(c.html());
  assert.match(t, /More about this code Works 28 Dec, 12:00 am to 31 Dec, 1:00 pm/);
  await tap(c.D, 'copy', 'u1'); await settle();
  assert.deepEqual(c.h.copied, ['Hi Guest! Smart Lock PIN: 4821\nArrive from 2:00 pm.\nThe code works until 1:00 pm.']);
});

test('door codes card: lock writes off = Waiting for the lock test; nothing to copy or mark sent until the code is on the lock; offline = no copy', async () => {
  const c = await card(OWN({ lock_status: 'pending', lock_writes: false, lock_error: 'Waiting for the lock test', start: ST({}) })), h = c.html(), w = text(h);
  assert.match(w, /^Door code 4821 Waiting for the lock test To test To send Waiting for the lock test The code is not on the lock yet More about this code/);
  assert.doesNotMatch(w, /Copy message|Sent to the guest|See the message/, 'no Copy message, no Sent switch, no message: a guest never gets a code the lock does not have');
  assert.equal((h.match(/role="switch"/g) || []).length, 0, 'no Sent switch');
  assert.doesNotMatch(w, /Starts when|Allow check-in now/, 'no start line and no Allow before the lock test');
  const f = text((await card(OWN({ lock_status: 'failed', lock_error: 'x' }))).html());
  assert.match(f, /Waiting for the lock Trying again every 15 minutes More about this code/);
  assert.doesNotMatch(f, /Copy message|Sent to the guest/);
  const p = text((await card(OWN({ lock_status: 'pending' }))).html());
  assert.doesNotMatch(p, /Copy message|Sent to the guest/, 'lock writes on, not on the lock yet: still nothing to send');
});

test('door codes card: a stay already checked in with no code = no Needed pill, no Use, no next step; a code can still be typed', async () => {
  const c = await card(OWN({ code: null, proposed: '4821', proposed_from: 'phone', required: false, lock_status: null, lock_writes: false })), h = c.html(), t = text(h);
  assert.match(t, /^Door code No code Guest is already checked in Type a code/);
  assert.doesNotMatch(t, /Needed|Use 4821/); assert.doesNotMatch(h, /DC_needc/);
  const L = c.D.lib, x = { first: 'Guest', checkin_date: '2026-12-26', source: 'airbnb' }, d = OWN({ code: null, required: false, lock_writes: true });
  assert.equal(L.step(d), ''); assert.deepEqual(J(L.verdict(d)), { ok: true, step: '', miss: '' }); assert.equal(L.needRow(d, x, '2026-12-26'), null, 'no Needs you row');
});

test('door codes ready ring: while lock writes are off the app keeps its old door flag (no "Waiting for the lock test" chip on every stay)', async () => {
  const off = await card(OWN({ lock_status: 'pending', lock_writes: false }));
  assert.equal(off.D.ready('u1'), null, 'lock writes off: null, so DC_v gives undefined and the arrival flag stays');
  const on = await card(OWN({ lock_status: 'pending', lock_writes: true }));
  assert.deepEqual(J(on.D.ready('u1')), { ok: false, step: 'wait', miss: 'Waiting for the lock' });
  const a = read('app.js');
  assert.match(a, /var v = D\.ready\(u\); return v \? v : D\.off\(u\) \? null : undefined;/, 'DC_v: no verdict and not off = undefined (the old way)');
});

test('door codes card: direct and sending by itself = nothing to do; all done = two rows', async () => {
  const a = text((await card(OWN({ source: 'direct', auto_send_direct: true }))).html());
  assert.match(a, /^Door code 4821 On the lock Test at room prep Sends by itself More about this code/);
  const d = text((await card(OWN({ tested_at: '2026-12-28T05:40:00Z', sent_at: '2026-12-27T06:00:00Z' }))).html());
  assert.match(d, /^Door code 4821 On the lock Tested Sent More about this code Works/);
});

test('door codes card: Change the code opens the form in place; a refusal says why; Save sends the typed code; Cancel closes', async () => {
  const c = await card(OWN({ kind: 'custom', code: '7350', proposed: '4821', sent_at: '2026-12-27T06:00:00Z' }));
  await tap(c.D, 'change', 'u1');
  let t = text(c.html());
  assert.match(t, /^Door code 7350 On the lock Test at room prep Sent Save Cancel Use 4821 again$/, 'everything else waits while the form is open');
  c.D._input({ target: { getAttribute: (k) => (k === 'data-dc-in' ? 'u1' : null), value: '25 80' } });
  await tap(c.D, 'save', 'u1');
  assert.match(text(c.html()), /2580 is taken\. Try another\./);
  c.D._input({ target: { getAttribute: (k) => (k === 'data-dc-in' ? 'u1' : null), value: '12' } });
  await tap(c.D, 'save', 'u1');
  assert.match(text(c.html()), /Use 4 to 9 digits\./, 'checked here before any call');
  c.D._input({ target: { getAttribute: (k) => (k === 'data-dc-in' ? 'u1' : null), value: '9157' } });
  await tap(c.D, 'save', 'u1');
  assert.deepEqual(c.s.calls.filter((x) => x[0] === 'staff_door_code_set_v1').map((x) => x[1].p_code), ['2580', '9157']);
  t = text(c.html()); assert.match(t, /^Door code 9157 Waiting for the lock/, 'saved: the form closes, the new code waits for the lock');
  await tap(c.D, 'change', 'u1'); await tap(c.D, 'cancel', 'u1'); assert.doesNotMatch(text(c.html()), /Cancel/);
});

test('door codes card: a server without the functions = null (the old rows stay); switched off = nothing; other roles = null', async () => {
  assert.equal((await card(OWN(), { missing: true })).html(), null);
  const offc = (await card(OWN(), { off: true })).html();
  assert.match(text(offc), /^Door code Door codes Off\. No codes, alerts or tests for anyone until it is on again\. Turn on door codes$/, 'switched off: owner/admin see only the switch to turn it back on');
  const D = load(), s = server(OWN(), { role: 'cleaner' }); hooks(D, s); assert.equal(D.day('u1', STAY), null); assert.equal(s.calls.length, 0, 'no call for a role without the card');
});

// ---------------------------------------------------------------- review fixes: the feature switch, the lock's own pick, history words, role words
function settings(start) {
  const st = { value: start === undefined ? { enabled: true, lock_writes: true, auto_send_direct: false } : start, writes: [], fail: false };
  st.from = (t) => ({ select: () => ({ in: (k, keys) => Promise.resolve({ data: t === 'app_settings' && keys.includes('door_codes') && st.value ? [{ key: 'door_codes', value: J(st.value) }] : [], error: null }) }),
    upsert: (row, opt) => { st.writes.push([t, J(row), J(opt)]); if (st.fail) return Promise.resolve({ error: { message: 'denied' } }); st.value = row.value; return Promise.resolve({ error: null }); } });
  return st;
}
test('door codes switch: owner/admin turn the whole feature off from More about this code and back on from the card; only enabled changes', async () => {
  const D = load(), s = server(OWN()), st = settings(), h = { toasts: [] };
  const base = s.rpc; s.rpc = (n, a) => st.value && st.value.enabled === false && n === 'staff_door_code_v1' ? Promise.resolve({ data: { ok: false, reason: 'off' }, error: null }) : base(n, a);
  D.init({ rpc: s.rpc, role: () => 'owner', redraw: () => {}, toast: (m) => h.toasts.push(m), today: () => '2026-12-26', from: st.from });
  D.day('u1', STAY); await settle();
  assert.match(text(D.day('u1', STAY)), /More about this code .* Door codes On\. Each stay gets its own code, and the cleaner tests it at room prep\. Turn off door codes$/);
  await tap(D, 'feature-off', 'u1');
  assert.deepEqual(st.writes.map((w) => [w[0], w[1].key, w[1].value, w[2]]), [['app_settings', 'door_codes', { enabled: false, lock_writes: true, auto_send_direct: false }, { onConflict: 'key' }]], 'only enabled changes; lock_writes stays');
  assert.deepEqual(h.toasts, ['Door codes are off.']);
  assert.match(text(D.day('u1', STAY)), /Turn on door codes$/);
  await tap(D, 'feature-on', 'u1');
  assert.equal(st.value.enabled, true); assert.equal(st.value.lock_writes, true);
  assert.match(text(D.day('u1', STAY)), /Turn off door codes$/);
  st.fail = true; await tap(D, 'feature-off', 'u1'); assert.equal(h.toasts.at(-1), 'That did not save. Try again.'); assert.equal(st.value.enabled, true);
  const D2 = load(), s2 = server(OWN({ required: true, code: null, proposed: '4821', proposed_from: 'phone', required: true })); D2.init({ rpc: s2.rpc, role: () => 'admin', redraw() {}, today: () => '2026-12-26', from: settings().from }); D2.day('u1', STAY); await settle();
  assert.match(text(D2.day('u1', STAY)), /Turn off door codes$/, 'a stay with no code yet reaches the switch too');
  const D3 = load(), s3 = server(OWN(), { role: 'cleaner' }), st3 = settings(); D3.init({ rpc: s3.rpc, role: () => 'cleaner', redraw() {}, from: st3.from }); await tap(D3, 'feature-off', 'u1'); assert.equal(st3.writes.length, 0, 'other roles cannot switch it');
});
test('door codes: the lock took another code by itself = one line on the head row until it is sent; history count on the row', async () => {
  const c = await card(OWN({ code: '7350', last_clash_at: '2026-12-26T02:09:00Z', history_n: 4 }));
  assert.match(text(c.html()), /^Door code 7350 On the lock Test at room prep To send The lock took 7350 instead\./);
  assert.match(text(c.html()), /Door code history 4 entries/);
  assert.doesNotMatch(text((await card(OWN({ code: '7350', last_clash_at: '2026-12-26T02:09:00Z', sent_at: '2026-12-26T03:00:00Z' }))).html()), /took/);
  assert.doesNotMatch(text((await card(OWN())).html()), /took|entries/);
  const L = load().lib; assert.equal(L.entries({ history_n: 1 }), '1 entry'); assert.equal(L.entries({ history_n: 0 }), '');
});
test('door codes history words: the lock\u2019s own pick, Changed, Removed at check-out; role words come from the app', () => {
  const D = load(); D.init({ rpc: () => Promise.resolve({ data: null, error: null }), role: () => 'owner', roleWord: (r) => ({ cleaner: 'Cleaning team', admin: 'Admin', supplies: 'Supplies team' })[r] || 'Staff' });
  const L = D.lib;
  assert.equal(L.evWord({ kind: 'changed', by_role: 'system', detail: { reason: 'clash' } }, { code: '7350' }), 'The lock took 7350 instead');
  assert.equal(L.evWord({ kind: 'changed', by_role: 'system', detail: { reason: 'clash' } }, { code: null }), 'The lock picked another code');
  assert.equal(L.evWord({ kind: 'removed', detail: { reason: 'changed' } }, {}), 'Changed');
  assert.equal(L.evWord({ kind: 'removed', detail: { reason: 'ended' } }, {}), 'Removed at check-out');
  assert.equal(L.evWord({ kind: 'tested', by_role: 'cleaner' }, {}), 'Tested by Cleaning team');
  assert.equal(L.evWord({ kind: 'tested', by_role: 'laundry' }, {}), 'Tested by Supplies team');
  assert.equal(L.roleWord('automatic'), ''); assert.equal(L.roleWord('system'), '');
  assert.match(read('app.js'), /fold: LC_dayFold, roleWord: CS\.RC_roleWord \}/, 'the app passes its own role word in');
});
test('door codes lock now: a code waiting while lock writes are off is the plan, not a fault (the day card\u2019s words)', () => {
  const L = load().lib, a = { stay_uid: 'u1', first_name: 'Guest', lock_status: 'pending', tested_at: null, sent_at: null };
  const n = L.lockNow(STATS({ active: a, lock_writes: false }));
  assert.equal(n.ok, true); assert.match(text(L.statsHtml(STATS({ active: a, lock_writes: false }))), /All fine .* Guest code now Guest · Waiting for the lock test$/);
  assert.equal(L.lockNow(STATS({ active: a, lock_writes: true })).ok, false, 'with lock writes on, a code not on the lock needs a look');
});

// ---------------------------------------------------------------- the cleaner's door step
test('door codes cleaner: check-in day only; Test first with no digits, then the digits and the time left, then the tick', async () => {
  const rec = { ok: true, code: '4821', tested_at: null, test_started_at: null, test: 'ready' };
  const D = load(), s = server(rec, { role: 'cleaner' }); hooks(D, s, { role: 'cleaner', today: '2026-12-28' });
  assert.equal(D.cleaner({ uid: 'u1', checkin_date: '2026-12-29' }), null, 'not before the check-in day');
  D.cleaner({ uid: 'u1', checkin_date: '2026-12-28' }); await settle();
  let st = D.cleaner({ uid: 'u1', checkin_date: '2026-12-28' });
  // 3.11.15: the keypad test is optional (a read of the lock and a real use are the proof): no chip, and it says so
  assert.equal(st.chip, ''); assert.equal(text(st.html), 'Door Test the door code Optional Test'); assert.doesNotMatch(st.html, /4821/, 'no digits before Test');
  await tap(D, 'test', 'u1');
  assert.deepEqual(s.calls.at(-1), ['staff_door_code_test_v1', { p_stay_uid: 'u1' }]);
  st = D.cleaner({ uid: 'u1', checkin_date: '2026-12-28' });
  assert.match(text(st.html), /^Door 4 8 2 1 Enter it on the keypad About 5 minutes left$/); assert.match(st.html, /<b>4<\/b><b>8<\/b><b>2<\/b><b>1<\/b>/);
  s.rec = { ok: true, code: null, tested_at: '2026-12-28T05:40:00Z', test_started_at: null, test: 'tested' }; D.need('u1', true); await settle();
  st = D.cleaner({ uid: 'u1', checkin_date: '2026-12-28' }); assert.equal(text(st.html), 'Door Door code tested \u00b7 1:40 pm'); assert.equal(st.chip, '');
  s.rec = { ok: true, code: '4821', tested_at: null, test_started_at: '2026-12-28T05:00:00Z', test: 'failed' }; D.need('u1', true); await settle();
  st = D.cleaner({ uid: 'u1', checkin_date: '2026-12-28' }); assert.equal(text(st.html), 'Door No signal from the lock yet Admin knows Try again');
  s.rec = { ok: true, code: null, tested_at: null, test_started_at: null, test: 'not_on_lock' }; D.need('u1', true); await settle();
  assert.equal(D.cleaner({ uid: 'u1', checkin_date: '2026-12-28' }), null, 'not on the lock: no step');
});

// ---------------------------------------------------------------- history
test('door codes history: this stay first with one list newest first, earlier stays closed with Removed; no digits for a removed code', () => {
  const L = load().lib;
  const h = L.histHtml({ ok: true, stays: [
    { stay_uid: 'u1', this_stay: true, first_name: 'Guest', checkin_date: '2026-12-28', checkout_date: '2026-12-31', source: 'direct', codes: [{ code: '4821', kind: 'generated', generated_from: 'phone', lock_name: 'Guest A 28-31 Dec S2', valid_from: '2027-12-27T16:00:00Z'.replace('2027', '2026'), valid_to: '2026-12-31T04:00:00Z', removed_at: null,
      events: [{ at: '2026-12-26T02:02:00Z', kind: 'set', by_role: 'system' }, { at: '2026-12-26T02:04:00Z', kind: 'on_lock', by_role: 'system' }, { at: '2026-12-27T06:00:00Z', kind: 'sent', by_role: 'automatic' }, { at: '2026-12-28T05:40:00Z', kind: 'tested', by_role: 'cleaner' }, { at: '2026-12-28T05:35:00Z', kind: 'test_started', by_role: 'cleaner' }, { at: '2026-12-28T06:12:00Z', kind: 'entry', by_role: 'system' }] }] },
    { stay_uid: 'u0', this_stay: false, first_name: 'Other', checkin_date: '2026-12-25', checkout_date: '2026-12-28', source: 'airbnb', codes: [{ code: null, kind: 'custom', lock_name: 'Guest B', valid_from: '2026-12-24T06:00:00Z', valid_to: '2026-12-28T04:00:00Z', removed_at: '2026-12-28T03:20:00Z', removed_reason: 'ended', events: [{ at: '2026-12-23T01:00:00Z', kind: 'set', by_role: 'admin' }, { at: '2026-12-28T03:20:00Z', kind: 'removed', by_role: 'system', detail: { reason: 'ended' } }] }] }] });
  const t = text(h);
  assert.match(t, /^This stay Guest 4821 28 to 31 Dec · Direct Guest A 28-31 Dec S2 · works 28 Dec, 12:00 am to 31 Dec, 12:00 noon Mon 28 Dec, 2:12 pm Code used Mon 28 Dec, 1:40 pm Tested by Cleaner Sun 27 Dec, 2:00 pm Sent by email Sat 26 Dec, 10:04 am On the lock Sat 26 Dec, 10:02 am Set, last 4 of the guest’s phone/);
  assert.match(t, /Earlier stays Other 25 to 28 Dec · Airbnb Removed 25 to 28 Dec · Airbnb Guest B · worked 24 Dec, 2:00 pm to 28 Dec, 12:00 noon Mon 28 Dec, 11:20 am Removed at check-out Wed 23 Dec, 9:00 am Set by Admin, typed$/);
  assert.doesNotMatch(t, /Test started/, 'the start of a test is not a line of its own');
});
test('door codes layout words: a stay line with no lock name starts with a capital; dates and times never split on screen', () => {
  const L = load().lib;
  const h = L.histHtml({ ok: true, stays: [{ stay_uid: 'u1', this_stay: true, first_name: 'Guest', checkin_date: '2026-12-28', checkout_date: '2026-12-31', source: 'airbnb', codes: [{ code: '4821', lock_name: '', valid_from: '2026-12-27T16:00:00Z', valid_to: '2026-12-31T04:00:00Z', removed_at: null, events: [] }] }] });
  assert.match(h, /class="DC_l3 num">Works 28\u00a0Dec, 12:00\u00a0am to 31\u00a0Dec, 12:00\u00a0noon</);
  const s = L.statsHtml({ ok: true, battery: 76, battery_at: '2026-12-26T01:48:00Z', connection: 'down', down_since: '2026-12-26T01:15:00Z', last_ok_at: '2026-12-26T01:10:00Z', codes_on_lock: 3 });
  assert.match(s, /Offline since Sat\u00a026\u00a0Dec, 9:15\u00a0am/); assert.match(s, /Last read Sat\u00a026\u00a0Dec, 9:10\u00a0am/);
});

test('door codes history screen: mounts for owner and admin with the stay from the address, reads the history once', async () => {
  const D = load(), s = server(null, { history: { ok: true, stays: [] } }); hooks(D, s);
  const el = { innerHTML: '', addEventListener() {}, removeEventListener() {} };
  await D.mount(el, { sub: encodeURIComponent('abc@airbnb.com'), role: 'admin' });
  assert.deepEqual(s.calls, [['staff_door_lock_stats_v1', {}], ['staff_door_code_history_v1', { p_stay_uid: 'abc@airbnb.com' }]]);
  assert.match(text(el.innerHTML), /No door code for this stay yet/);
  assert.doesNotMatch(el.innerHTML, /DC_stats/, 'a server without the lock stats: no card, the history still shows');
  const el2 = { innerHTML: '', addEventListener() {}, removeEventListener() {} }; await D.mount(el2, { sub: 'x', role: 'cleaner' }); assert.equal(s.calls.length, 2, 'no read for another role');
});

// ---------------------------------------------------------------- the lock now (owner's 16:32 ask): a card on top of the history
const STATS = (o) => Object.assign({ ok: true, battery: 76, battery_at: '2026-12-26T01:48:00Z', gateway_online: true, connection: 'ok', down_since: null, last_ok_at: '2026-12-26T01:56:00Z',
  last_entry_at: '2026-12-26T00:25:00Z', last_entry_type: 'passcode', codes_on_lock: 3, active: { stay_uid: 'u1', first_name: 'Guest', lock_status: 'on_lock', tested_at: '2026-12-26T00:20:00Z', sent_at: '2026-12-25T06:00:00Z' }, battery_todo_open: false }, o || {});
test('door codes lock now: battery with the date read, connection, last entry (no digits), codes on the lock and the guest code; soft green when fine', () => {
  const L = load().lib, h = L.statsHtml(STATS()), t = text(h);
  assert.match(h, /class="card glass DC_stats DC_sok"/); assert.doesNotMatch(h, /DC_sbad/);
  assert.equal(t, 'The lock now All fine Battery 76% · read Sat 26 Dec, 9:48 am Lock connection Online Last entry Code · Sat 26 Dec, 8:25 am Codes on the lock 3 Guest code now Guest · On the lock · Tested · Sent');
  assert.match(h, /ic-zap/); assert.match(h, /ic-wifi"/); assert.match(h, /ic-door/); assert.match(h, /ic-lock/); assert.match(h, /ic-checks/);
  assert.equal(L.lockNow(STATS({ active: null })).ok, true, 'no guest code now is fine');
  assert.match(text(L.statsHtml(STATS({ active: null }))), /Guest code now None now$/);
});
test('door codes lock now: battery at 30% or under, the lock offline, or the guest code off the lock = soft amber, the row says what and since when', () => {
  const L = load().lib;
  const low = L.statsHtml(STATS({ battery: 30, battery_todo_open: true })), tl = text(low);
  assert.match(low, /DC_stats DC_sneed/); assert.match(low, /class="DC_si DC_sbad" data-dcs="battery"/);
  assert.match(tl, /Needs a look Battery 30% · read Sat 26 Dec, 9:48 am To-do for the team: Replace the door lock batteries Lock connection Online/);
  assert.match(text(L.statsHtml(STATS({ battery: 22 }))), /22% · read Sat 26 Dec, 9:48 am Replace the batteries soon/);
  assert.equal(L.lockNow(STATS({ battery: 31 })).ok, true, '31% is fine');
  const down = L.statsHtml(STATS({ connection: 'down', gateway_online: false, down_since: '2026-12-26T01:10:00Z', last_ok_at: '2026-12-26T01:05:00Z' }));
  assert.match(down, /DC_sneed/); assert.match(down, /ic-wifioff/); assert.match(text(down), /Lock connection Offline since Sat 26 Dec, 9:10 am Last read Sat 26 Dec, 9:05 am/);
  assert.match(text(L.statsHtml(STATS({ connection: 'unknown', battery: null, battery_at: null }))), /Battery Not read yet Lock connection Not known yet/);
  assert.equal(L.lockNow(STATS({ connection: 'unknown' })).ok, false, 'not known is not fine');
  const off = L.statsHtml(STATS({ active: { first_name: 'Guest', lock_status: 'failed', tested_at: null, sent_at: null } }));
  assert.match(off, /DC_sneed/); assert.match(text(off), /Guest code now Guest · Not on the lock$/);
  assert.match(text(L.statsHtml(STATS({ last_entry_at: null, last_entry_type: null }))), /Last entry None yet/);
});
test('door codes lock now: loading, absent and failed reads', async () => {
  const L = load().lib; assert.match(L.statsHtml(null), /skel/); assert.equal(L.statsHtml({ absent: 1 }), '');
  assert.match(text(L.statsHtml({ err: 1 })), /Could not read the lock’s state\. Try again/);
  const D = load(), s = server(null, { history: { ok: true, stays: [] } }); hooks(D, s);
  const rpc = s.rpc; s.rpc = (n, a) => n === 'staff_door_lock_stats_v1' ? Promise.resolve({ data: STATS({ battery: 25, battery_todo_open: true }), error: null }) : rpc(n, a);
  D.init({ rpc: s.rpc, role: () => 'owner' });
  const el = { innerHTML: '', addEventListener() {}, removeEventListener() {} }; await D.mount(el, { sub: 'u1', role: 'owner' });
  assert.ok(el.innerHTML.indexOf('DC_stats DC_sneed') >= 0 && el.innerHTML.indexOf('DC_stats') < el.innerHTML.indexOf('No door code for this stay yet'), 'the card sits on top of the history');
  assert.match(text(el.innerHTML), /Replace the door lock batteries/);
});
test('door codes demo: the lock stats answer the server shape with made-up numbers; ?lock=low and ?lock=down; ?door=off hides the feature', () => {
  const d = read('demo.js');
  assert.match(d, /case 'staff_door_lock_stats_v1': return done\(DC_demo/);
  assert.match(d, /battery: lk === 'low' \? 25 : 76/); assert.match(d, /connection: lk === 'down' \? 'down' : 'ok'/);
  assert.match(d, /=== 'off'\) return \{ ok: false, reason: 'off' \}/);
});

// ---------------------------------------------------------------- the app around it
async function app(rec, o = {}) {
  const cal = [{ guest_name: 'Guest A', checkin_date: '2026-10-16', checkout_date: '2026-10-19', status: 'confirmed', source: 'airbnb', uid: 'u-a', arrival_ready: { id: true, paid: true, door_code: false } }];
  const h = baseHandlers(o.role || 'admin', Object.assign({ staff_home_v1: () => HOMEWITH(cal) }, rec === 'missing' ? {} : { staff_door_code_v1: () => ({ data: J(rec), error: null }) }));
  const a = await boot({ role: o.role || 'admin', hash: '#calendar', handlers: h, winInit: (win) => { vm.runInContext(read('doorcode/DC_door.js'), vm.createContext({ window: win, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, encodeURIComponent, decodeURIComponent })); } });
  await a.click({ 'data-day': '2026-10-16' }); await a.flush(); await a.flush();
  return a;
}
test('door codes in the app: the day sheet card replaces "Not set yet" and the Cassy row; a server without it keeps them', async () => {
  const a = await app(OWN({ required: true, code: null, proposed: '4821', proposed_from: 'phone', lock_status: 'pending', required: true }));
  const s = a.els['cs-body'].innerHTML;
  assert.match(s, /id="DC_card"/); assert.match(text(s), /Door code Needed Guest arrives Fri 16 Oct, 2:00 pm Use 4821/);
  assert.doesNotMatch(s, /Set the door code in Cassy/); assert.doesNotMatch(text(s), /Not set yet/);
  assert.ok(a.calls.some((c) => c[0] === 'staff_door_code_v1' && c[1].p_stay_uid === 'u-a'));
  const old = await app('missing'), o = old.els['cs-body'].innerHTML; // the harness answers an unknown function with nothing (an error, not "not found"): the card says so; "not found" is the card test above
  assert.match(text(o), /Could not load the door code\. Try again/); assert.doesNotMatch(o, /Use 4821/);
});
test('door codes in the app: wiring is small and guarded; the module ships with the shell; the ring and chips read the next step', () => {
  const src = read('app.js'), lib = read('lib.js');
  assert.match(src, /dcH == null && rd && ds\.arrive && rd\.door_code === false\) kv \+= LC_kv\('Door code', 'Not set yet', true\)/);
  assert.match(src, /doorcode: \{ src: 'doorcode\/DC_door\.js', css: 'doorcode\/DC_door\.css', global: 'DC_Door', title: 'Door code history', roles: \['owner', 'admin'\]/);
  assert.match(read('index.html'), /<script src="doorcode\/DC_door\.js"><\/script>\s*<script src="app\.js">/); assert.match(read('index.html'), /id="v-doorcode"/);
  assert.match(read('sw.js'), /'\.\/doorcode\/DC_door\.js', '\.\/doorcode\/DC_door\.css'/);
  assert.match(lib, /miss: r\.door_miss \|\| 'No door code yet'/);
  const r = CS.H_ready({ id: true, paid: true, door_code: false, door_miss: 'Door code to send' }, 'admin');
  assert.equal(CS.V7_ring(r, null).line, 'Door code to send'); assert.equal(CS.H_readyChips(r)[2].word, 'Door code to send');
  assert.equal(CS.NY_line({ door: 2 }).line, '2 door codes'); assert.equal(CS.NY_line({ door: 1 }).line, 'A door code');
  // public repository: no real code, phone or name in the module
  const mod = read('doorcode/DC_door.js'); assert.doesNotMatch(mod, /\b09\d{9}\b|\+639/); assert.doesNotMatch(mod, /\/v3\/lock\/unlock/, 'never unlocks');
  const css = read('doorcode/DC_door.css'); assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b/i, 'tokens only, no raw colours');
});

// ---------------------------------------------------------------- the check-in start (owner, 24 Dec): unit ready or the check-in time, Allow check-in now
const ST = (o) => Object.assign({ at: '2026-12-28T06:00:00Z', why: 'checkin', started: false, waits_for_day: false, checkin_at: '2026-12-28T06:00:00Z', ready_at: null, ready_how: null, ready_by_role: null,
  allowed_at: null, allowed_by_role: null, other_until: null, test_open: false }, o || {});
test('door codes start: the card says when the code starts, in plain words', () => {
  const D = load(); D.init({ rpc: () => Promise.resolve({ data: null, error: null }), role: () => 'owner', today: () => '2026-12-28', roleWord: (r) => ({ admin: 'Admin', owner: 'Owner' })[r] || 'Staff' });
  const W = (st) => D.lib.startWords(OWN({ start: ST(st) }));
  assert.equal(W({}), 'Starts when the unit is ready, or at 2:00 pm');
  assert.equal(W({ at: '2026-12-28T03:00:00Z', why: 'ready', started: true, ready_at: '2026-12-28T03:20:00Z', ready_how: 'ready' }), 'Started at unit ready, 11:20 am');
  assert.equal(W({ at: '2026-12-28T03:00:00Z', why: 'report', started: true, ready_at: '2026-12-28T03:20:00Z', ready_how: 'report' }), 'Started at unit ready, 11:20 am', 'the report counts as unit ready');
  assert.equal(W({ at: '2026-12-28T16:00:00Z', why: 'checkin_day', waits_for_day: true, checkin_at: '2026-12-29T06:00:00Z', ready_at: '2026-12-28T07:10:00Z' }), 'Unit ready. Waits for check-in day: starts 12:00 am on Tue 29 Dec');
  assert.equal(W({ started: true }), 'Started at check-in time, 2:00 pm');
  assert.equal(W({ at: '2026-12-28T01:00:00Z', why: 'allowed', started: true, allowed_at: '2026-12-28T01:05:00Z', allowed_by_role: 'admin' }), 'Started early, allowed by Admin, 9:05 am');
  assert.equal(W({ at: '2026-12-28T07:00:00Z', why: 'after_checkout' }), 'Starts when the earlier guest leaves, 3:00 pm');
  assert.equal(D.lib.startWords(OWN()), '', 'an older server without start: nothing said');
  assert.equal(D.lib.canAllow(OWN({ start: ST({}) })), true);
  assert.equal(D.lib.canAllow(OWN({ start: ST({ started: true }) })), false, 'started: no Allow');
  assert.equal(D.lib.canAllow(OWN({ required: true, code: null, start: ST({}) })), false, 'no code: no Allow');
});
function allowServer(rec, o = {}) {
  const s = server(rec, o), base = s.rpc;
  s.rpc = (n, a) => {
    if (n !== 'staff_door_code_allow_v1') return base(n, a);
    s.calls.push([n, J(a)]);
    if (s.rec.start.started) return Promise.resolve({ data: { ok: false, reason: 'started' }, error: null });
    Object.assign(s.rec.start, { at: '2026-12-28T01:00:00Z', why: 'allowed', started: true, allowed_at: '2026-12-28T01:05:00Z', allowed_by_role: 'admin', other_until: null });
    return Promise.resolve({ data: J(s.rec), error: null });
  };
  return s;
}
test('door codes card: Allow check-in now starts the code in one tap; shown only while it has not started', async () => {
  const D = load(), s = allowServer(OWN({ sent_at: '2026-12-26T06:00:00Z', start: ST({}) })), h = hooks(D, s); D.day('u1', STAY); await settle();
  let t = text(D.day('u1', STAY));
  assert.match(t, /Starts when the unit is ready, or at 2:00 pm/); assert.match(t, /Allow check-in now/);
  await tap(D, 'allow', 'u1');
  assert.deepEqual(s.calls.at(-1), ['staff_door_code_allow_v1', { p_stay_uid: 'u1' }], 'nobody else in: no confirm, one call');
  t = text(D.day('u1', STAY));
  assert.match(t, /Started early, allowed by Admin, 9:05 am/); assert.doesNotMatch(t, /Allow check-in now/, 'started: the button goes');
  assert.ok(h.toasts.includes('Check-in allowed. The code starts now.'));
});
test('door codes card: another guest still in = one confirm that says so plainly; Cancel keeps it as it was', async () => {
  const D = load(), s = allowServer(OWN({ sent_at: '2026-12-26T06:00:00Z', start: ST({ other_until: '2026-12-28T04:00:00Z' }) })); hooks(D, s, { today: '2026-12-28' }); D.day('u1', STAY); await settle();
  await tap(D, 'allow', 'u1');
  assert.equal(s.calls.filter((c) => c[0] === 'staff_door_code_allow_v1').length, 0, 'asks first');
  let html = D.day('u1', STAY), t = text(html);
  assert.match(t, /Another guest is still in the unit until 12:00 noon\. Start Guest\u2019s code now anyway\? Start now Cancel/);
  assert.match(html, /role="alertdialog"/);
  await tap(D, 'allow-no', 'u1'); assert.match(text(D.day('u1', STAY)), /Allow check-in now/); assert.equal(s.calls.filter((c) => c[0] === 'staff_door_code_allow_v1').length, 0);
  await tap(D, 'allow', 'u1'); await tap(D, 'allow-yes', 'u1');
  assert.equal(s.calls.filter((c) => c[0] === 'staff_door_code_allow_v1').length, 1, 'one confirm, one call');
  assert.match(text(D.day('u1', STAY)), /Started early, allowed by Admin/);
});
test('door codes card: Allow check-in now opens the day before check-in day; earlier it is hidden, and a refusal says when', async () => {
  const D = load();
  assert.equal(D.lib.canAllow(OWN({ start: ST({ allow_too_early: true }) })), false, 'too early: hidden');
  assert.equal(D.lib.canAllow(OWN({ start: ST({ allow_too_early: false }) })), true);
  assert.equal(D.lib.canAllow(OWN({ lock_writes: false, start: ST({}) })), false, 'lock writes off: hidden');
  const c = await card(OWN({ sent_at: '2026-12-26T06:00:00Z', start: ST({ allow_too_early: true }) })), t = text(c.html());
  assert.match(t, /Starts when the unit is ready, or at 2:00 pm/); assert.doesNotMatch(t, /Allow check-in now/);
  const s = server(OWN({ sent_at: '2026-12-26T06:00:00Z', start: ST({}) })), base = s.rpc, E = load();
  s.rpc = (n, a) => n === 'staff_door_code_allow_v1' ? (s.calls.push([n, J(a)]), Promise.resolve({ data: { ok: false, reason: 'too_early' }, error: null })) : base(n, a);
  const eh = hooks(E, s); E.day('u1', STAY); await settle(); await tap(E, 'allow', 'u1');
  assert.ok(eh.toasts.includes('Allow check-in now opens the day before check-in.'));
});
test('door codes cleaner: the earlier guest not out yet = the test is refused in plain words', async () => {
  const rec = { ok: true, code: '4821', tested_at: null, test_started_at: null, test: 'ready', test_day: true };
  const D = load(), s = server(rec, { role: 'cleaner' }), base = s.rpc;
  s.rpc = (n, a) => n === 'staff_door_code_test_v1' ? (s.calls.push([n, J(a)]), Promise.resolve({ data: { ok: false, reason: 'earlier_guest' }, error: null })) : base(n, a);
  const h = hooks(D, s, { role: 'cleaner', today: '2026-12-28' });
  D.cleaner({ uid: 'u1', checkin_date: '2026-12-29' }); await settle(); await tap(D, 'test', 'u1');
  assert.ok(h.toasts.includes('The earlier guest has not checked out yet. Test after they leave.'));
});
test('door codes card: started at unit ready = the time in the line, no Allow; the waiting card says it waits for check-in day', async () => {
  const a = await card(OWN({ start: ST({ at: '2026-12-26T01:00:00Z', why: 'ready', started: true, ready_at: '2026-12-26T01:20:00Z', ready_how: 'ready' }) }));
  let t = text(a.html()); assert.match(t, /Started at unit ready, 9:20 am/); assert.doesNotMatch(t, /Allow check-in now/);
  const b = await card(OWN({ start: ST({ at: '2026-12-27T16:00:00Z', why: 'checkin_day', waits_for_day: true, ready_at: '2026-12-26T01:20:00Z', ready_how: 'ready' }) }));
  t = text(b.html()); assert.match(t, /Unit ready\. Waits for check-in day: starts 12:00 am on Mon 28 Dec/); assert.match(t, /Allow check-in now/);
});
test('door codes cleaner: before check-in day only once the unit is ready (test_day); Test then opens the code; the words while it opens', async () => {
  const rec = { ok: true, code: '4821', tested_at: null, test_started_at: null, test: 'ready', test_day: true };
  const D = load(), s = server(rec, { role: 'cleaner' }); hooks(D, s, { role: 'cleaner', today: '2026-12-28' });
  D.cleaner({ uid: 'u1', checkin_date: '2026-12-29' }); await settle();
  let st = D.cleaner({ uid: 'u1', checkin_date: '2026-12-29' });
  assert.equal(text(st.html), 'Door Test the door code Optional Test', 'unit ready today, check-in tomorrow: Test right after the ready press (optional, 3.11.15)');
  s.rec = { ok: true, code: '4821', tested_at: null, test_started_at: '2026-12-28T07:00:00Z', test: 'opening', test_day: true }; D.need('u1', true); await settle();
  st = D.cleaner({ uid: 'u1', checkin_date: '2026-12-29' });
  assert.match(text(st.html), /^Door 4 8 2 1 Opening the code for your test The lock gets it within about 5 minutes\. Wait for \u201cEnter it on the keypad\u201d\.$/); assert.equal(st.chip, '');
  s.rec = { ok: true, code: null, tested_at: null, test_started_at: null, test: 'ready', test_day: false }; D.need('u1', true); await settle();
  assert.equal(D.cleaner({ uid: 'u1', checkin_date: '2026-12-29' }), null, 'not ready yet: no step before the check-in day');
});
test('door codes history words: unit ready, waits for check-in day, the test, allowed early by a role word; Allow says it once', () => {
  const D = load(); D.init({ rpc: () => Promise.resolve({ data: null, error: null }), role: () => 'owner', roleWord: (r) => ({ admin: 'Admin', cleaner: 'Cleaning team' })[r] || 'Staff' });
  const w = (kind, detail, by) => D.lib.evWord({ kind, detail, by_role: by || 'system' }, {});
  assert.equal(w('start_moved', { why: 'ready', was: 'checkin' }), 'Unit ready: the code starts now');
  assert.equal(w('start_moved', { why: 'report', was: 'checkin' }), 'Cleaning report in: the code starts now');
  assert.equal(w('start_moved', { why: 'checkin_day', was: 'checkin' }), 'Unit ready: the code waits for check-in day');
  assert.equal(w('start_moved', { why: 'test', was: 'checkin_day' }), 'Opened for the cleaner\u2019s test');
  assert.equal(w('start_moved', { why: 'checkin_day', was: 'test' }), 'Test done, the start is back');
  assert.equal(w('start_moved', { why: 'checkin', was: 'ready' }), 'Start back to the check-in time');
  assert.equal(w('start_moved', { why: 'allowed', was: 'checkin' }), '', 'Allow has its own line');
  assert.equal(w('allowed_early', {}, 'admin'), 'Check-in allowed early by Admin');
});
test('door codes in the app: the unit ready press reads the door code again; the message gives the stay\u2019s own check-in time', () => {
  const a = read('app.js');
  assert.match(a, /if \(on\) E_vibe\('tap'\); if \(DC\(\) && DC\(\)\.fresh\) DC\(\)\.fresh\(\); return true;/);
  const d = read('doorcode/DC_door.js'); assert.match(d, /if \(hm\(s\.checkin_time\)\) v\.checkin_time = hm\(s\.checkin_time\);/);
});
test('door codes demo: the check-in start states and Allow check-in now answer the server shape', () => {
  const d = read('demo.js');
  for (const st of ['started-ready', 'allow-now', 'waiting-ready', 'opening']) assert.ok(d.includes("'" + st + "'"), st);
  assert.match(d, /case 'staff_door_code_allow_v1': case 'staff_door_lock_stats_v1': return done\(DC_demo/);
  assert.match(d, /if \(startOf\(\)\.started\) return \{ ok: false, reason: 'started' \}/);
  assert.match(d, /if \(startOf\(\)\.allow_too_early\) return \{ ok: false, reason: 'too_early' \}/, 'the demo refuses Allow before the day before check-in, like the server');
  assert.match(d, /o\.allow_too_early = stay\.checkin_date > CS\.addDays\(t, 1\)/);
  assert.match(d, /start: startOf\(\), last_clash_at/);
});
