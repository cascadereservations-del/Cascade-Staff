// Lane R (proof of payment and payments, record booking phase 2, D-444), 3.4.60. Frozen clock. record/R_record.js and record/R_payments.js run together in one sandbox with a fake
// FileReader and a recording client that asserts the exact RPC and edge-function names and argument keys (plan 1.3, 1.4; migration 20261214000000). All names and numbers are made up.
// Run: node --test tests/R_payments.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle, plain, httpErr, PSID } from './X_harness.mjs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-01T02:00:00Z'); // 2026-12-01 10:00 in Manila
const PID = '0b9c0e0e-0000-4000-8000-000000000001', BID = '11111111-2222-4333-8444-555555555555', PAY = '22222222-3333-4444-8555-666666666666', GUEST = '33333333-4444-4555-8666-777777777777';

function mkDom() {
  const mk = (tag) => {
    const e = { tag, children: [], attrs: {}, innerHTML: '', id: '', className: '', style: {}, _on: new Set(), isConnected: true };
    e.classList = { add: (c) => e._on.add(c), remove: (c) => e._on.delete(c), contains: (c) => e._on.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
    e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
    e.removeAttribute = (k) => { delete e.attrs[k]; };
    e.appendChild = (c) => { e.children.push(c); return c; };
    e.focus = () => {};
    return e;
  };
  const body = mk('body'), app = mk('div'); app.id = 'app'; body.children.push(app);
  const find = (n, id) => (n.id === id ? n : n.children.reduce((a, c) => a || find(c, id), null));
  const html = (id) => (find(body, id) || { innerHTML: '' }).innerHTML;
  return { document: { body, createElement: mk, getElementById: (id) => find(body, id), addEventListener() {}, activeElement: null }, rb: () => html('rb-body'), rp: () => html('rp-body') };
}
class FakeReader { readAsDataURL(f) { this.result = 'data:' + f.type + ';base64,' + f.b64; setImmediate(() => this.onload()); } }

function load() {
  const dom = mkDom(), win = {};
  const sandbox = { window: win, document: dom.document, FileReader: FakeReader, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, Uint8Array, encodeURIComponent, isFinite, parseFloat, parseInt, RegExp, Error };
  for (const f of ['record/R_record.js', 'record/R_payments.js']) vm.runInNewContext(read(f), sandbox, { filename: f });
  const R = win.R_Record, P = win.R_Payments; R._setClock(() => NOW); P._setClock(() => NOW);
  return { R, P, dom };
}

// handlers: fn(body) for staff-payment-proof, rpc{name: fn(args)}, tables{name: fn(query) -> {data, error}}
function client(h = {}) {
  const calls = [];
  return {
    calls,
    rpc(name, args) { calls.push(['rpc', name, plain(args)]); const f = (h.rpc || {})[name]; return Promise.resolve(f ? f(args) : { data: null, error: null }); },
    functions: { invoke(name, o) { calls.push(['fn', name, plain(o.body)]); return Promise.resolve(h.fn ? h.fn(o.body) : { data: { ok: true }, error: null }); } },
    from(table) {
      const q = { table, cols: '', eqs: [] }; calls.push(['from', table, q]);
      const answer = () => Promise.resolve((h.tables || {})[table] ? h.tables[table](q) : { data: null, error: null });
      const c = { select: (cols) => { q.cols = cols; return c; }, eq: (k, v) => { q.eqs.push([k, v]); return c; }, order: () => c, maybeSingle: () => answer(), then: (a, b) => answer().then(a, b) };
      return c;
    },
    storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null, error: { message: 'refused' } }) }) }
  };
}
const fns = (c, mode) => c.calls.filter((x) => x[0] === 'fn' && (!mode || x[2].mode === mode));
const rpcs = (c, name) => c.calls.filter((x) => x[0] === 'rpc' && x[1] === name);

const target = (o) => { const t = { getAttribute: (k) => (k in o ? o[k] : null) }; t.closest = () => t; return t; };
const tap = async (R, a, v) => { R._on('click', { target: target({ 'data-ra': a, 'data-v': v == null ? null : String(v) }), preventDefault() {} }); await settle(); };
const type = (R, name, value) => R._on('input', { type: 'input', target: { value, getAttribute: (k) => (k === 'data-rf' ? name : null) } });
const FILE = (o = {}) => Object.assign({ name: 'receipt.jpg', type: 'image/jpeg', size: 1200, b64: 'QUJD' }, o);
const attach = async (R, file = FILE(), pfx = 'rb-pf') => { R._on('change', { type: 'change', target: { files: [file], getAttribute: (k) => (k === 'data-pf-file' ? pfx : null) } }); await settle(); };
const READ = (o = {}) => ({ data: Object.assign({ ok: true, amount: 5400, reference: 'GC777000111', date: '2026-11-29', channel: 'GCash', confidence: 0.9, prior_use: [] }, o), error: null });
const RECORDED = { ok: true, outcome: 'recorded', booking_id: BID, booking_ref: 'DIR-7F3A21C9', checkin: '2026-12-12', checkout: '2026-12-14', guest_name: 'Sample Guest', balance: 0, airbnb_nights_uncovered: [] };
const fnOk = (over = {}) => (b) => (over[b.mode] ? over[b.mode](b) : b.mode === 'read' ? READ() : { data: { ok: true, payment_id: PAY }, error: null });
const openRec = (R, c, o = {}) => R.open(Object.assign({ role: 'owner', propertyId: PID, demo: false, client: c, toast() {}, navigate() {}, channel: 'walk_in', checkin: '2026-12-12', checkout: '2026-12-14' }, o));
const fillRest = async (R) => { type(R, 'name', 'Sample Guest'); type(R, 'pax', '2'); type(R, 'total', '5400'); R._on('change', { type: 'change', target: { value: 'gcash', getAttribute: (k) => (k === 'data-rf' ? 'paidBy' : null) } }); await settle(); };
const reviewDisabled = (html) => /<button[^>]*data-ra="review"[^>]* disabled/.test(html);

// ---------------------------------------------------------------------------------------------- the proof field on Log a booking
test('proof: the field is optional; read sends exactly mode, property_id, mime, filename, file_base64 and fills only empty lines', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk() });
  openRec(R, c);
  assert.match(dom.rb(), /Proof of payment/); assert.match(dom.rb(), /optional/); assert.match(dom.rb(), /data-ra="pf-camera"/);
  assert.doesNotMatch(dom.rb(), /From chat/, 'no chat on this booking: no From chat button');
  type(R, 'reference', 'TYPED1234');
  await attach(R);
  assert.deepEqual(fns(c)[0].slice(1), ['staff-payment-proof', { mode: 'read', property_id: PID, mime: 'image/jpeg', filename: 'receipt.jpg', file_base64: 'QUJD' }]);
  assert.equal(R._state().f.paid, '5400'); assert.equal(R._state().f.reference, 'TYPED1234', 'a typed value is never replaced');
  assert.match(dom.rb(), /from the receipt/); assert.doesNotMatch(dom.rb(), /Matches Paid/, 'a figure copied from the receipt cannot match it');
  assert.equal(rpcs(c, 'record_offline_booking_v1').length, 0); assert.equal(fns(c, 'store').length, 0, 'nothing is stored before Save');
});
test('proof: a typed Paid is compared with the receipt', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk() });
  openRec(R, c); type(R, 'paid', '5400'); await attach(R);
  assert.match(dom.rb(), /Matches Paid/);
  await tap(R, 'pf-remove'); assert.equal(R._state().f.paid, '5400', 'typed: stays');
  type(R, 'paid', '2000'); await attach(R); assert.match(dom.rb(), /Differs from Paid \(₱2,000\)/);
});
test('proof: Remove takes back what the receipt filled in', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk() });
  openRec(R, c); await attach(R); assert.equal(R._state().f.reference, 'GC777000111');
  await tap(R, 'pf-remove');
  assert.equal(R._state().f.reference, ''); assert.equal(R._state().f.paid, ''); assert.equal(R._state().proof.file, null); assert.doesNotMatch(dom.rb(), /from the receipt/);
});
test('proof: Review waits for the read', async () => {
  const { R, dom } = load(); let release; const gate = new Promise((r) => { release = r; });
  const c = client({ fn: () => gate });
  openRec(R, c); type(R, 'paid', '5400'); type(R, 'reference', 'GC1234'); await fillRest(R); await attach(R);
  assert.ok(reviewDisabled(dom.rb())); assert.match(dom.rb(), /Reading the receipt/);
  await tap(R, 'review'); assert.equal(R._state().step, 'form');
  release(READ()); await settle(); assert.ok(!reviewDisabled(dom.rb()));
  await tap(R, 'review'); assert.equal(R._state().step, 'review');
});
test('proof: a receipt used before blocks Review until it is removed', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk({ read: () => READ({ prior_use: [{ booking_id: '9a53800f-0000-4000-8000-000000000000', guest_name: 'Other Sample', seen_at: '2026-09-26T03:00:00Z', match: 'image' }] }) }) });
  openRec(R, c); await fillRest(R); await attach(R);
  assert.match(dom.rb(), /This receipt was used before/); assert.match(dom.rb(), /DIR 9A53800F \(Sep 26\)/);
  assert.ok(reviewDisabled(dom.rb())); await tap(R, 'review'); assert.equal(R._state().step, 'form'); assert.equal(rpcs(c, 'record_offline_booking_v1').length, 0);
  await tap(R, 'pf-remove'); assert.ok(!reviewDisabled(dom.rb()));
});
test('proof: a failed read never blocks; a file the server refuses is dropped with the reason', async () => {
  const a = load(), c = client({ fn: () => httpErr(500, 'boom') });
  openRec(a.R, c); await attach(a.R);
  assert.match(a.dom.rb(), /not read\. It can still be attached/); assert.ok(a.R._state().proof.file); assert.ok(!reviewDisabled(a.dom.rb()));
  const b = load(), d = client({ fn: () => httpErr(400, 'file_content_mismatch') });
  openRec(b.R, d); await attach(b.R);
  assert.equal(b.R._state().proof.file, null); assert.match(b.dom.rb(), /not what its name says/);
});
test('proof: only a JPEG, PNG, WebP or PDF up to 10 MB leaves the phone', async () => {
  const { R, P, dom } = load(), c = client({ fn: fnOk() });
  openRec(R, c);
  await attach(R, FILE({ type: 'image/heic' })); assert.match(dom.rb(), /Only a JPEG, PNG, WebP photo or a PDF/);
  await attach(R, FILE({ size: 10 * 1024 * 1024 + 1 })); assert.match(dom.rb(), /over 10 MB/);
  assert.equal(fns(c).length, 0);
  assert.equal(P.lib.checkFile(FILE({ size: 10 * 1024 * 1024 })), '', 'exactly 10 MB is allowed');
});
test('proof: the booking is saved first, then the file is stored with payment_id null; Retry reuses the upload key', async () => {
  const { R, dom } = load(); let n = 0;
  const c = client({ fn: fnOk({ store: () => (n++ === 0 ? httpErr(500, 'receipt_upload_failed') : { data: { ok: true, payment_id: PAY }, error: null }) }), rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c); await fillRest(R); await attach(R); await tap(R, 'review'); await tap(R, 'save');
  const order = c.calls.filter((x) => x[0] !== 'from').map((x) => (x[0] === 'rpc' ? x[1] : x[2].mode));
  assert.deepEqual(order, ['read', 'record_offline_booking_v1', 'store']);
  const s1 = fns(c, 'store')[0][2];
  assert.deepEqual(Object.keys(s1).sort(), ['booking_id', 'file_base64', 'filename', 'mime', 'mode', 'payment_id', 'property_id', 'upload_key']);
  assert.equal(s1.booking_id, BID); assert.equal(s1.payment_id, null);
  assert.match(dom.rb(), /Booking saved/); assert.match(dom.rb(), /Receipt not attached/); assert.match(dom.rb(), /data-ra="pf-retry"/); assert.match(dom.rb(), /data-ra="pf-later"/);
  await tap(R, 'pf-retry');
  assert.equal(fns(c, 'store')[1][2].upload_key, s1.upload_key); assert.match(dom.rb(), /Receipt attached/); assert.match(dom.rb(), /₱5,400 · GCash/);
  assert.equal(rpcs(c, 'record_offline_booking_v1').length, 1, 'a retried upload never saves the booking again');
});
test('proof: a permanent refusal offers no Retry; Later drops the photo', async () => {
  const { R, dom } = load();
  const c = client({ fn: fnOk({ store: () => httpErr(403, 'forbidden') }), rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c); await fillRest(R); await attach(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.rb(), /Receipt not attached/); assert.doesNotMatch(dom.rb(), /data-ra="pf-retry"/);
  await tap(R, 'pf-later'); assert.equal(R._state().proof.file, null); assert.match(dom.rb(), /receipt was not attached/);
});
test('proof: with no receipt, saving calls no function', async () => {
  const { R } = load(), c = client({ rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c); await fillRest(R); type(R, 'paid', '5400'); type(R, 'reference', 'GC1234'); await tap(R, 'review'); await tap(R, 'save');
  assert.equal(R._state().step, 'result'); assert.equal(fns(c).length, 0);
});
test('proof: From chat shows data: thumbnails only, then reads the picked picture', async () => {
  const { R, dom } = load();
  const c = client({ fn: fnOk({ chat_images: () => ({ data: { ok: true, images: [{ id: 'm1', sent_at: '2026-12-01T01:00:00Z', thumb: 'data:image/jpeg;base64,QQ==' }, { id: 'm2', sent_at: '2026-12-01T01:00:00Z', thumb: 'https://example.invalid/a.jpg' }] }, error: null }),
    chat_image: () => ({ data: { ok: true, mime: 'image/jpeg', file_base64: 'WFla' }, error: null }) }), tables: {} });
  openRec(R, c, { psid: PSID, channel: 'facebook' }); await settle();
  assert.match(dom.rb(), /From chat/); await tap(R, 'pf-chat');
  assert.deepEqual(fns(c, 'chat_images')[0][2], { mode: 'chat_images', property_id: PID, psid: PSID });
  assert.match(dom.rb(), /Pick the receipt/); assert.doesNotMatch(dom.rb(), /example\.invalid/);
  await tap(R, 'pf-pick', 0); await tap(R, 'pf-use');
  assert.deepEqual(fns(c, 'chat_image')[0][2], { mode: 'chat_image', property_id: PID, psid: PSID, image_id: 'm1' });
  assert.equal(fns(c, 'read').at(-1)[2].file_base64, 'WFla'); assert.doesNotMatch(dom.rb(), /Pick the receipt/);
});
test('proof: nothing is kept outside memory', () => {
  assert.doesNotMatch(read('record/R_payments.js'), /localStorage|sessionStorage|indexedDB|location\.hash\s*=|history\.(push|replace)State|console\./);
});

// ---------------------------------------------------------------------------------------------- payments: pure rules
test('payModel: unknown stays unknown, a removed row and the deposit never count', () => {
  const { P } = load(), L = P.lib;
  assert.deepEqual(plain(L.payModel({ total_amount: null, deposit_amount: null }, [])), { total: null, paid: null, owed: null, unlisted: 0, rows: [], deposit: [] });
  const rows = [{ kind: 'stay', amount: '2000' }, { kind: 'stay', amount: 900, voided_at: '2026-12-01T00:00:00Z' }, { kind: 'security_deposit', amount: 800 }];
  const m = L.payModel({ total_amount: '5400', deposit_amount: '2700' }, rows);
  assert.equal(m.total, 5400); assert.equal(m.paid, 2700); assert.equal(m.owed, 2700); assert.equal(m.unlisted, 700, '2,700 paid, 2,000 listed'); assert.equal(m.deposit.length, 1);
});
test('validatePay: only cash goes without a reference; the limit is total + 1,000; the date is within two years', () => {
  const { P } = load(), L = P.lib, m = { total: 5400, paid: 2700 }, ok = { kind: 'stay', amount: '2700', paidBy: 'gcash', reference: 'GC-1234', received: '2026-12-01' };
  const v = (o) => plain(L.validatePay(Object.assign({}, ok, o), m, '2026-12-01'));
  assert.deepEqual(v({}), {});
  for (const paidBy of ['gcash', 'bank', 'other']) assert.ok(v({ paidBy, reference: '' }).reference, paidBy);
  assert.ok(v({ reference: 'a-1' }).reference, 'under 4 letters or digits');
  assert.deepEqual(v({ paidBy: 'cash', reference: '' }), {});
  assert.deepEqual(v({ amount: '3700' }), {}); assert.ok(v({ amount: '3701' }).amount);
  assert.deepEqual(v({ kind: 'security_deposit', amount: '9000' }), {}, 'the stay limit does not apply to the deposit');
  assert.ok(v({ paidBy: '' }).paidBy); assert.ok(v({ amount: '' }).amount); assert.ok(v({ received: '2026-12-02' }).received); assert.ok(v({ received: '2024-11-30' }).received); assert.deepEqual(v({ received: '2024-12-01' }), {}, 'exactly 730 days back is allowed, as in the SQL');
});
test('payOutcome: every refusal of the add function has plain words', () => {
  const { P } = load(), o = (x) => P.lib.payOutcome(x);
  assert.match(o({ outcome: 'reference_reused', prior_ref: '9A53800F' }).text, /9A53800F/);
  assert.equal(o({ outcome: 'duplicate_payment' }).field, 'reference'); assert.match(o({ outcome: 'duplicate_payment' }).text, /already on this booking/);
  assert.equal(o({ outcome: 'over_total', field: 'amount' }).field, 'amount'); assert.equal(o({ outcome: 'reference_required' }).field, 'reference'); assert.equal(o({ outcome: 'amount_required' }).field, 'amount');
  assert.equal(o({ outcome: 'invalid_input', field: 'received_on' }).field, 'received');
  assert.match(o({ outcome: 'invalid_state', reason: 'total_unknown' }).text, /no total price/); assert.match(o({ outcome: 'invalid_state', status: 'cancelled' }).text, /not confirmed/);
  assert.match(o({ outcome: 'denied' }).text, /owner and admin/); assert.match(o({ outcome: 'something_new' }).text, /something_new/);
});
test('bookingIdOf reads both direct uid forms and nothing else', () => {
  const { P } = load(), id = P.lib.bookingIdOf;
  assert.equal(id('cascade-direct-' + BID), BID); assert.equal(id('direct:' + BID), BID); assert.equal(id('h-direct-' + BID), ''); assert.equal(id('airbnb-abc@airbnb.com'), '');
});

// ---------------------------------------------------------------------------------------------- the day sheet block and its sheets
const BOOK = (o = {}) => Object.assign({ id: BID, guest_id: GUEST, guest_name: 'Sample Guest', status: 'confirmed', channel: 'facebook', checkin_date: '2026-12-12', checkout_date: '2026-12-14', total_amount: 5400, deposit_amount: 2700, property_id: PID }, o);
const ROW = (o = {}) => Object.assign({ id: PAY, kind: 'stay', amount: 2700, method: 'messenger_gcash', reference: '1029000006112', received_on: '2026-11-29', proof_path: null, voided_at: null, void_reason: null }, o);
const STAY = { source: 'direct', uid: 'cascade-direct-' + BID };
const tables = (o = {}) => Object.assign({ booking_inquiries: () => ({ data: BOOK(), error: null }), booking_payments: () => ({ data: [ROW()], error: null }), guest_profile_details: () => ({ data: { messenger_psid: PSID }, error: null }) }, o);
async function blocks(P, c, o = {}, stays = [STAY]) {
  const log = { redraws: 0, changed: 0, toasts: [] };
  P.setHost(() => Object.assign({ client: c, demo: false, role: 'owner', propertyId: PID, closeSheet() {}, redraw() { log.redraws++; }, onChanged() { log.changed++; }, toast(m) { log.toasts.push(m); } }, o));
  P.dayBlocks(stays); await settle();
  return { log, html: () => P.dayBlocks(stays) };
}
const ptap = async (P, rp, more = {}) => { P._on('click', { target: target(Object.assign({ 'data-rp': rp }, more)), preventDefault() {} }); await settle(); };
const ptype = async (P, name, value, ev = 'input') => { P._on(ev, { type: ev, target: { value, getAttribute: (k) => (k === 'data-rpf' ? name : null) } }); await settle(); };

test('day block: one per direct booking with Total, Paid, Owed, rows and the open deposit', async () => {
  const { P } = load(), c = client({ tables: tables() });
  const d = await blocks(P, c, {}, [STAY, STAY, { source: 'airbnb', uid: 'x' }]);
  const h = d.html();
  assert.equal((h.match(/Payments · Sample Guest/g) || []).length, 1);
  assert.match(h, /<dt>Total<\/dt><dd>₱5,400/); assert.match(h, /Paid<\/dt><dd class="RB_paid">₱2,700/); assert.match(h, /Owed<\/dt><dd class="RB_owe">₱2,700/);
  assert.match(h, /Stay · GCash/); assert.match(h, /Not yet · due by Dec 11/); assert.match(h, /₱800/); assert.doesNotMatch(h, /Paid when booked/);
  const q = c.calls.find((x) => x[0] === 'from' && x[1] === 'booking_payments')[2];
  assert.equal(q.cols, 'id,kind,amount,method,reference,received_on,proof_path,voided_at,void_reason,created_at'); assert.deepEqual(plain(q.eqs), [['booking_id', BID]]);
});
test('day block: nothing for other roles, an unconfirmed booking or a database without the table; a lost connection offers Try again', async () => {
  const staff = load(); const s = await blocks(staff.P, client({ tables: tables() }), { role: 'cleaner' }); assert.equal(s.html(), '');
  const pend = load(); const p = await blocks(pend.P, client({ tables: tables({ booking_inquiries: () => ({ data: BOOK({ status: 'pending' }), error: null }) }) })); assert.equal(p.html(), '');
  const old = load(); const a = await blocks(old.P, client({ tables: tables({ booking_payments: () => ({ data: null, error: { code: '42P01', message: 'relation "booking_payments" does not exist' } }) }) })); assert.equal(a.html(), '');
  const off = load(); const f = await blocks(off.P, client({ tables: tables({ booking_payments: () => ({ data: null, error: { message: 'Failed to fetch' } }) }) })); assert.match(f.html(), /could not load/); assert.match(f.html(), /Try again/);
});
test('day block: money paid at booking with no row is listed; a removed row is shown with its reason and cannot be tapped', async () => {
  const { P } = load(), c = client({ tables: tables({ booking_payments: () => ({ data: [ROW({ amount: 500, voided_at: '2026-11-30T00:00:00Z', void_reason: 'typed twice' })], error: null }) }) });
  const h = (await blocks(P, c)).html();
  assert.match(h, /Paid when booked/); assert.match(h, /Removed: typed twice/); assert.doesNotMatch(h, /data-rp="row"/);
});

test('day block: a row with no method on record is never called Other', async () => {
  const { P } = load(), h = (await blocks(P, client({ tables: tables({ booking_payments: () => ({ data: [ROW({ method: null, reference: null })], error: null }) }) }))).html();
  assert.match(h, /Stay · method not on record/); assert.doesNotMatch(h, /Other/);
});

test('add payment: no method is pre-picked; the exact arguments are sent; the receipt goes to the returned payment id', async () => {
  const { P, dom } = load(); const NEW = '44444444-5555-4666-8777-888888888888';
  const c = client({ tables: tables(), fn: fnOk({ read: () => READ({ amount: 2700, reference: 'GC777000222' }) }), rpc: { booking_payment_add_v1: () => ({ data: { ok: true, outcome: 'recorded', payment_id: NEW }, error: null }) } });
  const d = await blocks(P, c);
  await ptap(P, 'add', { 'data-booking': BID });
  assert.equal(P._state().f.paidBy, ''); assert.equal(P._state().f.amount, '2700', 'what is owed'); assert.equal(P._state().f.received, '2026-12-01');
  assert.match(dom.rp(), /After this: ₱5,400 of ₱5,400 paid · nothing owed/); assert.match(dom.rp(), /From chat/);
  await ptap(P, 'save'); assert.equal(rpcs(c, 'booking_payment_add_v1').length, 0, 'a missing method stops the save');
  await attach(P, FILE(), 'rp-pf'); assert.match(dom.rp(), /Matches Amount/); assert.match(dom.rp(), /from the receipt/);
  await ptype(P, 'paidBy', 'gcash', 'change');
  await ptap(P, 'save');
  const a = rpcs(c, 'booking_payment_add_v1')[0][2];
  assert.match(a.p_idempotency_key, /^pay-[0-9a-f]{32}$/);
  assert.deepEqual(a, { p_booking_id: BID, p_kind: 'stay', p_amount: 2700, p_method: 'messenger_gcash', p_reference: 'GC777000222', p_received_on: '2026-12-01', p_idempotency_key: a.p_idempotency_key });
  assert.equal(fns(c, 'store')[0][2].payment_id, NEW); assert.equal(fns(c, 'store')[0][2].booking_id, BID);
  assert.match(dom.rp(), /Payment saved/); assert.match(dom.rp(), /Receipt attached/); assert.equal(d.log.changed, 1);
});
test('add payment: after a dropped connection the same key is sent again; a refusal marks its line', async () => {
  const { P, dom } = load(); let n = 0;
  const c = client({ tables: tables(), rpc: { booking_payment_add_v1: () => (n++ === 0 ? { data: null, error: { message: 'Failed to fetch' } } : { data: { ok: false, outcome: 'reference_reused', prior_ref: '9A53800F' }, error: null }) } });
  await blocks(P, c); await ptap(P, 'add', { 'data-booking': BID });
  await ptype(P, 'paidBy', 'cash', 'change'); await ptap(P, 'save'); assert.match(dom.rp(), /it will not add the payment twice/);
  await ptap(P, 'save');
  const [a, b] = rpcs(c, 'booking_payment_add_v1'); assert.equal(a[2].p_idempotency_key, b[2].p_idempotency_key); assert.equal(a[2].p_method, 'cash'); assert.equal(a[2].p_reference, null);
  assert.match(dom.rp(), /used before \(9A53800F\)/); assert.equal(P._state().step, 'form');
});
test('add payment: the deposit starts at 800; a saved answer without a payment id stores nothing; a removed replay says so', async () => {
  const a = load(), c = client({ tables: tables(), fn: fnOk(), rpc: { booking_payment_add_v1: () => ({ data: { ok: true, outcome: 'recorded' }, error: null }) } });
  await blocks(a.P, c); await ptap(a.P, 'add', { 'data-booking': BID });
  await ptap(a.P, 'kind', { 'data-v': 'security_deposit' }); assert.equal(a.P._state().f.amount, '800'); assert.match(a.dom.rp(), /never counts as paid/);
  await attach(a.P, FILE(), 'rp-pf'); await ptype(a.P, 'paidBy', 'gcash', 'change'); await ptap(a.P, 'save');
  assert.equal(fns(c, 'store').length, 0, 'never a store without the row it belongs to'); assert.match(a.dom.rp(), /Receipt not attached/);
  const b = load(), d = client({ tables: tables(), rpc: { booking_payment_add_v1: () => ({ data: { ok: true, outcome: 'recorded', already_processed: true, voided: true, payment_id: PAY }, error: null }) } });
  await blocks(b.P, d); await ptap(b.P, 'add', { 'data-booking': BID }); await ptype(b.P, 'paidBy', 'cash', 'change'); await ptap(b.P, 'save');
  assert.equal(b.P._state().step, 'form'); assert.match(b.dom.rp(), /then removed\. Nothing was added/);
});
test('remove payment: a reason of 3 letters, then booking_payment_void_v1 with the payment and the reason', async () => {
  const { P, dom } = load(), c = client({ tables: tables(), rpc: { booking_payment_void_v1: () => ({ data: { ok: true, outcome: 'voided' }, error: null }) } });
  const d = await blocks(P, c);
  await ptap(P, 'row', { 'data-booking': BID, 'data-pay': PAY });
  assert.match(dom.rp(), /Remove this payment\?/); assert.match(dom.rp(), /Owed goes back to ₱5,400/);
  await ptype(P, 'reason', 'no'); await ptap(P, 'void-save'); assert.equal(rpcs(c, 'booking_payment_void_v1').length, 0);
  await ptype(P, 'reason', 'typed twice'); await ptap(P, 'void-save');
  assert.deepEqual(rpcs(c, 'booking_payment_void_v1')[0][2], { p_payment_id: PAY, p_reason: 'typed twice' });
  assert.equal(P.isOpen(), false); assert.deepEqual(d.log.toasts, ['Payment removed']); assert.equal(d.log.changed, 1);
});
test('demo mode: the block, a payment and a receipt make no network call', async () => {
  const { P, dom } = load(), c = client({});
  await blocks(P, c, { demo: true }, [{ source: 'direct', uid: 'demo-stay-2' }]);
  assert.match(P.dayBlocks([{ source: 'direct', uid: 'demo-stay-2' }]), /Demo Guest Two/);
  await ptap(P, 'add', { 'data-booking': 'de000000-0000-4000-8000-000000000002' }); await attach(P, FILE(), 'rp-pf'); await ptype(P, 'paidBy', 'cash', 'change'); await ptap(P, 'save');
  assert.match(dom.rp(), /Receipt attached/); assert.equal(c.calls.length, 0);
});

// ---------------------------------------------------------------------------------------------- the shell loads the new files
test('shell: the page and the service worker carry both new files, after the record files; sign-out resets them', () => {
  const html = read('index.html'), sw = read('sw.js'), app = read('app.js');
  assert.ok(html.indexOf('record/R_record.js') < html.indexOf('record/R_payments.js') && html.indexOf('record/R_payments.js') < html.indexOf('src="app.js'));
  assert.match(html, /record\/R_payments\.css/);
  assert.match(sw, /'\.\/record\/R_payments\.js'/); assert.match(sw, /'\.\/record\/R_payments\.css'/);
  assert.match(app, /'R_Record', 'R_Payments'/);
});
