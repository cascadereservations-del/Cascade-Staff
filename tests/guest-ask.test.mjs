// "Anything we should prepare?" from the booking site, in the app (owner 25 Dec 2026: every notice and request is handled in the Cascade app): on the booking to confirm, on its
// Do now row, and after the confirm as an extra item on the stay (item_requests, channel site).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read, boot, baseHandlers, TODAY, NOW } from './_a_harness.mjs';

const CS = createRequire(import.meta.url)('../lib.js');
const home = (a) => a.els['v-home'].innerHTML;
const mod = (win) => { vm.runInContext(read('alerts/AL_now.js'), vm.createContext({ window: win, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW.getTime()); } static now() { return NOW.getTime(); } } })); };
const pay = (o) => Object.assign({ id: 'b1', guest_name: 'Ana Cruz', checkin_date: '2026-10-20', checkout_date: '2026-10-22', expected_amount: '2500.00', candidate_amount: '2500.00', comparison_id: 'c1', receipt_sent: true }, o);
const go = (role, over) => boot({ role, hash: '#home', handlers: baseHandlers(role, over), winInit: mod });
const rows = (l) => () => ({ error: null, data: l });

test('the words come out of the notes the way the server reads them (guest_site_ask_v1)', () => {
  const s = (n) => { const r = CS.GA_split(n); return [r.ask, r.rest]; };
  assert.deepEqual(s('Please prepare: extra bed. With: Zia Test. Paying by GCash. ₱800 refundable deposit sent together'), ['extra bed', 'With: Zia Test. Paying by GCash. ₱800 refundable deposit sent together']);
  assert.deepEqual(s('Please prepare: a late dinner. Around 9. Paying by bank transfer'), ['a late dinner. Around 9', 'Paying by bank transfer']);
  assert.deepEqual(s('With: Zia Test. Please prepare: baby cot. Paying by GCash'), ['baby cot', 'With: Zia Test. Paying by GCash']);
  assert.deepEqual(s('Please prepare: Paying by GCash is fine. Paying by GCash. Paying by bank transfer'), ['Paying by GCash is fine. Paying by GCash', 'Paying by bank transfer']);
  assert.deepEqual(s('Please prepare: two\n\tpillows'), ['two pillows', '']);
  for (const w of ['None', 'no', 'N/A', 'na', 'Nothing!', 'wala', '-']) assert.equal(CS.GA_split('Please prepare: ' + w + '. Paying by GCash').ask, '', w); assert.equal(CS.GA_split('Please prepare: no onions. Paying by GCash').ask, 'no onions');
  for (const n of ['With: Zia Test. Paying by GCash', '', null, undefined]) assert.equal(CS.GA_split(n).ask, '');
  assert.equal(CS.GA_split('With: Zia Test. Paying by GCash').rest, 'With: Zia Test. Paying by GCash');
});

test('Today: the booking to confirm says what the guest asked for, as plain text; without a request, or without an answer, the row is as before', async () => {
  const evil = '<img src=x onerror=alert(1)> & a cot';
  for (const role of ['owner', 'admin']) {
    const a = await go(role, { staff_inquiry_payments_v1: rows([pay(), pay({ id: 'b2', guest_name: 'Ben Lim' })]), staff_inquiry_details_v1: () => ({ error: null, data: { b1: { notes: 'Please prepare: ' + evil + '. Paying by GCash' }, b2: { notes: 'Paying by GCash' } } }) });
    const h = home(a); assert.match(h, /Ana Cruz[^]*?class="s GA_ask">Asked for: &lt;img src=x onerror=alert\(1\)&gt; &amp; a cot</, role); assert.doesNotMatch(h, /<img src=x/); assert.equal((h.match(/GA_ask/g) || []).length, 1);
  }
  const old = await go('admin', { staff_inquiry_payments_v1: rows([pay()]) }); assert.match(home(old), /Ana Cruz/); assert.doesNotMatch(home(old), /GA_ask/);
  const none = await go('admin', { staff_inquiry_payments_v1: rows([]) }); assert.equal(none.calls.filter((c) => c[0] === 'staff_inquiry_details_v1').length, 0, 'nothing waits: nothing is read');
});

test('Do now: a payment to check says it too', async () => {
  const x = { id: 'r', kind: 'receipt', ref: 'b1', day: null, title: 'Payment to check: Ana', detail: 'The receipt came 14 Oct, 9:00 am.', at_once: false, opened_at: new Date(NOW.getTime() - 9e6).toISOString(), gone: false, taken_at: null, taken_by: null, mine: false, can_sort: false };
  const a = await go('admin', { staff_alerts_v1: () => ({ error: null, data: { ok: true, repeat: true, open: [x], cleared: [] } }), staff_inquiry_payments_v1: rows([pay()]), staff_inquiry_details_v1: () => ({ error: null, data: { b1: { notes: 'Please prepare: baby cot. Paying by GCash' } } }) });
  assert.match(home(a), /Payment to check: Ana<\/span><span class="s">The receipt came 14 Oct, 9:00 am\. Asked for: baby cot</);
});

test('after the confirm: an extra item from the booking site on both checklists, and no such chip in the guest request sheet', () => {
  const [r] = CS.RC_requests({ ok: true, requests: [{ id: 'q1', stay_key: 's1', requester_name: 'Mia', requester_role: 'admin', items: [{ item_id: null, name: 'Baby cot', qty: 1 }], note: '', status: 'open', created_at: TODAY + 'T01:00:00Z', source: 'guest', channel: 'site' }] });
  assert.equal(CS.RC_reqTitle(r), 'Extra items · Requested by guest'); assert.equal(CS.RC_reqSub(r), 'From the booking site');
  for (const lane of ['L', 'C']) { const g = CS.RC_groups({ g: {}, lane, sk: 's1', reqs: [r], mine: {}, ticks: {} }).filter((x) => x.key === 'req'); assert.deepEqual(g.map((x) => [x.aside, x.items[0].title]), [['From the booking site', 'Baby cot']], lane); }
  assert.equal(CS.RC_guestArgs('p', 's1', [], '', 'site').p_channel, null); assert.doesNotMatch(read('app.js'), /ch\('site'\)/);
});

test('a long request: staff read the whole of it under its line, on the plain Get ready card too', () => {
  const [r] = CS.RC_requests({ ok: true, requests: [{ id: 'q1', stay_key: 's1', requester_name: 'Mia', requester_role: 'admin', items: [{ item_id: null, name: 'please set the crib beside the big bed...', qty: 1 }], note: 'please set the crib beside the big bed, and keep the balcony door locked', status: 'open', created_at: TODAY + 'T01:00:00Z', source: 'guest', channel: 'site' }] });
  const g = CS.S7_readyGroups(CS.RC_groups({ g: {}, lane: 'C', sk: 's1', reqs: [r], mine: {}, ticks: {} }), { guest: 'Ana Cruz' })[0];
  assert.equal(g.title, 'Ana asked for'); assert.equal(g.items[0].sub, 'please set the crib beside the big bed, and keep the balcony door locked');
});

test('Extra items on Today name the site, not the person who confirmed', async () => {
  const a = await go('admin', { item_requests_v1: () => ({ error: null, data: { ok: true, requests: [{ id: 'q1', stay_key: 'zz', requester_name: 'Mia', requester_role: 'admin', items: [{ item_id: null, name: 'Baby cot', qty: 1 }], note: '', status: 'open', created_at: NOW.toISOString(), source: 'guest', channel: 'site' }] } }) });
  assert.match(home(a), /Requested by guest · From the booking site/); assert.doesNotMatch(home(a), /Added by Mia/);
});
