// Staff 3.4.70: guest-message controls. messages/M_lib.js (shared), messages/M_messages.js (Coming up and Sending), and the four places that use them:
// the booking sheet (manage/N_bookings.js), the Inbox thread (inbox/X_inbox.js), Templates (reply/T_templates.js) and Today (app.js).
// Run: node --test tests/M_messages.test.mjs. Frozen clock: Tue 1 Dec 2026, 09:00 in Manila. A recording client carries the exact function and argument names.
// All names and texts are made up; nothing here calls a server.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle, plain } from './X_harness.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-01T01:00:00Z');
const MODS = [];
afterEach(() => { for (const m of MODS.splice(0)) { try { m.unmount(); } catch (e) { /* gone */ } } });

class Root {
  constructor() { this.html = ''; this.l = {}; this.writes = 0; }
  set innerHTML(v) { this.html = String(v); this.writes++; }
  get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); }
  removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector() { return null; }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  // a target node carrying data attributes; closest('[a],[b]') finds the node when it has one of them
  node(attrs) { const t = { getAttribute: (k) => (k in attrs ? attrs[k] : null), hasAttribute: (k) => k in attrs, value: attrs.value }; t.closest = (sel) => (sel.split(',').some((s) => { const m = /^\[([\w-]+)\]$/.exec(s.trim()); return m && m[1] in attrs; }) ? t : null); return t; }
  async emit(type, attrs) { for (const f of this.l[type] || []) await f({ target: this.node(attrs), preventDefault() {} }); await settle(); }
  // every drawn tag with a data attribute of this value, as an attribute map
  tags(name, val) {
    const out = []; for (const m of this.html.matchAll(/<(button|select|a)\b[^>]*>/g)) {
      const at = {}; for (const a of m[0].matchAll(/ ([\w-]+)="([^"]*)"/g)) at[a[1]] = a[2].replace(/&amp;/g, '&');
      if (name in at && (val == null || at[name] === val)) out.push(Object.assign({ _tag: m[0] }, at));
    } return out;
  }
  async tap(name, val, nth = 0) { const t = this.tags(name, val)[nth]; assert.ok(t, name + '=' + val + ' is drawn'); if (/ disabled/.test(t._tag)) return false; const { _tag, ...at } = t; await this.emit('click', at); return true; }
  async pick(name, value) { const t = this.tags(name)[0]; assert.ok(t, name + ' is drawn'); const { _tag, ...at } = t; at.value = value; await this.emit('change', at); }
}

function sandbox(extra = {}) {
  const win = Object.assign({ ICON: () => '' }, extra.win || {});
  const ctx = vm.createContext({ window: win, navigator: { onLine: true }, console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent, parseInt });
  vm.runInContext(read('messages/M_lib.js'), ctx, { filename: 'M_lib.js' });
  win.M_MSG._setClock(() => NOW); win.M_MSG.reset();
  return { win, ctx };
}
// a recording client; `rows` is the messages_upcoming_v1 / guest_timeline_v1 answer, `fail` makes every call fail, `answers` overrides one function
function recorder(o = {}) {
  const calls = [];
  const rpc = (name, args) => {
    calls.push([name, plain(args)]);
    if (o.fail) return Promise.resolve({ data: null, error: o.fail === true ? { message: 'failed to fetch' } : o.fail });
    const a = o.answers && o.answers[name]; if (a) return Promise.resolve(typeof a === 'function' ? a(args, calls.filter((c) => c[0] === name).length) : a);
    if (name === 'messages_upcoming_v1' || name === 'guest_timeline_v1') return Promise.resolve({ data: o.rows || [], error: null });
    if (name === 'message_settings_list_v1') return Promise.resolve({ data: { paused: false, settings: o.settings || [] }, error: null });
    if (name === 'messages_pause_v1') return Promise.resolve({ data: { ok: true, paused: args.p_paused }, error: null });
    return Promise.resolve({ data: { ok: true, outcome: 'done' }, error: null });
  };
  return { rpc, calls, of: (n) => calls.filter((c) => c[0] === n).map((c) => c[1]) };
}
const tlRow = (x) => { const r = row(x); for (const k of ['booking_id', 'guest_name', 'checkin_date', 'checkout_date', 'paused']) delete r[k]; return r; }; // the real guest_timeline_v1 row shape
const BID = 'b0000000-0000-4000-8000-000000000001', BID2 = 'b0000000-0000-4000-8000-000000000002';
const row = (x) => Object.assign({ booking_id: BID, guest_name: 'April Cruz', checkin_date: '2026-11-30', checkout_date: '2026-12-02', key: 'checkout_reminder', title: 'Check-out reminder', state: 'next', at: '2026-12-02T01:00:00Z', channel: 'email', expected: true, reason: '', can_skip: true, can_undo: false, can_mark_sent: false, paused: false }, x);

async function mountMessages(o = {}) {
  const sb = sandbox(o);
  vm.runInContext(read('messages/M_messages.js'), sb.ctx, { filename: 'M_messages.js' });
  const M = sb.win.M_Messages; MODS.push(M);
  const rec = o.rec || recorder(o.client || {}), el = new Root(), navs = [];
  await M.mount(el, { client: o.demo ? null : rec, demo: !!o.demo, role: o.role || 'owner', sub: o.sub || '', navigate: (h) => navs.push(h) });
  await settle();
  return { M, el, rec, navs, win: sb.win, L: sb.win.M_MSG };
}

// ------------------------------------------------------------------------------------------------ the shared words
test('M lib: every server state has one word and tone; an unknown state is Unknown, never fine', async () => {
  const { win } = sandbox(); const L = win.M_MSG;
  const want = { sent: ['Sent', 'ok'], sent_by_hand: ['Sent by hand', 'ok'], needs_you: ['Needs you', 'warn'], held: ['Held', 'neutral'], next: ['Scheduled', 'info'], remind: ['Remind me', 'warn'], skipped: ['Skipped', 'neutral'], skipped_paused: ['Skipped while paused', 'neutral'], by_hand: ['You send it', 'neutral'], not_sent_window_passed: ['Not sent', 'neutral'] };
  for (const [k, [w, t]] of Object.entries(want)) { const s = L.stateOf(k); assert.equal(s.word, w, k); assert.equal(s.tone, t, k); }
  assert.deepEqual(plain(L.stateOf('made_up')), { word: 'Unknown', tone: 'neutral', icon: 'info' });
});

test('M lib: a row of an unknown shape is dropped, not guessed; times are Manila', async () => {
  const { win } = sandbox(); const L = win.M_MSG;
  assert.equal(L.cleanRows({ not: 'a list' }), null);
  assert.equal(L.cleanRows([row(), { key: 7 }, null, { key: 'x' }]).length, 1);
  assert.equal(L.fmtAt('2026-12-01T01:00:00Z', NOW), 'Today 9 am'); assert.equal(L.fmtAt('2026-12-02T07:00:00Z', NOW), 'Tomorrow 3 pm');
  assert.equal(L.fmtAt('2026-12-01T17:00:00Z', NOW), 'Tomorrow 1 am', 'a late UTC evening is the next Manila morning'); assert.equal(L.fmtAt('garbage', NOW), '');
});

test('M lib: refusals are said in words; 42501, 22023 and 40001 each have their own', async () => {
  const { win } = sandbox(); const L = win.M_MSG, w = (c, m) => plain(L.writeWords({ code: c, message: m }));
  assert.match(w('42501', 'staff access denied').words, /cannot change guest messages/); assert.equal(w('42501', '').reload, false);
  assert.match(w('40001', 'version_conflict').words, /changed while you were looking/); assert.equal(w('40001', 'version_conflict').reload, true);
  assert.equal(w('22023', 'message_skip_v1: not_skippable').reload, true); assert.match(w('22023', 'message_sent_by_hand_v1: already_logged').words, /already went/);
  assert.match(w('22023', 'sender_owns_it').words, /Use Skip/); assert.match(w('22023', 'auto_not_allowed:door_code_offer').words, /card to Finance/);
  assert.match(w('', 'failed to fetch').words, /Not saved\. Check your connection/); assert.match(L.loadWords({ message: 'failed to fetch' }), /could not load/); assert.match(L.loadWords({ code: '42501' }), /cannot open guest messages/);
});

// ------------------------------------------------------------------------------------------------ Coming up
test('M coming up (demo): every state is drawn with its word, the groups are Send by hand / days / Already sent (3.11.0, board ComingAfter), and the buttons follow the server flags', async () => {
  const t = await mountMessages({ demo: true }), h = t.el.html, x = t.el.text();
  for (const w of ['No open chat and no e-mail', 'Scheduled', 'Held, open complaint', 'sent by hand', 'You send this one', 'Not sent, the sending time has passed', 'Skipped by staff', 'reminds you to send', 'Already sent']) assert.ok(x.includes(w), w);
  assert.ok(!/class="pill/.test(h), 'words, no pills');
  assert.ok(!x.includes('Skipped while paused'), 'skipped_paused is only drawn while paused (SQL: needs the pause on and the time past)');
  assert.ok(/<h2[^>]*>Send by hand <span class="M_n">4</.test(h), 'Needs you, Check these and You send these are one card'); assert.ok(x.indexOf('No open chat') < x.indexOf('Not sent, the') && x.indexOf('Held, open') < x.indexOf('You send this one'), 'needs you first, then held and not sent, then the ones you always send');
  assert.ok(!/<details class="card glass list M_done"[^>]* open/.test(h), 'Already sent is folded');
  assert.match(x, /Door code offer[^]*?sent[^]*?offered to Finance/); assert.ok(!/data-mk="door_code_offer"/.test(h) || !/data-m="hand"[^>]*data-mk="door_code_offer"/.test(h), 'ruling 8: the door code offer is sent and never markable'); assert.match(x, /Tomorrow/); assert.match(x, /Thu 3 Dec|\w{3} \d+ \w{3} to \w{3} \d+ \w{3}/); assert.match(x, /Automatic messages are on Pause all/);
  assert.ok(t.el.tags('data-m', 'skip').length >= 2 && t.el.tags('data-m', 'unskip').length === 1 && t.el.tags('data-m', 'hand').length === 3 && t.el.tags('data-m', 'copy').length === 4, 'needs_you, held (ruling 11) and not_sent_window_passed are markable; the text of one you always send can be copied');
  assert.ok(t.el.tags('data-mp', 'pause').length === 1);
  assert.ok(!/class="M_btn[^"]*"[^>]*data-m="skip"[^>]*data-mk="confirmation"/.test(h)); assert.ok(!/data-m="hand"[^>]*data-mk="mid_stay"/.test(h), 'the server refuses to mark the mid-stay one');
  await t.el.emit('click', { 'data-mp': 'pause' }); assert.match(t.el.text(), /Skipped while paused/, 'ruling 13: while paused, the skipped_paused row shows'); assert.equal(t.el.tags('data-m', 'hand').length, 4, 'and it is markable');
});

test('M coming up (demo): Skip then Undo go through the in-memory store and the row changes state', async () => {
  const t = await mountMessages({ demo: true });
  const first = t.el.tags('data-m', 'skip')[0];
  await t.el.emit('click', { 'data-m': 'skip', 'data-mb': first['data-mb'], 'data-mk': first['data-mk'] });
  assert.match(t.el.text(), /Skipped/); assert.ok(t.el.tags('data-m', 'unskip').length === 2);
  await t.el.emit('click', { 'data-m': 'unskip', 'data-mb': first['data-mb'], 'data-mk': first['data-mk'] });
  assert.ok(t.el.tags('data-m', 'unskip').length === 1);
  await t.el.emit('click', { 'data-mp': 'pause' }); assert.match(t.el.text(), /are paused/); assert.match(t.el.html, /aria-label="Resume automatic messages">Resume</);
  await t.el.emit('click', { 'data-mp': 'resume' }); assert.match(t.el.text(), /Automatic messages are on/);
});

test('M coming up: the call is messages_upcoming_v1({p_days: 7}), once; Skip, Undo and I sent it call the right function with the right arguments and read again', async () => {
  const rows = [row(), row({ key: 'pre_arrival', title: 'Before you arrive', state: 'skipped', can_skip: false, can_undo: true }), row({ key: 'door_code_offer', title: 'Door code offer', state: 'needs_you', can_skip: false, can_mark_sent: true, at: '2026-12-01T00:00:00Z' })];
  const t = await mountMessages({ client: { rows } });
  assert.deepEqual(t.rec.of('messages_upcoming_v1'), [{ p_days: 7 }]);
  await t.el.emit('click', { 'data-m': 'skip', 'data-mb': BID, 'data-mk': 'checkout_reminder' });
  assert.deepEqual(t.rec.of('message_skip_v1'), [{ p_booking_id: BID, p_key: 'checkout_reminder' }]); assert.equal(t.rec.of('messages_upcoming_v1').length, 2);
  await t.el.emit('click', { 'data-m': 'unskip', 'data-mb': BID, 'data-mk': 'pre_arrival' });
  assert.deepEqual(t.rec.of('message_unskip_v1'), [{ p_booking_id: BID, p_key: 'pre_arrival' }]);
  await t.el.emit('click', { 'data-m': 'hand', 'data-mb': BID, 'data-mk': 'door_code_offer' });
  assert.deepEqual(t.rec.of('message_sent_by_hand_v1'), [{ p_booking_id: BID, p_key: 'door_code_offer', p_note: null }]); assert.equal(t.rec.of('messages_upcoming_v1').length, 4);
  await t.el.emit('click', { 'data-mp': 'pause' }); assert.deepEqual(t.rec.of('messages_pause_v1'), [{ p_paused: true }]);
});

test('M coming up: 42501 says it cannot change; 22023 and 40001 say it changed and read the list again', async () => {
  const bad = (code, message) => ({ data: null, error: { code, message } });
  const rows = [row()];
  let t = await mountMessages({ client: { rows, answers: { message_skip_v1: bad('42501', 'staff access denied') } } });
  await t.el.emit('click', { 'data-m': 'skip', 'data-mb': BID, 'data-mk': 'checkout_reminder' });
  assert.match(t.el.text(), /Your account cannot change guest messages/); assert.equal(t.rec.of('messages_upcoming_v1').length, 1, 'no reload for a denied account');
  t = await mountMessages({ client: { rows, answers: { message_skip_v1: bad('22023', 'message_skip_v1: not_skippable') } } });
  await t.el.emit('click', { 'data-m': 'skip', 'data-mb': BID, 'data-mk': 'checkout_reminder' });
  assert.match(t.el.text(), /cannot be skipped any more/); assert.equal(t.rec.of('messages_upcoming_v1').length, 2);
  t = await mountMessages({ client: { rows, answers: { message_sent_by_hand_v1: bad('22023', 'message_sent_by_hand_v1: already_logged') } } });
  await t.el.emit('click', { 'data-m': 'hand', 'data-mb': BID, 'data-mk': 'checkout_reminder' });
  assert.match(t.el.text(), /already went/); assert.equal(t.rec.of('messages_upcoming_v1').length, 2);
  t = await mountMessages({ client: { rows, answers: { messages_pause_v1: bad('40001', 'version_conflict') } } });
  await t.el.emit('click', { 'data-mp': 'pause' }); assert.match(t.el.text(), /changed while you were looking/); assert.equal(t.rec.of('messages_upcoming_v1').length, 2);
});

test('M coming up: a failed read says it could not load and offers Try again; there is no "all fine" screen, no pause line, no groups', async () => {
  for (const fail of [true, { code: '42501', message: 'staff access denied' }, { code: '57014', message: 'timeout' }]) {
    const t = await mountMessages({ client: { fail } });
    assert.match(t.el.text(), /could not load|cannot open guest messages/); assert.ok(!/Tomorrow|Automatic messages are on|Nothing is scheduled/.test(t.el.text()));
    assert.equal(t.el.tags('data-m', 'retry').length, 1);
  }
  const t = await mountMessages({ client: { answers: { messages_upcoming_v1: (a, n) => (n === 1 ? { data: null, error: { message: 'failed to fetch' } } : { data: [row()], error: null }) } } });
  await t.el.emit('click', { 'data-m': 'retry' }); assert.match(t.el.text(), /Automatic messages are on/); assert.equal(t.rec.of('messages_upcoming_v1').length, 2);
  const e = await mountMessages({ client: { answers: { messages_upcoming_v1: { data: 'not a list', error: null } } } });
  assert.match(e.el.text(), /could not load/, 'a malformed answer is a failed load, not an empty list');
  const z = await mountMessages({ client: { rows: [] } }); assert.match(z.el.text(), /Nothing is scheduled for the next 7 days/);
});

// ------------------------------------------------------------------------------------------------ Sending
const SET = (x) => Object.assign({ key: 'checkout_reminder', title: 'Check-out reminder', mode: 'auto', anchor: 'checkout_day', day_offset: 0, hour: 9, window_hours: 3, text_source: 'builtin', template_id: null, version: 1, only_mode_settable: false, auto_allowed: true, auto_why_not: null }, x);
const SETTINGS = [SET({ key: 'confirmation', title: 'Booking confirmation', anchor: 'confirmed', hour: 0, only_mode_settable: true }), SET({}), SET({ key: 'after_departure', title: 'After you leave', mode: 'remind', anchor: 'checkout_day', hour: 16, version: 2 }),
  SET({ key: 'tpl:7e000000-0000-4000-8000-000000000001', title: 'Power interruption', mode: 'by_hand', anchor: 'checkin_day', hour: 9, text_source: 'template', auto_allowed: false, auto_why_not: 'no_messenger_version' })];

test('M sending: the list shows each message with how it goes and when; one read, and a failed read says so', async () => {
  const t = await mountMessages({ sub: 'sending', client: { settings: SETTINGS } }); const x = t.el.text();
  assert.deepEqual(t.rec.calls.map((c) => c[0]), ['message_settings_list_v1']);
  for (const w of ['Booking confirmation', 'Check-out reminder', 'After you leave', 'Power interruption', 'Automatic', 'Remind me', 'By hand', 'Automatic, check-out day, 9 am']) assert.ok(x.includes(w), w);
  assert.equal(t.el.tags('href').filter((a) => /#messages\/sending\//.test(a.href)).length, 4);
  const f = await mountMessages({ sub: 'sending', client: { fail: true } }); assert.match(f.el.text(), /could not load/); assert.ok(!/Automatic/.test(f.el.text()));
});

test('M sending: Save calls message_setting_save_v1 with exactly the contract names, the expected version, and 0 days for a day-bound anchor', async () => {
  const t = await mountMessages({ sub: 'sending/after_departure', client: { settings: SETTINGS } });
  assert.match(t.el.text(), /After you leave/);
  await t.el.emit('click', { 'data-em': 'auto' }); await t.el.pick('data-ef', 'after_checkout');
  await t.el.emit('change', { 'data-ef': 'off', value: '2' }); await t.el.emit('change', { 'data-ef': 'hour', value: '14' });
  await t.el.tap('data-m2', 'save');
  assert.deepEqual(t.rec.of('message_setting_save_v1'), [{ p_key: 'after_departure', p_mode: 'auto', p_anchor: 'after_checkout', p_day_offset: 2, p_hour: 14, p_text_source: 'builtin', p_expected_version: 2 }]);
  assert.match(t.el.text(), /Saved/); assert.equal(t.rec.of('message_settings_list_v1').length, 2, 'it reads the stored value back');
  const u = await mountMessages({ sub: 'sending/after_departure', client: { settings: SETTINGS } });
  await u.el.emit('change', { 'data-ef': 'off', value: '3' }); await u.el.emit('change', { 'data-ef': 'anchor', value: 'checkin_day' }); await u.el.tap('data-m2', 'save');
  assert.equal(u.rec.of('message_setting_save_v1')[0].p_day_offset, 0); assert.equal(u.rec.of('message_setting_save_v1')[0].p_anchor, 'checkin_day');
});

test('M sending: a template that cannot be automatic cannot pick Automatic and says why; a conflict and a server refusal are said in words', async () => {
  const tp = 'tpl:7e000000-0000-4000-8000-000000000001';
  const t = await mountMessages({ sub: 'sending/' + encodeURIComponent(tp), client: { settings: SETTINGS } });
  assert.ok(/data-em="auto"[^>]*disabled/.test(t.el.html)); assert.match(t.el.text(), /no Messenger version/); assert.equal(t.el.tags('data-ef', 'src').length, 0, 'a template message has one text');
  await t.el.emit('click', { 'data-em': 'remind' }); await t.el.tap('data-m2', 'save');
  assert.equal(t.rec.of('message_setting_save_v1')[0].p_text_source, 'template'); assert.equal(t.rec.of('message_setting_save_v1')[0].p_key, tp);
  const c = await mountMessages({ sub: 'sending/checkout_reminder', client: { settings: SETTINGS, answers: { message_setting_save_v1: { data: null, error: { code: '40001', message: 'version_conflict' } } } } });
  await c.el.tap('data-m2', 'save'); assert.match(c.el.text(), /changed while you were looking/); assert.equal(c.rec.of('message_settings_list_v1').length, 2);
  const r = await mountMessages({ sub: 'sending/checkout_reminder', client: { settings: SETTINGS, answers: { message_setting_save_v1: { data: null, error: { code: '22023', message: 'auto_not_allowed:declined' } } } } });
  await r.el.tap('data-m2', 'save'); assert.match(r.el.text(), /declined booking is never messaged/);
  const d = await mountMessages({ sub: 'sending/checkout_reminder', client: { settings: SETTINGS, answers: { message_setting_save_v1: { data: null, error: { code: '42501', message: 'staff access denied' } } } } });
  await d.el.tap('data-m2', 'save'); assert.match(d.el.text(), /cannot change guest messages/);
});

test('M sending: Booking confirmation takes only a mode; a template with no stored setting starts By hand with version 0', async () => {
  const c = await mountMessages({ sub: 'sending/confirmation', client: { settings: SETTINGS } });
  assert.equal(c.el.tags('data-ef').length, 0); assert.match(c.el.text(), /Only how it goes can be changed/);
  const id = '7e000000-0000-4000-8000-0000000000aa';
  const n = await mountMessages({ sub: 'sending/' + encodeURIComponent('tpl:' + id), client: { settings: SETTINGS } });
  await n.el.emit('click', { 'data-em': 'remind' }); await n.el.tap('data-m2', 'save');
  assert.equal(n.rec.of('message_setting_save_v1')[0].p_expected_version, 0);
  const u = await mountMessages({ sub: 'sending/not_a_key', client: { settings: SETTINGS } }); assert.match(u.el.text(), /not in the list/);
});

// ------------------------------------------------------------------------------------------------ Today
test('M today: the card shows only when something needs staff or is next, never an all-fine state, and says it could not load on a failure', async () => {
  const { win } = sandbox(); const L = win.M_MSG, card = (st) => L.todayCardHtml(st, NOW), txt = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.equal(card({ phase: 'idle' }), ''); assert.equal(card({ phase: 'loading' }), '');
  assert.equal(card({ phase: 'ok', rows: [] }), '', 'nothing to do and nothing next: no card at all');
  assert.equal(card({ phase: 'ok', rows: [row({ state: 'sent', can_skip: false, at: '2026-11-30T01:00:00Z' }), row({ state: 'skipped', can_skip: false })] }), '');
  const needs = card({ phase: 'ok', rows: [row({ key: 'door_code_offer', title: 'Door code offer', state: 'needs_you', can_mark_sent: true, at: '2026-12-01T00:00:00Z' }), row()] });
  assert.match(txt(needs), /1 needs you/); assert.match(txt(needs), /April . door code offer/); assert.match(txt(needs), /Needs you/); assert.match(txt(needs), /Coming up/); assert.ok(/href="#messages"/.test(needs));
  assert.equal(card({ phase: 'ok', rows: [row()] }), '', 'contract section 4: a next row alone does not make the card; only something that needs you does');
  assert.equal(card({ phase: 'ok', rows: [row({ paused: true })] }), '');
  const paused = card({ phase: 'ok', rows: [row({ paused: true }), row({ key: 'k9', state: 'needs_you', at: '2026-12-01T00:00:00Z', can_mark_sent: true })] }); assert.match(txt(paused), /paused/); assert.match(txt(paused), /Scheduled/, 'the next row rides along once the card shows');
  const heldOnly = card({ phase: 'ok', rows: [row({ state: 'held', can_skip: false }), row({ key: 'k8', state: 'not_sent_window_passed', can_skip: false })] }); assert.equal(heldOnly, '', 'held and not-sent rows are not needs_you');
  const many = card({ phase: 'ok', rows: [1, 2, 3, 4].map((i) => row({ key: 'k' + i, state: 'needs_you', at: '2026-12-01T0' + i + ':00:00Z' })) }); assert.match(txt(many), /2 more need you/);
  const bad = card({ phase: 'fail', words: 'Guest messages could not load. Check your connection and try again.' }); assert.match(txt(bad), /could not load/); assert.ok(/role="alert"/.test(bad) && /data-act="msg-retry"/.test(bad));
  assert.ok(/M_today"[^>]*><h2 class="hd M_hd"/.test(needs));
  assert.equal((needs.match(/class="rowi/g) || []).length, 3, 'at most a Needs row, the next row and one link row');
});

test('M today (shell): the card is wired for owner and admin only, loaded after the page, in the existing card format', async () => {
  const app = read('app.js'), flat = app.replace(/\s+/g, ' ');
  assert.ok(flat.includes("function M_mgr() { return role() === 'owner' || role() === 'admin'; }"));
  assert.ok(flat.includes("function M_slot() { return M_mgr() ?"), 'the slot is drawn for the managers only');
  assert.ok(/S7_alert\(\) \+ A_payBanner\(\) \+ NY_card\(ny\) \+ guests \+ AD_msgs\(\) \+ US_card\(\) \+ TC_house\(\)/.test(flat) && /var guests = AD_guests\(\); \/\//.test(flat) && /ICON\('chevdown', 's16'\) \+ '<\/summary>' \+ M_slot\(/.test(flat), 'one slot, under the Now and Next guest cards and above Unit status, folded in Coming up (3.8.3), in the admin layout only');
  assert.equal((app.match(/M_slot\(\)/g) || []).length, 2, 'defined once, used once (the staff layout has none)');
  assert.ok(/A_loadFaces\(el\); (R5_signFaces\(el\); )?M_load\(false\);/.test(flat), 'one read after the page is drawn');
  assert.ok(flat.includes("row({ icon: 'clock', title: 'Coming up'") && flat.includes("(M_mgr() ? row({ icon: 'clock', title: 'Coming up'"), 'More has the row for managers only');
  assert.ok(/messages: \{ src: 'messages\/M_messages\.js', css: 'messages\/M_messages\.css', global: 'M_Messages', title: 'Coming up', roles: \['owner', 'admin'\], demoClient: true, deps: \[\{ src: 'messages\/M_lib\.js'/.test(flat));
  assert.ok(/'messages', 'system', 'analytics', 'stay', 'reports'(, 'payex')?(, 'help', 'bookings', 'mreview', 'mops')?];/.test(app) && /money\|messages\|system\|analytics\|stay\|reports(\|payex)?(\|help\|bookings)?\)\/\.test\(location\.hash\)/.test(app), 'the route is known');
  assert.ok(read('index.html').includes('id="v-messages"'));
  assert.ok(/'M_Messages', 'S110_Supply'/.test(app) && /M_st = \{ phase: 'idle'/.test(app), 'sign-out drops the module and the card');
  const sw = read('sw.js'); for (const f of ['M_lib.js', 'M_messages.js', 'M_messages.css']) assert.ok(sw.includes("'./messages/" + f + "'"), f + ' is in the shell list');
  assert.match(sw, /cs-shell-v147/); assert.ok(!/cs-shell-v96/.test(sw));
});

// ------------------------------------------------------------------------------------------------ the booking sheet
async function bookings(o = {}) {
  const sb = sandbox(o); vm.runInContext(read('manage/N_bookings.js'), sb.ctx, { filename: 'N_bookings.js' });
  const M = sb.win.N_BOOKINGS; MODS.push(M); M._setClock(() => NOW);
  const rec = recorder(o.client || {}), el = new Root(), navs = [];
  M.mount(el, { client: o.demo ? null : { rpc: rec.rpc, from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: () => Promise.resolve({ data: o.inq || [], error: null }) }) }) }) }) }, demo: !!o.demo, access: o.role || 'owner', navigate: (h) => navs.push(h) });
  await settle();
  return { el, rec, navs, M, L: sb.win.M_MSG };
}
test('M booking sheet (demo): a confirmed direct booking shows its timeline with Skip, I sent it and Copy text; Skip changes the row', async () => {
  const t = await bookings({ demo: true });
  await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID }); await settle();
  const x = t.el.text(); assert.match(x, /Messages/); assert.match(x, /Booking confirmation/); assert.match(x, /Check-out reminder/); assert.match(x, /Door code offer/);
  assert.ok(t.el.tags('data-m', 'skip').length === 1 && t.el.tags('data-m', 'hand').length === 1 && t.el.tags('data-m', 'copy').length === 1);
  assert.ok(t.el.tags('data-m', 'skip').every((x) => x['data-mb'] === BID), 'the drawn button carries the booking id');
  assert.ok(await t.el.tap('data-m', 'skip')); await settle();
  assert.match(t.el.text(), /Skipped/); assert.equal(t.el.tags('data-m', 'unskip').length, 1);
  assert.ok(await t.el.tap('data-m', 'unskip')); await settle(); assert.equal(t.el.tags('data-m', 'unskip').length, 0, 'Undo through the drawn button works too');
});
test('M booking sheet: live, it calls guest_timeline_v1({p_booking_id}) once for a confirmed direct booking, and Skip calls message_skip_v1 and reads again', async () => {
  const inq = [{ id: BID, guest_name: 'April Cruz', checkin_date: '2026-11-30', checkout_date: '2026-12-02', pax: 2, total_amount: '7000.00', deposit_amount: '0.00', status: 'confirmed', receipt_image_path: null, notes: '' }];
  const t = await bookings({ inq, client: { rows: [tlRow({ can_mark_sent: true, can_skip: true, key: 'checkout_reminder' }), tlRow({ key: 'pre_arrival', state: 'skipped', can_skip: false, can_undo: true }), tlRow({ key: 'door_code_offer', state: 'needs_you', can_skip: false, can_mark_sent: true })] } });
  await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID }); await settle();
  assert.deepEqual(t.rec.of('guest_timeline_v1'), [{ p_booking_id: BID }]); assert.match(t.el.text(), /Check-out reminder/);
  assert.ok(!/data-mb=""/.test(t.el.html), 'a guest_timeline_v1-shaped answer has no booking_id, and no drawn button may carry an empty one');
  assert.ok(await t.el.tap('data-m', 'skip')); await settle();
  assert.deepEqual(t.rec.of('message_skip_v1'), [{ p_booking_id: BID, p_key: 'checkout_reminder' }]); assert.equal(t.rec.of('guest_timeline_v1').length, 2);
  assert.ok(await t.el.tap('data-m', 'unskip')); await settle(); assert.deepEqual(t.rec.of('message_unskip_v1'), [{ p_booking_id: BID, p_key: 'pre_arrival' }]);
  assert.ok(await t.el.tap('data-m', 'hand')); await settle(); assert.deepEqual(t.rec.of('message_sent_by_hand_v1'), [{ p_booking_id: BID, p_key: 'checkout_reminder', p_note: null }]);
});
test('M booking sheet: a failed timeline says it could not load; a pending request, an Airbnb booking and a finance login show no timeline and make no call', async () => {
  const inq = [{ id: BID, guest_name: 'April Cruz', checkin_date: '2026-11-30', checkout_date: '2026-12-02', pax: 2, total_amount: '7000.00', deposit_amount: '0.00', status: 'confirmed', receipt_image_path: null, notes: '' },
    { id: BID2, guest_name: 'Ben Ong', checkin_date: '2026-12-05', checkout_date: '2026-12-07', pax: 2, total_amount: '7000.00', deposit_amount: '0.00', status: 'pending', receipt_image_path: null, notes: '' }];
  let t = await bookings({ inq, client: { fail: true } });
  await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID }); await settle(); assert.match(t.el.text(), /Guest messages could not load/); assert.equal(t.el.tags('data-m', 'retry').length, 1);
  await t.el.emit('click', { 'data-b': 'close' });
  await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID2 }); await settle();
  assert.ok(!/Messages/.test(t.el.text().replace('Guest messages could not load', ''))); assert.equal(t.rec.of('guest_timeline_v1').length, 1, 'a pending request makes no second call');
  t = await bookings({ inq, role: 'finance', client: { rows: [] } });
  await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID }); await settle(); assert.equal(t.rec.calls.length, 0); assert.ok(!/Messages/.test(t.el.text()));
  t = await bookings({ demo: true, role: 'admin' }); await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID }); await settle(); assert.match(t.el.text(), /Booking confirmation/);
  t = await bookings({ demo: true, role: 'cleaner' }); await t.el.emit('click', { 'data-b': 'open', 'data-v': 'direct:' + BID }); await settle(); assert.ok(!/Booking confirmation|Messages/.test(t.el.text()));
});

// ------------------------------------------------------------------------------------------------ the Inbox thread strip
test('M inbox strip: with both dates it is that one booking and may Skip; with a name only it is shown without Skip; ambiguous or unknown draws nothing', async () => {
  const sb = sandbox(); const L = sb.win.M_MSG, up = (rows) => ({ phase: 'ok', rows });
  const rows = [row({ booking_id: BID }), row({ booking_id: BID2, guest_name: 'Ben Ong', checkin_date: '2026-12-05', checkout_date: '2026-12-07', key: 'pre_arrival', title: 'Before you arrive', state: 'remind', at: '2026-12-04T07:00:00Z' }),
    row({ booking_id: 'b3', guest_name: 'Ben Lim', checkin_date: '2026-12-10', checkout_date: '2026-12-12', key: 'checkout_reminder', state: 'next', at: '2026-12-12T01:00:00Z' })];
  const strip = (th) => { const c = L.controller({ client: null, demo: false, redraw() {} }); c.up = up(rows); return c.stripHtml(th); };
  const exact = strip({ name: '', checkin: '2026-11-30', checkout: '2026-12-02' }); assert.match(exact, /Next: check-out reminder/); assert.match(exact, /data-m="skip"/); assert.match(exact, /Tomorrow 9 am/);
  const nameOnly = strip({ name: 'April', checkin: '', checkout: '' }); assert.match(nameOnly, /Next: check-out reminder/); assert.ok(!/data-m="skip"/.test(nameOnly));
  assert.equal(strip({ name: 'Ben', checkin: '', checkout: '' }), '', 'two Bens: no guess');
  assert.equal(strip({ name: 'Zed', checkin: '', checkout: '' }), ''); assert.equal(strip({ name: '', checkin: '', checkout: '' }), ''); assert.equal(strip({ name: 'Guest 1234', checkin: '', checkout: '' }), '');
  assert.equal(strip({ name: '', checkin: '2026-01-01', checkout: '2026-01-02' }), '');
  const held = (() => { const c = L.controller({ client: null, demo: false, redraw() {} }); c.up = up([row({ state: 'held', can_skip: false, reason: 'Open complaint: please handle it by hand' })]); return c.stripHtml({ name: '', checkin: '2026-11-30', checkout: '2026-12-02' }); })();
  assert.match(held, /Held: check-out reminder/); assert.match(held, /Open complaint/); assert.ok(!/data-m="skip"/.test(held));
  const bad = (() => { const c = L.controller({ client: null, demo: false, redraw() {} }); c.up = { phase: 'fail', words: 'Guest messages could not load. Check your connection and try again.' }; return c.stripHtml({ name: 'April' }); })();
  assert.match(bad, /could not load/);
});
test('M inbox: owner and admin get the strip read once, after the page; Skip calls message_skip_v1; any other role gets none and makes no call', async () => {
  const src = read('inbox/X_inbox.js');
  assert.ok(/mStrip\(d\.guest_name, null, null\)/.test(src) && /mStrip\(null, th\.checkin_date, th\.checkout_date\)/.test(src), 'the Messenger and Guide thread heads');
  assert.ok(/S\.M = canUse\(opts\.role\) && typeof window !== 'undefined' && window\.M_MSG/.test(src), 'the controller exists only for owner and admin');
  assert.ok(/if \(S\.M && \(S\.psid \|\| S\.gid\) && S\.src !== 'airbnb'/.test(src));
  assert.ok(/ev\.target\.closest\('\[data-m\]'\)/.test(src));
});

// ------------------------------------------------------------------------------------------------ Templates
const TBASE = { stage: 'booked', lang: 'tl', sort: 70, version: 3, airbnb_schedule: 'Not scheduled', airbnb_checked_on: '2026-12-01' };
const TR = (id, title, key) => Object.assign({}, TBASE, { id, title, body: 'Hello {first_name}', follows_airbnb: false, airbnb_key: key });
async function templates(o = {}) {
  const sb = sandbox(); vm.runInContext(read('reply/T_templates.js'), sb.ctx, { filename: 'T_templates.js' });
  const M = sb.win.T_Templates; MODS.push(M);
  const rec = recorder({ settings: o.settings || SETTINGS, fail: o.failSettings && { message: 'failed to fetch' }, answers: Object.assign({ list_reply_templates_v1: { data: o.rows, error: null } }, o.answers || {}) });
  const rpc = (n, a) => (o.failSettings && n === 'message_settings_list_v1' ? (rec.calls.push([n, plain(a)]), Promise.resolve({ data: null, error: { message: 'failed to fetch' } })) : rec.rpc(n, a));
  const el = new Root(), navs = []; M._setCopy(() => {});
  await M.mount(el, { client: { rpc, from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) }, demo: false, role: o.role || 'owner', propertyId: 'p', navigate: (h) => navs.push(h), setTitle() {} }); await settle();
  return { M, el, rec, navs };
}
const TROWS = [TR('t1', 'Check-out', 'checkout_reminder'), TR('t2', 'Door code', 'door_code'), TR('t3', 'Mid-stay', 'midstay'), TR('t4', 'Power', 'k'), TR('t5', 'Before you arrive', 'pre_arrival_welcome')];
test('M templates: owner and admin see how each one goes for direct bookings, in words (3.11.0: no pill), and Set sending opens that message in Sending; the fixed ones say why instead', async () => {
  const t = await templates({ rows: TROWS }); const h = t.el.html;
  assert.deepEqual(t.rec.of('message_settings_list_v1'), [{}]);
  assert.match(h, /Check-out<\/span>[\s\S]*?Tm_pill[^>]*>Direct bookings: automatic</); assert.match(h, /Door code[\s\S]*?Tm_pill[^>]*>Direct bookings: remind me</);
  assert.match(h, /Mid-stay[\s\S]*?Tm_pill[^>]*>Direct bookings: by hand</); assert.match(h, /Power[\s\S]*?Tm_pill[^>]*>Direct bookings: by hand</, 'no stored setting is By hand');
  await t.el.tap('data-ta', 'toggle', 0); assert.equal(t.el.tags('data-ta', 'sending').length, 1);
  await t.el.tap('data-ta', 'sending'); assert.deepEqual(t.navs, ['#messages/sending/checkout_reminder']);
  await t.el.tap('data-ta', 'toggle', 1); assert.match(t.el.text(), /card to Finance/); assert.equal(t.el.tags('data-ta', 'sending').length, 0);
  await t.el.tap('data-ta', 'toggle', 2); assert.match(t.el.text(), /by hand only/);
  await t.el.tap('data-ta', 'toggle', 3); await t.el.tap('data-ta', 'sending'); assert.equal(t.navs[1], '#messages/sending/tpl%3At4');
});
test('M templates: a cleaner or finance login sees no pill, no Set sending and makes no settings call; a failed settings read says so and draws no pill', async () => {
  for (const role of ['cleaner', 'finance', 'inspector']) {
    const t = await templates({ rows: TROWS, role }); assert.ok(!/Tm_pill|Set sending/.test(t.el.html), role); assert.equal(t.rec.of('message_settings_list_v1').length, 0, role);
    await t.el.tap('data-ta', 'toggle', 0); assert.equal(t.el.tags('data-ta', 'sending').length, 0);
  }
  const f = await templates({ rows: TROWS, failSettings: true }); assert.ok(!/Tm_pill/.test(f.el.html)); assert.match(f.el.text(), /could not load/);
});
test('M templates: the 3.4.69 fix, a refused or failed save never leaves an old "Saved" in the status line', async () => {
  const sb = sandbox(); vm.runInContext(read('reply/T_templates.js'), sb.ctx, { filename: 'T_templates.js' });
  const M = sb.win.T_Templates; MODS.push(M); M._setCopy(() => {});
  const list = (p) => ({ data: [Object.assign(TR('t1', 'Check-out', 'checkout_reminder'), { body: 'Hello', follows_airbnb: p === 'messenger' })], error: null });
  const saves = [{ data: { ok: true, outcome: 'saved' }, error: null }, { data: { ok: false, outcome: 'invalid_input' }, error: null }, { data: null, error: { message: 'failed to fetch' } }];
  const client = { rpc: (n, a) => Promise.resolve(n === 'list_reply_templates_v1' ? list(a.p_platform) : n === 'save_reply_template_v1' ? saves.shift() : { data: { settings: [], paused: false }, error: null }), from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) };
  const el = new Root(); await M.mount(el, { client, demo: false, role: 'owner', propertyId: 'p', navigate() {}, setTitle() {} }); await settle();
  const tap = async (a, id) => { const t = el.tags('data-ta', a).filter((x) => id == null || x['data-id'] === id)[0]; const { _tag, ...at } = t; await el.emit('click', at); };
  await tap('toggle', 't1'); await tap('edit', 't1'); await tap('save'); assert.equal(M._state().live, 'Saved');
  await tap('edit', 't1'); await tap('save');
  assert.equal(M._state().live, '', 'invalid_input'); assert.ok(!/Saved/.test(el.html.slice(el.html.indexOf('X_sr'))));
  await tap('save'); assert.equal(M._state().live, '', 'a failed call');
});

// ------------------------------------------------------------------------------------------------ the look
test('M look: tokens only, no px font size, no new colour, no banner; every tap target is 44px; the module carries no phone number, owner name or secret', async () => {
  const css = read('messages/M_messages.css'), all = css + read('messages/M_lib.js') + read('messages/M_messages.js');
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
  assert.ok(!/font-size:\s*\d+(\.\d+)?px/.test(css) && !/#[0-9a-fA-F]{3,8}\b(?!-)/.test(css.replace(/var\(--primary-fg, #fff\)/, '')), 'sizes and colours come from tokens');
  assert.ok(/\.M_btn \{[^}]*min-height: 44px/.test(css) && /\.M_in \{[^}]*min-height: 44px/.test(css));
  assert.ok(!/\+?63\d{9,10}|\b09\d{9}\b|\b\d{3}[ -]\d{3}[ -]\d{4}\b/.test(all), 'no phone number');
  assert.ok(!/eyJ[A-Za-z0-9_-]{20,}|service_role|sk-[A-Za-z0-9]{20,}|api[_-]?key/i.test(all), 'no secret');
  assert.ok(!/class="[^"]*\b(banner|toast)\b/.test(all));
  assert.ok(!/(^|[^\w])(alert|confirm|prompt)\(/.test(read('messages/M_messages.js')));
});
test('M routing: the module opens only for owner and admin, and every other role is sent home before anything loads', async () => {
  const app = read('app.js').replace(/\s+/g, ' ');
  assert.ok(app.includes("if (H_MODULES[v]) { if (H_MODULES[v].roles && H_MODULES[v].roles.indexOf(role()) < 0) v = 'home';"));
  assert.ok(/key === 'messages' && \/\^sending\\\/\.\/\.test\(sub\) \? '#messages\/sending'/.test(app), 'Back from one message goes to Sending, from Sending to Coming up');
  assert.ok(app.includes("var fb = key === 'kpis' || key === 'messages'"), 'a module that does not load falls back to Today');
});

// ------------------------------------------------------------------------------------------------ fix round 1 (audit app-r1)
test('M fix A3/A9: no confirmed anchor is offered, confirmed_anchor_not_allowed and the mid_stay refusal have plain words, and no function name shows', async () => {
  const t = await mountMessages({ sub: 'sending/checkout_reminder', client: { settings: SETTINGS } });
  assert.ok(!/After the booking is confirmed/.test(t.el.html), 'ruling 10: the Sending sheet never offers the confirmed anchor'); assert.ok(/Before check-in/.test(t.el.html));
  const { win } = sandbox(); const w = (c, m) => plain(win.M_MSG.writeWords({ code: c, message: m }));
  assert.match(w('22023', 'confirmed_anchor_not_allowed').words, /right after the booking is confirmed/); assert.doesNotMatch(w('22023', 'confirmed_anchor_not_allowed').words, /cannot be marked as sent/);
  assert.match(w('22023', 'message_setting_save_v1: mid_stay is by_hand only').words, /by hand only/);
  assert.match(w('22023', 'not_allowed').words, /cannot be marked as sent/); assert.doesNotMatch(w('22023', 'something_not_allowed_here').words, /marked as sent/);
  const raw = w('22023', 'message_setting_save_v1: hour must be 0 to 23').words; assert.doesNotMatch(raw, /message_setting_save_v1/); assert.match(raw, /hour must be 0 to 23/);
  assert.doesNotMatch(w('22023', 'message_sent_by_hand_v1: note is at most 200 characters').words, /message_sent_by_hand_v1/, 'names with digits are stripped too');
});
test('M fix A4: a template with no saved row never offers Automatic, and says it is checked when saved', async () => {
  const k = 'tpl:7e000000-0000-4000-8000-0000000000aa';
  const t = await mountMessages({ sub: 'sending/' + encodeURIComponent(k), client: { settings: [] } });
  assert.ok(/data-em="auto"[^>]*disabled/.test(t.el.html), 'Automatic is disabled'); assert.match(t.el.text(), /checked when you save/);
});
test('M fix A9: mid_stay offers no mode, no When fields and no Remind me, only the reason', async () => {
  const mid = { key: 'mid_stay', title: 'Mid-stay check', mode: 'by_hand', anchor: 'after_checkin', day_offset: 3, hour: 9, window_hours: 3, text_source: 'builtin', template_id: null, version: 0, only_mode_settable: false, auto_allowed: false, auto_why_not: 'mid_stay', by_hand_only: true };
  const t = await mountMessages({ sub: 'sending/mid_stay', client: { settings: [mid] } });
  assert.equal(t.el.tags('data-em').length, 0); assert.equal(t.el.tags('data-ef').length, 0); assert.ok(!/Remind me/.test(t.el.text())); assert.match(t.el.text(), /by hand only/); assert.equal(t.el.tags('data-m2', 'save').length, 0);
});
test('M fix A5: with no rows the pause state comes from the settings read, and is never claimed when unknown', async () => {
  let t = await mountMessages({ client: { rows: [], settings: [], answers: { message_settings_list_v1: { data: { paused: true, settings: [] }, error: null } } } });
  assert.match(t.el.text(), /Automatic messages are paused/); assert.equal(t.el.tags('data-mp', 'resume').length, 1); assert.deepEqual(t.rec.of('message_settings_list_v1'), [{}]);
  t = await mountMessages({ client: { rows: [], settings: [] } }); assert.match(t.el.text(), /Automatic messages are on/); assert.equal(t.el.tags('data-mp', 'pause').length, 1);
  t = await mountMessages({ client: { rows: [], answers: { message_settings_list_v1: { data: null, error: { message: 'failed to fetch' } } } } });
  assert.ok(!/Automatic messages are on/.test(t.el.text()), 'unknown is not on'); assert.equal(t.el.tags('data-mp').length, 0); assert.match(t.el.text(), /pause state could not be read/);
  t = await mountMessages({ client: { rows: [row()] } }); assert.equal(t.rec.of('message_settings_list_v1').length, 0, 'rows carry the pause state: no extra read');
});
test('M fix R2-1: while the settings read is still out, Coming up says nothing about pause (not "could not be read") and offers no Pause button', async () => {
  let answer; const sb = sandbox({}); vm.runInContext(read('messages/M_messages.js'), sb.ctx, { filename: 'M_messages.js' }); const M = sb.win.M_Messages; MODS.push(M);
  const rec = recorder({ rows: [], answers: { message_settings_list_v1: () => new Promise((res) => { answer = res; }) } }), el = new Root();
  const mounted = M.mount(el, { client: rec, demo: false, role: 'owner', sub: '', navigate: () => {} }); await settle();
  const x = el.text(); const t = { el }; assert.ok(!/could not be read/.test(x), 'loading is not a failure'); assert.ok(!/Automatic messages are (on|paused)/.test(x), 'and not a claim'); assert.equal(t.el.tags('data-mp').length, 0);
  answer({ data: { paused: false, settings: [] }, error: null }); await mounted; await settle(); assert.match(el.text(), /Automatic messages are on/, 'then the answer is shown');
});
test('M fix ML-38: Coming up groups days by Manila date, not the device clock (23:30 and 00:30 Manila)', async () => {
  const at = '2026-12-01T16:30:00Z'; // 00:30 on 2 Dec in Manila
  for (const [now, title] of [['2026-12-01T15:30:00Z', 'Tomorrow'], ['2026-12-01T16:30:00Z', 'Today']]) {
    const t = await mountMessages({ rec: recorder({ rows: [row({ at })] }) }); t.L._setClock(() => Date.parse(now));
    const g = t.M._group([row({ at })]); assert.equal(g[0].title, title, 'clock ' + now);
  }
});
test('M fix (3.11.0, board ComingAfter): needs_you, held and not-sent rows are one Send by hand card, each with its reason; markable only when the server says so', async () => {
  const t = await mountMessages({ client: { rows: [row({ state: 'needs_you', can_skip: false, can_mark_sent: true }), row({ key: 'pre_arrival', state: 'held', can_skip: false, can_mark_sent: true, reason: 'Open complaint' })] } });
  assert.ok(/Send by hand <span class="M_n">2</.test(t.el.html)); assert.match(t.el.text(), /Needs you/); assert.match(t.el.text(), /Held, open complaint/); assert.equal(t.el.tags('data-m', 'hand').length, 2);
});
test('M fix: Skip, Undo, Cancel carry icons; focus returns to the row and the result is announced in one persistent live region', async () => {
  const nodes = {}; let focused = null;
  const doc = { body: { appendChild(n) { nodes[n.id] = n; } }, getElementById: (id) => nodes[id] || null, createElement: () => ({ setAttribute() {}, textContent: '' }),
    querySelector(sel) { const m = /data-mrow="([^"]+)"/.exec(sel); if (!m) return null; return { querySelector: () => ({ focus: () => { focused = m[1]; } }), focus: () => { focused = m[1] + ' row'; } }; } };
  const sb = sandbox({ win: { ICON: (n) => '<svg data-i="' + n + '"></svg>' } }); sb.ctx.document = doc;
  const L = sb.win.M_MSG; const h = L.actions(row({ can_skip: true, can_undo: true }), false); assert.match(h, /data-i="minus"[^]*Skip/); assert.match(h, /data-i="refresh"[^]*Undo/);
  const t = await mountMessages({ sub: 'sending/checkout_reminder', client: { settings: SETTINGS }, win: { ICON: (n) => '<svg data-i="' + n + '"></svg>' } }); assert.ok(/data-i="close"[^]*Cancel/.test(t.el.html), 'Cancel has an icon');
  const c = L.controller({ client: { rpc: (n) => Promise.resolve({ data: n === 'messages_upcoming_v1' ? [row()] : { ok: true, outcome: 'skipped' }, error: null }) }, redraw() {} });
  await c.loadUpcoming(); await c.handle({ getAttribute: (k) => ({ 'data-m': 'skip', 'data-mb': BID, 'data-mk': 'checkout_reminder' })[k] }, { mode: 'up' });
  assert.equal(focused, BID + '|checkout_reminder', 'focus goes back to the tapped row'); await new Promise((r) => setTimeout(r, 60)); assert.equal(nodes.M_announce.textContent, 'Skipped');
  assert.ok(!/role="status"/.test(L.live('x')), 'the visible line is not a second live region');
});
test('M fix: saving with no change says No change, not Saved', async () => {
  const t = await mountMessages({ sub: 'sending/checkout_reminder', client: { settings: SETTINGS, answers: { message_setting_save_v1: { data: { ok: true, outcome: 'unchanged', key: 'checkout_reminder', version: 1 }, error: null } } } });
  await t.el.tap('data-m2', 'save'); assert.match(t.el.text(), /No change/); assert.ok(!/Saved/.test(t.el.text()));
});
test('M fix: the action buttons are one line in equal columns (stylesheet; measured in a browser at 375 px by the lane report)', async () => {
  const css = read('messages/M_messages.css'); assert.match(css, /\.M_btn \{[^}]*white-space: nowrap/); assert.match(css, /\.M_acts \{[^}]*grid-auto-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.M_today > \.M_hd[^{]*\{[^}]*var\(--v5-pad\)/);
});

// ------------------------------------------------------------------------------------------------ the Inbox, mounted
import { load as xLoad, mkClient, mountIt, fullReset, PSID as XPSID, listRow, thread as xThread } from './X_harness.mjs';
function inboxEnv() {
  const env = xLoad({ window: { ICON: () => '' } });
  vm.runInContext(read('messages/M_lib.js'), env.sandbox, { filename: 'M_lib.js' }); env.sandbox.window.M_MSG._setClock(() => NOW); env.sandbox.window.M_MSG.reset();
  return env;
}
const upRow = (x) => row(Object.assign({ guest_name: 'Honey Reyes' }, x));
test('M inbox (mounted): owner and admin get the strip read once after the page, name-only shows it without Skip; cleaner and finance get none and make no call', async () => {
  const rpc = () => ({ concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: xThread(), error: null }), messages_upcoming_v1: () => ({ data: [upRow()], error: null }) });
  for (const role of ['owner', 'admin']) {
    const env = inboxEnv(); const c = mkClient({ rpc: rpc() });
    const m = await mountIt(env, c, { sub: XPSID, role });
    assert.equal(c.calls.filter((x) => x[1] === 'messages_upcoming_v1').length, 1, role); const head = m.el.html('thead');
    assert.match(head, /Next: check-out reminder/, role); assert.ok(!/data-m="skip"/.test(head), 'a name-only match is shown, never skipped'); env.X.unmount(); fullReset(env.X);
  }
  for (const role of ['cleaner', 'finance']) {
    const env = inboxEnv(); const c = mkClient({ rpc: rpc() });
    const m = await mountIt(env, c, { sub: XPSID, role }); assert.equal(c.calls.filter((x) => /messages_upcoming|message_/.test(String(x[1]))).length, 0, role); assert.ok(!/Next: /.test(m.el.html('thead')), role); env.X.unmount(); fullReset(env.X);
  }
});
test('M inbox (mounted): an Airbnb Guide thread gets no strip, even when its dates equal a confirmed direct booking (ruling 15)', async () => {
  const U = '5e000000-0000-4000-8000-000000000001';
  for (const [channel, want] of [['airbnb', false], ['direct', true]]) {
    const env = inboxEnv(); const th = { id: U, channel, guest_label: 'Honey', status: 'open', checkin_date: '2026-11-30', checkout_date: '2026-12-02', last_guest_at: null, last_staff_at: null, unread: 0 };
    const c = mkClient({ rpc: { staff_guide_threads_v1: () => ({ data: [th], error: null }), staff_guide_thread_v1: () => ({ data: { thread: th, messages: [] }, error: null }), messages_upcoming_v1: () => ({ data: [upRow()], error: null }) } });
    const m = await mountIt(env, c, { sub: 'guide:' + U }); const head = m.el.html('thead');
    assert.equal(/Next: check-out reminder/.test(head), want, channel); if (want) assert.match(head, /data-m="skip"/, 'dates match one booking: Skip allowed'); env.X.unmount(); fullReset(env.X);
  }
});

// ------------------------------------------------------------------------------------------------ Templates (fix round 1)
test('M fix: the review template says its own reason; the settings read starts after the list', async () => {
  const order = []; const rows = [TR('t1', 'Review ask', 'guest_review'), TR('t3', 'Mid-stay', 'midstay')];
  const t = await templates({ rows, answers: { list_reply_templates_v1: () => (order.push('list'), { data: rows, error: null }), message_settings_list_v1: () => (order.push('settings'), { data: { paused: false, settings: [] }, error: null }) } });
  assert.deepEqual(order.slice(0, 2), ['list', 'settings']);
  await t.el.tap('data-ta', 'toggle', 0); assert.match(t.el.text(), /review message is never sent automatically/); assert.doesNotMatch(t.el.text(), /mid-stay message/);
  await t.el.tap('data-ta', 'toggle', 1); assert.match(t.el.text(), /mid-stay message is by hand only/);
});
