// 3.4.82 (contract 6): "Answered at ..." notice in the Messenger thread and the re-read on Send. Frozen clock, live (not demo) path with a recording fake client; demo tests at the end.
// Frozen clock = 2026-10-14 12:00 pm Manila. Every guest name and message is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, mkClient, httpErr, load, iso, PSID, listRow, thread, openHandoff, mountIt } from './X_harness.mjs';

const SIGN = '\n\n— Sample Host, Cascade Hideaway';
const hostTurn = (agoMin, text = 'We can do 10 am.') => ({ role: 'bot', text: text + SIGN, at: iso(agoMin) });
const guest = (agoMin, text = 'Is early check-in possible?') => ({ role: 'guest', text, at: iso(agoMin) });
const T = (o) => thread(Object.assign({ history: [guest(30)] }, o));
const NOTICE = /Read that reply before you send yours\./;

// the server side: a thread answer that can change between reads, and a host-reply that can fail
function world(first, o = {}) {
  const st = { thread: first, reads: 0, sends: [] };
  const c = mkClient({
    rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => { st.reads++; const r = typeof st.thread === 'function' ? st.thread(st.reads) : st.thread; return r && r.__err ? { data: null, error: r.__err } : { data: r, error: null }; } },
    fn: { 'host-reply': (b) => { st.sends.push(b); return o.send ? o.send(b, st) : { data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }; } }
  });
  return { st, c };
}
const hostCalls = (c) => c.calls.filter((x) => x[0] === 'fn' && x[1] === 'host-reply');
const threadReads = (c) => c.calls.filter((x) => x[0] === 'rpc' && x[1] === 'concierge_thread_v1').length;
const scrim = (el) => { const t = { disabled: false, getAttribute: (k) => (k === 'data-xa' ? 'sheet-x' : null) }; t.closest = () => t; return el.emit('click', { target: t, preventDefault() {} }); }; // the dark area behind the sheet
async function review(env, c, text = 'We will check.') { const m = await mountIt(env, c, { sub: PSID }); await m.el.type(text); assert.equal(await m.el.click('review'), true); return m; }

test('S1 old server: no last_host_at, no host turn, no answered handoff: no notice, Send goes straight', async () => {
  const env = load(); const { c } = world(T());
  const m = await review(env, c);
  assert.ok(!NOTICE.test(m.el.all()), 'no notice');
  await m.el.click('send');
  assert.equal(hostCalls(c).length, 1); assert.ok(!m.el.button('send-anyway'));
  env.X.unmount();
});

test('S2 Page reply (last_host_at only): notice near Send; a press on Send shows Read reply as the Messenger link plus Send anyway; nothing sent until Send anyway', async () => {
  const env = load(); const { c } = world(T({ last_host_at: iso(10) }));
  const m = await mountIt(env, c, { sub: PSID }); await m.el.type('We will check.');
  const foot = m.el.html('cfoot');
  assert.match(foot, /<b>Answered at 11:50 am<\/b>/); assert.match(foot, NOTICE); assert.match(foot, /role="status"/);
  await m.el.click('review');
  assert.equal(await m.el.click('send'), true);
  const sheet = m.el.html('sheet');
  assert.equal(hostCalls(c).length, 0, 'nothing sent yet');
  assert.match(sheet, /<b>Answered at 11:50 am<\/b>/); assert.match(sheet, NOTICE);
  assert.match(sheet, /<a class="btn btn-secondary X_btn" data-xa="read-reply" href="https:\/\/www\.facebook\.com\/messages\/t\/demo-psid"/, 'reply is not in the history: the thread link');
  assert.ok(!m.el.button('send'), 'the sheet send button is replaced, not added to');
  assert.ok(!m.el.button('edit'), 'Edit is replaced too (one pair of buttons)');
  assert.match(sheet, /X_two2/); assert.ok(m.el.button('send-anyway'));
  await m.el.click('send-anyway');
  assert.equal(hostCalls(c).length, 1); assert.deepEqual(hostCalls(c)[0][2], { action: 'send', psid: PSID, text: 'We will check.' });
  env.X.unmount();
});

test('S3 host turn in the history: Read reply is a button, closes the sheet, sends nothing, and the turn carries the scroll target', async () => {
  const env = load(); const { c } = world(T({ history: [guest(30), hostTurn(10)] }));
  const m = await review(env, c);
  assert.match(m.el.html('cfoot'), /Answered at 11:50 am/);
  assert.match(m.el.html('msgs'), /<li class="X_msg X_host" id="X_ans" tabindex="-1">/);
  assert.equal((m.el.html('msgs').match(/id="X_ans"/g) || []).length, 1);
  await m.el.click('send');
  assert.ok(m.el.button('read-reply'), 'a button, not a link');
  await m.el.click('read-reply');
  assert.equal(m.el.html('sheet'), ''); assert.equal(hostCalls(c).length, 0);
  env.X.unmount();
});

test('S3b a handoff answered by a person counts (status sent, resolved_by, resolved_at); a dismissed one does not', async () => {
  const { X } = load(); const L = X.lib;
  const g = guest(30), sent = { id: 'h', status: 'sent', resolved_by: 'Sample Host', resolved_at: iso(12), created_at: iso(29) };
  assert.equal(L.answeredOf({ history: [g], handoffs: [sent] }).at, new Date(NOW - 12 * 60000).toISOString());
  assert.equal(L.answeredOf({ history: [g], handoffs: [Object.assign({}, sent, { status: 'dismissed' })] }), null);
  assert.equal(L.answeredOf({ history: [g], handoffs: [Object.assign({}, sent, { resolved_by: null })] }), null);
  assert.equal(L.answeredOf({ history: [g], human_until: new Date(NOW + 86400000).toISOString(), handoffs: [] }), null, 'never guessed from human_until');
  // the newest of the three wins; a Page reply newer than a host turn in the history is not "in history"
  const a = L.answeredOf({ history: [g, hostTurn(20)], last_host_at: iso(10), handoffs: [sent] });
  assert.equal(a.at, new Date(NOW - 10 * 60000).toISOString()); assert.equal(a.inHistory, false);
  assert.equal(L.answeredOf({ history: [g, hostTurn(10)], last_host_at: iso(10), handoffs: [] }).inHistory, true);
  // at or after the last guest turn: equal counts, earlier does not; Cassy's own turn is not a host turn
  assert.ok(L.answeredOf({ history: [g], last_host_at: g.at }));
  assert.equal(L.answeredOf({ history: [g], last_host_at: iso(31) }), null);
  assert.equal(L.answeredOf({ history: [g, { role: 'bot', text: 'Cassy says hi', at: iso(5) }] }), null);
  assert.equal(L.answeredOf({ history: [g], last_host_at: 'not a date' }), null);
});

test('S3c the words: today "Answered at 8:05 am", another day "Answered Dec 3, 8:05 am" (Manila time)', () => {
  const { X } = load(); const f = X.lib.fmtAnswered;
  const dec3 = Date.parse('2026-12-03T00:05:00Z'), dec4 = Date.parse('2026-12-04T03:00:00Z');
  assert.equal(f(dec3, dec3 + 60000), 'Answered at 8:05 am');
  assert.equal(f(dec3, dec4), 'Answered Dec 3, 8:05 am');
  assert.equal(f(Date.parse('2026-12-03T15:59:00Z'), Date.parse('2026-12-03T16:01:00Z')), 'Answered Dec 3, 11:59 pm', 'one minute before Manila midnight, two minutes later is another day');
  assert.equal(f(NOW - 10 * 60000, NOW), 'Answered at 11:50 am');
});

test('S4 guest wrote after the reply: no notice, Send goes straight', async () => {
  const env = load(); const { c } = world(T({ history: [guest(40), hostTurn(20), guest(5, 'And a late flight too.')], last_host_at: iso(20) }));
  const m = await review(env, c);
  assert.ok(!NOTICE.test(m.el.all()));
  await m.el.click('send'); assert.equal(hostCalls(c).length, 1); env.X.unmount();
});

test('S5 re-read on send: the thread looked unanswered when opened, someone answered since: the press re-reads and asks; no send', async () => {
  const env = load(); const { st, c } = world(T());
  const m = await review(env, c);
  assert.ok(!NOTICE.test(m.el.html('cfoot')), 'not answered when opened');
  const before = threadReads(c);
  st.thread = T({ last_host_at: iso(2) });
  await m.el.click('send');
  assert.equal(threadReads(c), before + 1, 'exactly one re-read');
  assert.equal(hostCalls(c).length, 0); assert.match(m.el.html('sheet'), /Answered at 11:58 am/); assert.ok(m.el.button('send-anyway'));
  assert.match(m.el.html('cfoot'), /Answered at 11:58 am/, 'the notice near Send follows the fresh read');
  env.X.unmount();
});

test('S6 asked once per answeredAt value: after Read reply, Send goes through; a newer reply asks again; closing the sheet counts as asked', async () => {
  const env = load(); const { st, c } = world(T({ history: [guest(30), hostTurn(10)] }));
  const m = await review(env, c);
  await m.el.click('send'); assert.ok(m.el.button('send-anyway')); await m.el.click('read-reply');
  await m.el.click('review'); await m.el.click('send');
  assert.equal(hostCalls(c).length, 1, 'same answeredAt: asked already, so it sends');
  env.X.unmount();
  // closing the sheet by the scrim (sheet-x) after the question also counts; then a newer value asks again
  const env3 = load(); const w3 = world(T({ last_host_at: iso(10) }));
  const m3 = await review(env3, w3.c);
  await m3.el.click('send'); assert.ok(m3.el.button('send-anyway'));
  await scrim(m3.el); assert.equal(m3.el.html('sheet'), '');
  await m3.el.click('review'); await m3.el.click('send');
  assert.equal(hostCalls(w3.c).length, 1, 'second press on the same value sends');
  env3.X.unmount();
  const env4 = load(); const w4 = world(T({ last_host_at: iso(10) }));
  const m4 = await review(env4, w4.c);
  await m4.el.click('send'); assert.ok(m4.el.button('send-anyway'));
  w4.st.thread = T({ last_host_at: iso(3) });
  await scrim(m4.el); await m4.el.click('review'); await m4.el.click('send');
  assert.equal(hostCalls(w4.c).length, 0, 'a newer value is asked about again'); assert.match(m4.el.html('sheet'), /Answered at 11:57 am/);
  env4.X.unmount(); void st;
});

test('S7 own reply does not trigger it for the next message (server time later or earlier than the phone clock)', async () => {
  for (const skew of [-3000, 5000, 60000]) {
    const env = load(); let sent = false;
    const { c } = world(null, { send: (b) => { sent = true; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }; } });
    // the thread answer depends on whether our send happened
    const wr = world((n) => (sent ? T({ history: [guest(30), { role: 'bot', text: 'We will check.' + SIGN, at: new Date(NOW + skew).toISOString() }], last_host_at: new Date(NOW + skew).toISOString() }) : T()), { send: (b) => { sent = true; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }; } });
    const m = await review(env, wr.c);
    await m.el.click('send'); assert.equal(hostCalls(wr.c).length, 1);
    assert.ok(!NOTICE.test(m.el.all()), 'no notice after our own reply, skew ' + skew);
    await m.el.type('And one more thing.'); assert.equal(await m.el.click('review'), true);
    await m.el.click('send');
    assert.equal(hostCalls(wr.c).length, 2, 'the next message goes straight, skew ' + skew); assert.ok(!m.el.button('send-anyway'));
    env.X.unmount();
  }
});

test('S8 a failed re-read keeps today: send allowed (error, throw, timeout-style null)', async () => {
  for (const mode of ['error', 'throw']) {
    const env = load();
    const st = { n: 0 };
    const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => { st.n++; if (st.n === 1) return { data: T({ last_host_at: iso(10) }), error: null }; if (mode === 'throw') throw new Error('boom'); return { data: null, error: { message: 'failed to fetch' } }; } },
      fn: { 'host-reply': (b) => ({ data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }) } });
    const m = await review(env, c);
    assert.match(m.el.html('cfoot'), /Answered at 11:50 am/, 'the passive notice stays from the last good read');
    await m.el.click('send');
    assert.equal(hostCalls(c).length, 1, mode + ': the send went on');
    assert.ok(!m.el.button('send-anyway'));
    env.X.unmount();
  }
});

test('S9 uncertain-send path unchanged: a dropped answer warns "Check Messenger", sends once, and no notice sheet appears', async () => {
  const env = load();
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: T(), error: null }) }, fn: { 'host-reply': () => { throw new Error('failed to fetch'); } } });
  const m = await review(env, c);
  await m.el.click('send');
  assert.match(m.el.html('cmsg'), /may have been sent\. Check Messenger before sending again\./);
  assert.equal(m.el.html('sheet'), ''); assert.equal(hostCalls(c).length, 1); assert.ok(!/Answered/.test(m.el.all()));
  env.X.unmount();
});

test('S10 role refusal: the re-read is refused, no notice, the send goes on and the server refusal words show', async () => {
  const env = load(); let n = 0;
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => { n++; return n === 1 ? { data: T(), error: null } : { data: null, error: { code: '42501', message: 'staff_access_denied' } }; } },
    fn: { 'host-reply': () => httpErr(403, 'staff_access_denied') } });
  const m = await review(env, c);
  await m.el.click('send');
  assert.equal(hostCalls(c).length, 1);
  assert.match(m.el.html('cmsg'), /Only an owner or admin can reply to guests from here\. Nothing was sent\./);
  assert.ok(!/Answered/.test(m.el.all()));
  env.X.unmount();
});

test('S11 no change to limited roles: a non-owner never reaches the composer (list refused), so the notice cannot show', async () => {
  const env = load();
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: null, error: { code: '42501', message: 'staff_access_denied' } }), concierge_thread_v1: () => ({ data: null, error: { code: '42501', message: 'staff_access_denied' } }) } });
  const m = await mountIt(env, c, { sub: PSID, role: 'staff' });
  assert.ok(!/Answered/.test(m.el.all())); env.X.unmount();
});

test('S12 window closed: the composer is off, so the notice is not drawn there', async () => {
  const env = load(); const { c } = world(T({ history: [guest(60 * 24 * 9), hostTurn(60 * 24 * 8)] }));
  const m = await mountIt(env, c, { sub: PSID });
  assert.ok(!NOTICE.test(m.el.html('cfoot'))); env.X.unmount();
});

test('S13 text of a Page reply is never needed: the notice carries no guest or host text', async () => {
  const env = load(); const { c } = world(T({ history: [guest(30, '<img src=x onerror=alert(1)>'), hostTurn(10, '<b>x</b>')] }));
  const m = await mountIt(env, c, { sub: PSID });
  assert.ok(!/<img src=x/.test(m.el.html('cfoot')) && !/<b>x<\/b>/.test(m.el.html('cfoot')) && !/<img src=x/.test(m.el.html('msgs')));
  env.X.unmount();
});

// ---- demo mode: the states can be seen without a server
test('S14 demo: Sample Guest K (host reply in the history) and J (a reply typed in Facebook) show the notice; the send sheet asks', async () => {
  const env = load();
  for (const [sub, link] of [['demo-11', false], ['demo-10', true]]) {
    const m = await mountIt(env, null, { demo: true, sub }); await m.el.type('Thank you, see you soon.');
    assert.match(m.el.html('cfoot'), /<b>Answered at 11:(35|40) am<\/b>/, sub);
    await m.el.click('review'); await m.el.click('send');
    assert.match(m.el.html('sheet'), NOTICE, sub); assert.ok(m.el.button('send-anyway'));
    assert.equal(!!m.el.button('read-reply'), !link, sub + ': button when the reply is in the history, link when it is not');
    await m.el.click('send-anyway');
    assert.ok(!NOTICE.test(m.el.html('cfoot')), sub + ': our own reply does not raise it again');
    env.X.unmount();
  }
});
test('S15 demo: Sample Guest C shows the other-day form', async () => {
  const env = load(); const m = await mountIt(env, null, { demo: true, sub: 'demo-3' });
  assert.match(m.el.html('cfoot'), /<b>Answered Oct 13, 7:00 am<\/b>/); env.X.unmount();
});
