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
  text() { return this.html.replace(/<[^>]+>/g, ' ').replace(/[ \t\n]+/g, ' ').trim(); }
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
  ['t1', 'Booking confirmation', 'booking_confirmation', 'Air confirmation {first_name}'], ['t2', 'Pre-arrival', 'pre_arrival_welcome', 'Air arrive', 'Msg arrive'], ['t3', '3.1 Door Code Message', 'door_code', 'PIN {door_pin} Wi-Fi {wifi_password}'],
  ['t4', 'Mid-stay', 'midstay', 'Air mid'], ['t5', 'Check-out', 'checkout_reminder', 'Air out by {checkout_time}', ''], ['t6', 'After', 'after_departure', 'Air after'], ['t7', 'Water advisory', 'water_advisory', 'Water'], ['t8', '🕒 2. Late check-out offer', '', 'Stay until 3 pm for PHP 500?']
];
const lists = (p) => TPL.filter((t) => p === 'airbnb' || t[4] !== '').map((t, i) => ({ id: t[0], title: t[1], airbnb_key: t[2], body: p === 'messenger' && t[4] ? t[4] : t[3], follows_airbnb: p === 'messenger' && t[4] === undefined, version: 1, sort: (i + 1) * 10, stage: null, lang: 'en' }));

async function mount(sub = 'all', o = {}) {
  const calls = [], copied = [], toasts = [], navs = [], timers = [];
  const rpc = (name, a) => {
    calls.push([name, JSON.parse(JSON.stringify(a))]);
    if (o.answers && name in o.answers) return Promise.resolve(o.answers[name]);
    const q = o.answers && o.answers['*' + name]; if (q) return Promise.resolve(q(a, calls));
    const data = name === 'list_reply_templates_v1' ? lists(a.p_platform) : name === 'message_settings_list_v1' ? { paused: false, settings: o.settings || SETTINGS } : name === 'save_reply_template_v1' ? { ok: true, outcome: 'saved', id: 'new1' } : name === 'archive_reply_template_v1' ? { ok: true, outcome: 'archived' } : { ok: true, outcome: 'saved' };
    return Promise.resolve({ data, error: null });
  };
  const on = {}, listen = (t, f) => { (on[t] ||= []).push(f); };
  const win = { ICON: (n) => `<i data-ic="${n}"></i>`, addEventListener: listen, removeEventListener() {}, location: { hash: '#messages/all' } };
  const doc = { visibilityState: 'visible', addEventListener: listen };
  const ctx = vm.createContext({ window: win, document: doc, navigator: { onLine: true }, console, setTimeout: (f, ms) => { if (ms === 6000) { timers.push({ f }); return timers[timers.length - 1]; } const t = setTimeout(f, ms); t.unref?.(); return t; }, clearTimeout: (t) => { if (t && t.f) t.off = true; else clearTimeout(t); } });
  for (const f of ['messages/M_lib.js', 'reply/T_templates.js', 'messages/M_messages.js']) vm.runInContext(read(f), ctx, { filename: f });
  win.T_Templates._setCopy((t) => { copied.push(t); });
  const M = win.M_Messages, el = new El();
  const opts = (s) => ({ client: { rpc }, demo: false, role: 'owner', sub: s, propertyId: 'p', navigate: (h) => navs.push(h), toast: (m, a, sub) => toasts.push(sub ? [m, a, sub] : [m, a]), setTitle() {} });
  await M.mount(el, opts(sub)); await settle(); open.push(() => M.reset());
  const of = (n) => calls.filter((c) => c[0] === n).map((c) => c[1]);
  return { M, el, of, calls, copied, toasts, navs, timers, win, doc, emit: async (t) => { for (const f of on[t] || []) f({ preventDefault() {} }); await settle(); }, go: async (s) => { win.location.hash = '#messages/' + s; await M.mount(el, opts(s)); await settle(); }, run: async () => { for (const t of timers.splice(0)) if (!t.off) t.f(); await settle(); } };
}
const groups = (h) => h.split('<section').slice(1).map((s) => [/aria-label="([^"]+)"/.exec(s)[1], [...s.matchAll(/<span class="t">([^<]+)<\/span>/g)].map((m) => m[1])]);

test('the list joins a template to its built-in moment (no doubles) and puts each one at its moment', async () => {
  const t = await mount();
  assert.deepEqual(groups(t.el.html), [['Before the stay', ['Booking confirmation', 'Before you arrive', 'Door code']], ['During the stay', ['Mid-stay check', 'Check-out reminder']], ['After the stay', ['After you leave']], ['Only when needed', ['Water advisory', 'Late check-out offer']]]);
  assert.match(t.el.text(), /Booking confirmation Automatic · At once .*Before you arrive Automatic · 2 days before, 3\u00a0pm .*Door code By hand · When the room is ready .*Mid-stay check By hand · You send it .*Check-out reminder Automatic · Check-out day, 9\u00a0am .*After you leave Remind me · Check-out day, 4\u00a0pm/);
  assert.match(t.el.html, /href="#messages\/all\/new">.*Add a message/);
});
test('the text shown is the Messenger text when there is one, else the Airbnb text; secrets stay names', async () => {
  const t = await mount('all/pre_arrival', { settings: SETTINGS.map((x) => ({ ...x, text_source: 'template' })) }); assert.match(t.el.text(), /E-mail uses the Airbnb version\./); assert.match(t.el.text(), /Msg arrive/); assert.doesNotMatch(t.el.text(), /Air arrive/);
  await t.go('all/checkout_reminder'); assert.match(t.el.text(), /Air out by 12:00 noon/, 'an empty Messenger version falls back to Airbnb');
  await t.go('all/tpl%3At3'); assert.match(t.el.text(), /PIN Smart lock PIN Wi-Fi Wi-Fi password/); assert.doesNotMatch(t.el.html, /\{door_pin\}|\{wifi_password\}|data-gm="remove"|\/when"/);
  await t.el.gm('copy'); assert.equal(t.copied.length, 0, 'a placeholder is never copied'); assert.deepEqual(t.navs, ['#templates/open/t3/tpl%3At3']);
});
test('built-in text: the Airbnb text is shown and copied, with one line on what is added; none when By hand, template or mid-stay', async () => {
  const LINES = { confirmation: 'The app sends its own confirmation text.', pre_arrival: 'The app sends the standard Airbnb text plus the ID, deposit, balance and booking link lines.', checkout_reminder: 'The app sends the standard Airbnb text plus the trash, key card and door lines.', after_departure: 'The app sends the standard Airbnb text plus the review links.' };
  const t = await mount('all/confirmation');
  for (const [k, line] of Object.entries(LINES)) { await t.go('all/' + k); assert.ok(t.el.text().includes(line + ' Edits here change the copy text only.'), k); assert.doesNotMatch(t.el.text(), /E-mail uses/, k); }
  await t.go('all/mid_stay'); assert.doesNotMatch(t.el.text(), /The app sends|Edits here|to stop it/);
  const hand = await mount('all/pre_arrival', { settings: SETTINGS.map((x) => ({ ...x, mode: 'by_hand' })) }); assert.doesNotMatch(hand.el.text(), /The app sends|Edits here/); assert.match(hand.el.text(), /Air arrive/);
  const r = await mount('all/pre_arrival', { settings: SETTINGS.map((x) => ({ ...x, text_source: 'template' })) }); assert.doesNotMatch(r.el.text(), /The app sends|Edits here/); assert.match(r.el.text(), /Msg arrive .*E-mail uses the Airbnb version\./);
});
test('after departure with a different Messenger body: built-in shows and copies the Airbnb text', async () => {
  const own = lists('messenger').map((x) => (x.id === 't6' ? { ...x, body: 'Msg after', follows_airbnb: false } : x));
  const t = await mount('all/after_departure', { answers: { '*list_reply_templates_v1': (a) => ({ data: a.p_platform === 'messenger' ? own : lists('airbnb'), error: null }) } });
  assert.match(t.el.text(), /Air after/); assert.doesNotMatch(t.el.text(), /Msg after|E-mail uses/);
  await t.el.gm('copy'); assert.deepEqual(t.copied, ['Air after']);
});
test('a refused automatic save says why in the words of the Sending screen', async () => {
  const t = await mount('all/checkout_reminder/when', { answers: { message_setting_save_v1: { data: null, error: { code: '22023', message: 'auto_not_allowed:no_messenger_version' } } } });
  await t.el.fire('click', { 'data-m2': 'save' }); assert.match(t.el.text(), /no Messenger version/);
});
test('When it goes is the Sending form, with the stored text source; Save returns to the message', async () => {
  const t = await mount('all/pre_arrival/when');
  assert.match(t.el.html, /aria-label="How it goes"/); assert.match(t.el.text(), /Counted from .* Days .* Time/); assert.match(t.el.html, /<option value="builtin" selected>Airbnb text and direct booking lines</); assert.match(t.el.html, />Only the template text</);
  await t.el.fire('click', { 'data-m2': 'save' }); assert.equal(t.of('message_setting_save_v1')[0].p_text_source, 'builtin', 'When it goes never changes the text by itself'); assert.deepEqual(t.navs, ['#messages/all/pre_arrival']);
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
  await t.el.gm('edit'); assert.equal(t.navs.at(-1), '#templates/edit-air/t2/pre_arrival');
});
test('Remove: own messages only; nothing is archived until the Undo time ends, and Undo keeps it', async () => {
  for (const k of ['confirmation', 'pre_arrival', 'mid_stay', 'tpl%3At7']) { const t = await mount('all/' + k); assert.doesNotMatch(t.el.html, /data-gm="remove"/, k); assert.equal(/Set it to By hand to stop it/.test(t.el.text()), k === 'confirmation' || k === 'pre_arrival', k); }
  const t = await mount('all/tpl%3At8'); await t.el.gm('remove');
  assert.equal(t.toasts.at(-1)[0], 'Removing Late check-out offer'); assert.equal(t.toasts.at(-1)[1].act, 'gm-undo'); assert.equal(t.of('archive_reply_template_v1').length, 0);
  assert.equal(t.M.undo(), true); await t.run(); assert.equal(t.of('archive_reply_template_v1').length, 0); assert.match(t.el.html, /data-gm="remove"/);
  await t.el.gm('remove'); await t.run(); assert.deepEqual(t.of('archive_reply_template_v1'), [{ p_id: 't8', p_expected_version: 1 }]);
});
test('Remove: leaving the page archives at once; a failed call says it was not removed and the row returns', async () => {
  const t = await mount('all/tpl%3At8', { answers: { archive_reply_template_v1: { data: null, error: { message: 'failed to fetch' } } } });
  await t.el.gm('remove'); await t.go('sending');
  assert.equal(t.of('archive_reply_template_v1').length, 1); assert.match(t.toasts.at(-1)[0], /^Not removed\./); await t.go('all'); assert.match(t.el.text(), /Late check-out offer/);
});
test('the shell: More row, Back one level up, the Undo button and the Templates deep links', () => {
  const app = read('app.js');
  assert.match(app, /M_mgr\(\) \? row\(\{ icon: 'chat', title: 'Guest messages'[^}]*href: '#messages\/all'/); assert.match(app, /a === 'gm-undo'\) \{ if \(window\.M_Messages\) window\.M_Messages\.undo\(\)/);
  const back = vm.runInNewContext('(' + /function LC_backTo\(key, sub\) \{[\s\S]*?\n  \}/.exec(app)[0] + ')');
  assert.deepEqual([back('messages', 'all'), back('messages', 'all/new'), back('messages', 'all/x'), back('messages', 'all/x/when'), back('templates', 'edit-air/t1/x'), back('messages', 'sending'), back('templates', '')], ['#more', '#messages/all', '#messages/all', '#messages/all/x', '#messages/all/x', '', '']);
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

const AUTO = setting('tpl:t8', 'Late check-out offer', { mode: 'remind', anchor: 'checkin_day', hour: 10, text_source: 'template', version: 4 });
const failArchive = { data: null, error: { message: 'failed to fetch' } };
const saveV = (a) => ({ data: { ok: true, outcome: 'saved', version: a.p_expected_version + 1 }, error: null });

test('Undo survives a move between Guest messages views; leaving early swaps the toast for a plain one', async () => {
  const t = await mount('all/tpl%3At8'); await t.el.gm('remove');
  assert.equal(t.toasts.at(-1)[0], 'Removing Late check-out offer'); assert.equal(t.toasts.at(-1)[1].text, 'Undo');
  await t.go('all'); await t.go('all/new'); await t.go('all'); assert.equal(t.of('archive_reply_template_v1').length, 0); assert.doesNotMatch(t.el.text(), /Late check-out offer/);
  assert.equal(t.M.undo(), true); assert.match(t.el.text(), /Late check-out offer/);
  await t.go('all/tpl%3At8'); await t.el.gm('remove'); await t.go('sending');
  assert.equal(t.of('archive_reply_template_v1').length, 1); assert.deepEqual(t.toasts.at(-1), ['Removing Late check-out offer', undefined], 'the Undo button is gone at once'); assert.equal(t.M.undo(), false);
});
test('archive fails after the By hand save: the old schedule is saved back', async () => {
  const o = { settings: [...SETTINGS, AUTO], answers: { archive_reply_template_v1: failArchive, '*message_setting_save_v1': saveV } };
  const t = await mount('all/tpl%3At8', o); await t.el.gm('remove'); await t.run();
  assert.deepEqual(t.of('message_setting_save_v1'), [{ p_key: 'tpl:t8', p_mode: 'by_hand', p_anchor: 'checkin_day', p_day_offset: 0, p_hour: 10, p_text_source: 'template', p_expected_version: 4 }, { p_key: 'tpl:t8', p_mode: 'remind', p_anchor: 'checkin_day', p_day_offset: 0, p_hour: 10, p_text_source: 'template', p_expected_version: 5 }]);
  assert.equal(t.toasts.at(-1)[0], 'Not removed. Try again.');
  const r = await mount('all/tpl%3At8', { settings: o.settings, answers: { archive_reply_template_v1: failArchive, '*message_setting_save_v1': (a) => (a.p_mode === 'by_hand' ? saveV(a) : { data: null, error: { message: 'failed to fetch' } }) } });
  await r.el.gm('remove'); await r.run(); assert.equal(r.toasts.at(-1)[0], 'Not removed. It is now set to By hand.');
});
test('the app closing inside the Undo time commits once', async () => {
  for (const ev of ['pagehide', 'visibilitychange']) {
    const t = await mount('all/tpl%3At8'); await t.el.gm('remove');
    await t.emit('visibilitychange'); assert.equal(t.of('archive_reply_template_v1').length, 0, 'still visible');
    t.doc.visibilityState = 'hidden'; await t.emit(ev); await t.emit('pagehide'); assert.equal(t.of('archive_reply_template_v1').length, 1, ev + ' commits without the timer'); await t.run();
    assert.equal(t.of('archive_reply_template_v1').length, 1, ev);
  }
});
test('New message: leaving with typed text asks first; Discard goes on; a saved message never asks', async () => {
  const t = await mount('all/new'); assert.equal(t.M.canLeave('#more'), true);
  await t.el.fire('input', { 'data-nw': 'text' }, 'Hello'); assert.equal(t.M.canLeave('#more'), false); assert.match(t.el.text(), /Discard what you typed\?/);
  await t.el.gm('keep'); assert.doesNotMatch(t.el.text(), /Discard what/); assert.match(t.el.html, />\nHello</);
  t.M.canLeave('#more'); await t.el.gm('discard'); assert.deepEqual(t.navs, ['#more']); assert.equal(t.M.canLeave('#more'), true);
  const r = await mount('all/new'); await r.el.fire('input', { 'data-nw': 'name' }, 'N'); await r.el.fire('input', { 'data-nw': 'text' }, 'x'); await r.el.gm('savenew'); assert.equal(r.M.canLeave('#more'), true);
});

const TWO = { '*list_reply_templates_v1': (a) => ({ data: [...lists(a.p_platform), { id: 't9', title: '2 nights offer', airbnb_key: '', body: 'Stay', follows_airbnb: true, version: 1, sort: 90, stage: null, lang: 'en' }], error: null }) };
const removeTwo = async (answers) => { const t = await mount('all/tpl%3At8', { answers: { ...TWO, ...answers } }); await t.el.gm('remove'); await t.go('all/tpl%3At9'); await t.el.gm('remove'); await settle(); return t; };

test('two removes: A answering leaves B its toast and Undo', async () => {
  const t = await removeTwo({});
  assert.equal(t.of('archive_reply_template_v1').length, 1); assert.deepEqual(t.toasts.map((x) => x[0]), ['Removing Late check-out offer', 'Removing 2 nights offer']);
  assert.equal(t.M.undo(), true); await t.run(); assert.equal(t.of('archive_reply_template_v1').length, 1);
});
test('two removes: A failing says so and B has its Undo again', async () => {
  const t = await removeTwo({ archive_reply_template_v1: failArchive });
  assert.equal(t.toasts.at(-1)[0], 'Removing 2 nights offer'); assert.equal(t.toasts.at(-1)[1].act, 'gm-undo'); assert.match(t.toasts.at(-1)[2], /^Late check-out offer: Not removed\./);
  assert.equal(t.M.undo(), true); await t.run(); assert.equal(t.of('archive_reply_template_v1').length, 1);
});
test('a row title loses a list number only with a dot or bracket', async () => {
  const t = await mount('all', { answers: TWO }); assert.match(t.el.text(), /2 nights offer/); assert.match(t.el.text(), /Late check-out offer/); assert.doesNotMatch(t.el.text(), /2\. Late/);
});
test('a failed archive does not reload the list over the New message form', async () => {
  let fail; const t = await mount('all/tpl%3At8', { answers: { '*archive_reply_template_v1': () => new Promise((r) => { fail = () => r(failArchive); }) } });
  await t.el.gm('remove'); await t.go('all/new'); await t.run(); const n = t.of('list_reply_templates_v1').length;
  fail(); await settle(); assert.equal(t.of('list_reply_templates_v1').length, n); assert.match(t.toasts.at(-1)[0], /Not removed\./);
});
test('Edit opens the version the page shows: edit-air = the Airbnb tab, edit = the Messenger tab', () => {
  const src = read('reply/T_templates.js');
  const line = /e\.tab = (.*?) \? 'airbnb' : 'messenger'/.exec(src)[1], tab = (verb) => new Function('a', 'ST', 'e', 'return ' + line)({}, { back: '#x', verb }, { mMode: 'own' }) ? 'airbnb' : 'messenger';
  assert.deepEqual([tab('edit-air'), tab('edit')], ['airbnb', 'messenger']);
});
