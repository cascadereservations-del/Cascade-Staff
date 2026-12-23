// L3 (Cassy inbox, Staff 3.4.66): Honey's inbox (inbox/X_limited.js) and Templates (reply/T_templates.js).
// Run: node --test tests/L3_limited.test.mjs. Frozen clock; the fake client asserts exact function names and body keys (live path, not demo). Guest names and texts are made up.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle, mkClient, httpErr, plain } from './X_harness.mjs';

const NOW = Date.parse('2026-11-30T04:00:00Z'); // 12:00 pm in Manila
const iso = (agoMin) => new Date(NOW - agoMin * 60000).toISOString();
const day = (off) => new Date(NOW + 8 * 3600000 + off * 86400000).toISOString().slice(0, 10);

const MODS = [];
after(() => { for (const m of MODS) { try { m.unmount(); } catch (e) { /* already down */ } } }); // stop the 60 s poll timers so the run ends
function loadMod(file, global, extra) {
  const sandbox = Object.assign({ window: {}, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent }, extra || {});
  vm.runInNewContext(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'), sandbox, { filename: file });
  const M = sandbox.window[global]; MODS.push(M);
  M._setClock(() => NOW);
  return { M, win: sandbox.window };
}
class Root {
  constructor() { this.html = ''; this.l = {}; this.writes = 0; }
  set innerHTML(v) { this.html = String(v); this.writes++; }
  get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); }
  removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector() { return null; }
  tag(attr, val, extra) { // the first drawn element carrying data-<attr>="<val>" (and the extra text)
    const re = new RegExp('<(?:button|a|input)[^>]*data-' + attr + '="' + val + '"[^>]*>', 'g');
    return (this.html.match(re) || []).find((t) => !extra || t.includes(extra)) || null;
  }
  async tap(attr, val, extra) {
    const tag = this.tag(attr, val, extra); if (!tag) throw new Error('no ' + attr + '=' + val + ' drawn');
    if (/ disabled/.test(tag)) return false;
    const at = (k) => { const m = new RegExp(' ' + k + '="([^"]*)"').exec(tag); return m ? m[1].replace(/&amp;/g, '&') : null; };
    const t = { getAttribute: at, closest: () => t }; await this.emit('click', { target: t, preventDefault() {} }); return true;
  }
  async tick(id, checked) { const t = { checked, getAttribute: (k) => (k === 'data-lc' ? id : null) }; await this.emit('change', { target: t }); }
  async emit(type, ev) { for (const f of this.l[type] || []) await f(ev); await settle(); }
}
const mountOpts = (client, o = {}) => Object.assign({ client, demo: false, role: 'cleaner', sub: '', navigate: () => {}, propertyId: 'p1' }, o);
const row = (o) => Object.assign({ thread_key: 'a:k', channel: 'airbnb', first_name: 'Ken', stay: 'arriving', checkin_date: day(3), checkout_date: day(6), need: 'reply', reason: 'question', last_at: iso(100), turns: [] }, o);
const T = (id, from, text, ago) => ({ id, from, text, at: iso(ago) });

const KEN = row({ thread_key: 'a:ken', turns: [T('k1', 'guest', "Hi! We'll arrive around 3pm.", 200), T('k2', 'guest', 'Is there parking for 2 cars?', 100)] });
const LIZA = row({ thread_key: 'm:liza', channel: 'messenger', first_name: 'Liza', stay: 'staying', checkin_date: day(-1), checkout_date: day(3), need: 'ack', reason: 'thanks', last_at: iso(20), turns: [T('l1', 'host', 'Safe travels, Liza.', 120), T('l2', 'guest', 'Thank you! We made it', 20)] });
const ANA = row({ thread_key: 'g:ana', channel: 'guide', first_name: 'Ana', checkin_date: day(9), checkout_date: day(12), need: 'none', reason: 'host_last', last_at: iso(5000), turns: [T('a1', 'guest', 'What time is check-in?', 5100), T('a2', 'host', 'Check-in begins at 2:00 pm.', 5000)] });
const REX = row({ thread_key: 'a:rex', first_name: 'Rex', stay: 'left', checkin_date: day(-6), checkout_date: day(-2), need: 'ack', reason: 'thanks', last_at: iso(3000), turns: [T('x1', 'guest', 'Thank you po, safe na kami nakauwi', 3000)] });
const JOY = row({ thread_key: 'm:joy', channel: 'messenger', first_name: 'Joy', stay: 'left', checkin_date: day(-9), checkout_date: day(-5), need: 'none', reason: 'host_last', last_at: iso(9000), turns: [T('j1', 'guest', 'Thanks!', 9100), T('j2', 'host', 'Safe travels po.', 9000)] });
const SIXTH = row({ thread_key: 'm:sixth', channel: 'messenger', first_name: 'Zed', stay: 'left', checkin_date: day(-12), checkout_date: day(-8), need: 'reply', last_at: iso(12000), turns: [T('z1', 'guest', 'Hello', 12000)] });
const FIVE = [LIZA, KEN, ANA, REX, JOY];
const DRAFT = { ok: true, thread_key: 'a:ken', need: 'reply', reason: 'question', already_answered: false, answers: ['k2'], guest_name: 'Ken', platform: 'airbnb', guest_text: 'x', header: '', replies: [],
  options: [{ label: 'Warm', text: 'Hi Ken. Yes, there is free parking for two cars.' }, { label: 'Short', text: 'Yes, Ken: two cars fit.' }] };

async function open(rows, o = {}) {
  const { M, win } = loadMod('inbox/X_limited.js', 'X_Limited');
  const copied = []; M._setCopy((t) => { copied.push(t); });
  const client = mkClient({ fn: Object.assign({ 'staff-inbox-recent': () => ({ data: { ok: true, rows }, error: null }), 'guest-reply-draft': () => ({ data: DRAFT, error: null }) }, o.fn || {}), rpc: o.rpc });
  const navs = [], el = new Root();
  await M.mount(el, mountOpts(client, { navigate: (h) => navs.push(h) })); await settle();
  return { M, win, el, client, copied, navs };
}
const callsOf = (c, kind, name) => c.calls.filter((x) => x[0] === kind && x[1] === name);

test('L3 list: calls staff-inbox-recent with an empty body and groups rows by guest', async () => {
  const kenMsg = row({ thread_key: 'm:ken', channel: 'messenger', turns: [T('km', 'host', 'See you soon', 50)], need: 'none', reason: 'host_last', last_at: iso(50) });
  const { el, client } = await open([LIZA, KEN, kenMsg, ANA, REX, JOY]);
  assert.deepEqual(callsOf(client, 'fn', 'staff-inbox-recent')[0].slice(1, 3), ['staff-inbox-recent', {}]);
  assert.equal((el.html.match(/data-la="open"/g) || []).length, 5, 'Ken has two threads and one row');
  assert.match(el.html, /Ken · arrives (Thu|Fri|Sat|Sun|Mon|Tue|Wed)/);
  assert.match(el.html, /Liza · staying/);
  assert.match(el.html, new RegExp('Ana · arrives ' + (day(9).slice(8).replace(/^0/, '')) + ' Dec'));
  assert.match(el.html, /Rex · left \d+ Nov/);
});
test('L3 list: at most 5 guests are drawn, with the limit line', async () => {
  const { el, M } = await open([LIZA, KEN, ANA, REX, JOY, SIXTH]);
  assert.equal((el.html.match(/data-la="open"/g) || []).length, 5);
  assert.ok(!el.html.includes('Zed'), 'the sixth guest is never drawn');
  assert.match(el.html, /Your 5 most recent guests\. Older chats are hidden\./);
  assert.equal(M.lib.groupGuests([LIZA, KEN, ANA, REX, JOY, SIXTH], NOW).length, 5);
});
test('L3 list: Airbnb rows say "Guest wrote" and never a reply state; others follow need', async () => {
  const { el } = await open(FIVE);
  const li = (name) => el.html.split('<li>').find((s) => s.includes(name));
  const ken = li('Ken'), rex = li('Rex'), liza = li('Liza'), joy = li('Joy'), ana = li('Ana');
  for (const a of [ken, rex]) { assert.match(a, /Guest wrote/); assert.match(a, />Airbnb</); assert.ok(!/Needs reply|Has your reply|Guest has your reply|Thanks only/.test(a), 'no reply state on Airbnb'); }
  assert.match(liza, /Thanks only/); assert.match(liza, />Messenger</);
  assert.ok(!/X_chip[^>]*>(Needs reply|Thanks only|Guest wrote|Urgent)/.test(joy) && /Reply: Safe travels po\./.test(joy), 'host-last: no state chip, preview starts with Reply:');
  assert.match(ana, />Guide</); assert.match(ana, /Reply: Check-in begins/);
});
test('L3 list: a reply-needing Messenger row says "Needs reply"; urgent is distinct', async () => {
  const m = row({ thread_key: 'm:q', channel: 'messenger', first_name: 'Quin', stay: 'staying', turns: [T('q1', 'guest', 'Hot water?', 30)] });
  const u = row({ thread_key: 'm:u', channel: 'messenger', first_name: 'Una', stay: 'staying', need: 'urgent', reason: 'risk', turns: [T('u1', 'guest', 'No water', 10)] });
  const { el } = await open([m, u]);
  assert.match(el.html, /Needs reply/); assert.match(el.html, /X_needs">Needs you</); assert.doesNotMatch(el.html, />Urgent</, '3.4.71: the Needs you pill replaces the Urgent chip');
});
test('L3 thread: Airbnb shows guest messages only, the note once, Cassy draft and Templates, and no send', async () => {
  const { el, client } = await open(FIVE);
  const navs = []; await el.tap('la', 'open', 'data-k="a:ken"');
  assert.match(el.html, /Your replies are in the Airbnb app; only guest messages show here\./);
  assert.equal((el.html.match(/Your replies are in the Airbnb app/g) || []).length, 1);
  assert.ok(!/X_host/.test(el.html), 'no host bubble on Airbnb');
  assert.ok(el.tag('la', 'draft') && el.tag('la', 'tpl'), 'Cassy draft and Templates');
  assert.ok(!/Review and send|data-la="send"|Send<|Draft anyway/.test(el.html), 'Copy only: no send button');
  assert.match(el.html, /Copy the reply, then send it in the Airbnb app\./);
  assert.equal(callsOf(client, 'fn', 'host-reply').length, 0); void navs;
});
test('L3 draft: sends {thread_key} only, shows Answers + Change, Copy copies the chosen option and logs without any guest text', async () => {
  const { el, client, copied } = await open(FIVE);
  await el.tap('la', 'open', 'data-k="a:ken"'); await el.tap('la', 'draft');
  assert.deepEqual(callsOf(client, 'fn', 'guest-reply-draft')[0][2], { thread_key: 'a:ken' });
  assert.match(el.html, /Answers: “Is there parking for 2 cars\?” · <button[^>]*data-la="change">Change</);
  assert.match(el.html, /✓ Warm · will copy/);
  await el.tap('la', 'opt', 'data-i="1"'); assert.match(el.html, /✓ Short · will copy/);
  await el.tap('la', 'copy');
  assert.deepEqual(copied, ['Yes, Ken: two cars fit.']);
  assert.match(el.html, /Copied/);
  const log = callsOf(client, 'rpc', 'log_cassy_draft_v1'); assert.equal(log.length, 1);
  assert.deepEqual(Object.keys(log[0][2]).sort(), ['p_action', 'p_channel', 'p_edited', 'p_label', 'p_need', 'p_wait_seconds']);
  assert.equal(log[0][2].p_action, 'copied'); assert.equal(log[0][2].p_channel, 'airbnb'); assert.equal(log[0][2].p_label, 'Short'); assert.equal(log[0][2].p_need, 'reply'); assert.equal(log[0][2].p_wait_seconds, 6000);
  assert.ok(!JSON.stringify(log[0][2]).includes('parking') && !JSON.stringify(log[0][2]).includes('a:ken'), 'no text, no thread id');
  assert.match(el.html, /href="https:\/\/www\.airbnb\.com\/hosting\/inbox"/);
});
test('L3 draft: Change opens the pick list (last 4 guest messages, answered ones ticked) and Draft for N sends answer_ids', async () => {
  const { el, client } = await open(FIVE);
  await el.tap('la', 'open', 'data-k="a:ken"'); await el.tap('la', 'draft'); await el.tap('la', 'change');
  assert.match(el.html, /Answer which ones\?/);
  assert.match(el.html, /data-lc="k2" checked/); assert.ok(!/data-lc="k1" checked/.test(el.html));
  await el.tick('k1', true); assert.match(el.html, /Draft for 2/);
  await el.tick('k2', false); await el.tick('k1', false); assert.ok(/data-la="redraft" disabled/.test(el.html), 'nothing ticked: Draft is off');
  await el.tick('k1', true); await el.tap('la', 'redraft');
  const c = callsOf(client, 'fn', 'guest-reply-draft'); assert.deepEqual(c[1][2], { thread_key: 'a:ken', answer_ids: ['k1'] });
});
test('L3 thread: a thread with our reply says so and offers "Draft anyway" (answer_ids = the last guest message)', async () => {
  const { el, client } = await open(FIVE);
  await el.tap('la', 'open', 'data-k="g:ana"');
  assert.match(el.html, /Guest has your reply/); assert.ok(!el.tag('la', 'draft'), 'no plain draft button');
  await el.tap('la', 'anyway');
  assert.deepEqual(callsOf(client, 'fn', 'guest-reply-draft')[0][2], { thread_key: 'g:ana', answer_ids: ['a1'] });
  assert.ok(!/Open Airbnb|Open Messenger/.test(el.html), 'a guide chat has no outside app to open');
});
test('L3 thread: thanks only offers a closer to copy and makes no model call; the copy is logged as ack', async () => {
  const { el, client, copied } = await open(FIVE);
  await el.tap('la', 'open', 'data-k="m:liza"');
  assert.match(el.html, /Thanks only · suggested closer/); assert.match(el.html, /Welcome home, Liza\./);
  await el.tap('la', 'closer');
  assert.equal(callsOf(client, 'fn', 'guest-reply-draft').length, 0);
  assert.deepEqual(copied, ['Welcome home, Liza. We hope you have a restful stay, and we are here if you need anything.']);
  const log = callsOf(client, 'rpc', 'log_cassy_draft_v1')[0][2]; assert.equal(log.p_need, 'ack'); assert.equal(log.p_channel, 'messenger'); assert.equal(log.p_label, 'closer');
});
test('L3 draft: 403 thread_not_allowed is handled gently and the list is read again', async () => {
  const { el, client } = await open(FIVE, { fn: { 'guest-reply-draft': () => httpErr(403, 'thread_not_allowed') } });
  await el.tap('la', 'open', 'data-k="a:ken"'); await el.tap('la', 'draft');
  assert.match(el.html, /This chat is no longer in your 5 recent guests\. The list will refresh\./);
  assert.ok(!/thread_not_allowed|403/.test(el.html), 'no code on screen');
  assert.equal(callsOf(client, 'fn', 'staff-inbox-recent').length, 2, 'the list was read again');
});
test('L3 draft: a failed draft says so and offers Try again; a failed list says so', async () => {
  const a = await open(FIVE, { fn: { 'guest-reply-draft': () => httpErr(502, 'draft_failed') } });
  await a.el.tap('la', 'open', 'data-k="a:ken"'); await a.el.tap('la', 'draft');
  assert.match(a.el.html, /Cassy could not write a draft/); assert.ok(a.el.tag('la', 'retry'));
  const b = await open([], { fn: { 'staff-inbox-recent': () => httpErr(502, 'inbox_unavailable') } });
  assert.match(b.el.html, /The inbox could not load\. Try again\./); assert.ok(b.el.tag('la', 'reload'));
});
test('L3 safety: guest text is escaped, nothing is stored, and sign-out reset drops the kept list', async () => {
  const evil = row({ thread_key: 'm:e', channel: 'messenger', first_name: 'Eve', stay: 'staying', turns: [T('e1', 'guest', '<img src=x onerror=alert(1)>', 5)] });
  const { el, M, win } = await open([evil]);
  assert.ok(!el.html.includes('<img'), 'escaped'); assert.match(el.html, /&lt;img/);
  assert.ok(M._keep()); M.reset(); assert.equal(M._keep(), null); void win;
  const src = fs.readFileSync(new URL('../inbox/X_limited.js', import.meta.url), 'utf8');
  assert.ok(!/sessionStorage|indexedDB|host-reply|document\.cookie/.test(src), 'no other storage, no send path');
  assert.deepEqual([...new Set((src.match(/(?:getItem|setItem|removeItem)\([^,)]*/g) || []).map((x) => x.replace(/^\w+\(/, '')))], ['SEEN_KEY'], '3.4.71: the only stored thing is the seen-at map under one key');
});
test('L3 demo mode: synthetic rows, no network', async () => {
  const { M } = loadMod('inbox/X_limited.js', 'X_Limited'); const el = new Root();
  await M.mount(el, mountOpts(null, { demo: true })); await settle();
  assert.equal((el.html.match(/data-la="open"/g) || []).length, 5); assert.match(el.html, /Demo Two · arrives/);
});

// ---------------------------------------------------------------------------------------------- Templates
const TPL = [
  { id: 't1', title: '3.1 Door Code Message', body: 'Hi {first_name}! PIN: {door_pin}\nWi-Fi: {wifi_name} · {wifi_password}', airbnb_key: 'door_code', airbnb_schedule: 'Not scheduled', airbnb_checked_on: '2026-11-30' },
  { id: 't2', title: '2. Pre-Arrival Welcome', body: 'Hello {first_name}, ready after {checkin_time} {checkin_date}. Contact {onground_contact}', airbnb_key: 'pre', airbnb_schedule: 'Scheduled: 2 days before, 3:00 PM', airbnb_checked_on: '2026-11-28' },
  { id: 't3', title: '4. Thanks', body: 'Thank you, {first_name}.', airbnb_key: 'thanks', airbnb_schedule: '', airbnb_checked_on: null }];
async function openTpl(ctx, o = {}) {
  const { M, win } = loadMod('reply/T_templates.js', 'T_Templates');
  const copied = []; M._setCopy((t) => { copied.push(t); });
  if (ctx) win.T_TplCtx = ctx;
  const client = mkClient({ rpc: { list_reply_templates_v1: () => ({ data: o.rows || TPL, error: null }) } });
  const el = new Root(); await M.mount(el, mountOpts(client)); await settle();
  return { M, win, el, client, copied };
}
test('L3 templates: lists through list_reply_templates_v1 and shows the oldest dated read as "Matched Airbnb on"', async () => {
  const { el, client } = await openTpl(null);
  assert.deepEqual(callsOf(client, 'rpc', 'list_reply_templates_v1')[0][2], { p_property_id: 'p1', p_platform: 'airbnb' });
  assert.match(el.html, /Matched Airbnb on 28 Nov/); assert.ok(!/Unchanged since/.test(el.html));
  assert.match(el.html, /On Airbnb, send it by hand/); assert.match(el.html, /Airbnb sends it 2 days before, 3:00 PM/);
  assert.equal((el.html.match(/data-ta="copy"/g) || []).length, 0, 'Copy is inside the open row');
});
test('L3 templates: with no saved house details the PIN and Wi-Fi parts get boxes, Copy stays off, and the check line says so', async () => {
  const { el, copied } = await openTpl({ first_name: 'Ken', checkin_date: '2026-12-03', checkout_date: '2026-12-06', channel: 'airbnb', need: 'reply', last_at: iso(10) });
  await el.tap('ta', 'toggle', 'data-id="t1"');
  for (const n of ['door_pin', 'wifi_name', 'wifi_password']) assert.match(el.html, new RegExp('data-te="fill" data-n="' + n + '"'));
  assert.match(el.html, /Check before you send/); assert.match(el.html, /0 of 3 details filled|3 empty boxes/);
  assert.match(el.tag('ta', 'copy', 'data-id="t1"'), / disabled/);
  assert.equal(await el.tap('ta', 'copy', 'data-id="t1"'), false); assert.deepEqual(copied, []);
});
test('L3 templates: any other unfilled placeholder gets a box and keeps Copy off until it is filled', async () => {
  const { el, copied } = await openTpl({ first_name: 'Ken', checkin_date: '2026-12-03', checkout_date: '2026-12-06', channel: 'airbnb', need: 'reply', last_at: iso(10) });
  await el.tap('ta', 'toggle', 'data-id="t2"');
  assert.match(el.tag('ta', 'copy', 'data-id="t2"'), / disabled/, 'On-ground contact is not known: Copy is off');
  assert.match(el.html, /On-ground contact<input[^>]*data-n="onground_contact"/); assert.match(el.html, /Fill the empty box to copy\./);
  assert.equal(await el.tap('ta', 'copy', 'data-id="t2"'), false); assert.deepEqual(copied, []);
});
test('L3 templates: without a guest the name is a box; with one it is filled', async () => {
  const a = await openTpl(null); await a.el.tap('ta', 'toggle', 'data-id="t3"');
  assert.match(a.el.html, /Guest name<input[^>]*data-n="first_name"/); assert.match(a.el.tag('ta', 'copy', 'data-id="t3"'), / disabled/);
  const b = await openTpl({ first_name: 'Ken', checkin_date: '2026-12-03', channel: 'messenger', need: 'reply', last_at: iso(10) });
  await b.el.tap('ta', 'toggle', 'data-id="t3"'); assert.ok(!/data-te="fill"/.test(b.el.html));
  await b.el.tap('ta', 'copy', 'data-id="t3"'); assert.deepEqual(b.copied, ['Thank you, Ken.']);
  assert.deepEqual(callsOf(b.client, 'rpc', 'list_reply_templates_v1')[0][2], { p_property_id: 'p1', p_platform: 'messenger' });
});
test('L3 templates: a copy from a guest chat is logged with the key only; a copy with no chat logs nothing', async () => {
  const a = await openTpl({ first_name: 'Ken', channel: 'airbnb', need: 'reply', last_at: iso(10) });
  await a.el.tap('ta', 'toggle', 'data-id="t3"'); await a.el.tap('ta', 'copy', 'data-id="t3"');
  const log = callsOf(a.client, 'rpc', 'log_cassy_draft_v1'); assert.equal(log.length, 1);
  assert.deepEqual(plain(log[0][2]), { p_channel: 'airbnb', p_need: 'reply', p_label: 'thanks', p_action: 'copied', p_edited: false, p_wait_seconds: 600 });
  assert.ok(!JSON.stringify(log[0][2]).includes('Thank you'));
  const b = await openTpl(null, { rows: [{ id: 't9', title: 'Plain', body: 'No placeholders here.', airbnb_key: 'plain' }] });
  await b.el.tap('ta', 'toggle', 'data-id="t9"'); await b.el.tap('ta', 'copy', 'data-id="t9"'); assert.deepEqual(b.copied, ['No placeholders here.']); assert.equal(callsOf(b.client, 'rpc', 'log_cassy_draft_v1').length, 0);
});
test('L3 templates: the guest handed over by the Inbox is used once and then dropped', async () => {
  const a = await openTpl({ first_name: 'Ken', channel: 'airbnb' }); assert.equal(a.win.T_TplCtx, null);
});

// ---------------------------------------------------------------------------------------------- Shell wiring
test('L3 shell: Inbox is for the cleaner only, Templates for every role but laundry, and both are precached with matching versions', () => {
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8'), sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), lib = fs.readFileSync(new URL('../lib.js', import.meta.url), 'utf8');
  assert.match(app, /limited: \{ src: 'inbox\/X_limited\.js'[^}]*global: 'X_Limited'[^}]*roles: \['cleaner'\] \}/);
  assert.match(app, /templates: \{ src: 'reply\/T_templates\.js'[^}]*global: 'T_Templates'[^}]*roles: null(?:, deps: \[[^\]]*\])? \}/);
  for (const f of ['./inbox/X_limited.js', './inbox/X_limited.css', './reply/T_templates.js']) assert.ok(sw.includes("'" + f + "'"), f + ' is precached');
  assert.ok(/'limited'/.test(lib) && /'templates'/.test(lib), 'laundry is blocked from both');
  assert.equal(/version: '([\d.]+)'/.exec(app)[1], '3.11.0'); assert.match(sw, /CACHE_NAME = 'cs-shell-v146'/);
});

// ---------------------------------------------------------------------------------------------- fix round (audit of 1f12215)
const NED = row({ thread_key: 'a:ned', first_name: 'Ned', need: 'none', reason: 'host_last', turns: [T('n1', 'guest', 'Is the pool open?', 300)], last_at: iso(300) });
async function remount(client, sub, extra) { // the screen was open (so the list is in memory), the user left, and 90 s later opens a chat: the in-memory list is stale
  const { M, win } = loadMod('inbox/X_limited.js', 'X_Limited', extra);
  const first = new Root(); await M.mount(first, mountOpts(mkClient({ fn: { 'staff-inbox-recent': () => ({ data: { ok: true, rows: FIVE }, error: null }) } }))); await settle(); M.unmount();
  M._setClock(() => NOW + 90000);
  const el = new Root(); const p = M.mount(el, mountOpts(client, { sub })); await settle();
  return { M, win, el, p };
}
test('L3 remount: a chat opened while the list is still loading shows a skeleton, never "no longer in your 5 recent guests"', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const client = mkClient({ fn: { 'staff-inbox-recent': () => gate.then(() => ({ data: { ok: true, rows: FIVE }, error: null })) } });
  const { el, p } = await remount(client, 'a:ken');
  assert.ok(!/no longer in your 5 recent guests/.test(el.html), 'not the lost-chat note while loading');
  assert.match(el.html, /X_skel/); assert.equal(el.tag('la', 'open'), null);
  release(); await p; await settle();
  assert.match(el.html, /Ken/); assert.match(el.html, /data-ci-view="thread"/); assert.ok(!/no longer in your 5 recent guests/.test(el.html));
});
test('L3 remount: a failed list read on a deep link shows the error and Try again, not the lost-chat note; Try again reads again', async () => {
  let fail = true;
  const client = mkClient({ fn: { 'staff-inbox-recent': () => (fail ? httpErr(500) : { data: { ok: true, rows: FIVE }, error: null }) } });
  const { el } = await remount(client, 'a:ken');
  assert.ok(!/no longer in your 5 recent guests/.test(el.html));
  assert.match(el.html, /role="alert"/); assert.ok(el.tag('la', 'reload'), 'Try again is drawn');
  fail = false; await el.tap('la', 'reload'); await settle();
  assert.match(el.html, /data-ci-view="thread"/); assert.match(el.html, /Ken/);
});
test('L3 thread: an Airbnb chat the server calls "none" still offers "Cassy draft", never "Draft anyway"; other channels keep "Draft anyway"', async () => {
  const { el } = await open([NED, ANA, LIZA, KEN, REX]);
  await el.tap('la', 'open', 'data-k="a:ned"');
  assert.ok(el.tag('la', 'draft'), 'Cassy draft'); assert.equal(el.tag('la', 'anyway'), null); assert.ok(!/Draft anyway|Guest has your reply/.test(el.html));
  await el.tap('la', 'back'); await el.tap('la', 'open', 'data-k="g:ana"');
  assert.ok(el.tag('la', 'anyway') && !el.tag('la', 'draft'), 'a guide chat with our reply keeps Draft anyway');
});
test('L3 poll: the 60 s read does not redraw an open chat whose turns are unchanged, and does when a new message arrives', async () => {
  const ticks = []; let rows = FIVE;
  const { M } = loadMod('inbox/X_limited.js', 'X_Limited', { setInterval: (f) => { ticks.push(f); return ticks.length; } });
  const el = new Root(); const client = mkClient({ fn: { 'staff-inbox-recent': () => ({ data: { ok: true, rows }, error: null }) } });
  await M.mount(el, mountOpts(client)); await settle(); await el.tap('la', 'open', 'data-k="a:ken"');
  const w0 = el.writes; assert.equal(ticks.length, 1);
  await ticks[0](); await settle(); assert.equal(el.writes, w0, 'same turns: no redraw (focus stays)');
  assert.equal(callsOf(client, 'fn', 'staff-inbox-recent').length, 2, 'it did read again');
  rows = [Object.assign({}, KEN, { turns: KEN.turns.concat([T('k3', 'guest', 'We are two adults.', 1)]) }), LIZA, ANA, REX, JOY];
  await ticks[0](); await settle(); assert.ok(el.writes > w0); assert.match(el.html, /We are two adults\./);
});
test('L3 thread: Templates from a chat navigates with the chat key so Back can return to it', async () => {
  const { el, navs } = await open(FIVE);
  await el.tap('la', 'open', 'data-k="a:ken"'); await el.tap('la', 'tpl');
  assert.equal(navs[navs.length - 1], '#templates/from-limited/a%3Aken');
});
test('L3 templates: check-in and check-out times and the guide link come from the shell (houseTimes, CS.COMMON_LINKS), the literals are only a fallback', async () => {
  const rows = [{ id: 'h1', title: 'Times', body: '{first_name}: in {checkin_time}, out {checkout_time}. {guide_link} · {address}', airbnb_key: 'times', airbnb_schedule: '', airbnb_checked_on: null }];
  const run = async (win0, houseTimes) => {
    const { M, win } = loadMod('reply/T_templates.js', 'T_Templates'); Object.assign(win, win0);
    win.T_TplCtx = { first_name: 'Ken', channel: 'airbnb', need: 'reply', last_at: iso(10) };
    const copied = []; M._setCopy((t) => { copied.push(t); });
    const client = mkClient({ rpc: { list_reply_templates_v1: () => ({ data: rows, error: null }) } });
    const el = new Root(); await M.mount(el, mountOpts(client, houseTimes ? { houseTimes } : {})); await settle(); await el.tap('ta', 'toggle', 'data-id="h1"'); await el.tap('ta', 'copy', 'data-id="h1"'); return copied[0];
  };
  const fed = await run({ CS: { COMMON_LINKS: [{ id: 'guide', url: 'https://example.test/guide' }, { id: 'address', url: '1 Test Street' }] } }, { inLabel: '3:00 pm', outLabel: '11:00 am' });
  assert.equal(fed, 'Ken: in 3:00 pm, out 11:00 am. https://example.test/guide · 1 Test Street');
  const fb = await run({}, null); assert.match(fb, /^Ken: in 2:00 pm, out 12:00 noon\. https:\/\/tinyurl\.com\/WelcomeToCascade · Block 47/);
});
test('L3 shell: laundry never reaches the Inbox or Templates (laundryView sends it home)', async () => {
  const { createRequire } = await import('node:module'); const CS = createRequire(import.meta.url)('../lib.js');
  assert.equal(CS.laundryView('laundry', 'templates', ''), 'home'); assert.equal(CS.laundryView('laundry', 'limited', ''), 'home');
  assert.equal(CS.laundryView('cleaner', 'templates', ''), 'templates');
});
