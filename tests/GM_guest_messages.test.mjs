// 3.11.18: Guest messages (#messages/all). The list by moment, the default text, add, copy, remove with Undo, built-in -> template, one form. Invented data only.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const open = [];
afterEach(() => { for (const f of open.splice(0)) f(); });

class El {
  constructor() { this.html = ''; this.l = {}; }
  set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] ||= []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector() { return null; } querySelectorAll() { return []; } contains() { return false; }
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  async fire(type, attrs, value) { const t = { value, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, closest: (s) => (s.split(',').some((x) => x.trim().slice(1, -1) in attrs) ? t : null) }; for (const f of this.l[type] || []) await f({ target: t, preventDefault() {} }); await settle(); }
  gm(a, extra = {}) { assert.ok(this.html.includes('data-gm="' + a + '"'), a + ' is drawn'); return this.fire('click', { 'data-gm': a, ...extra }); }
}

const setting = (key, title, x) => Object.assign({ key, title, mode: 'auto', anchor: 'checkout_day', day_offset: 0, hour: 9, window_hours: 3, text_source: 'builtin', template_id: null, version: 1, only_mode_settable: key === 'confirmation', auto_allowed: true, auto_why_not: null, by_hand_only: key === 'mid_stay' }, x);
const SETTINGS = [
  setting('confirmation', 'Booking confirmation', { anchor: 'confirmed' }), setting('pre_arrival', 'Before you arrive', { anchor: 'before_checkin', day_offset: 2, hour: 15 }),
  setting('checkout_reminder', 'Check-out reminder', {}), setting('after_departure', 'After you leave', { mode: 'remind', hour: 16 }), setting('mid_stay', 'Mid-stay check', { mode: 'by_hand' }),
  setting('tpl:gone', 'Removed one', { text_source: 'template' })
];
// airbnb body, messenger body (undefined = follows airbnb, '' = not used)
const TPL = [
  ['t1', 'Booking confirmation', 'booking_confirmation', 'Air confirmation {first_name}'], ['t2', 'Pre-arrival', 'pre_arrival_welcome', 'Air arrive', 'Msg arrive'], ['t3', 'Door code', 'door_code', 'PIN {door_pin} Wi-Fi {wifi_password}'],
  ['t4', 'Mid-stay', 'midstay', 'Air mid'], ['t5', 'Check-out', 'checkout_reminder', 'Air out by {checkout_time}', ''], ['t6', 'After', 'after_departure', 'Air after'], ['t7', 'Water advisory', 'water_advisory', 'Water'], ['t8', 'Late check-out offer', '', 'Stay until 3 pm for PHP 500?']
];
const lists = (p) => TPL.filter((t) => p === 'airbnb' || t[4] !== '').map((t, i) => ({ id: t[0], title: t[1], airbnb_key: t[2], body: p === 'messenger' && t[4] ? t[4] : t[3], follows_airbnb: p === 'messenger' && t[4] === undefined, version: 1, sort: (i + 1) * 10, stage: null, lang: 'en' }));

async function mount(sub = 'all', o = {}) {
  const calls = [], copied = [], toasts = [], navs = [], timers = [];
  const rpc = (name, a) => {
    calls.push([name, JSON.parse(JSON.stringify(a))]);
    if (o.answers && name in o.answers) return Promise.resolve(o.answers[name]);
    const data = name === 'list_reply_templates_v1' ? lists(a.p_platform) : name === 'message_settings_list_v1' ? { paused: false, settings: SETTINGS } : name === 'save_reply_template_v1' ? { ok: true, outcome: 'saved', id: 'new1' } : name === 'archive_reply_template_v1' ? { ok: true, outcome: 'archived' } : { ok: true, outcome: 'saved' };
    return Promise.resolve({ data, error: null });
  };
  const win = { ICON: (n) => `<i data-ic="${n}"></i>`, addEventListener() {}, removeEventListener() {} };
  const ctx = vm.createContext({ window: win, navigator: { onLine: true }, console, setTimeout: (f, ms) => { if (ms === 6000) { timers.push({ f }); return timers[timers.length - 1]; } const t = setTimeout(f, ms); t.unref?.(); return t; }, clearTimeout: (t) => { if (t && t.f) t.off = true; else clearTimeout(t); } });
  for (const f of ['messages/M_lib.js', 'reply/T_templates.js', 'messages/M_messages.js']) vm.runInContext(read(f), ctx, { filename: f });
  win.T_Templates._setCopy((t) => { copied.push(t); });
  const M = win.M_Messages, el = new El();
  const opts = (s) => ({ client: { rpc }, demo: false, role: 'owner', sub: s, propertyId: 'p', navigate: (h) => navs.push(h), toast: (m, a) => toasts.push([m, a]), setTitle() {} });
  await M.mount(el, opts(sub)); await settle(); open.push(() => M.reset());
  const of = (n) => calls.filter((c) => c[0] === n).map((c) => c[1]);
  return { M, el, of, calls, copied, toasts, navs, timers, go: async (s) => { await M.mount(el, opts(s)); await settle(); }, run: async () => { for (const t of timers.splice(0)) if (!t.off) t.f(); await settle(); } };
}
const groups = (h) => h.split('<section').slice(1).map((s) => [/aria-label="([^"]+)"/.exec(s)[1], [...s.matchAll(/<span class="t">([^<]+)<\/span>/g)].map((m) => m[1])]);

test('the list joins a template to its built-in moment (no doubles) and puts each one at its moment', async () => {
  const t = await mount();
  assert.deepEqual(groups(t.el.html), [['Before the stay', ['Booking confirmation', 'Before you arrive', 'Door code']], ['During the stay', ['Mid-stay check', 'Check-out reminder']], ['After the stay', ['After you leave']], ['Only when needed', ['Water advisory', 'Late check-out offer']]]);
  assert.match(t.el.text(), /Booking confirmation Automatic · At once .*Before you arrive Automatic · 2 days before, 3 pm .*Door code By hand · When the room is ready .*Mid-stay check By hand · You send it .*Check-out reminder Automatic · Check-out day, 9 am .*After you leave Remind me · Check-out day, 4 pm/);
  assert.match(t.el.html, /href="#messages\/all\/new">.*Add a message/);
});
test('the text shown is the Messenger text when there is one, else the Airbnb text; secrets stay names', async () => {
  const t = await mount('all/pre_arrival'); assert.match(t.el.text(), /Msg arrive/); assert.doesNotMatch(t.el.text(), /Air arrive/);
  await t.go('all/checkout_reminder'); assert.match(t.el.text(), /Air out by 12:00 noon/, 'an empty Messenger version falls back to Airbnb');
  await t.go('all/tpl%3At3'); assert.match(t.el.text(), /PIN Smart lock PIN Wi-Fi Wi-Fi password/); assert.doesNotMatch(t.el.html, /\{door_pin\}|\{wifi_password\}|data-gm="remove"|\/when"/);
  await t.el.gm('copy'); assert.equal(t.copied.length, 0, 'a placeholder is never copied'); assert.deepEqual(t.navs, ['#templates/open/t3/tpl%3At3']);
});
test('built-in wording: one line and a button that saves text_source template; confirmation has the line only; mid-stay has neither', async () => {
  const t = await mount('all/checkout_reminder'); assert.match(t.el.text(), /The app sends its own text now\./);
  await t.el.gm('usetpl'); assert.deepEqual(t.of('message_setting_save_v1'), [{ p_key: 'checkout_reminder', p_mode: 'auto', p_anchor: 'checkout_day', p_day_offset: 0, p_hour: 9, p_text_source: 'template', p_expected_version: 1 }]);
  await t.go('all/confirmation'); assert.match(t.el.text(), /its own text now/); assert.doesNotMatch(t.el.html, /data-gm="usetpl"/);
  await t.go('all/mid_stay'); assert.doesNotMatch(t.el.text(), /its own text/); assert.match(t.el.text(), /Set it to By hand to stop it/);
});
test('a refused automatic save says why in the words of the Sending screen', async () => {
  const t = await mount('all/checkout_reminder', { answers: { message_setting_save_v1: { data: null, error: { code: '22023', message: 'auto_not_allowed:no_messenger_version' } } } });
  await t.el.gm('usetpl'); assert.match(t.el.text(), /no Messenger version/);
});
test('When it goes is the Sending form, with the Airbnb text preselected; Save returns to the message', async () => {
  const t = await mount('all/pre_arrival/when');
  assert.match(t.el.html, /aria-label="How it goes"/); assert.match(t.el.text(), /Counted from .* Days .* Time/); assert.match(t.el.html, /<option value="template" selected>/);
  await t.el.fire('click', { 'data-m2': 'save' }); assert.equal(t.of('message_setting_save_v1')[0].p_text_source, 'template'); assert.deepEqual(t.navs, ['#messages/all/pre_arrival']);
  assert.equal((read('messages/M_messages.js').match(/data-ef="anchor"/g) || []).length, 1, 'no second form');
});
test('add: By hand makes one call; another mode saves the schedule after the message', async () => {
  const t = await mount('all/new'); assert.match(t.el.html, /data-em="by_hand" aria-pressed="true"/); assert.doesNotMatch(t.el.html, /data-ef=/);
  await t.el.gm('savenew'); assert.equal(t.of('save_reply_template_v1').length, 0, 'no name, no call');
  await t.el.fire('input', { 'data-nw': 'name' }, 'Late offer'); await t.el.fire('input', { 'data-nw': 'text' }, 'Hi '); await t.el.gm('chip', { 'data-v': 'first_name' });
  await t.el.gm('savenew');
  assert.deepEqual(t.of('save_reply_template_v1'), [{ p_id: null, p_property_id: 'p', p_title: 'Late offer', p_body_airbnb: 'Hi {first_name}', p_body_messenger: null, p_stage: null, p_lang: 'en', p_sort: 90, p_expected_version: null }]);
  assert.equal(t.of('message_setting_save_v1').length, 0); assert.deepEqual(t.navs, ['#messages/all/tpl%3Anew1']);
  const r = await mount('all/new'); await r.el.fire('input', { 'data-nw': 'name' }, 'N'); await r.el.fire('input', { 'data-nw': 'text' }, 'x'); await r.el.fire('click', { 'data-em': 'remind' }); await r.el.gm('savenew');
  assert.deepEqual(r.calls.filter((c) => /save/.test(c[0])).map((c) => c[0]), ['save_reply_template_v1', 'message_setting_save_v1']);
  assert.deepEqual(r.of('message_setting_save_v1')[0], { p_key: 'tpl:new1', p_mode: 'remind', p_anchor: 'checkin_day', p_day_offset: 0, p_hour: 9, p_text_source: 'template', p_expected_version: 0 });
});
test('make a copy saves a new own message; edit goes to the Templates editor', async () => {
  const t = await mount('all/pre_arrival'); await t.el.gm('dup');
  assert.deepEqual(t.of('save_reply_template_v1')[0], { p_id: null, p_property_id: 'p', p_title: 'Copy of Pre-arrival', p_body_airbnb: 'Air arrive', p_body_messenger: 'Msg arrive', p_stage: null, p_lang: 'en', p_sort: 20, p_expected_version: null });
  await t.el.gm('edit'); assert.equal(t.navs.at(-1), '#templates/edit/t2/pre_arrival');
});
test('Remove: own messages only; nothing is archived until the Undo time ends, and Undo keeps it', async () => {
  for (const k of ['confirmation', 'pre_arrival', 'mid_stay', 'tpl%3At7']) { const t = await mount('all/' + k); assert.doesNotMatch(t.el.html, /data-gm="remove"/, k); assert.match(t.el.text(), /Set it to By hand to stop it/, k); }
  const t = await mount('all/tpl%3At8'); await t.el.gm('remove');
  assert.equal(t.toasts.at(-1)[0], 'Late check-out offer removed'); assert.equal(t.toasts.at(-1)[1].act, 'gm-undo'); assert.equal(t.of('archive_reply_template_v1').length, 0);
  assert.equal(t.M.undo(), true); await t.run(); assert.equal(t.of('archive_reply_template_v1').length, 0); assert.match(t.el.html, /data-gm="remove"/);
  await t.el.gm('remove'); await t.run(); assert.deepEqual(t.of('archive_reply_template_v1'), [{ p_id: 't8', p_expected_version: 1 }]);
});
test('Remove: leaving the page archives at once; a failed call says it was not removed and the row returns', async () => {
  const t = await mount('all/tpl%3At8', { answers: { archive_reply_template_v1: { data: null, error: { message: 'failed to fetch' } } } });
  await t.el.gm('remove'); await t.go('all');
  assert.equal(t.of('archive_reply_template_v1').length, 1); assert.match(t.toasts.at(-1)[0], /^Not removed\./); assert.match(t.el.text(), /Late check-out offer/);
});
test('the shell: More row, Back one level up, the Undo button and the Templates deep links', () => {
  const app = read('app.js');
  assert.match(app, /M_mgr\(\) \? row\(\{ icon: 'chat', title: 'Guest messages'[^}]*href: '#messages\/all'/); assert.match(app, /a === 'gm-undo'\) \{ if \(window\.M_Messages\) window\.M_Messages\.undo\(\)/);
  const back = vm.runInNewContext('(' + /function LC_backTo\(key, sub\) \{[\s\S]*?\n  \}/.exec(app)[0] + ')');
  assert.deepEqual([back('messages', 'all'), back('messages', 'all/new'), back('messages', 'all/x'), back('messages', 'all/x/when'), back('templates', 'edit/t1/x'), back('messages', 'sending'), back('templates', '')], ['#more', '#messages/all', '#messages/all', '#messages/all/x', '#messages/all/x', '', '']);
});
test('Templates opened from Guest messages: the editor shows, and Cancel goes back to the message', async () => {
  const win = { ICON: () => '', addEventListener() {}, removeEventListener() {}, scrollTo() {} };
  const ctx = vm.createContext({ window: win, navigator: {}, console, setTimeout, clearTimeout });
  for (const f of ['messages/M_lib.js', 'reply/T_templates.js']) vm.runInContext(read(f), ctx);
  const T = win.T_Templates, el = new El(), navs = [];
  await T.mount(el, { client: { rpc: (n, a) => Promise.resolve({ data: n === 'list_reply_templates_v1' ? lists(a.p_platform) : { settings: [] }, error: null }) }, role: 'owner', sub: 'edit/t2/pre_arrival', navigate: (h) => navs.push(h), setTitle() {} }); await settle();
  assert.equal(T._state().edit.id, 't2'); assert.equal(T._state().edit.tab, 'messenger', 'the text she saw');
  await el.fire('click', { 'data-ta': 'cancel' }); assert.deepEqual(navs, ['#messages/all/pre_arrival']); T.unmount();
});
