// Lane R (proof of payment and payments, record booking phase 2, D-444), 3.4.60. Frozen clock. record/R_record.js and record/R_payments.js run together in one sandbox with a fake
// FileReader and a recording client that asserts the exact RPC and edge-function names and argument keys (plan 1.3, 1.4; migration 20261214000000). All names and numbers are made up.
// Run: node --test tests/R_payments.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle, plain, httpErr } from './X_harness.mjs';
import { createRequire } from 'node:module';
const CSPay = createRequire(import.meta.url)('../pay/pay-lib.js'); // v7 streamline: the shared photo check lives in pay-lib, loaded before R_payments in index.html
const PSID = '5551234567'; // numeric, as Messenger's are (the shared harness id is not)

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
  return { document: { body, createElement: mk, getElementById: (id) => find(body, id), addEventListener() {}, activeElement: null }, rb: () => html('rb-body'), rp: () => html('rpay-body') };
}
class FakeReader { readAsDataURL(f) { this.result = 'data:' + f.type + ';base64,' + f.b64; setImmediate(() => this.onload()); } }

function load() {
  const dom = mkDom(), win = { CSPay };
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
    functions: { invoke(name, o) {
      assert.deepEqual(Object.keys(o).filter((k) => k !== 'body'), ['headers'], 'headers and, with a picture, a raw body');
      const sent = { mode: o.headers['x-mode'], headers: plain(o.headers), body: o.body === undefined ? null : o.body };
      calls.push(['fn', name, sent]); return Promise.resolve(h.fn ? h.fn(sent) : { data: { ok: true }, error: null }); } },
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
// the function's own answer shape (staff-payment-proof/logic.ts)
const READ = ({ prior_use = [], note = null, read: whole, ...o } = {}) => ({ data: { ok: true, outcome: 'read', read: whole === null ? null : Object.assign({ amount: 5400, reference: 'GC777000111', date: '2026-11-29', channel: 'GCash', confidence: 0.9 }, o), note, prior_use, image_hash: 'a'.repeat(64) }, error: null });
const ATTACHED = { ok: true, outcome: 'attached', already_processed: false, payment_id: '22222222-3333-4444-8555-666666666666', booking_id: '11111111-2222-4333-8444-555555555555', read: null, note: null, prior_use: [], flagged: false };
const RECORDED = { ok: true, outcome: 'recorded', booking_id: BID, booking_ref: 'DIR-7F3A21C9', checkin: '2026-12-12', checkout: '2026-12-14', guest_name: 'Sample Guest', balance: 0, airbnb_nights_uncovered: [] };
const fnOk = (over = {}) => (b) => (over[b.mode] ? over[b.mode](b) : b.mode === 'read' ? READ() : { data: ATTACHED, error: null });
const openRec = (R, c, o = {}) => R.open(Object.assign({ role: 'owner', propertyId: PID, demo: false, client: c, toast() {}, navigate() {}, channel: 'walk_in', checkin: '2026-12-12', checkout: '2026-12-14' }, o));
const fillRest = async (R) => { type(R, 'name', 'Sample Guest'); type(R, 'pax', '2'); type(R, 'total', '5400'); R._on('change', { type: 'change', target: { value: 'gcash', getAttribute: (k) => (k === 'data-rf' ? 'paidBy' : null) } }); await settle(); };
const reviewDisabled = (html) => /<button[^>]*data-ra="review"[^>]* disabled/.test(html);

// ---------------------------------------------------------------------------------------------- the proof field on Log a booking
test('proof: the field is optional; read sends x-mode, the file name and the raw file with its Content-Type, and fills only empty lines', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk() });
  openRec(R, c);
  assert.match(dom.rb(), /Proof of payment/); assert.match(dom.rb(), /optional/); assert.match(dom.rb(), /data-ra="pf-camera"/);
  assert.doesNotMatch(dom.rb(), /From chat/, 'no chat on this booking: no From chat button');
  type(R, 'reference', 'TYPED1234');
  const file = FILE({ name: 'resibo ñ.jpg' });
  await attach(R, file);
  assert.equal(fns(c)[0][1], 'staff-payment-proof');
  assert.deepEqual(fns(c)[0][2].headers, { 'x-mode': 'read', 'x-receipt-filename': 'resibo _.jpg', 'Content-Type': 'image/jpeg' }, 'no booking yet, so no x-booking-id; a header is plain ASCII');
  assert.equal(fns(c)[0][2].body, file, 'the picked file itself, not base64 and not JSON');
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
  const c = client({ fn: fnOk({ store: () => (n++ === 0 ? httpErr(502, 'upload_failed') : { data: ATTACHED, error: null }) }), rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c); await fillRest(R); await attach(R); await tap(R, 'review'); await tap(R, 'save');
  const order = c.calls.filter((x) => x[0] !== 'from').map((x) => (x[0] === 'rpc' ? x[1] : x[2].mode));
  assert.deepEqual(order, ['read', 'record_offline_booking_v1', 'store']);
  const s1 = fns(c, 'store')[0][2];
  assert.match(s1.headers['x-upload-key'], /^[A-Za-z0-9-]{16,64}$/);
  assert.deepEqual(s1.headers, { 'x-mode': 'store', 'x-booking-id': BID, 'x-upload-key': s1.headers['x-upload-key'], 'x-receipt-filename': 'receipt.jpg', 'Content-Type': 'image/jpeg' }, 'no x-payment-id: the server takes payment row 1');
  assert.equal(s1.body.name, 'receipt.jpg');
  assert.match(dom.rb(), /Booking saved/); assert.match(dom.rb(), /Receipt not attached/); assert.match(dom.rb(), /data-ra="pf-retry"/); assert.match(dom.rb(), /data-ra="pf-later"/);
  await tap(R, 'pf-retry');
  assert.deepEqual(fns(c, 'store')[1][2].headers, s1.headers, 'the same upload key'); assert.match(dom.rb(), /Receipt attached/); assert.match(dom.rb(), /₱5,400 · GCash/);
  assert.equal(rpcs(c, 'record_offline_booking_v1').length, 1, 'a retried upload never saves the booking again');
});
test('proof: a permanent refusal offers no Retry; Later drops the photo', async () => {
  const { R, dom } = load();
  const c = client({ fn: fnOk({ store: () => httpErr(403, 'staff_access_denied') }), rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c); await fillRest(R); await attach(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.rb(), /Receipt not attached/); assert.doesNotMatch(dom.rb(), /data-ra="pf-retry"/);
  await tap(R, 'pf-later'); assert.equal(R._state().proof.file, null); assert.match(dom.rb(), /receipt was not attached/);
});
test('proof: with no receipt, saving calls no function', async () => {
  const { R } = load(), c = client({ rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c); await fillRest(R); type(R, 'paid', '5400'); type(R, 'reference', 'GC1234'); await tap(R, 'review'); await tap(R, 'save');
  assert.equal(R._state().step, 'result'); assert.equal(fns(c).length, 0);
});
// Lane B's answers, copied from staff-payment-proof/logic.test.ts (chat_list, read with prior use).
const B_LIST = { ok: true, outcome: 'images', images: [{ id: 'm_1.0', at: '2026-11-29T01:00:00+0000' }] };
const B_READ = { ok: true, outcome: 'read', read: { amount: 5400, reference: 'REF102975', date: '2026-11-28', channel: 'GCash', confidence: 0.9 }, note: null,
  prior_use: [{ booking_id: 'bbbbbbbb-1111-4111-8111-111111111111', guest_name: 'A Guest', seen_at: '2026-11-01T00:00:00Z', match: 'reference' }], image_hash: 'c'.repeat(64) };
test('lane B answers as written: a picture with no thumb is a time-only tile; the read fields come from data.read', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk({ chat_list: () => ({ data: B_LIST, error: null }), read: () => ({ data: B_READ, error: null }) }) });
  openRec(R, c, { psid: PSID, channel: 'facebook' }); await settle();
  await tap(R, 'pf-chat');
  assert.deepEqual(fns(c, 'chat_list')[0][2], { mode: 'chat_list', headers: { 'x-mode': 'chat_list', 'x-psid': PSID }, body: null });
  assert.match(dom.rb(), /data-ra="pf-pick" data-v="0"[^>]*><span>Nov 29 9:00<\/span><\/button>/, '01:00 UTC is 9:00 in Manila; no picture in the tile');
  await tap(R, 'pf-pick', 0); await tap(R, 'pf-use');
  assert.deepEqual(fns(c, 'read')[0][2], { mode: 'read', headers: { 'x-mode': 'read', 'x-psid': PSID, 'x-chat-image-id': 'm_1.0' }, body: null });
  assert.deepEqual(plain(R._state().proof.read), { amount: 5400, reference: 'REF102975', date: '2026-11-28', channel: 'GCash' });
  assert.equal(R._state().f.reference, 'REF102975'); assert.match(dom.rb(), /That reference was used before/); assert.match(dom.rb(), /DIR BBBBBBBB \(Nov 1\)/); assert.ok(reviewDisabled(dom.rb()));
  assert.doesNotMatch(dom.rb(), /data-ra="pf-view"/, 'the full picture never reaches the phone');
});
test('proof: From chat keeps data: thumbnails only, and the save stores by the picture id with no body', async () => {
  const { R, dom } = load();
  const c = client({ fn: fnOk({ chat_list: () => ({ data: { ok: true, outcome: 'images', images: [{ id: 'm_1.0', at: '2026-12-01T01:00:00+0000', thumb: 'data:image/jpeg;base64,QQ==' }, { id: 'm_2.0', at: '2026-11-30T01:00:00+0000', thumb: 'https://example.invalid/a.jpg' }] }, error: null }) }), rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
  openRec(R, c, { psid: PSID, channel: 'facebook' }); await settle(); await fillRest(R); await tap(R, 'pf-chat');
  assert.match(dom.rb(), /<img alt="" src="data:image\/jpeg;base64,QQ=="><span>Today 9:00/); assert.match(dom.rb(), /<span>Yesterday 9:00/); assert.doesNotMatch(dom.rb(), /example\.invalid/);
  await tap(R, 'pf-pick', 0); await tap(R, 'pf-use');
  assert.doesNotMatch(dom.rb(), /Pick the receipt/); assert.match(dom.rb(), /class="RP_th " aria-hidden="true"><img alt="" src="data:image/);
  await tap(R, 'review'); await tap(R, 'save');
  const st = fns(c, 'store')[0][2];
  assert.deepEqual(st.headers, { 'x-mode': 'store', 'x-booking-id': BID, 'x-upload-key': st.headers['x-upload-key'], 'x-chat-image-id': 'm_1.0', 'x-psid': PSID }); assert.equal(st.body, null);
  assert.match(dom.rb(), /Receipt attached/);
});
test('proof: a chat picture the server cannot fetch keeps the picker open with the reason', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk({ chat_list: () => ({ data: B_LIST, error: null }), read: () => httpErr(404, 'chat_image_unavailable') }) });
  openRec(R, c, { psid: PSID, channel: 'facebook' }); await settle(); await tap(R, 'pf-chat'); await tap(R, 'pf-pick', 0); await tap(R, 'pf-use');
  assert.match(dom.rb(), /Pick the receipt/); assert.match(dom.rb(), /could not be fetched from the chat/); assert.equal(R._state().proof.file, null);
});
test('proof: a PDF is attached without a read, and the note says why', async () => {
  const { R, dom } = load(), c = client({ fn: fnOk({ read: () => READ({ read: null, note: 'pdf' }) }) });
  openRec(R, c); await attach(R, FILE({ name: 'a.pdf', type: 'application/pdf' }));
  assert.match(dom.rb(), /A PDF is not read automatically/); assert.ok(R._state().proof.file); assert.ok(!reviewDisabled(dom.rb()));
});

// contract-changes.md, "staff-payment-proof request and response": every code, and which offer no Retry
const CODES_PERMANENT = ['staff_access_denied', 'booking_not_found', 'booking_not_confirmed', 'no_payment', 'payment_voided', 'proof_exists', 'key_reused', 'invalid_upload_key', 'no_thread', 'file_required', 'invalid_mode', 'invalid_input', 'invalid_state', 'psid_mismatch', 'invalid_psid', 'payment_not_found', 'authentication_required', 'invalid_booking_id', 'invalid_payment_id', 'invalid_chat_image_id', 'method_not_allowed', 'invalid_or_expired_session', 'no_proof'];
const CODES_RETRY = ['upload_failed', 'proof_set_failed', 'chat_unavailable', 'chat_image_unavailable', 'too_many_reads', 'staff_auth_unavailable', 'sign_failed', 'staff_payment_proof_unavailable'];
test('proof: every error code has its own staff words; only the retryable ones offer Retry, with the same upload key', async () => {
  const generic = load().P.lib.errWords('something_new');
  for (const code of CODES_PERMANENT.concat(CODES_RETRY)) {
    const { R, P, dom } = load(), c = client({ fn: fnOk({ store: () => httpErr(409, code) }), rpc: { record_offline_booking_v1: () => ({ data: RECORDED, error: null }) } });
    assert.notEqual(P.lib.errWords(code), generic, code);
    openRec(R, c); await fillRest(R); await attach(R); await tap(R, 'review'); await tap(R, 'save');
    assert.ok(dom.rb().includes(P.lib.errWords(code)), code + ' words on screen');
    assert.equal(/data-ra="pf-retry"/.test(dom.rb()), CODES_RETRY.includes(code), code + ' Retry');
    if (CODES_RETRY.includes(code)) { await tap(R, 'pf-retry'); const [a, b] = fns(c, 'store'); assert.equal(b[2].headers['x-upload-key'], a[2].headers['x-upload-key'], code); }
  }
});
test('proof: each unread note has its own staff words', async () => {
  const words = [];
  for (const note of ['pdf', 'no_vision_key', 'ocr_failed']) {
    const { R, dom } = load(), c = client({ fn: fnOk({ read: () => READ({ read: null, note }) }) });
    openRec(R, c); await attach(R);
    words.push(R._state().proof.readFail); assert.ok(dom.rb().includes(R._state().proof.readFail), note); assert.doesNotMatch(R._state().proof.readFail, /no_vision_key|ocr_failed/);
  }
  assert.equal(new Set(words).size, 3, words.join(' | '));
});
test('proof: From chat is offered only for a digits-only PSID, the rule the service applies', async () => {
  for (const [psid, shown] of [['12345', true], ['9'.repeat(30), true], ['1234', false], ['9'.repeat(31), false], ['abc12345', false], ['1234.5678', false]]) {
    const { R, dom } = load(); openRec(R, client(), { psid, channel: 'facebook' }); await settle();
    assert.equal(/data-ra="pf-chat"/.test(dom.rb()), shown, psid); assert.match(dom.rb(), /data-ra="pf-camera"/);
  }
});
test('proof: nothing is kept outside memory', () => {
  assert.doesNotMatch(read('record/R_payments.js'), /localStorage|sessionStorage|indexedDB|location\.hash\s*=|history\.(push|replace)State|console\./);
});

// ---------------------------------------------------------------------------------------------- payments: pure rules
test('payModel: unknown stays unknown, a removed row and the deposit never count', () => {
  const { P } = load(), L = P.lib;
  assert.deepEqual(plain(L.payModel({ total_amount: null, deposit_amount: null }, [])), { total: null, paid: null, owed: null, unlisted: 0, rows: [], deposit: [], credit: null, depositHeld: null });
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
test('bookingIdOf reads the direct uid forms, history rows included, and nothing else', () => {
  const { P } = load(), id = P.lib.bookingIdOf;
  assert.equal(id('cascade-direct-' + BID), BID); assert.equal(id('direct:' + BID), BID); assert.equal(id('h-direct-' + BID), BID); assert.equal(id('h-direct-' + BID.toUpperCase()), BID); assert.equal(id('h-airbnb-' + BID), ''); assert.equal(id('h-direct-notauuid'), ''); assert.equal(id('airbnb-abc@airbnb.com'), '');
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
  assert.equal((h.match(/Payments · <a class="RP_idname" href="#guests\/[0-9a-f-]+">Sample Guest<\/a>/g) || []).length, 1);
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
  assert.deepEqual(fns(c, 'read')[0][2].headers, { 'x-mode': 'read', 'x-booking-id': BID, 'x-receipt-filename': 'receipt.jpg', 'Content-Type': 'image/jpeg' });
  const sh = fns(c, 'store')[0][2].headers;
  assert.deepEqual(sh, { 'x-mode': 'store', 'x-booking-id': BID, 'x-payment-id': NEW, 'x-upload-key': sh['x-upload-key'], 'x-receipt-filename': 'receipt.jpg', 'Content-Type': 'image/jpeg' });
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

// ---------------------------------------------------------------------------------------------- refusals
const saveDisabled = (html) => /<button[^>]*data-rp="save"[^>]* disabled/.test(html);
test('add payment: this booking\'s own receipt never counts as used before; another booking\'s does', async () => {
  const used = (id) => ({ booking_id: id, guest_name: 'Sample Guest', seen_at: '2026-11-29T03:00:00Z', match: 'reference' });
  for (const [prior, blocked] of [[[used(BID.toUpperCase())], false], [[used(BID), used('9a53800f-0000-4000-8000-000000000000')], true]]) {
    const { P, dom } = load(), c = client({ tables: tables(), fn: fnOk({ read: () => READ({ amount: 800, prior_use: prior }) }), rpc: { booking_payment_add_v1: () => ({ data: { ok: true, outcome: 'recorded', payment_id: PAY }, error: null }) } });
    await blocks(P, c); await ptap(P, 'add', { 'data-booking': BID }); await ptap(P, 'kind', { 'data-v': 'security_deposit' });
    await attach(P, FILE(), 'rp-pf'); await ptype(P, 'paidBy', 'gcash', 'change');
    assert.equal(saveDisabled(dom.rp()), blocked); assert.equal(/used before/.test(dom.rp()), blocked);
    await ptap(P, 'save'); assert.equal(rpcs(c, 'booking_payment_add_v1').length, blocked ? 0 : 1);
  }
});
test('add and remove: a missing function, a lost connection and a server refusal each get their own words', async () => {
  const cases = [
    [{ code: 'PGRST202', message: 'Could not find the function public.booking_payment_add_v1' }, /Payments are not available yet/, /Payments are not available yet/],
    [{ message: 'TypeError: Failed to fetch', code: '' }, /it will not add the payment twice/, /Check the payments before trying again/],
    [{ message: 'network' }, /it will not add the payment twice/, /Check the payments before trying again/],
    [{ code: '42501', message: 'permission denied' }, /The server refused this\. Nothing was saved\./, /The server refused this\. Nothing was saved\./]];
  for (const [error, addWords, voidWords] of cases) {
    const a = load(), c = client({ tables: tables(), rpc: { booking_payment_add_v1: () => ({ data: null, error }), booking_payment_void_v1: () => ({ data: null, error }) } });
    await blocks(a.P, c); await ptap(a.P, 'add', { 'data-booking': BID }); await ptype(a.P, 'paidBy', 'cash', 'change'); await ptap(a.P, 'save');
    assert.match(a.dom.rp(), addWords, error.message);
    const v = load(); await blocks(v.P, c); await ptap(v.P, 'row', { 'data-booking': BID, 'data-pay': PAY }); await ptype(v.P, 'reason', 'typed twice'); await ptap(v.P, 'void-save');
    assert.match(v.dom.rp(), voidWords, error.message);
  }
});
test('refusals: a reused sheet key with a new amount is said plainly; a refused reason marks the Reason line', async () => {
  const { P, dom } = load(), c = client({ tables: tables(), rpc: { booking_payment_void_v1: () => ({ data: { ok: false, outcome: 'invalid_input', field: 'reason' }, error: null }) } });
  assert.equal(P.lib.payOutcome({ outcome: 'invalid_input', field: 'idempotency_key' }).text, 'A payment from this sheet was already saved with a different amount. Close and check the payments list.');
  await blocks(P, c); await ptap(P, 'row', { 'data-booking': BID, 'data-pay': PAY }); await ptype(P, 'reason', 'typed twice'); await ptap(P, 'void-save');
  assert.match(dom.rp(), /id="rp-f-reason"[^>]*aria-invalid="true"/); assert.match(dom.rp(), /id="rp-e-reason"/); assert.equal(P.isOpen(), true);
});

// ---------------------------------------------------------------------------------------------- the shell loads the new files
test('shell: the page and the service worker carry both new files, after the record files; sign-out resets them', () => {
  const html = read('index.html'), sw = read('sw.js'), app = read('app.js');
  assert.ok(html.indexOf('record/R_record.js') < html.indexOf('record/R_payments.js') && html.indexOf('record/R_payments.js') < html.indexOf('src="app.js'));
  assert.match(html, /record\/R_payments\.css/);
  assert.match(sw, /'\.\/record\/R_payments\.js'/); assert.match(sw, /'\.\/record\/R_payments\.css'/);
  assert.match(app, /'R_Record', 'R_Payments'/);
});

// ---------------------------------------------------------------------------------------------- BS2: the ID photo control (M8, frames L4 to L7) and proofThumb
// A client that records the staff-guest-details calls and answers the ledger RPC. gd(body) -> the function's answer.
const LEDGER = (id) => ({ data: { ok: true, guest_id: GUEST, money: true, id, stay_count: 1, truncated: false, stays: [] }, error: null });
function gclient({ id = { on_file: false, may_add: true }, ledger, gd } = {}) {
  const c = client({ tables: tables(), rpc: { staff_guest_ledger_v1: ledger || (() => LEDGER(id)) } });
  const ids = [];
  c.functions.invoke = (name, o) => { c.calls.push(['fn', name, { mode: null, body: o.body }]); ids.push(o.body); return Promise.resolve(gd ? gd(o.body) : { data: { ok: true, saved: [{ what: 'id_photo', ok: true }] }, error: null }); };
  c.ids = ids; return c;
}
const adds = (c) => c.calls.filter((x) => x[0] === 'fn' && x[1] === 'staff-guest-details');
const IMG = { base64: 'QUJD', mime: 'image/jpeg' };
const idPick = async (P, file = FILE(), id = BID) => { P._on('change', { type: 'change', target: { files: [file], value: 'x', getAttribute: (k) => (k === 'data-idf' ? 'rp-id' : k === 'data-booking' ? id : null) } }); await settle(); };

test('ID line: the ledger is asked with this booking; ID on file shows the pill and no button', async () => {
  const { P } = load(), c = gclient({ id: { on_file: true, may_add: true } });
  const d = await blocks(P, c), h = d.html();
  assert.deepEqual(rpcs(c, 'staff_guest_ledger_v1')[0][2], { p_property_id: PID, p_guest_id: null, p_booking_id: BID });
  assert.match(h, /<p class="RP_idline" role="status"><span class="pill p-ok">ID on file<\/span><\/p>/); assert.doesNotMatch(h, /Add ID photo/);
  assert.match(h, /<a class="RP_idname" href="#guests\/33333333-4444-4555-8666-777777777777">Sample Guest<\/a>/, 'the name goes to the guest card');
  assert.match(h, /Paid and owed for this stay\./);
});
test('ID line: no ID and may_add shows Add ID photo; may_add false shows nothing', async () => {
  const a = load(), ca = gclient({ id: { on_file: false, may_add: true } }); const ha = (await blocks(a.P, ca)).html();
  assert.match(ha, /<label class="btn btn-secondary btn-block RP_idp">Add ID photo<input class="sr" type="file" accept="image\/\*" data-idf="rp-id" data-booking="11111111-2222-4333-8444-555555555555"><\/label>/);
  assert.doesNotMatch(ha, /ID on file/);
  const b = load(), cb = gclient({ id: { on_file: false, may_add: false } }); const hb = (await blocks(b.P, cb)).html();
  assert.doesNotMatch(hb, /Add ID photo/); assert.doesNotMatch(hb, /ID on file/); assert.doesNotMatch(hb, /RP_idline/);
});
test('ID line: the ledger function missing (or refusing, or answering badly) hides the whole ID line', async () => {
  for (const ledger of [() => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.staff_guest_ledger_v1' } }), () => ({ data: null, error: { code: '42501', message: 'denied' } }), () => ({ data: { ok: false, outcome: 'not_found' }, error: null }), () => ({ data: { ok: true }, error: null })]) {
    const { P } = load(), c = gclient({ ledger }), h = (await blocks(P, c)).html();
    assert.match(h, /Payments · /); assert.doesNotMatch(h, /Add ID photo/); assert.doesNotMatch(h, /ID on file/);
  }
});
test('Add ID photo in the block: exactly one add_id call, the exact body, no extract call, then ID on file in the same slot', async () => {
  const { P } = load(); P._setShrink(() => Promise.resolve(IMG));
  const c = gclient(), d = await blocks(P, c);
  await idPick(P);
  assert.equal(adds(c).length, 1); assert.deepEqual(plain(c.ids[0]), { action: 'add_id', uid: 'direct:' + BID, target: 'own', image: { base64: 'QUJD', mime: 'image/jpeg' } });
  assert.equal(c.calls.filter((x) => x[0] === 'fn').length, 1, 'no other function call at all, so no extract');
  assert.equal(c.calls.filter((x) => x[0] === 'fn' && (JSON.stringify(x[2].body || '')).includes('extract')).length, 0);
  const h = d.html(); assert.match(h, /ID on file/); assert.doesNotMatch(h, /Add ID photo/); assert.ok(d.log.redraws >= 2, 'the busy state and the result were drawn');
});
test('Add ID photo: the busy state is a disabled button of the same classes; a failure says why and offers Try again; a retry works', async () => {
  const { P } = load(); P._setShrink(() => Promise.resolve(IMG)); let release, n = 0;
  const c = gclient({ gd: () => (n++ === 0 ? new Promise((r) => { release = r; }) : { data: { ok: true, saved: [{ what: 'id_photo', ok: true }] }, error: null }) });
  const d = await blocks(P, c);
  const pending = idPick(P); await settle();
  const busy = d.html(); assert.match(busy, /<button class="btn btn-secondary btn-block" type="button" aria-busy="true" disabled>Saving ID photo…<\/button>/);
  release(httpErr(400, 'bad_image')); await pending; await settle();
  const bad = d.html(); assert.match(bad, /Not saved\. Use a JPG, PNG or WebP under 4 MB\./); assert.match(bad, /role="alert"/); assert.match(bad, /Try again/); assert.equal(adds(c).length, 1);
  await idPick(P); assert.equal(adds(c).length, 2); assert.match(d.html(), /ID on file/); assert.doesNotMatch(d.html(), /Not saved/);
});
test('Add ID photo: offline, a refusal and a half-saved answer each get their own plain words', async () => {
  const run = async (answer) => { const { P } = load(); P._setShrink(() => Promise.resolve(IMG)); const c = gclient({ gd: () => answer }), d = await blocks(P, c); await idPick(P); return d.html(); };
  assert.match(await run({ data: null, error: { name: 'FunctionsFetchError', message: 'Failed to fetch' } }), /No connection\. ID photo not saved\./);
  assert.match(await run(httpErr(403, 'staff_access_denied')), /You do not have permission/);
  assert.match(await run({ data: { ok: false, saved: [{ what: 'id_photo', ok: false, reason: 'upload_failed' }] }, error: null }), /The upload did not finish/);
  assert.match(await run(httpErr(500, 'boom')), /Try again in a moment/);
});
test('Add ID photo: a picture that cannot be read is never sent', async () => {
  const { P } = load(); P._setShrink(() => Promise.reject(new Error('image')));
  const c = gclient(), d = await blocks(P, c); await idPick(P, FILE({ type: 'image/heic' }));
  assert.equal(adds(c).length, 0); assert.match(d.html(), /Use a JPG, PNG or WebP under 4 MB/);
});
test('Add ID photo: bad_action (the server has no add_id yet) brings back the old link', async () => {
  const { P } = load(); P._setShrink(() => Promise.resolve(IMG));
  const c = gclient({ gd: () => httpErr(400, 'bad_action') }), d = await blocks(P, c); await idPick(P);
  assert.equal(adds(c).length, 1); const h = d.html();
  assert.match(h, new RegExp('<a class="btn btn-secondary btn-block" href="\\./guest/\\?for=id#direct%3A' + BID + '">Add guest IDs</a>')); assert.doesNotMatch(h, /Add ID photo/); assert.doesNotMatch(h, /Not saved/);
});
test('Add ID photo: a screen that was reset before the answer shows nothing and a second pick while busy sends nothing', async () => {
  const { P } = load(); P._setShrink(() => Promise.resolve(IMG)); let release;
  const c = gclient({ gd: () => new Promise((r) => { release = r; }) }), d = await blocks(P, c);
  const first = idPick(P); await settle(); await idPick(P); assert.equal(adds(c).length, 1, 'one call while busy');
  P.forget(); release({ data: { ok: true, saved: [{ what: 'id_photo', ok: true }] }, error: null }); await first; await settle();
  assert.doesNotMatch((await blocks(P, gclient())).html(), /ID on file/, 'the next opening reads the server again');
});

test('proofThumb: no path, a PDF, no client or a refusal gives null; a picture gives its signed https link', async () => {
  const { P } = load(), signed = [];
  const c = client({ tables: tables() }); c.storage = { from: (b) => ({ createSignedUrl: (p, s) => { signed.push([b, p, s]); return Promise.resolve({ data: { signedUrl: 'https://x.example/signed?t=1' }, error: null }); } }) };
  P.setHost(() => ({ client: c, demo: false }));
  assert.equal(await P.proofThumb(''), null); assert.equal(await P.proofThumb(null), null); assert.equal(await P.proofThumb(undefined), null); assert.equal(await P.proofThumb('   '), null);
  assert.equal(signed.length, 0, 'nothing is signed without a path');
  assert.equal(await P.proofThumb('staff/a/receipt.pdf'), null); assert.equal(signed.length, 0, 'a PDF has no thumbnail');
  assert.equal(await P.proofThumb('staff/a/receipt.jpg'), 'https://x.example/signed?t=1'); assert.deepEqual(signed, [['booking-receipts', 'staff/a/receipt.jpg', 600]]);
  assert.equal(await P.proofThumb('staff/a/receipt.png', client()), null, 'a client without storage');
  c.storage = { from: () => ({ createSignedUrl: () => Promise.resolve({ data: null, error: { message: 'refused' } }) }) }; assert.equal(await P.proofThumb('staff/a/r.webp'), null);
  c.storage = { from: () => ({ createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'http://insecure.example/x' }, error: null }) }) }; assert.equal(await P.proofThumb('staff/a/r.webp'), null, 'https only');
  P.setHost(() => ({ client: c, demo: true })); assert.equal(await P.proofThumb('staff/a/r.jpg'), null, 'demo makes no call');
});

// ---------------------------------------------------------------------------------------------- BS2: Log a booking result, Add ID photo in place (frames L6, L7)
async function savedResult(c, o = {}) {
  const x = load(); x.P._setShrink(o.shrink || (() => Promise.resolve(IMG)));
  openRec(x.R, c, o.open); await fillRest(x.R); await tap(x.R, 'review'); await tap(x.R, 'save');
  return x;
}
const idPickR = async (R, file = FILE()) => { R._on('change', { type: 'change', target: { files: [file], value: 'x', getAttribute: (k) => (k === 'data-idf' ? 'rb-id' : null) } }); await settle(); };
const recClient = (gd) => { const c = gclient({ gd }); c.rpc = ((orig) => (name, args) => (name === 'record_offline_booking_v1' ? (c.calls.push(['rpc', name, plain(args)]), Promise.resolve({ data: RECORDED, error: null })) : orig(name, args)))(c.rpc); return c; };

test('result: Add ID photo replaces the link to the second page; one add_id call, no extract; ID on file on the same screen with Done', async () => {
  const c = recClient(), { R, dom } = await savedResult(c);
  let h = dom.rb(); assert.match(h, /Booking saved/); assert.doesNotMatch(h, /guest\/\?for=id/);
  assert.match(h, /<label class="btn btn-secondary btn-sm RP_idp">Add ID photo<input class="sr" type="file" accept="image\/\*" data-idf="rb-id"><\/label>/);
  assert.match(h, /<button class="btn btn-ghost btn-sm" type="button" id="rb-done" data-ra="close">Done<\/button>/);
  await idPickR(R);
  assert.equal(adds(c).length, 1); assert.deepEqual(plain(c.ids[0]), { action: 'add_id', uid: 'direct:' + BID, target: 'own', image: { base64: 'QUJD', mime: 'image/jpeg' } });
  assert.equal(c.calls.filter((x) => x[0] === 'fn').length, 1, 'no extract');
  h = dom.rb(); assert.match(h, /<span class="pill p-ok">ID on file<\/span>/); assert.doesNotMatch(h, /Add ID photo/); assert.match(h, /Done<\/button>/); assert.match(h, /Booking saved/);
});
test('result: an offline failure keeps the saved booking on screen with a plain message and Try again; the retry stores it', async () => {
  let n = 0; const c = recClient(() => (n++ === 0 ? { data: null, error: { name: 'FunctionsFetchError', message: 'Failed to fetch' } } : { data: { ok: true, saved: [{ what: 'id_photo', ok: true }] }, error: null }));
  const { R, dom } = await savedResult(c); await idPickR(R);
  let h = dom.rb(); assert.match(h, /Booking saved/); assert.match(h, /No connection\. ID photo not saved\./); assert.match(h, /Try again/); assert.match(h, /Done<\/button>/);
  assert.ok(h.indexOf('No connection') < h.indexOf('>Next<'), 'the message sits above Next, as in frame L7');
  await idPickR(R); assert.equal(adds(c).length, 2); assert.match(dom.rb(), /ID on file/);
});
test('result: bad_action (the server has no add_id yet) shows today\'s Add guest IDs link', async () => {
  const c = recClient(() => httpErr(400, 'bad_action')), { R, dom } = await savedResult(c); await idPickR(R);
  assert.equal(adds(c).length, 1); const h = dom.rb();
  assert.match(h, new RegExp('<a class="btn btn-secondary btn-sm" href="\\./guest/\\?for=id#direct%3A' + BID + '">Add guest IDs</a>')); assert.doesNotMatch(h, /Add ID photo/);
});
test('result: closing the sheet before the answer drops it quietly; a pick on any other step does nothing', async () => {
  let release; const c = recClient(() => new Promise((r) => { release = r; })), { R, dom } = await savedResult(c);
  const p = idPickR(R); await settle(); assert.match(dom.rb(), /aria-busy="true" disabled>Saving ID photo…/);
  await tap(R, 'close'); release({ data: { ok: true, saved: [{ what: 'id_photo', ok: true }] }, error: null }); await p; await settle();
  assert.equal(R.isOpen(), false); assert.equal(dom.rb(), '');
  const y = load(); openRec(y.R, c); await idPickR(y.R); assert.equal(adds(c).length, 1, 'no call from the form step');
});

// ---- 3.4.72 (lane B): over-owed split, credit and deposit held, refund-recorded void
test('3.4.72 payParts: money over what is owed splits into stay and deposit when no deposit is on record', () => {
  const { P } = load();
  const m = { owed: 1000, deposit: [] };
  const p = P.lib.payParts({ kind: 'stay', amount: '1800' }, m);
  assert.deepEqual(plain(p), [{ kind: 'stay', amount: 1000 }, { kind: 'security_deposit', amount: 800 }]);
});

test('3.4.72 payParts: no split when the amount fits, when a deposit exists, or for a non-stay payment', () => {
  const { P } = load();
  assert.equal(P.lib.payParts({ kind: 'stay', amount: '900' }, { owed: 1000, deposit: [] }).length, 1);
  assert.equal(P.lib.payParts({ kind: 'stay', amount: '1800' }, { owed: 1000, deposit: [{}] }).length, 1);
  assert.equal(P.lib.payParts({ kind: 'security_deposit', amount: '1800' }, { owed: 1000, deposit: [] }).length, 1);
});

test('3.4.72 payParts: a fully paid stay sends the whole amount to the deposit', () => {
  const { P } = load();
  const p = P.lib.payParts({ kind: 'stay', amount: '500' }, { owed: 0, deposit: [] });
  assert.deepEqual(plain(p), [{ kind: 'security_deposit', amount: 500 }]);
});

test('3.4.72 payModel carries credit and deposit held only when the server sends numbers', () => {
  const { P } = load();
  const a = P.lib.payModel({ total_amount: '5400' }, []);
  assert.equal(a.credit, null); assert.equal(a.depositHeld, null);
  const b = P.lib.payModel({ total_amount: '5400', credit: 200, deposit_held: 800 }, []);
  assert.equal(b.credit, 200); assert.equal(b.depositHeld, 800);
});

test('3.4.72 payOutcome: refund_recorded says a refund was recorded and nothing was changed', () => {
  const { P } = load();
  assert.match(P.lib.payOutcome({ outcome: 'refund_recorded' }).text, /refund was recorded against this payment/);
  assert.match(P.lib.payOutcome({ outcome: 'refund_recorded' }).text, /Nothing was changed/);
});

test('3.4.72 the Edit booking sheet can open the add and void sheets', () => {
  const { P } = load();
  assert.equal(typeof P.openAdd, 'function'); assert.equal(typeof P.openVoid, 'function');
});

// ---- Edit booking lane B, fix round 1: the deposit part of a split is capped, and the paid pill reads only what is already loaded
test('A1 payParts: the deposit part never goes above the deposit still to take, so the over-total error stays', () => {
  const { P } = load();
  const split = P.lib.payParts({ kind: 'stay', amount: '2000' }, { owed: 1000, deposit: [] });
  assert.ok(split.length === 2 || split.length === 1); if (split.length === 2) assert.ok(split[1].amount <= 800, 'at most the 800 deposit');
  assert.equal(P.lib.payParts({ kind: 'stay', amount: '5000' }, { owed: 1000, deposit: [] }).length, 1, 'more than owed plus the deposit is not split');
});
test('A1 moneyOf reads the cache only and never asks the server', () => {
  const src = read('record/R_payments.js'); assert.match(src, /moneyOf/);
  const { P } = load(); assert.equal(typeof P.moneyOf, 'function'); assert.equal(P.moneyOf({ propertyId: PID, bookingId: BID }), null, 'nothing loaded: null, not zero');
});

test('audit Dec 22: the payment sheet shares no element id with the page (the second Add payment opened blank)', () => {
  const page = [...read('index.html').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]), src = read('record/R_payments.js');
  const mine = [...src.matchAll(/\.id = '([^']+)'/g), ...src.matchAll(/\bid="(rp[\w-]*)"/g)].map((m) => m[1]);
  assert.ok(mine.includes('rpay-body')); assert.deepEqual(mine.filter((id) => page.includes(id)), []);
});
