// The notices that were only in Telegram, and the bookings that still miss something (alerts/NW_notices.js + the NW_ hooks of app.js; owner 25 Dec 2026, "Yes to both" to drawings 8 and 9).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, boot, baseHandlers, TODAY, NOW } from './_a_harness.mjs';

const home = (a) => a.els['v-home'].innerHTML, text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const card = (h) => { const i = h.indexOf('id="NY_card"'); return i < 0 ? '' : h.slice(i, h.indexOf('<span>Guests') > i ? h.indexOf('<span>Guests') : undefined); };
const li = (h, key) => { const i = h.indexOf('data-bkey="' + key); if (i < 0) return ''; const e = h.indexOf('<li class="B_row', i); return h.slice(i, e < 0 ? undefined : e); };
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const FakeDate = class extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW.getTime()); } static now() { return NOW.getTime(); } };
const mod = (win) => { const c = vm.createContext({ window: win, Date: FakeDate }); vm.runInContext(read('alerts/AL_now.js'), c); vm.runInContext(read('alerts/NW_notices.js'), c); };
const ok = (d) => () => ({ error: null, data: d }), alerts = (open) => ok({ ok: true, repeat: true, open: open || [], cleared: [] });
const N = (o) => ok(Object.assign({ ok: true, tasks: [], missing: [], todo: [], good: [] }, o));
const miss = (o) => Object.assign({ id: 'b1', name: 'Zara Sample', day: '2026-10-18', needs: '1 ID and the deposit', soon: false, here: false, msg: null, copied_at: null }, o);
const todo = (kind, data) => ({ kind, key: kind + ':1', data, since: ago(60) });
const go = (role, over, extra) => boot(Object.assign({ role, hash: '#home', handlers: baseHandlers(role, over), winInit: mod }, extra || {}));

test('bookings with something missing: one row, soonest first, with who, when, what and one button; no button while our own message is still to go', async () => {
  const list = [miss(), miss({ id: 'b2', name: 'Zed Cruz', day: '2026-10-20', msg: { state: 'next', at: '2026-10-18T07:00:00Z' } }), miss({ id: 'b3', name: 'Zoe Lim', msg: { state: 'sent', at: ago(60 * 24) } }), miss({ id: 'b4', name: 'Zack Go', copied_at: ago(5) }), miss({ id: 'b5', name: 'Zia Uy', msg: { state: 'held', at: ago(9) } })];
  for (const role of ['owner', 'admin']) {
    const c = card(home(await go(role, { staff_alerts_v1: alerts(), staff_notices_v1: N({ missing: list }) }))), r = li(c, 'nw-miss'), t = text(r);
    assert.match(t, /5 bookings still need details Next: Zara Sample, Sun 18 Oct/, role); assert.match(t, /Zara Sample Arrives Sun 18 Oct Needs 1 ID and the deposit Copy reminder/);
    assert.match(t, /Zed Cruz [^Z]*Our message goes out Sun 18 Oct, 3 pm(?! Copy)/); assert.match(t, /Zoe Lim [^Z]*Our message went out yesterday(?! Copy)/); assert.match(t, /Zack Go [^Z]*Reminder copied today Copy again/); assert.match(t, /Zia Uy [^Z]*Our message did not send(?! Copy)/);
    assert.equal((r.match(/data-act="nw-copy"/g) || []).length, 2); assert.match(c, /class="NY_n num NA_calm"[^>]*>\d+</);
  }
  assert.match(text(li(card(home(await go('admin', { staff_alerts_v1: alerts(), staff_notices_v1: N({ missing: [miss({ here: true })] }) }))), 'nw-miss')), /1 booking still needs details Zara Sample, Sun 18 Oct Zara Sample Arrived Sun 18 Oct Needs [^C]*$/, 'no reminder once the guest is in');
});

test('Copy reminder copies the words with the guest’s own link and sends nothing; a failed copy keeps the words for the next tap', async () => {
  const w = {}, said = [], calls = [], got = []; let broken = true, answer = { ok: true, name: 'Zara Sample', soon: false, ids: [], own: false, blank: 1, deposit: null, deposit_by: '2026-10-17', token: 'TOK' }; mod(w);
  const O = { role: () => 'admin', peso: String, redraw() {}, toast: (m) => said.push(m), copy: (p) => p.then((t) => { if (broken) throw new Error('blocked'); got.push(t); }), rpc: (n, a) => { calls.push(n); return n === 'staff_notices_v1' ? N({ missing: [miss()] })() : ok(answer)(); } };
  const M = w.NW_Notices, tap = async () => { M.click('nw-copy', { getAttribute: (k) => (k === 'data-id' ? 'b1' : '') }); await new Promise((r) => setTimeout(r, 10)); }; M.init(O); await M.load();
  await tap(); assert.deepEqual(said, ['Tap once more to copy.']); broken = false; await tap(); assert.match(got[0], /stay\.html#t=TOK/); assert.equal(calls.filter((n) => n === 'staff_details_reminder_v1').length, 1, 'one link, not two'); assert.match(said[1], /Reminder copied/);
  answer = { ok: false, reason: 'goes_by_itself' }; await tap(); assert.equal(said[2], 'The app sends this by itself.'); assert.equal(got.length, 1);
  assert.deepEqual([...new Set(calls)].sort(), ['staff_details_reminder_v1', 'staff_notices_v1'], 'nothing else is called: nothing is sent');
});

test('the words: the owner’s own, warm and short, and only what is missing', () => {
  const w = {}; mod(w); w.NW_Notices.init({ peso: (x) => '₱' + x }); const W = (o) => w.NW_Notices._words(Object.assign({ name: 'Zara Sample', ids: [], own: false, blank: 0, deposit: null, deposit_by: '2026-10-17', soon: false, token: null }, o));
  const url = 'https://cascadereservations-del.github.io/Stay_At_CascadeGSC/stay.html#t=TOK';
  assert.equal(W({ ids: ['Zia'], blank: 1, deposit: 800, token: 'TOK' }), 'Your home is almost ready, Zara. 🌿\nWho is coming with you? Share their names and IDs here, and we’ll let the gate know: ' + url + '\nYour ₱800 deposit comes back to you after check-out. You can send it in this chat by Oct 17.\nYour door code arrives the day before check-in, once these are in.');
  assert.equal(W({ ids: ['Zara Sample'], own: true, soon: true, token: 'TOK' }), 'Your home is almost ready, Zara. 🌿\nShare your ID here, and we’ll let the gate know: ' + url + '\nYour door code arrives as soon as these are in.');
  assert.equal(W({ deposit: 800 }), 'Your home is almost ready, Zara. 🌿\nYour ₱800 deposit comes back to you after check-out. You can send it in this chat by Oct 17.\nYour door code arrives the day before check-in, once it is in.');
  assert.match(W({ deposit: 800, soon: true, ids: ['Zia'] }), /Share your companion’s ID in this chat, and we’ll let the gate know\.\n.*in this chat\.\n.*as soon as these are in\.$/); assert.match(W({ ids: ['a', 'b'] }), /Share your companions’ IDs in this chat/); assert.match(W({ ids: ['Zara Sample'], own: true, blank: 2 }), /Who is coming with you\? Share your names and IDs in this chat/);
  for (const o of [{ ids: ['Zia'], blank: 1, deposit: 800, token: 'TOK' }, { deposit: 800 }]) assert.doesNotMatch(W(o), /•|still needed|required|optional/i, 'never a list, never paperwork');
});

test('Do now "Details missing": the reminder is its button, it is not in To do as well, and after a copy it says who has it', async () => {
  const x = { id: 'a1', kind: 'details', ref: 'b1', day: '2026-10-15', title: 'Details missing: Zara', detail: 'Arrives tomorrow at 2:00 pm. Needs 1 ID', url: './#home', at_once: false, opened_at: ago(20), gone: false, taken_at: null, taken_by: null, mine: false, can_sort: false };
  const m = [miss({ soon: true, msg: { state: 'sent', at: ago(999) } })];
  let c = card(home(await go('admin', { staff_alerts_v1: alerts([x]), staff_notices_v1: N({ missing: m }) }))), r = li(c, 'now:a1');
  assert.match(r, /data-act="notice-cal" data-date="2026-10-15"/); assert.match(text(r), /Waiting 20 min Copy reminder/); assert.doesNotMatch(r, /al-take/); assert.equal(li(c, 'nw-miss'), '');
  c = card(home(await go('admin', { staff_alerts_v1: alerts([Object.assign({}, x, { taken_at: ago(2), taken_by: 'Ana', mine: true })]), staff_notices_v1: N({ missing: [miss({ soon: true, copied_at: ago(2) })] }) }))); assert.match(text(li(c, 'now:a1')), /You have it , since 12:28 pm Copy again/);
  c = card(home(await go('admin', { staff_alerts_v1: alerts([x]), staff_notices_v1: N({ missing: [miss({ soon: true, msg: { state: 'next', at: ago(-60) } })] }) }))); assert.match(text(li(c, 'now:a1')), /I’ve got it/, 'our own message is about to go: no second one');
  c = card(home(await go('admin', { staff_alerts_v1: alerts([x]) }))); assert.match(text(li(c, 'now:a1')), /I’ve got it/, 'a server without the notices');
});

const ALL = [todo('power', { day: '2026-10-20', time: '08:00', hours: 9, nights: ['2026-10-20'], again: false }), todo('cancelled', { name: 'Zinnia', day: '2026-10-16', source: 'Airbnb' }), todo('paid', { id: 'q1', name: 'Zut', day: '2026-10-22', amount: 5000 }), todo('payout', { name: 'Zola', day: '2026-10-11', amount: 3510, days: 3 }),
  todo('power_off', { day: '2026-10-19', nights: ['2026-10-19'], here: true }), todo('power_guest', { day: '2026-10-21', name: 'Zara', time: '08:00', hours: 9 }), todo('block', { uid: 'u', day: '2026-10-25', until: '2026-10-26' }), todo('contact', { name: 'Zeno', phone: true, replaces: true, names: [] }), todo('from_the_future', { name: 'x' })];

test('every kind has its row and its buttons; an unknown kind draws nothing; names are escaped', async () => {
  const a = await go('admin', { staff_alerts_v1: alerts(), staff_notices_v1: N({ todo: ALL }) }), c = card(home(a)), t = (k) => text(li(c, 'nw-' + k + ':1'));
  assert.match(t('power'), /Power cut Tue 20 Oct, 8 am to 5 pm Block on Airbnb: Tue 20 Oct .*Open Airbnb Blocked on Airbnb/); assert.match(t('cancelled'), /Cancelled: Zinnia Was arriving Fri 16 Oct\. Stop preparing OK/); assert.match(t('paid'), /Zut says they paid No receipt yet\. Check, then confirm Review/); assert.match(li(c, 'nw-paid:1'), /href="#bookings\/q1"/);
  assert.match(t('payout'), /Airbnb payout late: Zola ₱3,510, 3 days after check-in Checked/); assert.match(t('power_off'), /Power cut called off, Mon 19 Oct That night is still blocked Open the night Keep it blocked/); assert.match(t('power_guest'), /Zara stays during a power cut Wed 21 Oct, 8 am to 5 pm\. Let them know OK/);
  assert.match(t('block'), /Airbnb block Sun 25 Oct: what is it\? Saved as maintenance for now Power cut Maintenance Owner use Direct booking Something else/); assert.match(t('contact'), /New number from Zeno Found in their Airbnb message\. Replaces the old one Save/); assert.doesNotMatch(c, /from_the_future/);
  const x = card(home(await go('admin', { staff_alerts_v1: alerts(), staff_notices_v1: N({ todo: [todo('cancelled', { name: '<img src=x>', day: '2026-10-16' })], missing: [miss({ name: '<b>x', needs: '<i>y' })], good: [{ kind: 'hold', data: { name: '<u>z' }, at: ago(1) }] }) }))); assert.doesNotMatch(x, /<img src=x>|<b>x|<i>y|<u>z/);
});

test('a guest message that did not send is a row, without a flicker while the messages are read again', async () => {
  const js = read('app.js'); assert.match(js, /rows: had, words: ''/); const w = {}; mod(w); const M = w.NW_Notices;
  M.init({ role: () => 'admin', redraw() {}, tile: () => '', icon: () => '', fold: () => '', peso: String, rpc: () => N({})() }); await M.load();
  const r = M.rows({ shown: () => false, booking: () => false, finance: null, messages: [{ booking_id: 'b', key: 'pre_arrival', title: 'Before you arrive', guest_name: 'Zara Sample', state: 'needs_you' }, { booking_id: 'b', key: 'x', title: 'x', guest_name: 'Y', state: 'next' }] });
  assert.equal(r.length, 1); assert.match(text(r[0]), /A message to Zara did not send Before you arrive/); assert.match(r[0], /href="#messages"/);
});

test('a button answers once and its row leaves; a refusal keeps the row', async () => {
  let left = [todo('cancelled', { name: 'Zinnia', day: '2026-10-16' })], says = { ok: true }; const sent = [];
  const a = await go('admin', { staff_alerts_v1: alerts(), staff_notices_v1: () => N({ todo: left })(), staff_notice_act_v1: (x) => { sent.push(Object.assign({}, x)); if (says.ok) left = []; return ok(says)(); } });
  says = { ok: false, reason: 'x' }; await a.click({ 'data-act': 'nw-act', 'data-id': 'cancelled:1', 'data-v': 'ok' }); assert.match(card(home(a)), /Cancelled: Zinnia/);
  says = { ok: true }; await a.click({ 'data-act': 'nw-act', 'data-id': 'cancelled:1', 'data-v': 'ok' }); assert.doesNotMatch(card(home(a)), /Cancelled: Zinnia/); assert.deepEqual(sent[1], { p_key: 'cancelled:1', p_answer: 'ok' });
});

test('a thing shows once: "says they paid" sits on the booking’s own row; the older task and the "no ID" system check leave To do', async () => {
  const task = (id, t) => ({ source: 'follow_up_tasks', id, kind: 'reminder', title: t, priority: 'normal', status: 'open', due_at: '2026-10-14T09:00:00Z', mine: true, blocks_arrival: false, detail: null, assignee_label: null, created_at: '2026-10-01T00:00:00Z' });
  const f = (key, check) => ({ key, check_id: check, severity: 'yellow', title: 'Check ' + key, detail: {}, first_seen: ago(99), last_seen: ago(9) });
  const over = { staff_alerts_v1: alerts(), tasks_list_v1: ok({ ok: true, manager: true, today: TODAY, tasks: [task('t1', 'IDs missing'), task('t2', 'Order pillows')] }), staff_verifier_findings_v1: ok({ ok: true, findings: [f('V6:a', 'V6'), f('V5:b', 'V5')] }),
    staff_inquiry_payments_v1: ok([{ id: 'q1', guest_name: 'Zut Uy', checkin_date: '2026-10-22', checkout_date: '2026-10-23' }]) };
  const old = card(home(await go('admin', over))); assert.match(old, /Overdue: 2 tasks/); assert.match(old, /2 system checks/);
  const c = card(home(await go('admin', Object.assign({ staff_notices_v1: N({ todo: ALL, tasks: ['t1'] }) }, over)))); assert.match(c, /Overdue: 1 task/); assert.match(c, /Check V5:b/); assert.doesNotMatch(c, /V6:a|2 system checks/); assert.equal(li(c, 'nw-paid:1'), ''); assert.match(text(li(c, 'bk:q1')), /Says they paid, no receipt yet/);
});

test('Good to know: the news under the notices, never in a number; finance sees money rows without buttons', async () => {
  const good = [{ kind: 'booking', data: { name: 'Zuri', day: '2026-11-01', nights: 2, source: 'Airbnb' } }, { kind: 'ids', data: { name: 'Zed', people: 2, still: '1 ID' } }, { kind: 'payout', data: { name: 'Zola', amount: 3510 } }, { kind: 'hold', data: { name: 'Zap' } }, { kind: 'cancelled', data: { name: 'Zorah', day: '2026-11-09', source: 'Airbnb' } }, { kind: 'meter', data: { order: false, power: true, water: true, day: '2026-10-14' } }, { kind: 'meter', data: { order: true } }, { kind: 'new', data: {} }];
  const c = card(home(await go('admin', { staff_alerts_v1: alerts(), staff_notices_v1: N({ good }) }))), g = text(c.slice(c.indexOf('data-bkey="al-good"')));
  for (const s of [/9 notices\. /, /New booking: Zuri/, /Airbnb, Sun 1 Nov, 2 nights/, /Zed sent 2 names and IDs Still needs 1 ID/, /Airbnb paid out ₱3,510 For Zola/, /Hold ended: Zap/, /Cancelled: Zorah Airbnb, was arriving Mon 9 Nov/, /Power and water use was high Stay to Wed 14 Oct\. More than twice the usual/, /A meter reading looks wrong/]) assert.match(g, s);
  assert.match(c, /id="NY_pre">Nothing waits for you</);
  const f = card(home(await go('finance', { staff_alerts_v1: alerts(), staff_notices_v1: N({ todo: [ALL[3]] }) }))); assert.match(f, /Airbnb payout late: Zola/); assert.doesNotMatch(f, /data-act="nw-/);
});

test('cleaner and supplies: only a date that fell away; a server without the notices changes nothing', async () => {
  for (const role of ['cleaner', 'supplies']) { const h = home(await go(role, { staff_notices_v1: ok({ ok: true, off: ['2026-10-16'] }) })); assert.match(text(h), /No arrival on Fri 16 Oct\. The booking was cancelled\./, role); assert.doesNotMatch(h, /nw-|NW_l/, role); }
  const plain = home(await go('admin', { staff_alerts_v1: alerts() })); for (const h of [() => ({ data: null, error: { code: 'PGRST202', message: 'x' } }), ok({ ok: false, reason: 'not_authorized' })]) assert.equal(home(await go('admin', { staff_alerts_v1: alerts(), staff_notices_v1: h })), plain);
  const css = read('alerts/AL_now.css'), js = read('alerts/NW_notices.js'); assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b/i); assert.doesNotMatch(js, /localStorage|sessionStorage|swipe/); assert.match(read('sw.js'), /'\.\/alerts\/NW_notices\.js'/); assert.match(read('index.html'), /alerts\/NW_notices\.js/);
});
