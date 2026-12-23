// Owner Inbox 3.4.68: the Airbnb source (draft and copy only), "five newest + Show older" on the three lists.
// Every test drives the live (not demo) path with a recording fake client. Frozen clock; every guest name and message is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { plain, settle, mkClient, httpErr, load, iso, PSID, listRow, thread, mountIt } from './X_harness.mjs';

const U = (n) => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const turn = (id, text, ago) => ({ id, from: 'guest', text, at: iso(ago) });
const arow = (n = 1, o = {}) => Object.assign({ thread_key: 'a:' + U(n), channel: 'airbnb', first_name: 'Guest Sample ' + n, stay: 'staying', checkin_date: '2026-10-12', checkout_date: '2026-10-15', need: 'reply', reason: 'question', last_at: iso(10 * n),
  turns: [turn('t' + n + 'a', 'First invented line ' + n, 10 * n + 5), turn('t' + n + 'b', 'Where do we leave the key? ' + n, 10 * n)] }, o);
const list = (rows) => () => ({ data: { ok: true, scope: 'airbnb', rows }, error: null });
const OPTS = [{ label: 'Warm', text: 'We will check that for you.' }, { label: 'Short', text: 'We will check.' }];
const drafted = (answers, o = {}) => () => ({ data: Object.assign({ ok: true, need: 'reply', answers, options: OPTS }, o), error: null });
const msgrRows = (n, needing = 0) => Array.from({ length: n }, (_, i) => listRow({ psid: 'psid-' + i, guest_name: 'Chat Sample ' + i, updated_at: iso(i + 1), last_guest_at: iso(i + 1), open_handoffs: i < needing ? 1 : 0, last_role: i < needing ? 'guest' : 'bot' }));
const guideRows = (n) => Array.from({ length: n }, (_, i) => ({ id: '11111111-1111-4111-8111-' + String(i).padStart(12, '0'), guest_label: 'Guide Sample ' + i, channel: 'direct', status: 'open', checkin_date: null, checkout_date: null, last_guest_at: iso(i + 1), unread: 0, last: { from: 'guest', body: 'Line ' + i, at: iso(i + 1) } }));
const clipboard = () => { const got = []; return { got, globals: { navigator: { clipboard: { writeText: async (t) => { got.push(t); } } } } }; };

async function open({ sub = 'airbnb', air = list([arow(1)]), draft, msgr = [], guide = null, rpc = {}, env, mount = {} } = {}) {
  env = env || load();
  const state = { air, draft };
  const c = mkClient({ rpc: Object.assign({ concierge_conversations_v1: () => ({ data: msgr, error: null }), concierge_thread_v1: () => ({ data: thread(), error: null }),
    staff_guide_threads_v1: () => (guide ? { data: guide, error: null } : { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) }, rpc),
  fn: { 'staff-inbox-recent': (b) => state.air(b), 'guest-reply-draft': (b) => state.draft(b) } });
  const m = await mountIt(env, c, Object.assign({ sub }, mount));
  const of = (name) => c.calls.filter((x) => x[0] === 'fn' && x[1] === name).map((x) => x[2]);
  return Object.assign(m, { env, c, state, drafts: () => of('guest-reply-draft'), reads: () => of('staff-inbox-recent'), sends: () => of('host-reply') });
}
const count = (s, needle) => s.split(needle).length - 1;
const done = (m) => m.env.X.unmount();

test('A1 the read asks for scope airbnb; the tab shows only for ok + scope + rows, three in one switch when Guide is there too', async () => {
  const m = await open({ sub: '', guide: guideRows(1) });
  assert.deepEqual(m.reads(), [{ scope: 'airbnb' }]);
  const h = m.el.html('list'); assert.match(h, /class="LC_seg X_src"/); assert.equal(count(h, 'data-xa="src"'), 3); assert.ok(m.el.button('src', 'airbnb')); assert.ok(m.el.button('src', 'guide'));
  await m.el.click('src', 'airbnb'); assert.deepEqual(m.navs, ['#inbox/airbnb']); done(m);
});
test('A1 with no Guide the toggle has two buttons', async () => {
  const m = await open({ sub: '' });
  assert.ok(m.el.button('src', 'airbnb')); assert.equal(m.el.button('src', 'guide'), null); assert.equal(count(m.el.html('list'), 'data-xa="src"'), 2); done(m);
});
for (const [name, answer] of [
  ['an older server (five-recent list, no scope)', () => ({ data: { ok: true, rows: [arow(1)] }, error: null })],
  ['ok false', () => ({ data: { ok: false, scope: 'airbnb', rows: [] }, error: null })],
  ['rows not a list', () => ({ data: { ok: true, scope: 'airbnb', rows: null }, error: null })],
  ['403', () => httpErr(403, 'staff_access_denied')]]) {
  test('A2 ' + name + ': no Airbnb tab, and a deep link goes back to #inbox quietly', async () => {
    const m = await open({ sub: 'airbnb:' + U(1), air: answer });
    assert.deepEqual(m.navs, ['#inbox']); assert.equal(m.el.button('src', 'airbnb'), null); assert.equal(m.el.html('acomp'), ''); assert.doesNotMatch(m.el.all(), /Guest Sample|invented line/);
    assert.deepEqual(m.toasts, []); done(m);
    const again = await open({ sub: 'airbnb', env: m.env, air: answer });
    assert.deepEqual(again.navs, ['#inbox']); assert.equal(again.reads().length, 0, 'the answer is remembered: no second read'); done(again);
  });
}
test('A2 a 403 on a later refresh hides the tab and drops the rows kept in memory', async () => {
  const m = await open(); assert.match(m.el.html('list'), /Guest Sample 1/);
  m.state.air = () => httpErr(403, 'staff_access_denied'); await m.el.click('refresh');
  assert.deepEqual(m.navs, ['#inbox']); assert.equal(m.el.button('src', 'airbnb'), null); assert.doesNotMatch(m.el.all(), /Guest Sample 1/); done(m);
});
test('A3 airbnb in the hash is never a Messenger psid', async () => {
  for (const sub of ['airbnb', 'airbnb:' + U(1), 'airbnb%3A' + U(1), 'airbnb:not-a-uuid']) {
    const m = await open({ sub });
    assert.equal(m.c.calls.filter((x) => x[1] === 'concierge_thread_v1').length, 0, sub); done(m);
  }
});
test('A3 list row opens #inbox/airbnb:<uuid>; the thread\'s Back is the app bar\'s, one level up', async () => {
  const m = await open(); await m.el.click('aopen', U(1)); assert.deepEqual(m.navs, ['#inbox/airbnb:' + U(1)]); done(m);
  const t = await open({ sub: 'airbnb:' + U(1) }); assert.equal(t.el.button('aback'), null); assert.match(fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8'), /\^airbnb:\/i\.test\(sub\) \? '#inbox\/airbnb' : '#inbox'/); done(t);
});
test('A4 list row: name, stay line, last guest text, chip only for need reply, no reply preview, footer', async () => {
  const m = await open({ air: list([arow(1), arow(2, { need: 'ack' })]) });
  const h = m.el.html('list'), rows = h.split('<li>').slice(1);
  assert.match(rows[0], /class="X_name">Guest Sample 1<[\s\S]*class="X_sub">Stay 12 to 15 Oct<[\s\S]*class="X_prev">Where do we leave the key\? 1<[\s\S]*class="X_sub">Guest wrote</);
  assert.doesNotMatch(rows[1], /Guest wrote/); assert.doesNotMatch(h, /Reply: /);
  assert.match(h, /Airbnb messages come from Airbnb’s e-mails\. Reply in Airbnb\./); done(m);
});
test('A4 list states: empty, no connection then Try again, stale keeps what was read', async () => {
  const e = await open({ air: list([]) }); assert.match(e.el.html('list'), /No Airbnb messages yet/); done(e);
  const m = await open({ air: () => httpErr(502, 'inbox_unavailable') });
  assert.match(m.el.html('list'), /No connection/); assert.deepEqual(m.navs, [], 'a temporary error does not leave the screen');
  m.state.air = list([arow(1)]); await m.el.click('refresh'); assert.match(m.el.html('list'), /Guest Sample 1/);
  m.state.air = () => httpErr(502, 'inbox_unavailable'); await m.el.click('refresh');
  assert.match(m.el.html('list'), /Could not refresh just now/); assert.match(m.el.html('list'), /Guest Sample 1/); done(m);
});

test('B1 five newest then Show older (n) on the Airbnb list; focus moves to the sixth row and it is announced', async () => {
  const m = await open({ air: list(Array.from({ length: 8 }, (_, i) => arow(i + 1))) });
  assert.equal(count(m.el.html('list'), 'data-xa="aopen"'), 5);
  assert.match(m.el.html('list'), /class="btn btn-secondary OL_older X_btn" data-xa="older" data-v="airbnb">Show older \(3\)</);
  await m.el.click('older', 'airbnb');
  assert.equal(count(m.el.html('list'), 'data-xa="aopen"'), 8); assert.equal(m.el.button('older'), null);
  assert.equal(m.el.html('live'), '3 older conversations shown');
  assert.equal(m.el.focused.at(-1), '[data-xa="aopen"][data-v="' + U(6) + '"]'); done(m);
});
test('B1 five or fewer rows: no button', async () => {
  const m = await open({ air: list(Array.from({ length: 5 }, (_, i) => arow(i + 1))) }); assert.equal(m.el.button('older'), null); done(m);
});
test('B2 Messenger: All shows five and the chip counts stay totals; Needs you shows every waiting chat', async () => {
  const m = await open({ sub: '', msgr: msgrRows(14, 9) });
  assert.equal(count(m.el.html('list'), 'data-xa="open"'), 9, 'every waiting guest'); assert.equal(m.el.button('older'), null);
  assert.match(m.el.html('list'), /9 need you/);
  await m.el.click('filter', 'all');
  assert.equal(count(m.el.html('list'), 'data-xa="open"'), 5); assert.match(m.el.html('list'), /Show older \(9\)/); assert.match(m.el.html('list'), /14 conversations[^]*Needs you \(9\)/);
  await m.el.click('older', 'msgr');
  assert.equal(count(m.el.html('list'), 'data-xa="open"'), 14); assert.match(m.el.focused.at(-1), /^\[data-xa="open"\]\[data-v="psid-/); done(m);
});
test('B3 Guide: five of the current filter, then the rest', async () => {
  const m = await open({ sub: 'guide', guide: guideRows(7) });
  assert.equal(count(m.el.html('list'), 'data-xa="gopen"'), 5); assert.match(m.el.html('list'), /Show older \(2\)/);
  await m.el.click('older', 'guide-open'); assert.equal(count(m.el.html('list'), 'data-xa="gopen"'), 7);
  assert.equal(m.el.html('live'), '2 older conversations shown'); done(m);
});

test('B4 Guide: no unread chat hides behind Show older (7 unread of 9 show, 2 older)', async () => {
  const rows = guideRows(9).map((r, i) => Object.assign(r, { unread: i < 7 ? 1 : 0 }));
  const m = await open({ sub: 'guide', guide: rows });
  assert.equal(count(m.el.html('list'), 'data-xa="gopen"'), 7); assert.ok(m.el.html('list').includes('Show older (2)'));
  await m.el.click('older', 'guide-open'); assert.equal(count(m.el.html('list'), 'data-xa="gopen"'), 9);
  assert.ok(m.el.focused.at(-1).includes('000000000007"]')); done(m);
});

test('C1 thread: bubbles, Templates + Cassy draft, copy sentence, Airbnb link; no send control anywhere', async () => {
  const m = await open({ sub: 'airbnb:' + U(1) });
  assert.match(m.el.html('thead'), /Guest Sample 1<\/h2><p class="X_sub">Airbnb/);
  assert.equal(count(m.el.html('msgs'), 'class="X_msg X_guest"'), 2);
  const f = m.el.html('acomp');
  assert.match(f, /<button[^>]*btn-primary[^>]*data-xa="draft">Cassy draft<[^]*class="LC_link" data-xa="tpl">Templates<\/button>/);
  assert.match(f, /Copy the reply, then paste it in Airbnb\./);
  assert.match(f, /<a class="LC_link" href="https:\/\/www\.airbnb\.com\/hosting\/inbox" target="_blank" rel="noopener noreferrer">Open Airbnb messages<\/a>/);
  for (const a of ['review', 'send', 'gsend', 'resume', 'record']) { assert.equal(m.el.button(a), null, a); }
  assert.doesNotMatch(m.el.all(), /<textarea/);
  for (const a of ['send', 'gsend']) { const t = { getAttribute: (k) => (k === 'data-xa' ? a : null) }; t.closest = () => t; await m.el.emit('click', { target: t, preventDefault() {} }); }
  assert.equal(m.sends().length, 0); assert.equal(m.c.calls.filter((x) => /reply_v1|send/.test(x[1])).length, 0); done(m);
});
test('C1 a conversation that left the list says so', async () => {
  const m = await open({ sub: 'airbnb:' + U(9) }); assert.match(m.el.html('thead'), /no longer in the list/); assert.equal(m.el.html('acomp'), ''); done(m);
});
test('C2 draft: by thread_key; options say what they answer; Copy writes the clipboard and logs without guest text', async () => {
  const cb = clipboard(), m = await open({ env: load({ globals: cb.globals }), sub: 'airbnb:' + U(1), draft: drafted(['t1b']) });
  await m.el.click('draft');
  assert.deepEqual(m.drafts(), [{ thread_key: 'a:' + U(1) }]);
  assert.match(m.el.html('acomp'), /class="CI_ans">Answers: “Where do we leave the key\? 1” · <button type="button" class="CI_chg" data-xa="change">Change</);
  await m.el.click('acopy', 1); await settle();
  assert.deepEqual(cb.got, ['We will check.']);
  const logs = m.c.calls.filter((x) => x[1] === 'log_cassy_draft_v1').map((x) => x[2]);
  assert.deepEqual(logs, [{ p_channel: 'airbnb', p_need: 'reply', p_label: 'Short', p_action: 'copied', p_edited: false, p_wait_seconds: 600 }]);
  assert.equal(m.el.html('live'), 'Copied'); assert.equal(m.sends().length, 0);
  assert.deepEqual(m.env.store.session, []); assert.deepEqual(m.env.store.console, []); done(m);
});
test('C2 the log arguments have the same names as the cleaner view (X_limited logCopy)', () => {
  const lim = fs.readFileSync(new URL('../inbox/X_limited.js', import.meta.url), 'utf8'), own = fs.readFileSync(new URL('../inbox/X_inbox.js', import.meta.url), 'utf8');
  const keys = (s) => (/'log_cassy_draft_v1', \{([\s\S]*?)\}\)/.exec(s)[1].match(/p_\w+(?=:)/g) || []);
  assert.deepEqual(keys(own), keys(lim));
});
test('C2 a copy that fails says so and logs nothing', async () => {
  const m = await open({ sub: 'airbnb:' + U(1), draft: drafted(['t1b']) }); // no clipboard and no document in this sandbox
  await m.el.click('draft'); await m.el.click('acopy', 0); await settle();
  assert.match(m.el.html('acomp'), /Copy did not work on this phone/); assert.equal(m.c.calls.filter((x) => x[1] === 'log_cassy_draft_v1').length, 0); done(m);
});
test('C3 need ack: suggested closer with its own copy; the button reads Draft anyway and sends the last turn id', async () => {
  const cb = clipboard(), m = await open({ env: load({ globals: cb.globals }), sub: 'airbnb:' + U(1), air: list([arow(1, { need: 'ack', reason: 'thanks' })]), draft: drafted(['t1b']) });
  assert.match(m.el.html('acomp'), /Thanks only · suggested closer<\/span>Welcome home, Guest Sample 1\./); assert.match(m.el.html('acomp'), /data-xa="draft">Draft anyway</);
  await m.el.click('acloser'); await settle();
  assert.equal(cb.got.length, 1); assert.match(cb.got[0], /^Welcome home, Guest Sample 1\./);
  assert.deepEqual(m.c.calls.filter((x) => x[1] === 'log_cassy_draft_v1').map((x) => [x[2].p_need, x[2].p_label]), [['ack', 'closer']]);
  await m.el.click('draft'); assert.deepEqual(m.drafts(), [{ thread_key: 'a:' + U(1), answer_ids: ['t1b'] }]); done(m);
});
test('C3 the server saying ack without options shows the closer and Draft anyway', async () => {
  const m = await open({ sub: 'airbnb:' + U(1), draft: () => ({ data: { ok: true, need: 'ack', reason: 'thanks', answers: [], options: [] }, error: null }) });
  await m.el.click('draft'); assert.match(m.el.html('acomp'), /suggested closer/); assert.match(m.el.html('acomp'), /Draft anyway/); done(m);
});
test('C4 Change opens the picker; the ticked ids are sent as answer_ids', async () => {
  const m = await open({ sub: 'airbnb:' + U(1), draft: drafted(['t1b']) });
  await m.el.click('draft'); await m.el.click('change');
  assert.match(m.el.html('sheet'), /Answer which ones\?/);
  await m.el.emit('change', { target: { checked: true, getAttribute: (k) => (k === 'data-xf' ? 'pick' : k === 'data-v' ? '0' : null) } });
  m.state.draft = drafted(['t1a', 't1b']); await m.el.click('redraft');
  assert.deepEqual(m.drafts().at(-1), { thread_key: 'a:' + U(1), answer_ids: ['t1a', 't1b'] }); assert.match(m.el.html('acomp'), /\+ 1 more/); done(m);
});
for (const [name, answer] of [
  ['answers naming a turn not on screen', drafted(['zzz'])],
  ['no answers', drafted([])],
  ['another thread_key', drafted(['t1b'], { thread_key: 'a:' + U(2) })],
  ['bad_answer_ids', () => httpErr(400, 'bad_answer_ids')]]) {
  test('C5 ' + name + ': no draft is shown', async () => {
    const m = await open({ sub: 'airbnb:' + U(1), draft: answer }); await m.el.click('draft');
    assert.equal(m.el.button('acopy'), null); assert.match(m.el.html('acomp'), /The chat changed/); assert.equal(m.sends().length, 0); done(m);
  });
}
test('C5 answers that are not the ids asked for are dropped', async () => {
  const m = await open({ sub: 'airbnb:' + U(1), air: list([arow(1, { need: 'ack' })]), draft: drafted(['t1a']) });
  await m.el.click('draft'); assert.equal(m.el.button('acopy'), null); assert.match(m.el.html('acomp'), /The chat changed/); done(m);
});
test('C5 a guest writing after the draft (or while it is written) removes the options', async () => {
  const m = await open({ sub: 'airbnb:' + U(1), draft: drafted(['t1b']) });
  await m.el.click('draft'); assert.ok(m.el.button('acopy', 0));
  const newer = arow(1); newer.turns = newer.turns.concat([turn('t1c', 'One more invented line', 1)]);
  m.state.air = list([newer]); await m.el.click('refresh');
  assert.equal(m.el.button('acopy'), null); assert.match(m.el.html('acomp'), /The chat changed/); assert.match(m.el.html('msgs'), /One more invented line/);
  let release; m.state.draft = () => new Promise((r) => { release = r; });
  await m.el.click('draft'); m.state.air = list([arow(1)]); await m.el.click('refresh');
  release(drafted(['t1c'])()); await settle(); assert.equal(m.el.button('acopy'), null); done(m);
});
test('C5 a late draft for another conversation is never shown', async () => {
  let release; const m = await open({ sub: 'airbnb:' + U(1), air: list([arow(1), arow(2)]), draft: () => new Promise((r) => { release = r; }) });
  await m.el.click('draft'); done(m);
  const b = await open({ env: m.env, sub: 'airbnb:' + U(2), air: list([arow(1), arow(2)]) });
  release(drafted(['t1b'])()); await settle(); assert.equal(b.el.button('acopy'), null); assert.doesNotMatch(b.el.html('acomp'), /We will check/); done(b);
});
test('C6 Templates: airbnb wording with the stay, and Back maps to the same Airbnb thread', async () => {
  const m = await open({ sub: 'airbnb:' + U(1) }); await m.el.click('tpl');
  assert.deepEqual(plain(m.env.sandbox.window.T_TplCtx), { first_name: 'Guest Sample 1', checkin_date: '2026-10-12', checkout_date: '2026-10-15', stay: 'staying', channel: 'airbnb', need: 'reply', last_at: iso(10) });
  assert.deepEqual(m.navs, ['#templates/from-inbox/airbnb%3A' + U(1)]);
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.ok(app.includes("'#inbox/' + sub.slice(11)"), 'Back keeps the encoded part');
  done(m);
  const back = await open({ sub: m.navs[0].split('/').slice(2).join('/') }); assert.match(back.el.html('thead'), /Guest Sample 1/); done(back);
});
test('C7 hostile text is escaped', async () => {
  const EVIL = '<img src=x onerror=alert(1)>';
  const m = await open({ sub: 'airbnb:' + U(1), air: list([arow(1, { first_name: EVIL, turns: [turn('e1', EVIL, 3)] })]) });
  assert.doesNotMatch(m.el.all(), /<img src=x/); done(m);
});
test('C8 reset (sign-out) forgets the Airbnb rows and the Show older taps', async () => {
  const m = await open({ air: list(Array.from({ length: 7 }, (_, i) => arow(i + 1))) }); await m.el.click('older', 'airbnb'); done(m);
  m.env.X.reset();
  const again = await open({ env: m.env, air: list(Array.from({ length: 7 }, (_, i) => arow(i + 1))) }); assert.match(again.el.html('list'), /Show older \(2\)/); done(again);
});
test('D1 demo: Airbnb rows with one ack, and more than five Messenger chats; nothing is called', async () => {
  const m = await open({ sub: 'airbnb', mount: { demo: true } });
  const h = m.el.html('list'); assert.equal(count(h, 'data-xa="aopen"'), 3); assert.equal(count(h, 'Guest wrote'), 2); assert.equal(count(h, 'data-xa="src"'), 3); assert.equal(m.c.calls.length, 0);
  await m.el.click('src', 'msgr'); done(m);
  const l = await open({ env: m.env, sub: '', mount: { demo: true } }); await l.el.click('filter', 'all'); assert.ok(l.el.button('older', 'msgr')); done(l);
  const t = await open({ env: m.env, sub: 'airbnb:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', mount: { demo: true } });
  await t.el.click('draft'); await settle(); assert.ok(t.el.button('acopy', 0)); assert.equal(t.c.calls.length, 0); done(t);
});
test('D2 CSS: the new rules are OL_ rules with 44 px targets', () => {
  const css = fs.readFileSync(new URL('../inbox/X_inbox.css', import.meta.url), 'utf8');
  assert.match(css, /\.OL_older \{[^}]*min-height: 44px/);
  const added = css.slice(css.indexOf('/* 3.4.68'), css.indexOf('/* 3.11.0 (board ChatAfter)')).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const line of added.split('\n').filter((l) => l.trim())) assert.match(line, /^\.OL_/);
});
