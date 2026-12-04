// 3.4.82 (contract 6): "Answered at ..." notice in the Messenger thread and the re-read on Send. Frozen clock, live (not demo) path with a recording fake client; demo tests at the end.
// Frozen clock = 2026-10-14 12:00 pm Manila. Every guest name and message is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOW, settle, mkClient, httpErr, load, iso, PSID, listRow, thread, openHandoff, mountIt } from './X_harness.mjs';

const SIGN = '\n\n— Sample Host, Cascade Hideaway';
const hostTurn = (agoMin, text = 'We can do 10 am.') => ({ role: 'bot', text: text + SIGN, at: iso(agoMin) });
const guest = (agoMin, text = 'Is early check-in possible?') => ({ role: 'guest', text, at: iso(agoMin) });
const T = (o) => thread(Object.assign({ history: [guest(30)] }, o));
const later = (env, ms = 1000) => env.X._setClock(() => NOW + ms); // time passes: the 500 ms guard after the notice
const NOTICE = /Read that reply before you send yours\./;

// the server side: a thread answer that can change between reads, and a host-reply that can fail
function world(first, o = {}) {
  const st = { thread: first, reads: 0, sends: [] };
  const c = mkClient({
    rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => { st.reads++; const r = typeof st.thread === 'function' ? st.thread(st.reads) : st.thread; if (r && typeof r.then === 'function') return r; return r && r.__err ? { data: null, error: r.__err } : { data: r, error: null }; } },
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
  later(env); await m.el.click('send-anyway');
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

test('S7 own reply (sent_at equals its turn) does not trigger it for the next message, whatever the phone clock says (server time later or earlier than the phone)', async () => {
  for (const skew of [-3000, 5000, 60000]) {
    const env = load(); let sent = false;
    const wr = world((n) => (sent ? T({ history: [guest(30), { role: 'bot', text: 'We will check.' + SIGN, at: new Date(NOW + skew).toISOString() }], last_host_at: new Date(NOW + skew).toISOString() }) : T()), { send: (b) => { sent = true; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN, sent_at: new Date(NOW + skew).toISOString() }, error: null }; } });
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
    env.X._setClock(() => NOW);
    const m = await mountIt(env, null, { demo: true, sub }); await m.el.type('Thank you, see you soon.');
    assert.match(m.el.html('cfoot'), /<b>Answered at 11:(35|40) am<\/b>/, sub);
    await m.el.click('review'); await m.el.click('send');
    assert.match(m.el.html('sheet'), NOTICE, sub); assert.ok(m.el.button('send-anyway'));
    assert.equal(!!m.el.button('read-reply'), !link, sub + ': button when the reply is in the history, link when it is not');
    later(env); await m.el.click('send-anyway');
    assert.ok(!NOTICE.test(m.el.html('cfoot')), sub + ': our own reply does not raise it again');
    env.X.unmount();
  }
});
test('S15 demo: Sample Guest C shows the other-day form', async () => {
  const env = load(); const m = await mountIt(env, null, { demo: true, sub: 'demo-3' });
  assert.match(m.el.html('cfoot'), /<b>Answered Oct 13, 7:00 am<\/b>/); env.X.unmount();
});

// ---- audit r1 fixes (each was written red against 80005eae)
const boxOff = (m) => /<textarea[^>]* disabled/.test(m.el.html('ctext'));
const free = (m) => !boxOff(m) && !/data-xa="noreply"[^>]* disabled/.test(m.el.all()) && !/data-xa="tpl"[^>]* disabled/.test(m.el.html('cfoot')) && !/aria-busy="true"/.test(m.el.html('sheet'));
const esc = (el) => el.emit('keydown', { key: 'Escape', preventDefault() {} });

test('R1 finding 1: after the notice the box is free again, whether the sheet closes by Read reply, the dark area or Escape (and Edit / Send anyway are not needed to unlock it)', async () => {
  for (const how of ['read', 'scrim', 'escape']) {
    const env = load(); const { c } = world(T({ history: [guest(30), hostTurn(10)], handoffs: [openHandoff()] }));
    const m = await review(env, c); await m.el.click('send');
    assert.ok(m.el.button('send-anyway'), how);
    if (how === 'read') await m.el.click('read-reply'); else if (how === 'scrim') await scrim(m.el); else await esc(m.el);
    assert.equal(m.el.html('sheet'), '', how); assert.equal(boxOff(m), false, how + ': the box is not disabled'); assert.ok(free(m), how + ': nothing stays locked');
    assert.equal(hostCalls(c).length, 0, how);
    env.X.unmount();
  }
});

test('R2 finding 1: a re-read that hangs: the send goes on after the timeout and the box ends free; the dark area is ignored while it checks (the box stays locked, then ends free)', async () => {
  const env = load(); let n = 0;
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => (++n === 1 ? { data: T(), error: null } : new Promise(() => {})) }, fn: { 'host-reply': (b) => ({ data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }) } });
  env.X._setRpcTimeout(40);
  const m = await review(env, c); await m.el.click('send');
  await new Promise((r) => setTimeout(r, 120)); await settle();
  assert.equal(hostCalls(c).length, 1, 'a hung re-read does not block the send'); assert.ok(free(m));
  env.X.unmount();
  // the dark area during Checking is ignored (busy): the one send still happens and the box ends free
  const env2 = load(); let n2 = 0; const c2 = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => (++n2 === 1 ? { data: T(), error: null } : new Promise(() => {})) }, fn: { 'host-reply': () => ({ data: { ok: true }, error: null }) } });
  env2.X._setRpcTimeout(40);
  const m2 = await review(env2, c2); await m2.el.click('send'); assert.ok(boxOff(m2), 'locked while checking');
  await scrim(m2.el);
  await new Promise((r) => setTimeout(r, 120)); await settle();
  assert.equal(hostCalls(c2).length, 1, 'ignored while busy: one send'); assert.ok(free(m2), 'and the box is free');
  env2.X.unmount();
});

test('R3 finding 3: only the handoff seen and ticked when the sheet opened is sent, and only while it is still open', async () => {
  const mk = (first, second) => { const env = load(); let n = 0; const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: ++n === 1 ? first : second, error: null }) }, fn: { 'host-reply': (b) => ({ data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }) } }); return { env, c }; };
  const smoke = [guest(30), guest(0.1, 'There is smoke!')];
  // P1: 'old' was reviewed, an urgent NEW opened during the re-read: old goes, NEW is not touched
  let w = mk(T({ handoffs: [openHandoff({ id: 'old' })] }), T({ history: smoke, handoffs: [openHandoff({ id: 'old' }), openHandoff({ id: 'NEW', risk: 'urgent', created_at: iso(0.05) })] }));
  let m = await review(w.env, w.c); await m.el.click('send');
  assert.equal(hostCalls(w.c)[0][2].handoff_id, 'old'); w.env.X.unmount();
  // P1b: none open at review: no handoff_id even though NEW opened
  w = mk(T(), T({ history: smoke, handoffs: [openHandoff({ id: 'NEW', created_at: iso(0.05) })] }));
  m = await review(w.env, w.c); assert.ok(!/X_chk/.test(m.el.html('cfoot')), 'no tick box was shown'); await m.el.click('send');
  assert.equal('handoff_id' in hostCalls(w.c)[0][2], false); w.env.X.unmount();
  // reviewed one is no longer open in the re-read: left out (never the new one)
  w = mk(T({ handoffs: [openHandoff({ id: 'old' })] }), T({ history: smoke, handoffs: [openHandoff({ id: 'old', status: 'sent', resolved_by: 'X', resolved_at: iso(0.2) }), openHandoff({ id: 'NEW', created_at: iso(0.05) })] }));
  m = await review(w.env, w.c); await m.el.click('send');
  assert.equal('handoff_id' in hostCalls(w.c)[0][2], false); w.env.X.unmount();
  // unticked stays unticked
  w = mk(T({ handoffs: [openHandoff({ id: 'old' })] }), T({ handoffs: [openHandoff({ id: 'old' })] }));
  m = await mountIt(w.env, w.c, { sub: PSID }); await m.el.type('We will check.'); await m.el.tick(false); await m.el.click('review');
  assert.ok(!/also marks the open handoff/.test(m.el.html('sheet'))); await m.el.click('send');
  assert.equal('handoff_id' in hostCalls(w.c)[0][2], false); w.env.X.unmount();
});

const ours = (atMs, text = 'We will check.') => ({ role: 'bot', text: text + SIGN, at: new Date(atMs).toISOString() });
test('R4 an uncertain own send (504, then a timeout) found on the next read: the box says it was sent; no sent_at, so the next message asks once and then goes on', async () => {
  for (const how of ['504', 'timeout']) {
    const env = load(); let sent = false, n = 0;
    const w = world(() => T(sent ? { history: [guest(30), ours(NOW + 500)], last_host_at: new Date(NOW + 500).toISOString() } : {}), { send: (b) => { sent = true; if (n++) return { data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }; return how === '504' ? httpErr(504) : new Promise(() => {}); } });
    if (how === 'timeout') env.X._setRpcTimeout(40);
    const m = await review(env, w.c); await m.el.click('send');
    if (how === 'timeout') { await new Promise((r) => setTimeout(r, 120)); await settle(); }
    assert.match(m.el.html('cmsg'), /Your reply is in the conversation, so it was sent\./, how);
    w.st.sends.length = 0;
    await m.el.type('And one more thing.'); await m.el.click('review'); await m.el.click('send');
    assert.equal(w.st.sends.length, 0, how + ': asks'); assert.ok(m.el.button('send-anyway'), how);
    later(env); await m.el.click('send-anyway'); assert.equal(w.st.sends.length, 1, how + ': then sends');
    env.X.unmount();
  }
});

test('R5 findings 5 and 6: a co-host who answers after our send still raises the notice (read after leaving; reply 20 s after ours; phone clock 10 minutes fast)', async () => {
  // P3: send, leave before the read returns, come back an hour later: guest wrote, a co-host answered
  let env = load(); let phase = 0;
  let w = world(() => (phase === 0 ? T() : phase === 1 ? new Promise(() => {}) : T({ history: [guest(30), ours(NOW), guest(-30, 'new question'), ours(NOW + 40 * 60000, 'Different words entirely')], last_host_at: new Date(NOW + 40 * 60000).toISOString() })), { send: (b) => { phase = 1; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }; } });
  let m = await review(env, w.c); await m.el.click('send'); env.X.unmount(); phase = 2; env.X._setClock(() => NOW + 60 * 60000);
  let m2 = await mountIt(env, w.c, { sub: PSID }); await m2.el.type('x');
  assert.match(m2.el.html('cfoot'), NOTICE, 'P3 notice is drawn'); await m2.el.click('review'); await m2.el.click('send');
  assert.equal(w.st.sends.length, 1, 'P3 the second send waited'); assert.ok(m2.el.button('send-anyway')); env.X.unmount();
  // P10: the first read after our send holds our turn and a co-host turn 20 s later
  env = load(); phase = 0;
  w = world(() => (phase === 0 ? T() : T({ history: [guest(30), ours(NOW + 1000), ours(NOW + 21000, 'Co-host here')], last_host_at: new Date(NOW + 21000).toISOString() })), { send: (b) => { phase = 1; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN, sent_at: new Date(NOW + 1000).toISOString() }, error: null }; } });
  m = await review(env, w.c); await m.el.click('send');
  assert.match(m.el.html('cfoot'), /Answered at 12:00 pm/, 'P10 the later answer is not taken as ours'); env.X.unmount();
  // P4: the phone is 10 minutes fast (server turn at NOW - 10 min); a co-host answers 5 minutes after ours
  env = load(); phase = 0; const s = -10 * 60000;
  w = world(() => (phase === 0 ? T({ history: [guest(40)] }) : phase === 1 ? T({ history: [guest(40), ours(NOW + s)], last_host_at: new Date(NOW + s).toISOString() }) : T({ history: [guest(40), ours(NOW + s), guest(8, 'again?'), ours(NOW + s + 5 * 60000, 'Co-host answer')], last_host_at: new Date(NOW + s + 5 * 60000).toISOString() })), { send: (b) => { phase = 1; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN, sent_at: new Date(NOW + s).toISOString() }, error: null }; } });
  m = await review(env, w.c); await m.el.click('send'); assert.ok(!NOTICE.test(m.el.all()), 'P4 our own reply: no notice'); phase = 2;
  await m.el.type('x'); await m.el.click('review'); await m.el.click('send');
  assert.equal(w.st.sends.length, 1, 'P4 asked, not sent'); assert.ok(m.el.button('send-anyway')); env.X.unmount();
});

test('R6 sent_at is the only way a turn is ours: with it the send is known, a last_host_at near it is not enough, without it one needless ask', async () => {
  const run = async (sendData, hostAt) => {
    const env = load(); let phase = 0;
    const w = world(() => (phase === 0 ? T() : T({ history: [guest(30), ours(hostAt)], last_host_at: new Date(hostAt).toISOString() })), { send: (b) => { phase = 1; return { data: Object.assign({ ok: true, recorded: true, sent_text: b.text + SIGN }, sendData), error: null }; } });
    const m = await review(env, w.c); await m.el.click('send'); const shown = NOTICE.test(m.el.html('cfoot')); env.X.unmount(); return shown;
  };
  assert.equal(await run({}, NOW + 2000), true, 'no sent_at: not adopted (a needless ask is fine)');
  assert.equal(await run({ sent_at: new Date(NOW + 2000).toISOString() }, NOW + 2000), false, 'sent_at equals the turn: ours');
  assert.equal(await run({ sent_at: new Date(NOW + 2000).toISOString() }, NOW + 2001), true, '1 ms apart is another answer: equality only');
});

test('R7 finding 7: Send anyway is ignored for 500 ms after the notice appears; after that one tap sends once', async () => {
  const env = load(); const { c } = world(T({ history: [guest(30), hostTurn(10)] }));
  const m = await review(env, c); await m.el.click('send'); assert.ok(m.el.button('send-anyway'));
  await m.el.click('send-anyway'); assert.equal(hostCalls(c).length, 0, 'same instant: ignored');
  env.X._setClock(() => NOW + 499); await m.el.click('send-anyway'); assert.equal(hostCalls(c).length, 0, '499 ms: ignored');
  env.X._setClock(() => NOW + 500); await m.el.click('send-anyway'); await m.el.click('send-anyway').catch(() => {});
  assert.equal(hostCalls(c).length, 1, '500 ms: sends once'); env.X.unmount();
});

test('R8 finding 8: a poll that started before the press and finishes after it does not put older data back', async () => {
  const env = load(); let n = 0, rel;
  const { c } = world((k) => (k === 1 ? T() : k === 2 ? new Promise((r) => { rel = r; }) : T({ last_host_at: iso(2) })));
  const m = await mountIt(env, c, { sub: PSID }); await m.el.click('refresh'); await m.el.type('x'); await m.el.click('review'); await m.el.click('send');
  assert.match(m.el.html('cfoot'), NOTICE); assert.match(m.el.html('sheet'), NOTICE);
  rel({ data: T(), error: null }); await settle();
  assert.match(m.el.html('cfoot'), NOTICE, 'the notice near Send stays'); void n;
  env.X.unmount();
});

test('R9 finding 9: leaving while it says Checking sends nothing; on return the draft is there with one line saying so', async () => {
  const env = load(); let n = 0, rel;
  const { c } = world((k) => (++n && k === 1 ? T() : k === 2 ? new Promise((r) => { rel = r; }) : T()));
  const m = await review(env, c, 'keep me'); await m.el.click('send'); env.X.unmount();
  const m2 = await mountIt(env, c, { sub: PSID }); rel({ data: T(), error: null }); await settle();
  assert.equal(hostCalls(c).length, 0); assert.equal(m2.el.boxText(), 'keep me');
  assert.match(m2.el.html('cmsg'), /Your reply was not sent\. Your draft is here\./);
  env.X.unmount();
  const m3 = await mountIt(env, c, { sub: PSID }); assert.ok(!/Your reply was not sent/.test(m3.el.html('cmsg')), 'once'); env.X.unmount();
});

test('R10 finding 10: the sheet Tab trap includes links, so Read reply as a link is reachable', async () => {
  const seen = []; const node = (name) => ({ name, focus() { seen.push(name); } });
  const doc = { activeElement: null, addEventListener() {}, removeEventListener() {} };
  const env = load({ globals: { document: doc } }); const { c } = world(T({ last_host_at: iso(10) }));
  const m = await review(env, c); await m.el.click('send');
  const first = node('link'), last = node('send-anyway'); let sel = '';
  m.el.querySelectorAll = (q) => { sel = q; return [first, last]; };
  doc.activeElement = last; let prevented = false; await m.el.emit('keydown', { key: 'Tab', shiftKey: false, preventDefault() { prevented = true; } });
  assert.match(sel, /a\[href\]/); assert.equal(prevented, true); assert.deepEqual(seen, ['link']);
  doc.activeElement = first; await m.el.emit('keydown', { key: 'Tab', shiftKey: true, preventDefault() {} });
  assert.deepEqual(seen, ['link', 'send-anyway']); env.X.unmount();
});

test('R11 finding 2: Read reply closes the sheet first, then scrolls the TOP of the reply to just under the app bar; a short gap holds the composer short until it is focused', async () => {
  const env = load(); const { c } = world(T({ history: [guest(30), hostTurn(10)] }));
  const m = await review(env, c); await m.el.click('send');
  const log = []; let top = 400, compTop = 150, classes = new Set();
  const win = { scrollBy: (o) => { log.push(['scroll', o.top, m.el.html('sheet') === '']); top -= o.top; } };
  const ownerDocument = { defaultView: win, querySelector: (q) => (q === '.appbar' ? { getBoundingClientRect: () => ({ bottom: 100 }) } : null) };
  const reply = { ownerDocument, getBoundingClientRect: () => ({ top, height: 130 }), focus() {} };
  const comp = { classList: { add: (k) => { classes.add(k); compTop = 300; }, remove: (k) => classes.delete(k) }, getBoundingClientRect: () => ({ top: compTop }) };
  const orig = m.el.querySelector.bind(m.el);
  m.el.querySelector = (q) => (q === '#X_ans' ? reply : q === '[data-xr="compwrap"]' ? comp : orig(q));
  await m.el.click('read-reply');
  assert.equal(log[0][2], true, 'the sheet had closed before the scroll');
  assert.equal(log[0][1], 292, 'reply top 400 -> 108 (app bar 100 + 8)');
  assert.ok(classes.has('X_reading'), 'gap 42 px is too small: composer held short'); assert.equal(log.length, 2, 'placed again after the composer shrank');
  assert.equal(top, 108);
  await m.el.emit('focusin', { target: { closest: (q) => (q === '[data-xr="compwrap"]' ? comp : null) } });
  assert.ok(!classes.has('X_reading'), 'given back on focus');
  env.X.unmount();
});

// ---- round 3 (contract 10): own reply by equality of server times only ----
const sentAt = (ms) => (b) => ({ data: { ok: true, recorded: true, sent_text: b.text + SIGN, sent_at: new Date(ms).toISOString() }, error: null });
const said = (atMs, text) => ({ role: 'bot', text: text + SIGN, at: new Date(atMs).toISOString() });
const withHost = (turns, last) => T({ history: [guest(30)].concat(turns), last_host_at: new Date(last).toISOString() });

test('N1 a co-host with the same words, or the same words plus more, is never taken as ours, before or after our own send', async () => {
  for (const [mine, theirs] of [['Yes', 'Yes - but the pool is closed'], ['ok po', 'ok po'], ['Yes', 'Yes']]) {
    // after our send: ours at +1 s, theirs at +9 s
    let env = load(), phase = 0;
    let w = world(() => (phase === 0 ? T() : withHost([said(NOW + 1000, mine), said(NOW + 9000, theirs)], NOW + 9000)), { send: (b) => { phase = 1; return sentAt(NOW + 1000)(b); } });
    let m = await review(env, w.c, mine); await m.el.click('send');
    assert.match(m.el.html('cfoot'), NOTICE, 'after our send: ' + mine + ' / ' + theirs);
    await m.el.type('x'); await m.el.click('review'); await m.el.click('send');
    assert.equal(w.st.sends.length, 1, 'asked, not sent'); assert.ok(m.el.button('send-anyway')); env.X.unmount();
    // before our send: theirs is already there (same words as what we are about to send): the press asks
    env = load(); w = world(withHost([said(NOW - 60000, theirs)], NOW - 60000));
    m = await review(env, w.c, mine); await m.el.click('send');
    assert.equal(w.st.sends.length, 0, 'before: asked'); assert.ok(m.el.button('send-anyway')); env.X.unmount();
    // theirs first, ours later with the same words: ours is the newest and is known
    env = load(); phase = 0;
    w = world(() => (phase === 0 ? withHost([said(NOW - 60000, theirs)], NOW - 60000) : withHost([said(NOW - 60000, theirs), said(NOW + 1000, mine)], NOW + 1000)), { send: (b) => { phase = 1; return sentAt(NOW + 1000)(b); } });
    m = await review(env, w.c, mine); await m.el.click('send'); later(env); await m.el.click('send-anyway');
    assert.equal(w.st.sends.length, 1); assert.ok(!NOTICE.test(m.el.html('cfoot')), 'ours is newest: no notice'); env.X.unmount();
  }
});

test('N2 a newer answer arrives while the sheet is open: Send anyway updates the sheet and sends nothing; a second press after 500 ms sends', async () => {
  const env = load(), a1 = hostTurn(10), a2 = hostTurn(2, 'Actually 11 am.');
  const { c, st } = world((k) => T({ history: [guest(30), k >= 3 ? a2 : a1] }));
  const m = await mountIt(env, c, { sub: PSID }); await m.el.type('We will check.'); await m.el.click('review'); await m.el.click('send');
  assert.match(m.el.html('sheet'), /Answered at 11:50 am/);
  await m.el.click('refresh'); await settle(); assert.ok(st.reads >= 3);
  later(env); await m.el.click('send-anyway');
  assert.equal(hostCalls(c).length, 0, 'nothing sent'); assert.match(m.el.html('sheet'), /Answered at 11:58 am/, 'the sheet shows the newer one');
  await m.el.click('send-anyway'); assert.equal(hostCalls(c).length, 0, 'the guard restarted');
  later(env, 1600); await m.el.click('send-anyway'); assert.equal(hostCalls(c).length, 1, 'the second press after 500 ms sends');
  env.X.unmount();
});

test('N3 no sent_at: exactly one needless ask for the next message, and once asked, no second ask for that answer', async () => {
  const env = load(); let phase = 0;
  const w = world(() => (phase === 0 ? T() : withHost([said(NOW + 1000, 'We will check.')], NOW + 1000)), { send: (b) => { phase = 1; return { data: { ok: true, recorded: true, sent_text: b.text + SIGN }, error: null }; } });
  const m = await review(env, w.c); await m.el.click('send');
  await m.el.type('And more.'); await m.el.click('review'); await m.el.click('send');
  assert.equal(w.st.sends.length, 1, 'asked'); assert.ok(m.el.button('send-anyway'));
  await esc(m.el); await m.el.click('review'); await m.el.click('send');
  assert.equal(w.st.sends.length, 2, 'not asked a second time for the same answer'); env.X.unmount();
});

test('N4 leaving the chat and coming back keeps the own set: our reply still raises no notice', async () => {
  const env = load(); let phase = 0;
  const w = world(() => (phase === 0 ? T() : withHost([said(NOW + 1000, 'We will check.')], NOW + 1000)), { send: (b) => { phase = 1; return sentAt(NOW + 1000)(b); } });
  const m = await review(env, w.c); await m.el.click('send'); env.X.unmount();
  const m2 = await mountIt(env, w.c, { sub: PSID }); await m2.el.type('x');
  assert.ok(!NOTICE.test(m2.el.html('cfoot')), 'no notice on return'); await m2.el.click('review'); await m2.el.click('send');
  assert.equal(w.st.sends.length, 2, 'goes straight'); env.X.unmount();
});

test('N5 a read dropped while a send is uncertain reads again once (no waiting for the 30 s poll)', async () => {
  const env = load(); let rel, sent = false;
  const { c, st } = world((k) => (k === 2 ? new Promise((r) => { rel = r; }) : T(sent ? { history: [guest(30), ours(NOW + 500)], last_host_at: new Date(NOW + 500).toISOString() } : {})), { send: () => { sent = true; return httpErr(504); } });
  const m = await mountIt(env, c, { sub: PSID }); await m.el.click('refresh'); // read 2 hangs
  await m.el.type('We will check.'); await m.el.click('review'); await m.el.click('send'); // read 3, then the uncertain send; its read is skipped (busy)
  assert.match(m.el.html('cmsg'), /Check Messenger|may not have/i);
  const before = st.reads; rel({ data: T(), error: null }); await settle();
  assert.equal(st.reads, before + 1, 'one more read');
  assert.match(m.el.html('cmsg'), /Your reply is in the conversation, so it was sent\./); env.X.unmount();
});

test('N6 demo-10 (reply typed in Facebook): Read reply opens the link and focus goes to the reply box', async () => {
  const env = load(); const m = await mountIt(env, null, { demo: true, sub: 'demo-10' }); await m.el.type('Thank you.');
  await m.el.click('review'); await m.el.click('send'); assert.ok(!m.el.button('read-reply'), 'a link, not a button');
  const t = { disabled: false, getAttribute: (k) => (k === 'data-xa' ? 'read-reply' : null) }; t.closest = () => t; m.el.focused.length = 0; await m.el.emit('click', { target: t, preventDefault() {} });
  assert.ok(m.el.focused.includes('#X_text'), 'focus: ' + m.el.focused.join()); env.X.unmount();
});

test('N7 leaving while the send is in flight: its sent_at is still kept, so our reply raises no notice on return', async () => {
  const env = load(); let phase = 0, rel;
  const w = world(() => (phase === 0 ? T() : withHost([said(NOW + 1000, 'We will check.')], NOW + 1000)), { send: (b) => { phase = 1; return new Promise((r) => { rel = () => r(sentAt(NOW + 1000)(b)); }); } });
  const m = await review(env, w.c); m.el.click('send'); await settle(); env.X.unmount(); rel(); await settle();
  const m2 = await mountIt(env, w.c, { sub: PSID }); await m2.el.type('x');
  assert.ok(!NOTICE.test(m2.el.html('cfoot')), 'no notice'); env.X.unmount();
});
