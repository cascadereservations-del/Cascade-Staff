// Staff 3.4.69: Templates, fill boxes, copy, and the owner / admin editor (reply/T_templates.js), plus the shell's leave guard.
// Run: node --test tests/TE_templates.test.mjs. The live path with a recording client (exact function names and argument keys). All texts are made up.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle, plain } from './X_harness.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SITE = 'https://example.test/book';
const ONGROUND = 'ONGROUND-TEST-VALUE';

const MODS = [];
afterEach(() => { for (const m of MODS.splice(0)) m.unmount(); });

// A very small DOM: the module writes the whole screen as a string; querySelector hands back one node per selector for the nodes it updates in place.
class Root {
  constructor() { this.html = ''; this.l = {}; this.nodes = {}; this.focused = []; this.writes = 0; }
  set innerHTML(v) { this.html = String(v); this.nodes = {}; this.writes++; }
  get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); }
  removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector(sel) {
    if (this.nodes[sel]) return this.nodes[sel];
    const attrs = [...sel.matchAll(/\[(data-[\w-]+)="([^"]*)"\]/g)];
    if (!attrs.every(([a]) => this.html.includes(a.slice(1, -1)))) return null;
    const root = this;
    return (this.nodes[sel] = { textContent: null, innerHTML: null, disabled: null, hidden: null, value: null, sel: null, attrs: {},
      focus() { root.focused.push(sel); }, setAttribute(k, v) { this.attrs[k] = v; }, setSelectionRange(a, b) { this.sel = [a, b]; } });
  }
  tags(act, id) { return (this.html.match(/<button[^>]*>/g) || []).filter((t) => t.includes(' data-ta="' + act + '"') && (id == null || t.includes(' data-id="' + id + '"'))); }
  off(act, id) { const t = this.tags(act, id)[0]; assert.ok(t, 'button ' + act + ' is drawn'); return / disabled/.test(t); }
  async emit(type, target) { for (const f of this.l[type] || []) await f({ target, preventDefault() {} }); await settle(); }
  async tap(act, id) {
    const tag = this.tags(act, id)[0]; assert.ok(tag, 'button ' + act + ' ' + (id || '') + ' is drawn');
    if (/ disabled/.test(tag)) return false;
    const t = { getAttribute: (k) => { const m = new RegExp(' ' + k + '="([^"]*)"').exec(tag); return m ? m[1] : null; } }; t.closest = () => t;
    await this.emit('click', t); return true;
  }
  field(kind, value, extra = {}) { return { value, getAttribute: (k) => (k === 'data-te' ? kind : k === 'data-n' ? extra.n || null : null), selectionStart: extra.start, selectionEnd: extra.end }; }
  async type(kind, value, extra) { await this.emit('input', this.field(kind, value, extra)); }
  async fill(n, value) { await this.type('fill', value, { n }); }
  area() { const m = /<textarea[^>]*>\n([\s\S]*?)<\/textarea>/.exec(this.html); return m ? m[1] : null; }
  name() { const m = /data-te="title"[^>]*value="([^"]*)"/.exec(this.html); return m ? m[1] : null; }
  err() { const m = /<div class="errbox" role="alert"><span>([\s\S]*?)<\/span>/.exec(this.html); return m ? m[1] : null; }
}

const base = { stage: 'booked', lang: 'tl', sort: 70, version: 3, airbnb_key: 'k', airbnb_schedule: 'Not scheduled', airbnb_checked_on: '2026-12-01' };
const R = (id, title, body, follows, extra) => Object.assign({}, base, { id, title, body, follows_airbnb: follows }, extra);
// p: follows. o: its own Messenger text. n: not used on Messenger (missing there). m: Messenger only (missing on Airbnb).
const AIR = [R('p', 'Power', 'Hi {first_name}!\n\nOutage on {outage_date}:\n{outage_times}', false, { version: 1 }), R('o', 'Own', 'Air text', false), R('n', 'Never', 'Only Airbnb', false)];
const MSG = [R('p', 'Power', AIR[0].body, true, { version: 1 }), R('o', 'Own', 'Short text\n\nBye', false), R('m', 'Msg only', 'Book at {booking_link}', false)];

async function open(o = {}) {
  const sandbox = { window: Object.assign({ CS: { COMMON_LINKS: [{ id: 'site', url: SITE }] } }, o.win || {}), console, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error };
  if (o.ctx) sandbox.window.T_TplCtx = o.ctx;
  vm.runInNewContext(read('reply/T_templates.js'), sandbox);
  const M = sandbox.window.T_Templates; MODS.push(M);
  const copied = [], calls = [], navs = [], titles = [], saves = (o.saves || []).slice();
  M._setCopy((t) => { copied.push(t); });
  const client = {
    rpc(name, args) {
      calls.push([name, plain(args)]);
      if (name === 'list_reply_templates_v1') {
        const over = o.list && o.list(args.p_platform, calls.filter((c) => c[0] === name).length);
        return Promise.resolve(over || { data: args.p_platform === 'airbnb' ? (o.air || AIR) : (o.msg || MSG), error: null });
      }
      if (o.rpc && o.rpc[name]) return Promise.resolve(o.rpc[name](args));
      if (name === 'save_reply_template_v1') { const s = saves.shift(); return typeof s === 'function' ? s() : Promise.resolve(s || { data: { ok: true, outcome: 'saved' }, error: null }); }
      return Promise.resolve({ data: null, error: null });
    },
    from(table) { return { select: (cols) => ({ in: (col, keys) => { calls.push(['from', table, cols, col, plain(keys)]); return (o.settings || (() => Promise.resolve({ data: [{ key: 'onground_phone', value: ONGROUND }], error: null })))(); } }) }; }
  };
  const el = new Root();
  await M.mount(el, { client: o.demo ? null : client, demo: !!o.demo, role: o.role || 'owner', propertyId: 'prop-1', navigate: (h) => navs.push(h), setTitle: (t) => titles.push(t) });
  await settle();
  return { M, el, calls, copied, navs, titles, win: sandbox.window, saved: () => calls.filter((c) => c[0] === 'save_reply_template_v1').map((c) => c[1]), lists: () => calls.filter((c) => c[0] === 'list_reply_templates_v1').map((c) => c[1].p_platform) };
}
async function editor(id = 'o', o = {}) { const t = await open(o); await t.el.tap('toggle', id); await t.el.tap('edit', id); return t; }
const conflict = (extra) => ({ data: { ok: false, outcome: 'version_conflict', current: Object.assign({ id: 'o', title: 'Theirs', body_airbnb: 'Their air\n\ntext', body_messenger: '', stage: 'staying', lang: 'en', sort: 90, version: 8, archived: false }, extra) }, error: null });

// ------------------------------------------------------------------------------------------------ list and copy
test('TE list: a closed row is title + schedule only, " · Edited here" past version 1, and the ok line says Matched Airbnb', async () => {
  const { el } = await open();
  assert.match(el.html, /Matched Airbnb on 1 Dec/);
  assert.match(el.html, /<span class="CI_tt">Power<\/span><span class="CI_when">On Airbnb, send it by hand<\/span>/);
  assert.match(el.html, /<span class="CI_tt">Own<\/span><span class="CI_when">On Airbnb, send it by hand · Edited here<\/span>/);
  assert.equal(el.tags('copy').length, 0); assert.equal(el.tags('edit').length, 0); assert.ok(!/Needs |Unchanged since/.test(el.html));
});

test('TE copy: one box per missing detail; Copy stays off until all are filled; typing never redraws; the copy keeps line breaks and logs no typed value', async () => {
  const t = await open({ ctx: null });
  await t.el.tap('toggle', 'p');
  assert.deepEqual([...t.el.html.matchAll(/data-te="fill" data-n="(\w+)"/g)].map((m) => m[1]), ['first_name', 'outage_date', 'outage_times']);
  assert.match(t.el.html, /Fill the 3 empty boxes to copy\./); assert.equal(t.el.off('copy', 'p'), true);
  assert.equal(await t.el.tap('copy', 'p'), false);
  const w = t.el.writes;
  await t.el.fill('first_name', 'Demo'); await t.el.fill('outage_date', '12 December');
  assert.equal(t.el.querySelector('[data-te-r="left"]').textContent, 'Fill the empty box to copy.'); assert.equal(t.el.querySelector('[data-ta="copy"]').disabled, true);
  await t.el.fill('outage_times', '   ');
  assert.equal(t.el.querySelector('[data-ta="copy"]').disabled, true, 'spaces are not a value');
  await t.el.fill('outage_times', '6 to 7 AM <b>');
  assert.equal(t.el.writes, w, 'no redraw while typing, so the keyboard stays');
  assert.equal(t.el.querySelector('[data-ta="copy"]').disabled, false); assert.equal(t.el.querySelector('[data-te-r="left"]').hidden, true);
  assert.equal(t.el.querySelector('[data-te-r="prev"]').innerHTML.replace(/<[^>]+>/g, ''), 'Hi Demo!\n\nOutage on 12 December:\n6 to 7 AM &lt;b&gt;');
  // no redraw happens while typing, so the string DOM still shows the old disabled tag: click the live button
  const btn = { getAttribute: (k) => ({ 'data-ta': 'copy', 'data-id': 'p' })[k] || null }; btn.closest = () => btn;
  await t.el.emit('click', btn);
  assert.deepEqual(t.copied, ['Hi Demo!\n\nOutage on 12 December:\n6 to 7 AM <b>']);
  assert.ok(!JSON.stringify(t.calls).includes('December'), 'nothing typed leaves the module');
  assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(read('reply/T_templates.js')));
});

test('TE copy: house facts and the booking link fill with no guest; the PIN is a typed box; money details get boxes', async () => {
  const air = [R('a', 'All', '{checkin_time}|{checkout_time}|{guide_link}|{maps_link}|{address}|{booking_link}|{onground_contact}|{door_pin}', false),
    R('b', 'Money', '{checkin_date} {checkout_date} {guests} {nights} {total} {paid} {balance} {balance_line} {deposit}', false)];
  const t = await open({ air });
  await t.el.tap('toggle', 'a');
  assert.deepEqual([...t.el.html.matchAll(/data-te="fill" data-n="(\w+)"/g)].map((m) => m[1]), ['door_pin']); assert.match(t.el.html, /Check before you send/);
  await t.el.fill('door_pin', '4321');
  const live = { getAttribute: (k) => ({ 'data-ta': 'copy', 'data-id': 'a' })[k] || null }; live.closest = () => live; await t.el.emit('click', live);
  assert.equal(t.copied[0], '2:00 pm|12:00 noon|https://tinyurl.com/WelcomeToCascade|https://www.google.com/maps/dir/?api=1&destination=6.1545469,125.1852321&travelmode=driving|Block 47 Lot 39, Bria Homes, Conel Road, Barangay San Isidro, General Santos City|' + SITE + '|' + ONGROUND + '|4321');
  await t.el.tap('toggle', 'b');
  assert.deepEqual([...t.el.html.matchAll(/data-te="fill" data-n="(\w+)"/g)].map((m) => m[1]), ['checkin_date', 'checkout_date', 'guests', 'nights', 'total', 'paid', 'balance', 'balance_line', 'deposit']);
});

test('TE onground: read from app_settings; on a failed, empty or non-string read it is a box', async () => {
  const air = [R('a', 'C', 'Call {onground_contact}', false)];
  const ok = await open({ air });
  assert.deepEqual(ok.calls.find((c) => c[0] === 'from'), ['from', 'app_settings', 'key,value', 'key', ['wifi_ssid', 'wifi_password', 'onground_name', 'onground_phone', 'letter_signature']]);
  for (const settings of [() => Promise.resolve({ data: null, error: { message: 'x' } }), () => Promise.reject(new Error('net')), () => { throw new Error('boom'); },
    () => Promise.resolve({ data: [], error: null }), () => Promise.resolve({ data: [{ key: 'onground_phone', value: 5 }], error: null })]) {
    const t = await open({ air, settings }); await t.el.tap('toggle', 'a');
    assert.match(t.el.html, /On-ground contact<input[^>]*data-n="onground_contact"/); assert.equal(t.el.off('copy', 'a'), true);
  }
});

test('TE onground: an answer that arrives late fills the row, and never replaces what was already typed', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const t = await open({ air: [R('a', 'C', 'Call {onground_contact} for {guests}', false)], settings: () => gate });
  await t.el.tap('toggle', 'a'); await t.el.fill('onground_contact', 'typed contact'); await t.el.fill('guests', '2');
  release({ data: [{ key: 'onground_phone', value: ONGROUND }], error: null }); await settle();
  assert.match(t.el.html, /data-n="onground_contact"[^>]*value="typed contact"/); assert.match(t.el.html, /data-n="guests"[^>]*value="2"/);
  await t.el.tap('copy', 'a'); assert.deepEqual(t.copied, ['Call typed contact for 2']);
});

test('TE role: only owner and admin get Edit; everyone else gets Copy alone', async () => {
  for (const role of ['owner', 'admin']) { const t = await open({ role }); await t.el.tap('toggle', 'o'); assert.equal(t.el.tags('edit').length, 1, role); assert.match(t.el.html, /<div class="TE_two">/); }
  for (const role of ['cleaner', 'inspector', 'finance', 'maintenance']) {
    const t = await open({ role }); await t.el.tap('toggle', 'o');
    assert.equal(t.el.tags('edit').length, 0, role); assert.equal(t.el.tags('copy').length, 1); assert.match(t.el.html, /<div class="TE_one">/);
  }
  assert.match(read('app.js'), /mount\(box, \{ client: [^\n]*role: role\(\)/, 'the shell hands over the role');
});

// ------------------------------------------------------------------------------------------------ the editor: loading and the mapping
const UNCHANGED = { p_property_id: 'prop-1', p_stage: 'booked', p_lang: 'tl', p_sort: 70 };
for (const [id, name, air, msg, version] of [
  ['p', 'follows Airbnb -> null', AIR[0].body, null, 1],
  ['o', 'own Messenger text -> the text', 'Air text', 'Short text\n\nBye', 3],
  ['n', 'missing on Messenger -> "" (not used)', 'Only Airbnb', '', 3],
  ['m', 'Messenger only -> body_airbnb null', null, 'Book at {booking_link}', 3]]) {
  test('TE mapping: ' + name + ', and stage, lang, sort and version go back unchanged', async () => {
    const t = await editor(id, id === 'm' ? { ctx: { first_name: 'Demo', channel: 'messenger' } } : {}); // a Messenger-only template is listed for a Messenger chat only
    assert.deepEqual(t.lists().slice(1), ['airbnb', 'messenger']); assert.deepEqual(t.titles, ['Edit template']);
    await t.el.tap('save');
    assert.deepEqual(t.saved(), [Object.assign({ p_id: id, p_title: t.saved()[0].p_title, p_body_airbnb: air, p_body_messenger: msg, p_expected_version: version }, UNCHANGED)]);
  });
}

test('TE load: if either list fails, times out of shape or disagrees, the editor does not open', async () => {
  const bad = [
    (p, n) => (n > 1 && p === 'airbnb' ? { data: null, error: { message: 'x' } } : null),
    (p, n) => (n > 1 && p === 'messenger' ? { data: null, error: { message: 'x' } } : null),
    (p, n) => (n > 1 && p === 'messenger' ? { data: { nope: 1 }, error: null } : null),
    (p, n) => (n > 1 && p === 'messenger' ? { data: [R('o', 'Own', 'x', false, { version: 4 })], error: null } : null),
    (p, n) => (n > 1 && p === 'messenger' ? { data: [R('o', 'Own', 'x', undefined)], error: null } : null),
    (p, n) => (n > 1 ? { data: [], error: null } : null)];
  for (const list of bad) {
    const t = await editor('o', { list });
    assert.ok(!t.el.html.includes('<textarea'), 'no editor'); assert.match(t.el.html, /The editor could not open\. Check your connection and try again\./); assert.deepEqual(t.titles, []);
  }
});

test('TE editor: name, tabs, the three Messenger choices, counts, and the detail list (no booking link on Airbnb)', async () => {
  const t = await editor('o');
  assert.match(t.el.html, /maxlength="80"/); assert.equal(t.el.area(), 'Air text'); assert.match(t.el.html, />8 of 4,000</);
  assert.ok(!t.el.html.includes('value="booking_link"')); for (const v of ['first_name', 'onground_contact', 'door_pin', 'wifi_name', 'wifi_password']) assert.ok(t.el.html.includes('value="' + v + '"'), v);
  assert.match(t.el.html, /Saving changes this app only\. To change Airbnb, edit its quick reply too\./);
  await t.el.tap('tab', 'messenger');
  assert.equal(t.el.area(), 'Short text\n\nBye'); assert.match(t.el.html, />15 of 1,900</); assert.ok(t.el.html.includes('value="booking_link"'));
  assert.equal(t.el.tags('mmode').length, 3);
  await t.el.tap('mmode', 'same'); assert.equal(t.el.area(), null); assert.match(t.el.html, /Messenger sends the same text as Airbnb\./);
  await t.el.tap('save'); assert.equal(t.saved()[0].p_body_messenger, null);
});

test('TE editor: typing updates the count without a redraw and survives one; a detail goes in at the cursor', async () => {
  const t = await editor('o');
  const w = t.el.writes;
  await t.el.type('body', 'Hello there\n\nSee you', { start: 5, end: 5 });
  assert.equal(t.el.writes, w); assert.equal(t.el.querySelector('[data-te-r="count"]').textContent, '20 of 4,000');
  await t.el.emit('focusout', t.el.field('body', 'Hello there\n\nSee you', { start: 5, end: 5 }));
  const sel = t.el.field('insert', 'first_name'); await t.el.emit('change', sel);
  assert.equal(sel.value, ''); assert.equal(t.el.querySelector('[data-te="body"]').value, 'Hello{first_name} there\n\nSee you'); assert.deepEqual(t.el.querySelector('[data-te="body"]').sel, [17, 17]);
  await t.el.tap('tab', 'messenger'); await t.el.tap('tab', 'airbnb');
  assert.equal(t.el.area(), 'Hello{first_name} there\n\nSee you', 'typed text survives a redraw');
});

test('TE editor: Save is off with the reason for an empty name, an empty own Messenger text and an over-long message', async () => {
  const t = await editor('o');
  const why = () => t.el.querySelector('[data-te-r="why"]').textContent;
  await t.el.type('title', '  '); assert.equal(why(), 'Add a name to save.'); assert.equal(t.el.querySelector('[data-ta="save"]').disabled, true);
  await t.el.type('title', 'Own'); await t.el.type('body', 'x'.repeat(4001)); assert.equal(why(), 'The Airbnb message is over 4,000.');
  await t.el.type('body', '🌿'.repeat(4000)); assert.equal(why(), '', 'an emoji counts once, as on the server');
  await t.el.tap('tab', 'messenger'); await t.el.type('body', ' \n');
  assert.equal(why(), 'Write the Messenger text, or choose Same or Not used.', 'an empty own text would be stored as Not used');
  await t.el.tap('tab', 'airbnb'); assert.equal(t.el.off('save'), true); assert.equal(await t.el.tap('save'), false); assert.equal(t.saved().length, 0);
});

// ------------------------------------------------------------------------------------------------ save outcomes
test('TE save: saved -> the list, read again, "Saved" announced, focus on the row', async () => {
  const t = await editor('o'); await t.el.type('body', 'New text');
  const n = t.lists().length;
  await t.el.tap('save');
  assert.equal(t.saved()[0].p_body_airbnb, 'New text');
  assert.equal(t.lists().length, n + 1); assert.match(t.el.html, /role="status" aria-live="polite">Saved</); assert.ok(!t.el.html.includes('<textarea'));
  assert.deepEqual(t.titles, ['Edit template', 'Templates']); assert.ok(t.el.focused.includes('[data-te-k="row:o"]'));
});

for (const [name, reply, words] of [
  ['secret pin', { data: { ok: false, outcome: 'secret_in_text', kind: 'pin' } }, 'Not saved: this looks like a PIN. Use the detail “Door PIN” instead.'],
  ['secret wifi', { data: { ok: false, outcome: 'secret_in_text', kind: 'wifi_password' } }, 'Not saved: this has the Wi-Fi password in it. Use the detail “Wi-Fi password” instead.'],
  ['secret number', { data: { ok: false, outcome: 'secret_in_text', kind: 'account_number' } }, 'Not saved: this looks like a phone or account number. Take it out. For the on-ground phone, use the detail “On-ground contact”.'],
  ['unknown placeholder', { data: { ok: false, outcome: 'unknown_placeholder', name: 'room' } }, 'Not saved: {room} is not a detail the app knows. Remove it, then use “Add a detail at the cursor”.'],
  ['airbnb forbidden', { data: { ok: false, outcome: 'airbnb_forbidden_placeholder', name: 'booking_link' } }, 'Not saved: the Airbnb message cannot have the booking link. Take it out of the Airbnb version.'],
  ['invalid input', { data: { ok: false, outcome: 'invalid_input' } }, 'Not saved: check the name (up to 80) and the message length (Airbnb 4,000, Messenger 1,900).'],
  ['denied', { data: { ok: false, outcome: 'denied' } }, 'Not saved: your account cannot edit templates. Ask the owner for access.'],
  ['denied as 42501', { data: null, error: { code: '42501', message: 'staff access denied' } }, 'Not saved: your account cannot edit templates. Ask the owner for access.'],
  ['network error', { data: null, error: { message: 'failed to fetch' } }, 'No clear answer, so this may not be saved. Reload Templates and check before you try again. Your text is still in the box.'],
  ['timeout', { data: null, error: { message: 'timeout' } }, 'No clear answer, so this may not be saved. Reload Templates and check before you try again. Your text is still in the box.'],
  ['an answer with no outcome', { data: {}, error: null }, 'No clear answer, so this may not be saved. Reload Templates and check before you try again. Your text is still in the box.']]) {
  test('TE save: ' + name + ' keeps the typed text and shows one error box in plain words', async () => {
    const t = await editor('o', { saves: [reply] }); await t.el.type('body', 'My typed\n\ntext');
    await t.el.tap('save');
    assert.equal(t.el.err(), words); assert.equal((t.el.html.match(/class="errbox"/g) || []).length, 1);
    assert.equal(t.el.area(), 'My typed\n\ntext'); assert.equal(t.el.off('save'), false);
  });
}

test('TE save: no double submit; the buttons are off and the boxes read only while it runs', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const t = await editor('o', { saves: [() => gate] });
  const first = t.el.tap('save'); await settle();
  assert.equal(t.el.off('save'), true); assert.equal(t.el.off('cancel'), true); assert.match(t.el.html, /<textarea[^>]* readonly/);
  await t.el.tap('save'); await t.el.tap('cancel');
  assert.equal(t.saved().length, 1); assert.equal(t.M.canLeave('#home'), true, 'nothing typed: leaving is free');
  release({ data: { ok: true, outcome: 'saved' }, error: null }); await first; await settle();
});

test('TE conflict: "Save mine" resends my text on their version, keeping their stage, language and order', async () => {
  const t = await editor('o', { saves: [conflict()] }); await t.el.type('body', 'Mine');
  await t.el.tap('save');
  assert.equal(t.el.err(), 'This template changed while you were editing. Your text is still in the box.');
  assert.equal(t.el.area(), 'Mine'); assert.equal(t.el.tags('save').length, 0); assert.equal(t.el.tags('theirs').length, 1);
  await t.el.tap('mine');
  assert.deepEqual(t.saved()[1], { p_id: 'o', p_property_id: 'prop-1', p_title: 'Own', p_body_airbnb: 'Mine', p_body_messenger: 'Short text\n\nBye', p_stage: 'staying', p_lang: 'en', p_sort: 90, p_expected_version: 8 });
  assert.match(t.el.html, />Saved</);
});

test('TE conflict: "Load theirs" replaces the fields with their version and writes nothing', async () => {
  const t = await editor('o', { saves: [conflict()] }); await t.el.type('body', 'Mine');
  await t.el.tap('save'); await t.el.tap('theirs');
  assert.equal(t.el.name(), 'Theirs'); assert.equal(t.el.area(), 'Their air\n\ntext'); assert.equal(t.el.err(), null); assert.equal(t.saved().length, 1);
  assert.equal(t.M.canLeave('#home'), true);
  await t.el.tap('save');
  assert.deepEqual([t.saved()[1].p_body_messenger, t.saved()[1].p_expected_version, t.saved()[1].p_sort], ['', 8, 90]);
});

test('TE save: any outcome but saved clears the announced status (no stale "Their version is loaded" next to an error)', async () => {
  const t = await editor('o', { saves: [conflict(), conflict({ version: 9 })] }); await t.el.type('body', 'Mine');
  await t.el.tap('save'); await t.el.tap('theirs');
  assert.match(t.el.html, /role="status" aria-live="polite">Their version is loaded</);
  await t.el.type('body', 'Mine again'); await t.el.tap('save');
  assert.match(t.el.err(), /changed while you were editing/);
  assert.match(t.el.html, /role="status" aria-live="polite"><\/div>/);
});

test('TE conflict: a template removed meanwhile cannot be saved over', async () => {
  const t = await editor('o', { saves: [conflict({ archived: true })] }); await t.el.type('body', 'Mine');
  await t.el.tap('save');
  assert.match(t.el.err(), /was removed while you were editing/); assert.equal(t.el.tags('mine').length, 0); assert.equal(t.el.off('save'), true); assert.equal(t.el.area(), 'Mine');
});

// ------------------------------------------------------------------------------------------------ leaving
test('TE cancel: unchanged closes at once; changed asks, keeps on "Keep editing", drops on "Discard"', async () => {
  const a = await editor('o'); const n = a.lists().length;
  await a.el.tap('cancel'); assert.ok(!a.el.html.includes('<textarea')); assert.equal(a.lists().length, n);
  const b = await editor('o'); await b.el.type('body', 'Changed');
  await b.el.tap('cancel');
  assert.equal(b.el.err(), 'Discard what you typed?'); assert.equal(b.el.area(), 'Changed');
  await b.el.tap('keep'); assert.equal(b.el.err(), null); assert.equal(b.el.area(), 'Changed');
  await b.el.tap('cancel'); await b.el.tap('discard');
  assert.ok(!b.el.html.includes('<textarea')); assert.deepEqual(b.navs, []); assert.equal(b.saved().length, 0);
});

test('TE editor: opens at the top with a button in focus; asking to discard after a failed save shows one error box', async () => {
  const tops = [];
  const t = await editor('o', { win: { scrollTo: (x, y) => tops.push([x, y]) }, saves: [{ data: { ok: false, outcome: 'denied' }, error: null }] });
  assert.deepEqual(tops, [[0, 0]]); assert.ok(t.el.focused.includes('[data-te-k="tab:airbnb"]')); assert.ok(!t.el.focused.includes('[data-te-k="title"]'), 'no keyboard on opening');
  await t.el.type('body', 'Changed'); await t.el.tap('save'); await t.el.tap('cancel');
  assert.equal((t.el.html.match(/class="errbox"/g) || []).length, 1); assert.equal(t.el.err(), 'Discard what you typed?');
});

test('TE editor: a box being redrawn away does not move the cursor of the other version', async () => {
  const t = await editor('o');
  await t.el.tap('tab', 'messenger');
  const gone = { value: 'Air text', selectionStart: 2, selectionEnd: 2, getAttribute: (k) => (k === 'data-te' ? 'body' : k === 'data-te-k' ? 'body:airbnb' : null) };
  await t.el.emit('focusout', gone); await t.el.emit('change', t.el.field('insert', 'first_name'));
  assert.equal(t.el.querySelector('[data-te="body"]').value, 'Short text\n\nBye{first_name}');
});

test('TE leaving: canLeave holds a changed editor, asks, and Discard goes where she was heading', async () => {
  const t = await editor('o');
  assert.equal(t.M.canLeave('#home'), true);
  await t.el.type('title', 'Renamed');
  assert.equal(t.M.canLeave('#calendar'), false);
  assert.equal(t.el.err(), 'Discard what you typed?'); assert.equal(t.el.name(), 'Renamed'); assert.deepEqual(t.navs, []);
  await t.el.tap('discard'); assert.deepEqual(t.navs, ['#calendar']); assert.equal(t.M.canLeave('#calendar'), true);
});

test('TE shell: route() asks the mounted module before it changes the screen, and puts the address back when it says no', () => {
  const app = read('app.js');
  assert.ok(app.indexOf('if (!H_mayLeave(h)) return;') > app.indexOf('function route()'));
  const src = app.slice(app.indexOf('function H_mayLeave'), app.indexOf('function route()'));
  const run = (mounted, sub, hash, answer) => {
    const asked = [], put = [];
    const ctx = { H_mod: { mounted, sub }, H_MODULES: { templates: { global: 'T_Templates' } }, window: { T_Templates: { canLeave: (h) => { asked.push(h); return answer; } } }, history: { replaceState: (a, b, u) => put.push(u) } };
    return [vm.runInNewContext(src + '\nH_mayLeave(' + JSON.stringify(hash) + ')', ctx), asked, put];
  };
  assert.deepEqual(plain(run('templates', '', 'home', false)), [false, ['#home'], ['#templates']]);
  assert.deepEqual(plain(run('templates', 'from-inbox/abc', 'templates', false)), [false, ['#templates'], ['#templates/from-inbox/abc']]);
  assert.deepEqual(plain(run('templates', '', 'templates', false)), [true, [], []]);
  assert.deepEqual(plain(run('templates', '', 'home', true)), [true, ['#home'], []]);
  assert.deepEqual(plain(run('', '', 'home', false)), [true, [], []]);
});

// ------------------------------------------------------------------------------------------------ demo
test('TE demo: one row has outage boxes and line breaks; editing works and saving writes nothing', async () => {
  const t = await open({ demo: true });
  await t.el.tap('toggle', 'd5');
  assert.deepEqual([...t.el.html.matchAll(/data-te="fill" data-n="(\w+)"/g)].map((m) => m[1]), ['first_name', 'outage_date', 'outage_times']);
  assert.match(t.el.html, /data-te-r="prev">Hi <span class="CI_hole">\[Guest name\]<\/span>! 🌿\n\nA short/);
  await t.el.tap('edit', 'd5'); await t.el.type('body', 'Demo edit'); await t.el.tap('save');
  assert.match(t.el.html, />Demo: nothing was saved</); assert.deepEqual(t.calls, []);
});

test('TE unmount drops the typed details and every listener', async () => {
  const t = await open(); await t.el.tap('toggle', 'p'); await t.el.fill('first_name', 'Demo');
  t.M.unmount(); assert.equal(t.M._state(), null); assert.deepEqual(Object.values(t.el.l).flat(), []);
});

test('TE fill: details typed for one guest are gone once the row is closed', async () => {
  const t = await open(); await t.el.tap('toggle', 'p'); await t.el.fill('first_name', 'Demo');
  await t.el.tap('toggle', 'p'); await t.el.tap('toggle', 'p');
  assert.doesNotMatch(t.el.html, /Demo/); assert.match(t.el.html, /\[Guest name\]/);
});

test('TE edit: a template removed by someone else says so and reloads the list', async () => {
  const less = (rows) => rows.filter((r) => r.id !== 'o');
  const t = await open({ list: (platform, n) => (n > 1 ? { data: less(platform === 'airbnb' ? AIR : MSG), error: null } : null) });
  await t.el.tap('toggle', 'o'); await t.el.tap('edit', 'o');
  assert.match(t.el.html, /That template was removed\./); assert.equal(t.el.tags('toggle', 'o').length, 0); assert.ok(!t.el.html.includes('<textarea'));
});

// ---- 3.4.73 real details: Wi-Fi and phone fill, House details, Check before you send, the PIN box and the deposit gate -------------------------------
const FOUR = () => Promise.resolve({ data: [{ key: 'wifi_ssid', value: 'Synthetic Net' }, { key: 'wifi_password', value: 'synthetic-pass' }, { key: 'onground_name', value: 'Syn Partner' }, { key: 'onground_phone', value: '0900 000 0000' }], error: null });
const WIFI = [R('w', 'Wifi', 'Net {wifi_name} pass {wifi_password} call {onground_contact}', false)];
const PIN = [R('k', 'Door', 'Hi {first_name}, PIN {door_pin}', false)];
const GUID = '0f0f0f0f-1111-4222-8333-444444444444';
const live = (act, id) => { const b = { getAttribute: (k) => ({ 'data-ta': act, 'data-id': id })[k] || null }; b.closest = () => b; return b; };
const folioCalls = (t) => t.calls.filter((c) => c[0] === 'staff_booking_folio_v1');

test('TE details: Wi-Fi name, Wi-Fi password and the phone fill from app_settings with no box, and the password goes nowhere', async () => {
  const t = await open({ air: WIFI, settings: FOUR }); await t.el.tap('toggle', 'w');
  assert.ok(!t.el.html.includes('data-te="fill"'));
  assert.match(t.el.html, /All 3 details filled · 0 left · \d+ of [\d,]+/); assert.equal(t.el.off('copy', 'w'), false);
  assert.match(t.el.html, /class="TE_f">Synthetic Net<\/span>/); assert.match(t.el.html, /class="TE_f">0900 000 0000<\/span>/);
  await t.el.tap('copy', 'w'); assert.deepEqual(t.copied, ['Net Synthetic Net pass synthetic-pass call 0900 000 0000']);
  assert.ok(!JSON.stringify(t.calls.filter((c) => c[0] !== 'from')).includes('synthetic-pass'), 'the password is not sent anywhere');
});
test('TE details: the Wi-Fi password is dots in the preview until Show; Copy still copies it; closing the row hides it again', async () => {
  const t = await open({ air: WIFI, settings: FOUR }); await t.el.tap('toggle', 'w');
  assert.ok(!t.el.html.includes('synthetic-pass'), 'masked on open'); assert.match(t.el.html, /class="TE_f">••••••••<\/span>/);
  assert.match(t.el.html, /data-ta="pwshow"[^>]*aria-pressed="false"[^>]*>.*Show Wi-Fi password/);
  await t.el.tap('copy', 'w'); assert.deepEqual(t.copied, ['Net Synthetic Net pass synthetic-pass call 0900 000 0000']);
  await t.el.tap('pwshow'); assert.match(t.el.html, /class="TE_f">synthetic-pass<\/span>/); assert.match(t.el.html, /aria-pressed="true"[^>]*>.*Hide Wi-Fi password/);
  await t.el.tap('pwshow'); assert.ok(!t.el.html.includes('synthetic-pass'));
  await t.el.tap('pwshow'); await t.el.tap('toggle', 'w'); await t.el.tap('toggle', 'w'); assert.ok(!t.el.html.includes('synthetic-pass'), 'reopening masks again');
});
test('TE details: a typed Wi-Fi password is masked and the Show button follows typing; leaving for House details hides it again', async () => {
  const NONE = () => Promise.resolve({ data: [{ key: 'wifi_ssid', value: 'Synthetic Net' }, { key: 'onground_phone', value: '0900 000 0000' }], error: null });
  const t = await open({ air: WIFI, settings: NONE }); await t.el.tap('toggle', 'w');
  assert.match(t.el.html, /data-te-r="pwrow" hidden/);
  const prev = () => t.el.querySelector('[data-te-r="prev"]').innerHTML, row = () => t.el.querySelector('[data-te-r="pwrow"]');
  await t.el.fill('wifi_password', 'typed-secret'); assert.ok(!prev().includes('typed-secret'), 'masked while typed'); assert.match(prev(), /class="TE_t">••••••••/);
  assert.match(row().innerHTML, /Show Wi-Fi password/); assert.equal(row().hidden, false);
  await t.el.fill('wifi_password', ''); assert.equal(row().innerHTML, ''); assert.equal(row().hidden, true);
  await t.el.fill('wifi_password', 'typed-secret'); await t.el.emit('click', live('pwshow')); assert.match(t.el.html, /class="TE_t">typed-secret/);
  await t.el.tap('view', 'house'); await t.el.tap('view', 'messages'); assert.ok(!t.el.html.includes('typed-secret<'), 'masked again after leaving'); assert.match(t.el.html, /Show Wi-Fi password/);
});
test('TE details: no Show button when the template has no Wi-Fi password', async () => {
  const t = await open({ air: PIN, settings: FOUR }); await t.el.tap('toggle', 'k'); assert.ok(!t.el.html.includes('data-ta="pwshow"'));
});
test('TE details: the on-ground contact is the phone only, never the name', async () => {
  const t = await open({ air: [R('c', 'C', 'Call {onground_contact}', false)], settings: () => Promise.resolve({ data: [{ key: 'onground_name', value: 'Syn Partner' }], error: null }) });
  await t.el.tap('toggle', 'c'); assert.match(t.el.html, /data-n="onground_contact"/); assert.ok(!t.el.html.includes('Syn Partner'));
});
test('TE details: typed values are blue (TE_t), app values green (TE_f), a missing one is a hole; the count line follows typing', async () => {
  const air = [R('m', 'Mix', 'Hi {first_name}, net {wifi_name}, PIN {door_pin}', false)];
  const t = await open({ air, settings: FOUR }); await t.el.tap('toggle', 'm');
  assert.match(t.el.html, /class="TE_f">Synthetic Net<\/span>/); assert.match(t.el.html, /CI_hole/);
  assert.match(t.el.html, /1 of 3 details filled · 2 left/);
  await t.el.fill('first_name', 'Ken'); await t.el.fill('door_pin', '4321');
  const prev = t.el.querySelector('[data-te-r="prev"]').innerHTML;
  assert.match(prev, /<span class="TE_t">Ken<\/span>/); assert.match(prev, /<span class="TE_t">4321<\/span>/); assert.match(prev, /<span class="TE_f">Synthetic Net<\/span>/);
  const c = t.el.querySelector('[data-te-r="ncount"]'); assert.match(c.textContent, /^All 3 details filled · 0 left · /); assert.match(c.attrs.class, /X_ok/);
});
test('TE details: the PIN is a typed box labelled Smart lock PIN; with the booking unknown the neutral line shows and Copy is not blocked', async () => {
  const t = await open({ air: PIN, settings: FOUR }); await t.el.tap('toggle', 'k');
  assert.match(t.el.html, /Smart lock PIN/); assert.match(t.el.html, /data-te="fill" data-n="door_pin"/); assert.match(t.el.html, /Check the deposit before sending the PIN/);
  await t.el.fill('first_name', 'Ken'); await t.el.fill('door_pin', '4321'); await t.el.emit('click', live('copy', 'k')); assert.deepEqual(t.copied, ['Hi Ken, PIN 4321']);
});
test('TE details: D-430 the PIN copy is off while the deposit is not received, on when it is, and the deposit is read once', async () => {
  for (const [dep, off, line] of [[{ required: 800, held: 0, ok: false }, true, /Deposit not received yet\. PIN copy is off until it is\./], [{ required: 800, held: 800, ok: true }, false, /Deposit received\. PIN can be sent\./]]) {
    const t = await open({ air: PIN, settings: FOUR, ctx: { booking_id: GUID }, rpc: { staff_booking_folio_v1: () => ({ data: { ok: true, kind: 'direct', deposit: dep }, error: null }) } });
    await t.el.tap('toggle', 'k'); await settle();
    assert.deepEqual(folioCalls(t).map((c) => c[1]), [{ p_property_id: 'prop-1', p_booking_id: GUID, p_uid: null }]);
    await t.el.fill('first_name', 'Ken'); await t.el.fill('door_pin', '4321');
    assert.match(t.el.html, line);
    await t.el.emit('click', live('copy', 'k')); assert.deepEqual(t.copied, off ? [] : ['Hi Ken, PIN 4321']);
    assert.equal(folioCalls(t).length, 1);
  }
});
test('TE details: a failed or denied deposit read is the neutral line, never a green one; a direct uid is accepted', async () => {
  for (const r of [{ data: null, error: { message: 'x' } }, { data: { ok: false, outcome: 'denied' }, error: null }]) {
    const t = await open({ air: PIN, settings: FOUR, ctx: { stay: 'direct:' + GUID }, rpc: { staff_booking_folio_v1: () => r } }); await t.el.tap('toggle', 'k'); await settle();
    assert.deepEqual(folioCalls(t)[0][1], { p_property_id: 'prop-1', p_booking_id: null, p_uid: 'direct:' + GUID });
    assert.match(t.el.html, /Check the deposit before sending the PIN/); assert.ok(!/Deposit received/.test(t.el.html));
  }
});
test('TE details: F1 an Airbnb stay shows no deposit line at all and does not block the PIN copy; unknown keeps the copy line', async () => {
  const t = await open({ air: PIN, settings: FOUR, ctx: { booking_id: GUID }, rpc: { staff_booking_folio_v1: () => ({ data: { ok: true, kind: 'airbnb', deposit: null }, error: null }) } });
  await t.el.tap('toggle', 'k'); await settle();
  assert.ok(!/TE_dep/.test(t.el.html)); assert.ok(!/[Dd]eposit/.test(t.el.html.replace(/Check before you send/g, '')));
  await t.el.fill('first_name', 'Ken'); await t.el.fill('door_pin', '4321'); await t.el.emit('click', live('copy', 'k')); assert.deepEqual(t.copied, ['Hi Ken, PIN 4321']);
  const u = await open({ air: PIN, settings: FOUR }); await u.el.tap('toggle', 'k'); assert.match(u.el.html, /Check the deposit before sending the PIN/);
});
test('TE details: a template without a PIN never reads the deposit; a role without the folio never does either', async () => {
  const a = await open({ air: WIFI, settings: FOUR, ctx: { booking_id: GUID } }); await a.el.tap('toggle', 'w');
  const b = await open({ air: PIN, settings: FOUR, role: 'cleaner', ctx: { booking_id: GUID } }); await b.el.tap('toggle', 'k');
  for (const t of [a, b]) assert.equal(folioCalls(t).length, 0);
});
test('TE house: the segment shows for owner and admin only; the cards show the saved values; the password is hidden until Show', async () => {
  const c = await open({ air: WIFI, settings: FOUR, role: 'cleaner' }); assert.ok(!c.el.html.includes('House details')); assert.ok(!c.el.html.includes('data-ta="view"'));
  for (const role of ['owner', 'admin']) assert.match((await open({ air: WIFI, settings: FOUR, role })).el.html, /House details/);
  const t = await open({ air: WIFI, settings: FOUR }); await t.el.tap('view', 'house');
  assert.match(t.el.html, /value="Synthetic Net"/); assert.match(t.el.html, /type="password"/); assert.match(t.el.html, /Address and links/); assert.ok(!t.el.html.includes('data-ta="copy"'));
  await t.el.tap('hdshow'); assert.ok(!/type="password"/.test(t.el.html)); await t.el.tap('view', 'messages'); assert.match(t.el.html, /Wifi/);
});
test('TE house: Save and Undo stay off until something changes; Undo restores; Save sends only the changed value and shows the saved line', async () => {
  const t = await open({ air: WIFI, settings: FOUR, rpc: { set_house_details_v1: () => ({ data: { ok: true, outcome: 'saved', changed: ['wifi_ssid'] }, error: null }) } });
  await t.el.tap('view', 'house'); assert.equal(t.el.off('hdsave'), true); assert.equal(t.el.off('hdundo'), true);
  await t.el.type('hd', 'New Net', { n: 'wifi_ssid' });
  assert.equal(t.el.querySelector('[data-ta="hdsave"]').disabled, false); assert.equal(t.el.querySelector('[data-ta="hdundo"]').disabled, false);
  await t.el.emit('click', live('hdundo')); assert.match(t.el.html, /value="Synthetic Net"/); assert.equal(t.el.off('hdsave'), true);
  await t.el.type('hd', 'New Net', { n: 'wifi_ssid' }); await t.el.emit('click', live('hdsave'));
  assert.deepEqual(t.calls.filter((c) => c[0] === 'set_house_details_v1').map((c) => c[1]), [{ p_property_id: 'prop-1', p_wifi_name: 'New Net', p_wifi_password: null, p_onground_name: null, p_onground_phone: null }]);
  assert.match(t.el.html, /Saved\. Every message now fills these\./); assert.equal(t.el.off('hdsave'), true);
  await t.el.tap('view', 'messages'); await t.el.tap('toggle', 'w'); assert.match(t.el.html, /class="TE_f">New Net<\/span>/, 'the next message fills with the new name at once');
});
test('TE house: a bad phone, a blank change, denied and an unclear answer each say so and keep what was typed', async () => {
  const t = await open({ air: WIFI, settings: FOUR, rpc: { set_house_details_v1: () => ({ data: { ok: false, outcome: 'denied' }, error: null }) } });
  await t.el.tap('view', 'house');
  await t.el.type('hd', 'call me', { n: 'onground_phone' }); assert.equal(t.el.querySelector('[data-ta="hdsave"]').disabled, true); assert.match(t.el.querySelector('[data-te-r="hdwhy"]').textContent, /mobile number/);
  await t.el.type('hd', '0922 222 2222', { n: 'onground_phone' }); await t.el.emit('click', live('hdsave'));
  assert.match(t.el.html, /cannot change house details/); assert.match(t.el.html, /value="0922 222 2222"/);
  const u = await open({ air: WIFI, settings: FOUR, rpc: { set_house_details_v1: () => ({ data: null, error: { message: 'net' } }) } });
  await u.el.tap('view', 'house'); await u.el.type('hd', 'New Net', { n: 'wifi_ssid' }); await u.el.emit('click', live('hdsave'));
  assert.match(u.el.html, /No clear answer, so this may not be saved/); assert.match(u.el.html, /value="New Net"/);
  const v = await open({ air: WIFI, settings: FOUR }); await v.el.tap('view', 'house'); await v.el.type('hd', '   ', { n: 'wifi_ssid' });
  assert.equal(v.el.querySelector('[data-ta="hdsave"]').disabled, true); assert.match(v.el.querySelector('[data-te-r="hdwhy"]').textContent, /Add the wi-fi name, or press Undo/);
});
test('TE house: F7 a Wi-Fi password under 8 characters keeps Save off with a plain message; 8 is accepted', async () => {
  const t = await open({ air: WIFI, settings: FOUR }); await t.el.tap('view', 'house');
  await t.el.type('hd', 'short12', { n: 'wifi_password' });
  assert.equal(t.el.querySelector('[data-ta="hdsave"]').disabled, true); assert.match(t.el.querySelector('[data-te-r="hdwhy"]').textContent, /Wi-Fi password needs at least 8 characters/);
  await t.el.type('hd', 'eight888', { n: 'wifi_password' }); assert.equal(t.el.querySelector('[data-ta="hdsave"]').disabled, false);
});
test('TE house: the demo saves nothing and says so; no values reach browser storage', async () => {
  const t = await open({ demo: true, air: WIFI }); await t.el.tap('view', 'house');
  await t.el.type('hd', 'Demo 2', { n: 'wifi_ssid' }); await t.el.emit('click', live('hdsave'));
  assert.match(t.el.html, /Demo: nothing was saved/); assert.equal(t.calls.filter((c) => c[0] === 'set_house_details_v1').length, 0);
  assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(read('reply/T_templates.js')));
});
// ---- 3.11.35 (owner 31 Dec: "approve"): the letter signature box ------------------------------------------------------------------------------------
const FIVE = () => FOUR().then((r) => ({ data: r.data.concat([{ key: 'letter_signature', value: 'Syn Host' }]), error: null }));
const OK = () => ({ data: { ok: true, outcome: 'saved' }, error: null });
const sent = (t, n) => t.calls.filter((c) => c[0] === n).map((c) => c[1]);
test('TE sign: the box shows the saved name and saves alone through its own call', async () => {
  const t = await open({ air: WIFI, settings: FIVE, rpc: { set_letter_signature_v1: OK } }); await t.el.tap('view', 'house');
  assert.match(t.el.html, /Letter signature/); assert.match(t.el.html, /value="Syn Host"/); assert.equal(t.el.off('hdsave'), true);
  await t.el.type('hd', ' New Host ', { n: 'letter_signature' }); await t.el.emit('click', live('hdsave'));
  assert.deepEqual(sent(t, 'set_letter_signature_v1'), [{ p_property_id: 'prop-1', p_name: 'New Host' }]); assert.equal(sent(t, 'set_house_details_v1').length, 0);
  assert.match(t.el.html, /The guest guide now signs with this name/); assert.equal(t.el.off('hdsave'), true);
});
test('TE sign: with another change both calls go out; without a signature change its call never does', async () => {
  const t = await open({ air: WIFI, settings: FIVE, rpc: { set_house_details_v1: OK, set_letter_signature_v1: OK } }); await t.el.tap('view', 'house');
  await t.el.type('hd', 'New Net', { n: 'wifi_ssid' }); await t.el.type('hd', 'New Host', { n: 'letter_signature' }); await t.el.emit('click', live('hdsave'));
  assert.equal(sent(t, 'set_house_details_v1').length, 1); assert.equal(sent(t, 'set_letter_signature_v1').length, 1); assert.match(t.el.html, /Every message now fills these/);
  const u = await open({ air: WIFI, settings: FIVE, rpc: { set_house_details_v1: OK } }); await u.el.tap('view', 'house');
  await u.el.type('hd', 'New Net', { n: 'wifi_ssid' }); await u.el.emit('click', live('hdsave')); assert.equal(sent(u, 'set_letter_signature_v1').length, 0);
});
test('TE sign: the signature is refused after the rest was saved: it says so, keeps the name typed, and a retry sends only the signature', async () => {
  const t = await open({ air: WIFI, settings: FIVE, rpc: { set_house_details_v1: OK, set_letter_signature_v1: () => ({ data: null, error: { message: 'net' } }) } }); await t.el.tap('view', 'house');
  await t.el.type('hd', 'New Net', { n: 'wifi_ssid' }); await t.el.type('hd', 'New Host', { n: 'letter_signature' }); await t.el.emit('click', live('hdsave'));
  assert.match(t.el.html, /are saved, but not the letter signature/); assert.match(t.el.html, /value="New Host"/); assert.equal(t.el.off('hdsave'), false);
  await t.el.emit('click', live('hdsave')); assert.equal(sent(t, 'set_house_details_v1').length, 1); assert.equal(sent(t, 'set_letter_signature_v1').length, 2);
});
test('TE sign: a blank or 41 letter name keeps Save off; a name is text, never HTML; a cleaner has no box', async () => {
  const t = await open({ air: WIFI, settings: FIVE }); await t.el.tap('view', 'house');
  await t.el.type('hd', '  ', { n: 'letter_signature' }); assert.equal(t.el.querySelector('[data-ta="hdsave"]').disabled, true); assert.match(t.el.querySelector('[data-te-r="hdwhy"]').textContent, /Add the name on the letter/);
  await t.el.type('hd', 'x'.repeat(41), { n: 'letter_signature' }); assert.equal(t.el.querySelector('[data-ta="hdsave"]').disabled, true);
  const h = await open({ air: WIFI, settings: () => Promise.resolve({ data: [{ key: 'letter_signature', value: '<b>x</b>' }], error: null }) }); await h.el.tap('view', 'house'); assert.ok(!h.el.html.includes('<b>x</b>'));
  const c = await open({ air: WIFI, settings: FIVE, role: 'cleaner' }); assert.ok(!c.el.html.includes('Letter signature'));
});
