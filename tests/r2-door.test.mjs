// R2 (26 Dec): API Unlock and Lock, Door activity, and "Did the door code open the door?". Made-up data only; stubs, nothing reaches a server or a lock.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read } from './_a_harness.mjs';

const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function load(file, name) {
  const win = { ICON: (n) => '<i class="ic-' + n + '"></i>', location: { assign: () => {} } };
  const ctx = vm.createContext({ window: win, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); return t; }, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, Intl, isFinite, RegExp });
  vm.runInContext(read(file), ctx, { filename: file });
  return win[name];
}
const click = (on, attr, val, extra = {}) => { const a = Object.assign({ [attr]: val }, extra); on({ target: { closest: () => ({ getAttribute: (k) => (k in a ? a[k] : null) }) } }); };

async function door(o = {}) {
  const U = load('unlock/U_unlock.js', 'U_Unlock'), calls = [], opened = [];
  const el = { innerHTML: '', l: null, addEventListener: (_, f) => { el.l = f; }, removeEventListener: () => {} };
  const client = {
    functions: { invoke: (_, q) => { calls.push(q.body.action); const b = q.body;
      return Promise.resolve({ data: b.action === 'mine' ? { ok: true, buttons: [{ entry_key: 'front_door' }], api: o.api !== false } : o.press || (b.action === 'lock' ? { ok: true, opened: false, locked: true, code: 'locked' } : { ok: true, opened: true, code: 'opened' }) }); } },
    rpc: (n) => { calls.push(n); return Promise.resolve(o.activity || { data: { ok: true, rows: [], gateway_online: true }, error: null }); }
  };
  await U.mount(el, { client, role: o.role || 'owner', openPage: (u) => opened.push(u) }); await settle();
  return { el, calls, opened, tap: async (a) => { click(el.l, 'data-u', a); await settle(); } };
}

test('R2: a role on the API path gets two equal buttons; one tap each, no second question', async () => {
  const d = await door();
  assert.match(d.el.innerHTML, /data-u="go">.*Unlock.*data-u="lock">.*Lock/);
  await d.tap('lock'); assert.match(text(d.el.innerHTML), /Locked/);
  await d.tap('go'); assert.match(text(d.el.innerHTML), /Unlocked/);
  assert.deepEqual(d.calls.filter((c) => c === 'lock' || c === 'unlock'), ['lock', 'unlock']);
  const k = await door({ api: false, role: 'cleaner' });
  assert.doesNotMatch(k.el.innerHTML, /data-u="lock"|Door activity/); assert.ok(!k.calls.includes('staff_door_activity_v1'), 'a cleaner asks for no activity');
});

test('R2: no answer from the lock shows the TTLock key button, and nothing opens by itself', async () => {
  const d = await door({ press: { ok: true, opened: false, code: 'link_page', open_url: 'https://e.example.test/x', backup: true } });
  await d.tap('go');
  assert.match(text(d.el.innerHTML), /No answer from the lock\. Open the TTLock key\./); assert.equal(d.opened.length, 0);
  await d.tap('backup-open'); assert.deepEqual(d.opened, ['https://e.example.test/x']);
  const f = await door({ press: { ok: true, opened: false, locked: false, code: 'api_lock_failed' } });
  await f.tap('lock'); assert.match(text(f.el.innerHTML), /Not locked this time/);
});

test('R2: Door activity lines, the empty and offline states, and no card on an older server', async () => {
  const at = '2026-01-02T01:00:00Z';
  const d = await door({ activity: { data: { ok: true, gateway_online: false, rows: [{ at, action: 'open', method: 'passcode', who: 'Ana' }, { at, action: 'open', method: 'app', who: 'Zz' }, { at, action: 'close', method: 'auto' }, { at, action: 'open', method: 'key' }, { at, action: 'failed', method: 'passcode' }] }, error: null } });
  const t = text(d.el.innerHTML);
  for (const w of ['Opened · Ana’s code', 'Opened · Zz, app', 'Locked · by itself', 'Opened · key', 'Wrong code tried', 'Lock offline. The list can be late.', 'See all']) assert.ok(t.includes(w), w);
  assert.match(text((await door()).el.innerHTML), /No door activity read yet\./);
  assert.doesNotMatch((await door({ activity: { data: null, error: { code: 'PGRST202' } } })).el.innerHTML, /Door activity/);
});

async function ask(first, o = {}) {
  const D = load('doorcode/DC_door.js', 'DC_Door'), calls = [];
  let d = first;
  D.init({ role: () => o.role || 'cleaner', redraw: () => {}, toast: () => {}, today: () => '2026-12-27', rpc: (n, a) => { calls.push([n, a.p_said || '']); if (a.p_said) { if (o.fail) return Promise.resolve({ data: null, error: { message: 'x' } }); d = Object.assign({}, d, { said: a.p_said, said_at: '2026-12-27T05:51:00Z', by: 'Zed' }); } return Promise.resolve({ data: d, error: null }); } });
  const html = () => D.ask({ uid: 'u1', first: 'Ana' }, { admin: 'Zoe', tell: true });
  html(); await settle();
  return { html, calls, tap: async (a) => { click(D._tap, 'data-dc', a, { 'data-dcu': 'u1' }); await settle(); } };
}
const ASK = { ok: true, has_code: true, started: true, from: '2026-12-27T06:00:00Z', said: null, proof_at: null };

test('R2: the question, its two answers and "not yet"', async () => {
  const y = await ask(ASK);
  assert.match(text(y.html()), /Did the door code open the door\? .*Yes .*No I did not try it yet/);
  await y.tap('said-yes'); assert.match(text(y.html()), /Zed said it opened · 1:51 pm/);
  const n = await ask(ASK);
  await n.tap('said-no'); assert.match(text(n.html()), /Zoe must check the code If Ana is at the door, use the Backup key\. Tell Zoe/);
  const l = await ask(ASK);
  await l.tap('ask-later'); assert.match(text(l.html()), /Door code not tested\. Answer now/);
  await l.tap('ask-now'); assert.match(text(l.html()), /Did the door code open/);
  assert.equal(l.calls.filter((c) => c[1]).length, 0, '"not yet" saves nothing');
  const f = await ask(ASK, { fail: true });
  await f.tap('said-yes'); assert.match(text(f.html()), /Did the door code open.*Not saved\. Try again\./);
});

test('R2: the lock record wins, the time before the code starts, and no code', async () => {
  assert.match(text((await ask(Object.assign({}, ASK, { said: 'no', proof_at: '2026-12-27T05:00:00Z' }))).html()), /^Door code tested · 1:00 pm$/);
  assert.match(text((await ask(Object.assign({}, ASK, { started: false }))).html()), /You can test the door code from 2:00 pm/);
  assert.match(text((await ask({ ok: true, has_code: false })).html()), /No door code in the app yet\. Tell admin\./);
  assert.equal((await ask({ ok: false, reason: 'not_checkin_day' })).html(), '');
});
