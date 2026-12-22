// Owner Inbox Cassy draft (3.4.67): draft by psid, "Answers / Change", closer, "Guest has your reply", Templates.
// Frozen clock; every guest name and message here is invented. Turn ids are rebuilt here the way the server builds them
// (cascade-core/inbox-recent.ts stableTurnId): base36 ms of `at`, a dash, the first 6 hex of SHA-256 of the raw text, "-2" for a repeat.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { plain, settle, mkClient, httpErr, load, iso, PSID, listRow, thread, openHandoff, mountIt } from './X_harness.mjs';

const idOf = (t, n = 1) => Date.parse(t.at).toString(36) + '-' + createHash('sha256').update(t.text).digest('hex').slice(0, 6) + (n > 1 ? '-' + n : '');
const G = (text, ago) => ({ role: 'guest', text, at: iso(ago) });
const B = (text, ago) => ({ role: 'bot', text, at: iso(ago) });
const H1 = B('Safe travels. The unit is ready for you.', 90), Q1 = G('Ten nights po sana', 40), Q2 = G('How far is it from the malls?', 30), Q3 = G('Salamat po', 20);
const HIST = [H1, Q1, Q2, Q3];
const OPTS = [{ label: 'Warm', text: 'We will check those ten nights for you.' }, { label: 'Short', text: 'We will check.' }];
const reply = (turns, o = {}) => ({ data: Object.assign({ ok: true, need: 'reply', already_answered: false, guest_name: 'Honey', answers: turns.map((t) => idOf(t)), guest_text: turns.map((t) => t.text).join('\n'), options: OPTS, replies: OPTS.map((x) => x.text) }, o), error: null });
const quiet = (need, o = {}) => ({ data: Object.assign({ ok: true, need, reason: need === 'ack' ? 'thanks' : 'answered', already_answered: need === 'none', guest_name: 'Honey', answers: [], guest_text: '', options: [], replies: [] }, o), error: null });

async function open(fn, hist = HIST, extra = {}) {
  const env = load(); let current = thread(Object.assign({ history: hist }, extra));
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow({ open_handoffs: 0 })], error: null }), concierge_thread_v1: () => ({ data: current, error: null }) }, fn: { 'guest-reply-draft': fn } });
  const m = await mountIt(env, c, { sub: PSID });
  return Object.assign(m, { env, c, setHistory: (h) => { current = thread(Object.assign({ history: h }, extra)); }, bodies: () => c.calls.filter((x) => x[0] === 'fn' && x[1] === 'guest-reply-draft').map((x) => x[2]), sent: () => c.calls.filter((x) => x[0] === 'fn' && x[1] === 'host-reply').length });
}
const foot = (m) => m.el.html('cnote') + m.el.html('cfoot'); // 3.11.0: the notes sit above the box, the actions under it
const tickPick = async (m, i, on) => { await m.el.emit('change', { target: { checked: on, getAttribute: (k) => (k === 'data-xf' ? 'pick' : k === 'data-v' ? String(i) : null) } }); };

test('OD1 Cassy draft calls by psid only; the draft says what it answers', async () => {
  const m = await open(() => reply([Q1, Q2])); await m.el.click('draft');
  assert.deepEqual(m.bodies(), [{ psid: PSID }]);
  const h = m.el.html('cdraft'); assert.match(h, /class="CI_ans">Answers: “Ten nights po sana” \+ 1 more · /); assert.ok(m.el.button('change'));
  assert.equal(m.el.boxText(), ''); assert.equal(m.sent(), 0); m.env.X.unmount();
});

test('OD2 stale-id guard: answers naming a message the chat on screen does not have show no draft', async () => {
  const m = await open(() => reply([G('A different message', 5)])); await m.el.click('draft');
  assert.equal(m.el.button('pick', 0), null, 'no option can be used'); assert.match(m.el.html('cdraft'), /The chat changed/); assert.ok(m.el.button('change'), 'pick again is offered'); m.env.X.unmount();
});
test('OD2 stale-id guard: guest_text that is not the ticked messages shows no draft', async () => {
  const m = await open(() => reply([Q2], { guest_text: 'Another guest message' })); await m.el.click('draft');
  assert.equal(m.el.button('pick', 0), null); assert.match(m.el.html('cdraft'), /The chat changed/); m.env.X.unmount();
});
test('OD2 stale-id guard: after "Change", a reply for other messages than the ticked ones shows no draft', async () => {
  const m = await open(() => reply([Q1, Q2]));
  await m.el.click('draft'); await m.el.click('change'); await tickPick(m, 0, false); await m.el.click('redraft');
  assert.deepEqual(m.bodies()[1], { psid: PSID, answer_ids: [idOf(Q2)] });
  assert.equal(m.el.button('pick', 0), null); assert.match(m.el.html('cdraft'), /The chat changed/); m.env.X.unmount();
});
test('OD2 stale-id guard: a new guest message while Cassy writes shows no draft', async () => {
  let release; const m = await open(() => new Promise((r) => { release = r; }));
  await m.el.click('draft'); m.setHistory(HIST.concat([G('And parking?', 1)])); await m.el.click('refresh'); release(reply([Q1, Q2])); await settle();
  assert.equal(m.el.button('pick', 0), null); assert.match(m.el.html('cdraft'), /The chat changed/); m.env.X.unmount();
});
test('OD2 stale-id guard: a new guest message while the list is open stops "Draft for N" before any call', async () => {
  const m = await open(() => reply([Q1, Q2])); await m.el.click('draft'); await m.el.click('change');
  m.setHistory(HIST.concat([G('And parking?', 1)])); await m.el.click('refresh'); await m.el.click('redraft');
  assert.equal(m.bodies().length, 1); assert.equal(m.el.html('sheet'), ''); assert.match(m.el.html('cdraft'), /The chat changed/); m.env.X.unmount();
});
test('OD2 the server refusing the ids (bad_answer_ids) says the chat changed; thread_not_allowed does not blame the account', async () => {
  const a = await open(() => httpErr(400, 'bad_answer_ids')); await a.el.click('draft'); assert.match(a.el.html('cdraft'), /The chat changed/); a.env.X.unmount();
  const b = await open(() => httpErr(403, 'thread_not_allowed')); await b.el.click('draft'); assert.match(b.el.html('cdraft'), /could not open this chat/); assert.doesNotMatch(b.el.html('cdraft'), /Only owner and admin/); b.env.X.unmount();
});

test('OD3 Change opens "Answer which ones?": last 4 guest messages, answered ones ticked, "Draft for N" sends their ids', async () => {
  const hist = [G('One', 80), G('Two', 70), B('Noted.', 65), Q1, Q2, Q3, G('Last one', 10)];
  let n = 0; const m = await open(() => (n++ ? reply([Q1, Q2, Q3]) : reply([Q1, Q2])), hist);
  await m.el.click('draft'); await m.el.click('change');
  const s = m.el.html('sheet'); assert.match(s, />Answer which ones\?</); assert.match(s, /Ticked = needs an answer\. Change it if Cassy got it wrong\./);
  assert.equal((s.match(/type="checkbox"/g) || []).length, 4); assert.equal((s.match(/ checked/g) || []).length, 2); assert.doesNotMatch(s, /Answer: Two/, 'only the last four'); assert.match(s, /Draft for 2</);
  await tickPick(m, 2, true); assert.match(m.el.html('sheet'), /Draft for 3</);
  await m.el.click('redraft');
  assert.deepEqual(m.bodies()[1], { psid: PSID, answer_ids: [idOf(Q1), idOf(Q2), idOf(Q3)] });
  assert.ok(m.el.button('pick', 0)); assert.match(m.el.html('cdraft'), /\+ 2 more/); assert.equal(m.el.html('sheet'), ''); m.env.X.unmount();
});
test('OD3 nothing ticked: Draft for 0 is disabled; closing the list keeps the draft', async () => {
  const m = await open(() => reply([Q2])); await m.el.click('draft'); await m.el.click('change'); await tickPick(m, 1, false);
  assert.match(m.el.button('redraft'), / disabled/); await m.el.click('sheet-x'); assert.equal(m.el.html('sheet'), ''); assert.ok(m.el.button('pick', 0)); m.env.X.unmount();
});
test('OD3 ids follow the server: repeats get -2, only the last 6 non-empty of the last 8 turns count, text is cut at 500', async () => {
  const dup = G('ok po', 12), long = G('x'.repeat(700), 11), last = G('f', 9);
  const hist = [G('a', 99), G('b', 98), G('c', 97), G('d', 96), G('e', 95), G('', 50), dup, Object.assign({}, dup), long, last];
  const ids = [idOf(dup), idOf(dup, 2), idOf(long), idOf(last)];
  const m = await open(() => reply([], { answers: ids, guest_text: ['ok po', 'ok po', 'x'.repeat(500), 'f'].join('\n') }), hist);
  await m.el.click('draft'); assert.ok(m.el.button('pick', 0), 'the server ids are recognised'); await m.el.click('change'); await m.el.click('redraft');
  assert.deepEqual(m.bodies()[1].answer_ids, ids); m.env.X.unmount();
});

test('OD4 thanks only: the code-written closer; "Use closer" only fills the box, Review and send stays two-step', async () => {
  const m = await open(() => quiet('ack')); await m.el.click('draft');
  assert.match(foot(m), /Thanks only · suggested closer<\/span>You are very welcome, Honey\. We are here if you need anything\./);
  assert.ok(m.el.button('usecloser')); assert.equal(m.el.button('draft'), null); assert.equal(m.el.boxText(), '');
  await m.el.click('usecloser'); assert.equal(m.el.boxText(), 'You are very welcome, Honey. We are here if you need anything.');
  await m.el.click('usecloser'); assert.equal(m.el.boxText().match(/You are very welcome/g).length, 1, 'a second tap does not repeat it');
  assert.equal(m.sent(), 0); assert.equal(m.el.html('sheet'), ''); await m.el.click('review'); assert.match(m.el.html('sheet'), /Check before you send/); assert.equal(m.sent(), 0); m.env.X.unmount();
});
test('OD4 the closer keeps typed text, and a new guest message takes the closer away', async () => {
  const m = await open(() => quiet('ack')); await m.el.type('Hi po.'); await m.el.click('draft'); await m.el.click('usecloser');
  assert.match(m.el.boxText(), /^Hi po\.\n\nYou are very welcome/);
  m.setHistory(HIST.concat([G('What is the Wi-Fi?', 1)])); await m.el.click('refresh');
  assert.equal(m.el.button('usecloser'), null); assert.ok(m.el.button('draft')); m.env.X.unmount();
});
test('OD4 closer parity with the cleaner screen (same words)', () => {
  const win = {}; vm.runInNewContext(fs.readFileSync(new URL('../inbox/X_limited.js', import.meta.url), 'utf8'), { window: win, console, setTimeout, clearTimeout, setInterval, clearInterval, Date });
  const { X } = load();
  for (const r of [{ first_name: 'Honey', stay: 'staying' }, { first_name: 'Ken', stay: 'left' }, { first_name: '', stay: 'arriving' }]) assert.equal(X.lib.closerText(r), win.X_Limited.lib.closerText(r));
  assert.equal(X.lib.closerText({ first_name: 'Ken' }), 'You are very welcome, Ken. We are here if you need anything.'); // unknown stay: no "welcome home"
});

test('OD5 our turn is last and no handoff is open: "Guest has your reply" and "Draft anyway" forces the last guest turn', async () => {
  const m = await open(() => reply([Q3]), HIST.concat([B('You are welcome.', 5)]));
  assert.match(foot(m), /class="CI_state" role="status">.*Guest has your reply</); assert.match(foot(m), /Draft anyway/);
  await m.el.click('draft'); assert.deepEqual(m.bodies(), [{ psid: PSID, answer_ids: [idOf(Q3)] }]); assert.ok(m.el.button('pick', 0)); m.env.X.unmount();
});
test('OD5 an open handoff keeps "Cassy draft" with no status line', async () => {
  const m = await open(() => reply([Q3]), HIST.concat([B('Let me ask the host.', 5)]), { handoffs: [openHandoff()] });
  assert.doesNotMatch(foot(m), /Guest has your reply|Draft anyway/); assert.match(foot(m), /Cassy draft</); m.env.X.unmount();
});
test('OD5 need none from the server shows the same status; the next tap forces the last guest turn', async () => {
  let n = 0; const m = await open(() => (n++ ? reply([Q3], { need: 'none' }) : quiet('none')));
  await m.el.click('draft'); assert.match(foot(m), /Guest has your reply/); assert.match(foot(m), /Draft anyway/); assert.equal(m.el.button('pick', 0), null);
  await m.el.click('draft'); assert.deepEqual(m.bodies()[1], { psid: PSID, answer_ids: [idOf(Q3)] }); assert.ok(m.el.button('pick', 0), 'a forced draft is shown even when need stays none'); m.env.X.unmount();
});
test('OD5 a closed reply window keeps the draft button disabled', async () => {
  const m = await open(() => reply([Q3]), [G('Old question', 9 * 24 * 60), B('Answered.', 9 * 24 * 60 - 5)]);
  assert.match(m.el.button('draft'), / disabled/); m.env.X.unmount();
});

test('OD6 Templates (Messenger): hands over the first name only, goes to from-inbox, and the unsent text is still there after Back', async () => {
  const env = load();
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: thread({ guest_name: 'Reyes, Honey Mae' }), error: null }) } });
  const m = await mountIt(env, c, { sub: PSID }); await m.el.type('Half a reply'); await m.el.click('tpl');
  assert.deepEqual(m.navs, ['#templates/from-inbox/' + PSID]);
  const x = plain(env.sandbox.window.T_TplCtx); assert.equal(x.first_name, 'Honey'); assert.equal(x.channel, 'messenger'); assert.equal(x.checkin_date, null); assert.equal(x.checkout_date, null);
  env.X.unmount(); const back = await mountIt(env, c, { sub: PSID }); assert.equal(back.el.boxText(), 'Half a reply'); env.X.reset(); assert.equal(env.sandbox.window.T_TplCtx, null); env.X.unmount();
});
test('OD6 Templates (Guide): name and dates from the thread; Back target is the guide thread; no Payment button anywhere', async () => {
  const env = load(); const GID = '11111111-1111-4111-8111-111111111111';
  const row = { id: GID, guest_label: 'Ana', channel: 'direct', status: 'open', checkin_date: '2026-10-18', checkout_date: '2026-10-20', unread: 0 };
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [], error: null }), staff_guide_threads_v1: () => ({ data: [row], error: null }), staff_guide_thread_v1: () => ({ data: { thread: row, messages: [{ id: 'm1', from: 'guest', body: 'What time is check-in?', at: iso(20) }] }, error: null }) } });
  const m = await mountIt(env, c, { sub: 'guide:' + GID }); await settle(); await m.el.click('tpl');
  assert.deepEqual(m.navs, ['#templates/from-inbox/guide%3A' + GID]);
  const x = plain(env.sandbox.window.T_TplCtx); assert.deepEqual([x.first_name, x.checkin_date, x.checkout_date, x.channel], ['Ana', '2026-10-18', '2026-10-20', 'guide']);
  assert.doesNotMatch(m.el.all(), /Payment/); assert.ok(m.el.button('gsend')); env.X.unmount();
});
test('OD6 the Templates Back button returns to the inbox thread', () => {
  const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const expr = /back: (LC_backTo\(key, sub\) \|\| \(m\.tab \? '' : [^\n]*?'#home'\)) \}\)/.exec(src)[1], fn = /  function LC_backTo\(key, sub\) \{[\s\S]*?\n  \}/.exec(src)[0];
  const back = (key, sub) => vm.runInNewContext(fn + '\n' + expr, { m: {}, key, sub });
  // 3.11.0 (boards ChatAfter, GuestAfter): one level up inside the Inbox and the guests
  for (const [k, s, to] of [['inbox', '', '#home'], ['inbox', 'guide', '#home'], ['inbox', 'demo-psid', '#inbox'], ['inbox', 'guide:x', '#inbox/guide'], ['inbox', 'airbnb:x', '#inbox/airbnb'], ['guests', '', '#home'], ['guests', 'g1', '#guests'], ['guests', 'g1/notes', '#guests/g1'], ['unlock', 'settings', '#unlock']]) assert.equal(back(k, s), to, k + '/' + s);
  assert.equal(back('templates', 'from-inbox/demo-psid'), '#inbox/demo-psid');
  assert.equal(back('templates', 'from-inbox/guide%3Aabc'), '#inbox/guide%3Aabc');
  assert.equal(back('templates', 'from-limited/a%3Aken'), '#limited/a%3Aken');
  assert.equal(back('templates', 'from-inbox/../x'), '#home');
  assert.match(src, /inbox: +\{ src: 'inbox\/X_inbox\.js', +css: \['inbox\/X_inbox\.css', 'inbox\/X_limited\.css'\]/);
});
