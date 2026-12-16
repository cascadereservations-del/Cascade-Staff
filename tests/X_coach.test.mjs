// 3.4.91 reply coach (contract item 3) in the Messenger "Check before you send" sheet. Frozen clock, a recording fake client; the demo at the end.
// The coach never sits in the send path: Send works while it loads, after it fails and after 11 s. Every guest name and message is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NOW, settle, mkClient, httpErr, load, iso, PSID, listRow, thread, mountIt } from './X_harness.mjs';

const SUG = 'Hi Honey! Our check-in starts at 2 PM, so everything is fresh and ready for you. Message us when you are on your way and we will be here to welcome you!';
const ANSWER = { ok: true, good: 'it answers the time question straight away.', tips: ['Lead with what you can offer, not the "no".', 'Add one warm line, in the Cascade voice.'], suggestion: SUG, model: 'test-model' };
const MINE = 'No, early check in is not allowed. Check in is 2 PM.';

function world(coach, o = {}) {
  const st = { sends: [] };
  const c = mkClient({
    rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: o.thread || thread(), error: null }) },
    fn: { 'reply-coach': (b) => (typeof coach === 'function' ? coach(b) : coach), 'host-reply': (b) => { st.sends.push(b); return { data: { ok: true, recorded: true, sent_text: b.text }, error: null }; } }
  });
  return { st, c };
}
const coachCalls = (c) => c.calls.filter((x) => x[0] === 'fn' && x[1] === 'reply-coach');
const hostCalls = (c) => c.calls.filter((x) => x[0] === 'fn' && x[1] === 'host-reply');
async function review(env, c, text = MINE, o = {}) { const m = await mountIt(env, c, Object.assign({ sub: PSID }, o)); await m.el.type(text); assert.equal(await m.el.click('review'), true); await settle(); return m; }
const later = (env, ms = 1000, base = NOW) => env.X._setClock(() => base + ms);

test('XC1 panel: Good line, two tips, Suggested box, Use this then Send mine, the switch-off line; the call carries the session client body only', async () => {
  const env = load(); const { c } = world({ data: ANSWER, error: null });
  const m = await review(env, c);
  const calls = coachCalls(c); assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][2], { guest_text: 'We land at 9 am.', reply_text: MINE, channel: 'messenger', guest_first_name: 'Honey' });
  assert.deepEqual(calls[0][3], ['body'], 'functions.invoke(name, { body }): the shell client adds the session');
  const sh = m.el.html('sheet');
  assert.match(sh, /<div class="XC_coach" role="group" aria-label="Reply coach"><div class="XC_head"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg><span>Reply coach<\/span><\/div>/);
  assert.match(sh, /<p class="XC_li">Good: it answers the time question straight away\.<\/p>/);
  assert.match(sh, /<p class="XC_li">Lead with what you can offer, not the &quot;no&quot;\.<\/p><p class="XC_li">Add one warm line, in the Cascade voice\.<\/p>/);
  assert.ok(sh.includes('<div class="XC_lbl">Suggested</div><div class="XC_sug">' + SUG.replace(/"/g, '&quot;') + '</div>'));
  assert.ok(sh.indexOf('X_quote') < sh.indexOf('XC_coach') && sh.indexOf('XC_coach') < sh.indexOf('X_btns2'), 'under the reply, above the buttons');
  assert.ok(m.el.button('coach-use') && m.el.button('send') && !m.el.button('edit'), 'Use this takes the place of Edit');
  assert.ok(sh.indexOf('data-xa="coach-use"') < sh.indexOf('data-xa="send"'), 'Send stays where it was');
  assert.match(m.el.button('send'), /btn-primary/); assert.match(sh, />Send mine<\/button>/); assert.match(sh, />Use this<\/button>/);
  assert.match(sh, /<\/div><p class="XC_off">The coach switches itself off on 16 Mar 2027\.<\/p><\/div>$/);
  assert.ok(!/—/.test(sh.slice(sh.indexOf('XC_coach'))), 'no em dash in the coach copy');
  assert.equal(hostCalls(c).length, 0, 'nothing sent by the coach');
  later(env); await m.el.click('send');
  assert.equal(hostCalls(c).length, 1); assert.deepEqual(hostCalls(c)[0][2], { action: 'send', psid: PSID, text: MINE }, 'Send mine sends the reply as typed');
  env.X.unmount();
});

test('XC2 no suggestion: the Good line (and tips) only, the normal Edit and Send reply', async () => {
  const env = load(); const { c } = world({ data: { ok: true, good: 'Good: clear and warm.', tips: [], suggestion: null, model: 'm' }, error: null });
  const m = await review(env, c, 'We can do 11 AM. See you soon.');
  const sh = m.el.html('sheet');
  assert.match(sh, /<p class="XC_li">Good: clear and warm\.<\/p><\/div>/, 'no second "Good:"');
  assert.ok(!/Suggested/.test(sh)); assert.ok(!m.el.button('coach-use')); assert.ok(m.el.button('edit')); assert.match(sh, />Send reply<\/button>/);
  env.X.unmount();
});

test('XC3 failure hides it and Send still works: an HTTP error, ok:false, a thrown call, a rejected call, an empty answer', async () => {
  const fails = [httpErr(401, 'not_authorized'), { data: { ok: false, reason: 'busy' }, error: null }, () => { throw new Error('boom'); }, () => Promise.reject(new Error('offline')), { data: { ok: true, good: null, tips: [], suggestion: null }, error: null }];
  for (const f of fails) {
    const env = load(); const { c } = world(f);
    const m = await review(env, c);
    assert.equal(coachCalls(c).length, 1);
    assert.ok(!/XC_/.test(m.el.html('sheet')), 'no panel, nothing said'); assert.ok(m.el.button('edit'));
    await m.el.click('send'); assert.equal(hostCalls(c).length, 1); assert.equal(m.el.html('sheet'), '');
    env.X.unmount();
  }
});

test('XC4 timeout: no answer within the limit hides it quietly; a late answer after that is dropped; Send is never held', async () => {
  const env = load(); env.X._setCoachMs(20);
  let release; const { c } = world(() => new Promise((r) => { release = r; }));
  const m = await review(env, c);
  await new Promise((r) => setTimeout(r, 40)); await settle();
  release({ data: ANSWER, error: null }); await settle();
  assert.ok(!/XC_/.test(m.el.html('sheet'))); assert.ok(m.el.button('edit'));
  await m.el.click('send'); assert.equal(hostCalls(c).length, 1);
  env.X._setCoachMs(11000); env.X.unmount();
});

test('XC5 Send while the coach is still reading: sent at once; the answer that arrives after the sheet closed draws nothing', async () => {
  const env = load(); let release; const { c } = world(() => new Promise((r) => { release = r; }));
  const m = await review(env, c);
  await m.el.click('send'); assert.equal(hostCalls(c).length, 1); assert.equal(m.el.html('sheet'), '');
  release({ data: ANSWER, error: null }); await settle();
  assert.equal(m.el.html('sheet'), ''); assert.ok(!/XC_/.test(m.el.all()));
  // closed with Edit, then opened again: the first answer belongs to the old sheet
  const env2 = load(); let r2 = []; const w2 = world(() => new Promise((r) => { r2.push(r); }));
  const m2 = await review(env2, w2.c); await m2.el.click('edit'); await m2.el.click('review'); await settle();
  r2[0]({ data: ANSWER, error: null }); await settle();
  assert.ok(!/XC_/.test(m2.el.html('sheet')), 'the first answer is for a sheet that closed');
  r2[1]({ data: ANSWER, error: null }); await settle();
  assert.match(m2.el.html('sheet'), /XC_coach/, 'the open sheet takes its own answer');
  env2.X.unmount(); env.X.unmount();
});

test('XC6 Use this fills the box with the suggestion and goes back to the editable reply; it never sends', async () => {
  const env = load(); const { c } = world({ data: ANSWER, error: null });
  const m = await review(env, c);
  await m.el.click('coach-use'); assert.match(m.el.html('sheet'), /XC_coach/, 'a tap in the first half second (meant for Edit) does nothing');
  later(env); await m.el.click('coach-use');
  assert.equal(m.el.html('sheet'), '', 'the sheet closes'); assert.equal(m.el.boxText(), SUG.replace(/"/g, '&quot;'));
  assert.equal(hostCalls(c).length, 0, 'nothing sent'); assert.ok(m.el.focused.includes('#X_text'));
  await m.el.click('review'); await settle(); // the final look: the suggestion is now the reply, so the coach has nothing to suggest
  const sh = m.el.html('sheet'); assert.match(sh, /<blockquote class="X_quote">Hi Honey!/); assert.ok(!m.el.button('coach-use')); assert.ok(m.el.button('edit'));
  assert.equal(coachCalls(c)[1][2].reply_text, SUG);
  await m.el.click('send'); assert.deepEqual(hostCalls(c)[0][2], { action: 'send', psid: PSID, text: SUG });
  env.X.unmount();
});

test('XC7 end date: from 2027-03-16T16:00:00Z no call and no panel; one second before, it still asks; an answer that lands after the end is dropped', async () => {
  const END = Date.parse('2027-03-16T16:00:00Z');
  const at = (base, min) => new Date(base - min * 60000).toISOString();
  const T = (base) => thread({ updated_at: at(base, 30), history: [{ role: 'guest', text: 'Can we check in early?', at: at(base, 30) }] });
  const env = load(); env.X._setClock(() => END); const { c } = world({ data: ANSWER, error: null }, { thread: T(END) });
  const m = await review(env, c);
  assert.equal(coachCalls(c).length, 0); assert.ok(!/XC_/.test(m.el.html('sheet'))); assert.ok(m.el.button('edit'));
  await m.el.click('send'); assert.equal(hostCalls(c).length, 1); env.X.unmount();
  const e2 = load(); e2.X._setClock(() => END - 1000); const w2 = world({ data: ANSWER, error: null }, { thread: T(END) });
  const m2 = await review(e2, w2.c); assert.equal(coachCalls(w2.c).length, 1); assert.match(m2.el.html('sheet'), /XC_coach/); e2.X.unmount();
  const e3 = load(); e3.X._setClock(() => END - 1000); let rel; const w3 = world(() => new Promise((r) => { rel = r; }), { thread: T(END) });
  const m3 = await review(e3, w3.c); e3.X._setClock(() => END); rel({ data: ANSWER, error: null }); await settle();
  assert.ok(!/XC_/.test(m3.el.html('sheet'))); e3.X.unmount();
});

test('XC8 ?demo: the mockup example with the demo guest name, and no call to the server', async () => {
  const env = load(); const c = mkClient();
  const m = await mountIt(env, c, { demo: true, sub: 'demo-1' }); await m.el.type(MINE); await m.el.click('review'); await settle();
  const sh = m.el.html('sheet');
  assert.match(sh, /Good: it answers the time question straight away\./); assert.match(sh, /Lead with what you can offer/);
  assert.match(sh, /<div class="XC_sug">Hi Sample! Our check-in starts at 2 PM, so everything is fresh and ready for you\./);
  assert.ok(!/Mia/.test(sh), 'demo names only'); assert.equal(coachCalls(c).length, 0);
  env.X.unmount();
});

test('XC9 the guide composer and the answered-first notice are untouched by the coach', async () => {
  const { X } = load(); assert.equal(typeof X._setCoachMs, 'function');
  const env = load(); const { c } = world({ data: ANSWER, error: null }, { thread: thread({ last_host_at: iso(10) }) });
  const m = await review(env, c); assert.match(m.el.html('sheet'), /XC_coach/);
  await m.el.click('send'); // someone answered first: the notice replaces the box, and the panel goes with it
  assert.ok(m.el.button('send-anyway')); assert.ok(!/XC_/.test(m.el.html('sheet'))); assert.equal(hostCalls(c).length, 0);
  env.X.unmount();
});

test('XC10 s136 fixes: the limit is 11 s; a Good line keeps 240 characters; a suggestion over 1900 is dropped, not cut', async () => {
  assert.match(fs.readFileSync(new URL('../inbox/X_inbox.js', import.meta.url), 'utf8'), /COACH_MS = 11000;/);
  const long = 'g'.repeat(300), env = load();
  const w = world({ data: { ok: true, good: long, tips: ['t'.repeat(300)], suggestion: 'S'.repeat(1901) }, error: null });
  const m = await review(env, w.c); const sh = m.el.html('sheet');
  assert.ok(sh.includes('Good: ' + 'g'.repeat(239) + '…') && !sh.includes('g'.repeat(240)), 'good is cut at 240 (239 and an ellipsis)');
  assert.ok(sh.includes('t'.repeat(239) + '…') && !sh.includes('t'.repeat(240)), 'a tip is cut at 240');
  assert.ok(!sh.includes('XC_sug') && !sh.includes('SSSS'), 'the 1901-character suggestion is dropped');
  env.X.unmount();
  const env2 = load(), w2 = world({ data: { ok: true, good: 'it is clear.', tips: [], suggestion: 'S'.repeat(1900) }, error: null });
  const m2 = await review(env2, w2.c); assert.ok(m2.el.html('sheet').includes('S'.repeat(1900)), 'exactly 1900 is kept'); env2.X.unmount();
});
