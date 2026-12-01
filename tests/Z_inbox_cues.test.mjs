// Staff 3.4.71: Ask Cassy inbox cues. Today (cleaner) is run through the real app shell with the real X_limited.js and a recording Edge-function client;
// the thread list is run through the module with a fake root. Frozen clocks; every guest name below is made up and no real text is used.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { read, boot, baseHandlers, el } from './_a_harness.mjs';

const NOWMS = Date.parse('2026-10-15T04:30:00Z'), min = (m) => new Date(NOWMS - m * 60000).toISOString();
const KEY = 'cs_inbox_seen_v1';
const trow = (key, name, need, ago, reason) => ({ thread_key: key, channel: 'messenger', first_name: name, stay: 'staying', checkin_date: '2026-10-14', checkout_date: '2026-10-18', need, reason: reason || '', last_at: min(ago), turns: [{ id: key + '-1', from: 'guest', text: 'Hello', at: min(ago) }] });
const store = (init) => { const m = new Map(Object.entries(Object.assign({ cs_seen_v3: '1' }, init || {}))); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
const seenOf = (ls) => (ls.m.has(KEY) ? JSON.parse(ls.m.get(KEY)) : null);
// the real module, loaded into one sandbox the way the page does with a script tag; its clock is frozen to the app's
function assets(hold) {
  return (win) => {
    hold.win = win; hold.loaded = hold.loaded || [];
    const ctx = vm.createContext({ window: win, navigator: { onLine: true }, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, parseInt, parseFloat, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent });
    win.H_loadAsset = (m) => { hold.loaded.push(m.src); if (m.src.endsWith('X_limited.js')) { vm.runInContext(read(m.src), ctx, { filename: m.src }); win.X_Limited._setClock(() => NOWMS); } return Promise.resolve(); };
  };
}
const fnCalls = (app) => app.calls.filter((c) => c[0] === 'fn:staff-inbox-recent');
const ok = (rows) => () => ({ error: null, data: { ok: true, rows } });
const go = async (app, h) => { app.location.hash = h; for (const fn of app.winListeners.hashchange || []) fn({}); await app.flush(); };
const today = async (role, o) => { const hold = {}, ls = (o && o.ls) || store(); const app = await boot(Object.assign({ role, hash: '#home', ls, winInit: assets(hold), handlers: baseHandlers(role) }, o || {})); return Object.assign(app, { ls, hold }); };
const nodeOf = (app) => app.els['Z_inbox'];

test('row order: Inbox is the first row of Ask Cassy on Today and first in the More menu Cassy group', async () => {
  const app = await today('cleaner', { fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5)]) } });
  const html = app.els['v-home'].innerHTML, group = html.slice(html.indexOf('aria-label="Ask Cassy"'));
  assert.ok(group.indexOf('href="#limited"') > 0, 'Ask Cassy group drawn with an Inbox row');
  assert.ok(group.indexOf('href="#limited"') < group.indexOf('Cassy · OPS'), 'Inbox before Cassy OPS');
  assert.ok(group.indexOf('href="#limited"') < group.indexOf('href="#templates"'));
  await go(app, '#more');
  const more = app.els['v-more'].innerHTML, g2 = more.slice(more.indexOf('aria-label="Cassy"'));
  assert.ok(g2.indexOf('href="#limited"') > 0 && g2.indexOf('href="#limited"') < g2.indexOf('href="#templates"'), 'More: Inbox first in the Cassy group');
});

test('calls: a cleaner makes ONE read kept for the 60 s over repeated renders; roles without #limited make none', async () => {
  const app = await today('cleaner', { fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5)]) } });
  assert.equal(fnCalls(app).length, 1);
  for (const h of ['#calendar', '#home', '#more', '#home']) await go(app, h);
  assert.equal(fnCalls(app).length, 1, 'the cache is reused');
  assert.deepEqual(fnCalls(app)[0][1], {}, 'empty body: the same call the Inbox screen makes');
  for (const role of ['owner', 'admin', 'finance', 'inspector', 'laundry']) {
    const o = await today(role, { fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'urgent', 5)]) } });
    assert.equal(fnCalls(o).length, 0, role);
    assert.ok(!/Z_inbox|slot-need/.test(o.els['v-home'].innerHTML), role + ' sees no inbox cue');
  }
});

test('NEW: newest guest turn later than this phone\'s seen-at; count, sub and pulse; stale keys are pruned', async () => {
  const ls = store({ [KEY]: JSON.stringify({ 'm:a': min(10), 'm:b': min(60), 'm:gone': min(500) }) });
  const app = await today('cleaner', { ls, fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5), trow('m:b', 'Ken', 'none', 60)]) } });
  const n = nodeOf(app);
  assert.match(n.innerHTML, /1 new/); assert.match(n.innerHTML, /Liza · 5 min ago/); assert.doesNotMatch(n.innerHTML, /Ken/);
  assert.match(n.className, /AI_new/); assert.match(n.className, /AI_pulse/);
  assert.deepEqual(seenOf(ls), { 'm:a': min(10), 'm:b': min(60) }, 'map keeps only the current threads, values untouched');
  const two = await today('cleaner', { ls: store({ [KEY]: JSON.stringify({ 'm:a': min(10), 'm:b': min(90) }) }), fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5), trow('m:b', 'Ken', 'none', 60)]) } });
  assert.match(nodeOf(two).innerHTML, /2 new/); assert.match(nodeOf(two).innerHTML, /Liza · 5 min ago/, 'sub names the newest');
});

test('first run: no map yet seeds every thread as seen, nothing flashes as new, and only keys and ISO times are stored', async () => {
  const ls = store();
  const app = await today('cleaner', { ls, fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5), trow('m:b', 'Ken', 'reply', 60)]) } });
  assert.match(nodeOf(app).innerHTML, /No new messages/); assert.doesNotMatch(nodeOf(app).className, /AI_new|AI_pulse/);
  assert.deepEqual(seenOf(ls), { 'm:a': min(5), 'm:b': min(60) });
  assert.doesNotMatch(ls.m.get(KEY), /Liza|Ken|Hello/, 'no names and no text in storage');
  assert.deepEqual(app.els['slot-need'].innerHTML, '', 'nothing urgent, no banner');
});

test('urgent: one amber banner with Open to the thread, "+N more", and the pill replaces the count', async () => {
  const rows = [trow('m:a', 'Liza', 'urgent', 5, 'change_request'), trow('m:b', 'Ken', 'urgent', 30, 'complaint'), trow('m:c', 'Zia', 'none', 1)];
  const ls = store({ [KEY]: JSON.stringify({ 'm:a': min(500), 'm:b': min(500), 'm:c': min(500) }) }); // all three are also NEW
  const app = await today('cleaner', { ls, fnHandlers: { 'staff-inbox-recent': ok(rows) } });
  const b = app.els['slot-need'];
  assert.equal(b.hidden, false); assert.match(b.innerHTML, /Liza needs you/); assert.match(b.innerHTML, /\+1 more/); assert.match(b.innerHTML, /Change request/);
  assert.match(b.innerHTML, /href="#limited\/m%3Aa"/); assert.match(b.innerHTML, /class="btn btn-primary"/); assert.doesNotMatch(b.innerHTML, /danger|bad/);
  const n = nodeOf(app);
  assert.match(n.innerHTML, /class="pill p-warn"[^>]*>.*Needs you/); assert.doesNotMatch(n.innerHTML, /class="count/, 'the pill replaces the count');
  assert.doesNotMatch(n.className, /AI_new/);
  const one = await today('cleaner', { fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'urgent', 5, 'change_request')]) } });
  assert.doesNotMatch(one.els['slot-need'].innerHTML, /more/);
});

test('a failed read changes nothing visible and never claims "No new messages"', async () => {
  for (const bad of [() => ({ data: null, error: { message: 'x' } }), () => ({ error: null, data: { ok: true } })]) {
    const app = await today('cleaner', { fnHandlers: { 'staff-inbox-recent': bad } });
    assert.equal(fnCalls(app).length, 1);
    assert.match(app.els['v-home'].innerHTML, /Your 5 most recent guests/); assert.doesNotMatch(app.els['v-home'].innerHTML, /No new messages/);
    assert.equal((nodeOf(app) || { innerHTML: '' }).innerHTML, '', 'the drawn row was never replaced'); assert.equal((app.els['slot-need'] || { innerHTML: '' }).innerHTML, '');
  }
});

test('sign-out clears the cache and the seen map; an answer that lands after sign-out stores and draws nothing', async () => {
  const ls = store({ [KEY]: JSON.stringify({ 'm:a': min(10) }) });
  const app = await today('cleaner', { ls, fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5)]) } });
  assert.ok(ls.m.has(KEY));
  await app.click({ 'data-act': 'signout' });
  assert.ok(!ls.m.has(KEY), 'the map is removed on sign-out'); assert.equal(app.hold.win.X_Limited._keep(), null, 'the in-memory list is dropped');
  let release; const gate = new Promise((r) => { release = r; });
  const ls2 = store();
  const late = await today('cleaner', { ls: ls2, fnHandlers: { 'staff-inbox-recent': () => gate.then(() => ({ error: null, data: { ok: true, rows: [trow('m:a', 'Liza', 'urgent', 5)] } })) } });
  assert.equal(fnCalls(late).length, 1); await late.click({ 'data-act': 'signout' });
  release(); await late.flush();
  assert.ok(!ls2.m.has(KEY), 'the late answer wrote no map'); assert.equal((late.els['slot-need'] || { innerHTML: '' }).innerHTML, ''); assert.equal((nodeOf(late) || { innerHTML: '' }).innerHTML, '');
  assert.ok(/if \(Z_st !== mine\) return;/.test(read('app.js')));
});

test('motion: the pulse is drawn on a growing count, and never under prefers-reduced-motion', async () => {
  const fx = { [KEY]: JSON.stringify({ 'm:a': min(10) }) }, h = { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'none', 5)]) };
  assert.match(nodeOf(await today('cleaner', { ls: store(fx), fnHandlers: h })).className, /AI_pulse/);
  const calm = await today('cleaner', { ls: store(fx), fnHandlers: h, reduced: true });
  assert.match(nodeOf(calm).className, /AI_new/); assert.doesNotMatch(nodeOf(calm).className, /AI_pulse/);
});

// ---- the thread list (X_limited.js mounted on its own)
class Root {
  constructor() { this.html = ''; this.l = {}; }
  set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); } removeEventListener() {}
  querySelector() { return null; }
  async open(key) { const t = { getAttribute: (k) => (k === 'data-la' ? 'open' : k === 'data-k' ? key : null), closest: () => t }; for (const f of this.l.click || []) await f({ target: t, preventDefault() {} }); await new Promise((r) => setImmediate(r)); }
}
function listMod(ls, rows, demo) {
  const win = { localStorage: ls }, sb = { window: win, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, encodeURIComponent, decodeURIComponent };
  vm.runInNewContext(fs.readFileSync(new URL('../inbox/X_limited.js', import.meta.url), 'utf8'), sb, { filename: 'X_limited.js' });
  const M = win.X_Limited; MODS.push(M); M._setClock(() => NOWMS);
  const client = { functions: { invoke: () => Promise.resolve({ data: { ok: true, rows }, error: null }) } };
  const root = new Root();
  const mount = async () => { await M.mount(root, { client: demo ? null : client, demo: !!demo, role: 'cleaner', sub: '', navigate: () => {} }); await new Promise((r) => setImmediate(r)); };
  return { M, root, mount };
}
const MODS = []; after(() => { for (const m of MODS) { try { m.unmount(); } catch (e) { /* down */ } } });
const li = (html, name) => html.split('<li>').find((s) => s.includes(name)) || '';

test('list: NEW = dot, bold name and tint on that thread only; urgent = the Needs you pill as the only marker', async () => {
  const ls = store({ [KEY]: JSON.stringify({ 'm:a': min(10), 'm:b': min(60), 'm:u': min(500) }) });
  const { M, root, mount } = listMod(ls, [trow('m:a', 'Liza', 'reply', 5), trow('m:b', 'Ken', 'none', 60), trow('m:u', 'Una', 'urgent', 30, 'risk')]);
  await mount();
  const a = li(root.html, 'Liza'), b = li(root.html, 'Ken'), u = li(root.html, 'Una');
  assert.match(a, /X_unread AI_unread/); assert.match(a, /AI_dot/); assert.doesNotMatch(b, /AI_unread|AI_dot/);
  assert.doesNotMatch(u, /AI_unread|AI_dot|X_unread/, 'Una is also new, but the pill is the only marker on an urgent thread');
  assert.match(u, /X_needs[^>]*>.*Needs you/); assert.doesNotMatch(u, />Urgent</, 'the old chip does not repeat the pill'); assert.doesNotMatch(a, /Needs you/);
  M.unmount();
});

test('opening a thread clears NEW: the seen-at becomes its newest turn time, in storage and in the list', async () => {
  const ls = store({ [KEY]: JSON.stringify({ 'm:a': min(10) }) });
  const rows = [trow('m:a', 'Liza', 'reply', 5)];
  const { M, root, mount } = listMod(ls, rows);
  await mount(); assert.match(root.html, /AI_unread/);
  await root.open('m:a');
  assert.deepEqual(seenOf(ls), { 'm:a': min(5) });
  M.unmount();
  const again = listMod(ls, rows); await again.mount();
  assert.doesNotMatch(again.root.html, /AI_unread|AI_dot/, 'the list no longer marks it'); again.M.unmount();
});

test('demo: one NEW and one urgent thread show, with nothing written to storage', async () => {
  const ls = store();
  const { M, root, mount } = listMod(ls, [], true);
  await mount();
  assert.equal((root.html.match(/AI_unread/g) || []).length, 1, 'exactly one NEW thread');
  assert.equal((root.html.match(/>Needs you</g) || []).length, 1, 'exactly one urgent thread');
  assert.ok(!ls.m.has(KEY), 'demo writes no storage');
  M.unmount();
});

// ---- fix round 1 (AC-1..AC-5, AC-O1, AC-O3)
const roleTodayLoads = async (role) => { const a = await today(role, { fnHandlers: { 'staff-inbox-recent': ok([trow('m:a', 'Liza', 'urgent', 5)]) } }); return a.hold.loaded.filter((s) => /X_limited/.test(s)); };

test('AC-4 only the cleaner Today loads the inbox script; owner, admin, finance, inspector and laundry never load it', async () => {
  assert.ok((await roleTodayLoads('cleaner')).length > 0, 'cleaner loads it');
  for (const role of ['owner', 'admin', 'finance', 'inspector', 'laundry']) assert.deepEqual(await roleTodayLoads(role), [], role);
  assert.match(read('tests/H_32.test.mjs'), /role === 'cleaner' && \/X_limited/);
});

test('AC-2 the urgent banner and pill stay through cache expiry, a loading refresh and a failed refresh', async () => {
  let t = NOWMS, mode = 'ok', gate = null, release = null;
  const h = { 'staff-inbox-recent': () => (mode === 'fail' ? { data: null, error: { message: 'x' } } : mode === 'slow' ? gate.then(() => ({ error: null, data: { ok: true, rows: [trow('m:a', 'Liza', 'urgent', 5)] } })) : { error: null, data: { ok: true, rows: [trow('m:a', 'Liza', 'urgent', 5, 'change_request')] } }) };
  const app = await today('cleaner', { now: { getTime: () => t }, fnHandlers: h });
  const fresh = () => { app.els['slot-need'].innerHTML = ''; app.els['Z_inbox'].innerHTML = ''; }; // the page draws a new, empty slot and row on every render
  assert.match(app.els['slot-need'].innerHTML, /Liza needs you/);
  t += 61000; mode = 'fail'; await go(app, '#more'); fresh(); await go(app, '#home');
  assert.equal(fnCalls(app).length, 2); assert.match(app.els['slot-need'].innerHTML, /Liza needs you/, 'banner kept after a failed refresh'); assert.match(nodeOf(app).innerHTML, /Needs you/, 'pill kept');
  t += 61000; mode = 'slow'; gate = new Promise((r) => { release = r; }); await go(app, '#more'); fresh(); await go(app, '#home');
  assert.equal(fnCalls(app).length, 3); assert.match(app.els['slot-need'].innerHTML, /Liza needs you/, 'banner kept while loading'); assert.match(nodeOf(app).innerHTML, /Needs you/);
  release(); await app.flush();
});

test('AC-3 an empty read saves no map: the next read with rows is still the first run, so older threads do not flash NEW', async () => {
  const ls = store();
  const a = listMod(ls, []); await a.mount(); a.M.unmount();
  assert.ok(!ls.m.has(KEY), 'nothing saved from an empty read');
  const b = listMod(ls, [trow('m:a', 'Liza', 'none', 500), trow('m:b', 'Ken', 'none', 900)]); await b.mount();
  assert.doesNotMatch(b.root.html, /AI_unread|AI_dot/); assert.deepEqual(Object.keys(seenOf(ls)).sort(), ['m:a', 'm:b']); b.M.unmount();
});

test('AC-5 sign-out removes the seen map even when the inbox script was never loaded in this session', async () => {
  const ls = store({ [KEY]: JSON.stringify({ 'm:a': min(10) }) });
  const app = await boot({ role: 'cleaner', hash: '#home', ls, handlers: baseHandlers('cleaner') });
  assert.ok(ls.m.has(KEY)); await app.click({ 'data-act': 'signout' });
  assert.ok(!ls.m.has(KEY), 'removed without X_Limited');
});

test('AC-O1 demo: Today then the thread list, any time later, still shows exactly one NEW thread and one urgent thread', async () => {
  const ls = store(); let t = NOWMS;
  const win = { localStorage: ls }, sb = { window: win, console, setTimeout, clearTimeout, setInterval, clearInterval, Date, JSON, Promise, Object, Array, Math, String, Number, isFinite, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent, navigator: { onLine: true } };
  vm.runInNewContext(fs.readFileSync(new URL('../inbox/X_limited.js', import.meta.url), 'utf8'), sb, { filename: 'X_limited.js' });
  const M = win.X_Limited; MODS.push(M); M._setClock(() => t);
  const r = await M.today.read({ demo: true }); assert.ok(r.ok);
  assert.equal(M.today.view(r.rows, t).n, 1, 'Today counts one new');
  t += 5000; const root = new Root();
  await M.mount(root, { client: null, demo: true, role: 'cleaner', sub: '', navigate: () => {} }); await new Promise((x) => setImmediate(x));
  assert.equal((root.html.match(/AI_unread/g) || []).length, 1, 'one NEW'); assert.equal((root.html.match(/>Needs you</g) || []).length, 1, 'one urgent'); assert.ok(!ls.m.has(KEY));
  M.unmount();
});

test('AC-O3 the Today Inbox sub-line stays on one line with an ellipsis beside the pill', () => {
  const css = read('inbox/X_limited.css');
  assert.match(css, /#Z_inbox \.s \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/); assert.match(css, /#Z_inbox \.mid \{[^}]*min-width: 0/); assert.match(css, /#Z_inbox \.pill \{[^}]*flex: none/);
});

test('AC-R2-1 a failed or loading refresh after a quiet or empty read shows the neutral sub, never "No new messages"', async () => {
  for (const quiet of [[], [trow('m:a', 'Liza', 'none', 500)]]) {
    let t = NOWMS, mode = 'ok', gate = null;
    const h = { 'staff-inbox-recent': () => (mode === 'fail' ? { data: null, error: { message: 'x' } } : mode === 'slow' ? gate.then(() => ({ error: null, data: { ok: true, rows: quiet } })) : { error: null, data: { ok: true, rows: quiet } }) };
    const app = await today('cleaner', { now: { getTime: () => t }, ls: store({ [KEY]: JSON.stringify({ 'm:a': min(400) }) }), fnHandlers: h });
    assert.match(nodeOf(app).innerHTML, /No new messages/, 'a live empty or quiet read does say so');
    const fresh = () => { app.els['slot-need'].innerHTML = ''; app.els['Z_inbox'].innerHTML = ''; };
    t += 61000; mode = 'fail'; await go(app, '#more'); fresh(); await go(app, '#home');
    assert.equal(fnCalls(app).length, 2);
    assert.doesNotMatch(nodeOf(app).innerHTML, /No new messages/, 'failed refresh');
    t += 61000; mode = 'slow'; gate = new Promise(() => {}); await go(app, '#more'); fresh(); await go(app, '#home');
    assert.equal(fnCalls(app).length, 3); assert.doesNotMatch(nodeOf(app).innerHTML, /No new messages/, 'loading refresh');
  }
});

test('AC-R2-2 the next cleaner on the phone sees nothing of the previous account while her first read is out or has failed', async () => {
  for (const second of ['held', 'fail']) {
    let calls = 0, pad = null, typed = null;
    const typedEl = Object.assign(el(), { addEventListener(t, fn) { if (t === 'input') typed = fn; } }), padEl = Object.assign(el(), { addEventListener(t, fn) { if (t === 'click') pad = fn; } });
    const h = { 'staff-inbox-recent': () => { calls++; return calls === 1 ? { error: null, data: { ok: true, rows: [trow('m:a', 'Liza', 'urgent', 5, 'change_request')] } } : second === 'held' ? new Promise(() => {}) : { data: null, error: { message: 'x' } }; } };
    const hold = {}, withLogin = (w) => { assets(hold)(w); const mk = w.supabase.createClient; w.supabase.createClient = () => { const s = mk(); s.auth.signInWithPassword = () => Promise.resolve({ error: null, data: { user: { email: 'bea@staff.cascade.invalid', user_metadata: { display_name: 'Bea' } } } }); return s; }; };
    const app = await boot({ role: 'cleaner', hash: '#home', ls: store(), winInit: withLogin, handlers: baseHandlers('cleaner', { staff_signin_list_v2: () => ({ error: null, data: [] }) }), fnHandlers: h, els: { 'si-typed': typedEl, 'si-pad': padEl } });
    assert.match(app.els['slot-need'].innerHTML, /Liza needs you/, 'cleaner A sees her urgent thread');
    await app.click({ 'data-act': 'signout' });
    app.els['slot-need'].innerHTML = ''; app.els['Z_inbox'].innerHTML = ''; // the page draws a new, empty slot and row on every render
    assert.ok(typed && pad, 'the sign-in keypad is wired');
    typedEl.value = 'bea'; typed.call(typedEl);
    for (const k of ['1', '2', '3', '4']) pad({ target: { closest: () => ({ getAttribute: () => k }) } });
    await app.flush();
    assert.equal(calls, 2, 'cleaner B made her own read (' + second + ')');
    assert.doesNotMatch(app.els['slot-need'].innerHTML, /Liza|needs you/, 'no banner from A'); assert.doesNotMatch(app.els['Z_inbox'].innerHTML, /Liza|Needs you/, 'no pill from A');
  }
});
