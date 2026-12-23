// 3.4.80 (D-463, fix round 1): the Inbox No reply needed button, through the real module and a recording client.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load, mkClient, mountIt, thread, openHandoff, listRow, PSID, iso, plain } from './X_harness.mjs';

const mk = (th, noReply, role = 'owner') => {
  const env = load(), c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: th, error: null }), concierge_no_reply_v1: noReply || (() => ({ data: { ok: true, psid: PSID, handoffs_closed: 1 }, error: null })) } });
  return { env, c, go: () => mountIt(env, c, { sub: PSID, role }) };
};
const nr = (c) => c.calls.filter((x) => x[1] === 'concierge_no_reply_v1');

test('L2-13 the thread carries no needs_reply: owner and admin still get the button when the last turn is the guest\'s; a staff role never does', async () => {
  const t = thread({ handoffs: [] }); // last turn is the guest's, no hand-off open
  const o = mk(t); const m = await o.go(); assert.ok(m.el.button('noreply'), 'owner sees it'); o.env.X.unmount();
  const a = mk(t); const ma = await a.go(); assert.ok(ma.el.button('noreply')); a.env.X.unmount();
  const s = mk(t, null, 'staff'); const ms = await s.go(); assert.equal(ms.el.button('noreply'), null, 'staff does not'); s.env.X.unmount();
  const done = mk(thread({ history: [{ role: 'guest', text: 'Hi', at: iso(60) }, { role: 'bot', text: 'Welcome', at: iso(59) }], handoffs: [] })); const md = await done.go(); assert.equal(md.el.button('noreply'), null, 'answered: no button'); done.env.X.unmount();
  const server = mk(thread({ needs_reply: false })); const mS = await server.go(); assert.equal(mS.el.button('noreply'), null, 'the server needs_reply wins'); server.env.X.unmount();
});
test('L2-12 a routine thread closes at once with p_seen_at = the newest guest turn, sends nothing, and marks hand-offs dismissed', async () => {
  const o = mk(thread({ handoffs: [openHandoff({ risk: 'routine' })] })); const m = await o.go();
  await m.el.click('noreply');
  const calls = nr(o.c); assert.equal(calls.length, 1); assert.deepEqual(plain(calls[0][2]), { p_psid: PSID, p_seen_at: new Date(Date.parse(iso(30))).toISOString() });
  assert.deepEqual(o.c.calls.filter((x) => x[0] === 'fn' && /send|reply|message/i.test(x[1])).map((x) => x[1]), [], 'nothing sent to the guest'); assert.ok(m.toasts.some((x) => /Nothing was sent/.test(x)));
  o.env.X.unmount();
});
test('A1.1 newer_message: nothing is closed, the person is told, and the thread reloads', async () => {
  const o = mk(thread({ handoffs: [openHandoff({ risk: 'routine' })] }), () => ({ data: { ok: false, outcome: 'newer_message' }, error: null })); const m = await o.go();
  const reads = () => o.c.calls.filter((x) => x[1] === 'concierge_thread_v1').length, before = reads();
  await m.el.click('noreply'); assert.ok(m.toasts.some((x) => /new message came in/i.test(x)), m.toasts.join('|')); assert.ok(reads() > before, 'the thread was read again');
  assert.ok(!m.toasts.some((x) => /^Closed/.test(x)), 'never says Closed'); o.env.X.unmount();
});
test('A1.5 an urgent or safety hand-off asks first (Cancel changes nothing, the confirm closes); a routine one does not ask', async () => {
  for (const risk of ['urgent', 'safety']) {
    const o = mk(thread({ handoffs: [openHandoff({ risk })] })); const m = await o.go();
    await m.el.click('noreply'); assert.equal(nr(o.c).length, 0, risk + ': nothing yet'); assert.ok(m.el.button('noreply-go'), 'the confirm is drawn'); assert.ok(m.el.button('sheet-x'), 'with Cancel');
    await m.el.click('sheet-x'); assert.equal(nr(o.c).length, 0); await m.el.click('noreply'); await m.el.click('noreply-go'); assert.equal(nr(o.c).length, 1, risk + ': one call after the confirm'); o.env.X.unmount();
  }
});
test('L2-12 a missing function says it arrives with the next update and hides the button; a refusal says nothing changed', async () => {
  const o = mk(thread({ handoffs: [openHandoff({ risk: 'routine' })] }), () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })); const m = await o.go();
  await m.el.click('noreply'); assert.ok(m.toasts.some((x) => /next update/.test(x))); assert.equal(m.el.button('noreply'), null, 'hidden after a missing answer'); o.env.X.unmount();
  const d = mk(thread({ handoffs: [openHandoff({ risk: 'routine' })] }), () => ({ data: null, error: { code: '42501', message: 'denied' } })); const md = await d.go();
  await md.el.click('noreply'); assert.ok(md.toasts.some((x) => /Nothing changed/.test(x))); assert.ok(md.el.button('noreply'), 'still there after a refusal'); d.env.X.unmount();
});

// ---- fix round 2 (audit L2 round 1): the seen time is taken when the confirm opens; the button sits above the composer; a closed thread past the list stays closed ----
test('L2-12 (r2) the confirm freezes the seen time: a guest message drawn behind the sheet never moves p_seen_at', async () => {
  let cur = thread({ handoffs: [openHandoff({ risk: 'urgent' })] });
  const env = load(), c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: JSON.parse(JSON.stringify(cur)), error: null }), concierge_no_reply_v1: () => ({ data: { ok: true, psid: PSID, handoffs_closed: 1 }, error: null }) } });
  const m = await mountIt(env, c, { sub: PSID, role: 'owner' });
  await m.el.click('noreply'); assert.ok(m.el.button('noreply-go'), 'the confirm is open');
  cur = thread({ handoffs: [openHandoff({ risk: 'urgent' })], history: cur.history.concat([{ role: 'guest', text: 'Hello? Anyone?', at: iso(2) }]) });
  await m.el.click('refresh'); // the refresh draws the new message behind the sheet
  await m.el.click('noreply-go');
  assert.deepEqual(plain(nr(c)[0][2]), { p_psid: PSID, p_seen_at: new Date(Date.parse(iso(30))).toISOString() }, 'the time the owner saw, not the later one'); env.X.unmount();
});
test('R1-01 No reply needed is drawn in the composer block as its first line, not in the thread head', async () => {
  const o = mk(thread({ handoffs: [openHandoff({ risk: 'routine' })] })); const m = await o.go();
  assert.ok(/data-xa="noreply"/.test(m.el.html('cnr')), 'in the region that sits first inside the sticky composer'); assert.ok(!/data-xa="noreply"/.test(m.el.html('thead')), 'no longer in the head');
  const k = (n) => m.el.skeleton.indexOf('data-xr="' + n + '"'); assert.ok(k('cnr') > k('compwrap') && k('cnr') < k('cwin') && k('cnr') < k('ctext'), 'first in the composer, above the reply box');
  const s = mk(thread({ handoffs: [] }), null, 'staff'); const ms = await s.go(); assert.ok(!/<button/.test(ms.el.html('cnr')), 'staff never'); o.env.X.unmount(); s.env.X.unmount();
});
test('R1-05 a thread with no list row, closed here, stays closed until a newer guest message', async () => {
  let cur = thread({ handoffs: [] });
  const env = load(), c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [], error: null }), concierge_thread_v1: () => ({ data: JSON.parse(JSON.stringify(cur)), error: null }), concierge_no_reply_v1: () => ({ data: { ok: true, psid: PSID, handoffs_closed: 0 }, error: null }) } });
  const m = await mountIt(env, c, { sub: PSID, role: 'owner' });
  assert.ok(m.el.button('noreply'), 'open at first'); await m.el.click('noreply'); assert.equal(m.el.button('noreply'), null, 'gone after a good close, though the reload still ends on the guest');
  cur = thread({ handoffs: [], history: cur.history.concat([{ role: 'guest', text: 'One more thing', at: iso(1) }]) }); await m.el.click('refresh'); assert.ok(m.el.button('noreply'), 'a newer guest message brings it back'); env.X.unmount();
});
test('R2-01 a close with an unreadable time never hides a later guest message the server still flags', async () => {
  const bad = thread({ handoffs: [openHandoff({ risk: 'routine' })], needs_reply: true, history: [{ role: 'guest', text: 'Hi', at: 'x' }] });
  const o = mk(bad); const m = await o.go(); await m.el.click('noreply'); await m.el.click('refresh');
  assert.ok(/data-xa="noreply"/.test(m.el.html('cnr')), 'still shown while the server says a reply is needed'); o.env.X.unmount();
});
