// v7 board 6 (Mark as Paid reading), built on the lane C harness. The admin "Pay staff" screen, run in a fake browser. Every server call is mocked and the exact RPC / function name and argument keys are asserted.
// The payout payload here is SYNTHETIC (a ZZ account). Nothing reads the real clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { FakeEl, fire, load, plain, spyStorage, target, tick, until } from './C_dom-harness.mjs';
const req = createRequire(import.meta.url);
const QrPh = req('../pay/C_qrph.js');
const A = req('../pay/C_admin-lib.js');

const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
const body = tlv('00', '01') + tlv('01', '11') + tlv('27', tlv('00', 'com.p2pqrpay') + tlv('01', 'ZZTESTPHZZZ') + tlv('02', '99964403') + tlv('03', '9990000111122223')) + tlv('52', '6016') + tlv('53', '608') + tlv('58', 'PH') + tlv('59', 'ZZ TEST PAYEE') + tlv('60', 'TESTCITY') + '6304';
const STATIC = body + QrPh.crc16(body);
const PROP = '6ae230f4-c189-4547-84b1-cb6e0b2cc9bd';
const REQ = { id: 'req1', ref: 'ABCD1234', status: 'requested', payee_name: 'Honey', total: 500, created_at: '2026-10-13T02:00:00Z', has_qr: true, lines: [{ kind: 'clean', date: '2026-10-10', type: 'turnover', amount: 500 }] };

function boot(handlers = {}) {
  const els = { C_pay_admin: new FakeEl('C_pay_admin'), C_done: new FakeEl('C_done'), C_file: new FakeEl('C_file') };
  const rpcs = [], fns = [], fetches = [], copied = [], pagehide = [];
  const store = spyStorage(), sess = spyStorage(), cachesTouched = [];
  const ctx = {
    console, setTimeout, clearTimeout, setImmediate, Promise, Uint8Array, ArrayBuffer, TextEncoder, JSON, Math, Object, Array, String, Number, Error, isNaN, parseInt, atob, btoa, encodeURIComponent, decodeURIComponent,
    crypto: globalThis.crypto, localStorage: store.st, sessionStorage: sess.st, caches: { open: () => { cachesTouched.push('open'); } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    Image: class { set src(v) { this.naturalWidth = 2000; this.naturalHeight = 1000; setImmediate(() => this.onload()); } },
    File: class { constructor(parts, name) { this.name = name; } },
    navigator: { userAgent: 'test', clipboard: { writeText: async (t) => { copied.push(t); } } },
    document: {
      getElementById: (id) => els[id] || null,
      createElement: (tag) => (tag === 'canvas' ? { getContext: () => ({ drawImage() {}, fillRect() {} }), toBlob(cb) { cb({ arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer, type: 'image/jpeg' }); } } : { click() {}, select() {} }),
      body: { appendChild() {}, removeChild() {} }, execCommand: () => true,
    },
    fetch: async (url, init) => { fetches.push({ url, init }); return { json: async () => (handlers.fetch ? handlers.fetch(url, init) : { ok: true, path: `${PROP}/c5100000-0000-4000-8000-0000000000a3/sub/shot.jpg`, sha256: '1'.repeat(64) }) }; },
    supabase: { createClient: () => ({
      auth: { getSession: async () => ({ data: { session: { access_token: 'tok', user: { id: 'me-1' } } } }) },
      rpc: async (name, args) => { rpcs.push([name, args]); return (handlers.rpc && handlers.rpc(name, args)) || { data: null, error: { code: 'PGRST202' } }; },
      ...(handlers.fn ? { functions: { invoke: async (name, o) => { fns.push([name, { ...o.headers }, o.body]); return handlers.fn(name, o); } } } : {}),
    }) },
  };
  ctx.self = ctx; ctx.window = ctx; ctx.addEventListener = (t, f) => { if (t === 'pagehide') pagehide.push(f); };
  load(['icons.js', 'lib.js', 'pay/pay-lib.js', 'pay/C_qrph.js', 'pay/C_qr.js', 'pay/C_admin-lib.js'], ctx);
  const seen = []; const orig = ctx.C_QR.matrix; ctx.C_QR.matrix = (t, m) => { seen.push(t); return orig(t, m); };
  load(['pay/C_admin.js'], ctx);
  return { fns, ctx, root: els.C_pay_admin, els, rpcs, fetches, copied, pagehide, seen, touched: { local: store.touched, session: sess.touched, caches: cachesTouched } };
}

const LIST = () => ({ data: { ok: true, requests: [{ ...REQ, lines: [...REQ.lines] }] }, error: null });
const RPC = (name) => ({
  staff_pay_admin_list_v1: LIST(), staff_pay_payout_qr_v1: { data: { ok: true, id: 'req1', ref: 'ABCD1234', status: 'requested', payee_name: 'Honey', total: 500, payout_qrph: STATIC }, error: null },
  staff_pay_admin_step_v1: { data: { ok: true, status: 'paying' }, error: null }, staff_pay_admin_settle_v1: { data: { ok: true, status: 'paid' }, error: null },
}[name]);
const READ = (read, prior) => async () => ({ data: { ok: true, outcome: 'read', read, note: null, prior_use: prior || [] }, error: null });
const SHOT = { name: 'shot one.png', type: 'image/png', size: 2048 };
async function openPay(fn) { const b = boot({ rpc: RPC, fn }); await tick(); await fire(b.root, 'click', { target: target({ 'data-act': 'pay', 'data-id': 'req1' }) }); await tick(); return b; }

test('board 6: the screenshot is read by pay request id, with the R_payments call pattern (x-mode in a header, the picture as the body)', async () => {
  const b = await openPay(READ({ amount: 500, reference: '1234 5678 9012', date: '2026-10-14', channel: 'Demo Bank' }));
  await fire(b.root, 'change', { target: { id: 'C_file', files: [SHOT] } }); await tick(); await tick();
  assert.equal(b.fns.length, 1); const [name, h, bodyArg] = b.fns[0];
  assert.equal(name, 'staff-payment-proof');
  assert.deepEqual(h, { 'x-mode': 'read_pay_request', 'x-pay-request-id': 'req1', 'x-receipt-filename': 'shot one.png', 'Content-Type': 'image/png' });
  assert.equal(bodyArg, SHOT, 'the picture itself is the body');
  const html = b.root.innerHTML;
  assert.match(html, /id="C_ref"[^>]*value="1234 5678 9012"/); assert.match(html, /id="C_from_reference"><span class="pill p-info">From screenshot<\/span>/);
  assert.match(html, /id="C_from_amount"><span class="pill p-info">From screenshot<\/span><span class="help C_match">Matches the request<\/span>/, 'the amount the page set from the request counts as empty');
  assert.equal(b.els.C_done.disabled, false, 'amount and reference are filled, so Mark as paid is live');
});

test('board 6: only empty fields are filled; a typed value stays and gets no tag; typing over a filled one drops its tag', async () => {
  const b = await openPay(READ({ amount: 480, reference: 'READREF99' }));
  await fire(b.root, 'input', { target: { id: 'C_ref', value: 'TYPED1234' } });
  await fire(b.root, 'change', { target: { id: 'C_file', files: [SHOT] } }); await tick(); await tick();
  let html = b.root.innerHTML;
  assert.match(html, /id="C_ref"[^>]*value="TYPED1234"/); assert.doesNotMatch(html, /C_from_reference/);
  assert.match(html, /id="C_amt"[^>]*value="480"/); assert.match(html, /Differs from the request \(₱500\)/);
  await fire(b.root, 'input', { target: { id: 'C_amt', value: '500' } });
  assert.equal(b.ctx.document.getElementById('C_from_amount'), null);
});

test('board 6: prior_use shows the reuse warning; it does not block (the server still refuses a reuse on save)', async () => {
  const b = await openPay(READ({ amount: 500, reference: 'R1234567' }, [{ pay_request_id: 'req0', ref: 'DEMO0000', match: 'reference', seen_at: '2026-10-09T04:00:00Z' }]));
  await fire(b.root, 'change', { target: { id: 'C_file', files: [SHOT] } }); await tick(); await tick();
  assert.match(b.root.innerHTML, /<div class="errbox C_used" role="alert">[\s\S]*?That reference was used before on request DEMO0000\. Check it is the screenshot of this payment\./);
});

test('board 6: a failed read, an older server (invalid_mode) or no functions client changes nothing: the admin types as before', async () => {
  for (const fn of [async () => ({ data: null, error: { context: { status: 400, json: async () => ({ error: 'invalid_mode' }) } } }), async () => { throw new Error('offline'); }, async () => ({ data: null, error: { context: { status: 404, json: async () => ({}) } } })]) {
    const b = await openPay(fn);
    await fire(b.root, 'change', { target: { id: 'C_file', files: [SHOT] } }); await tick(); await tick();
    const html = b.root.innerHTML;
    assert.doesNotMatch(html, /From screenshot|C_used|Reading the screenshot/); assert.match(html, /id="C_amt"[^>]*value="500"/); assert.match(html, /id="C_ref"[^>]*value=""/);
    assert.match(html, /id="C_done" data-act="settle" disabled/, 'still off until the reference is typed');
    await fire(b.root, 'input', { target: { id: 'C_ref', value: 'ab12345678' } }); assert.equal(b.els.C_done.disabled, false);
  }
  const plainB = boot({ rpc: RPC }); await tick(); await fire(plainB.root, 'click', { target: target({ 'data-act': 'pay', 'data-id': 'req1' }) }); await tick();
  await fire(plainB.root, 'change', { target: { id: 'C_file', files: [SHOT] } }); await tick();
  assert.equal(plainB.fns.length, 0); assert.match(plainB.root.innerHTML, /type the amount and reference yourself\. Mark as Paid stays off until both are filled\./);
});

test('board 6: a PDF or an unknown picture type is not sent for reading', async () => {
  const b = await openPay(READ({ amount: 500, reference: 'X1234' }));
  await fire(b.root, 'change', { target: { id: 'C_file', files: [{ name: 'a.heic', type: 'image/heic', size: 10 }] } }); await tick();
  assert.equal(b.fns.length, 0);
});

test('board 6 ?demo: the demo client answers the read with sample values', async () => {
  const fs2 = await import('node:fs'); const src = fs2.readFileSync(new URL('../pay/C_admin.js', import.meta.url), 'utf8');
  assert.match(src, /h\['x-mode'\] !== 'read_pay_request'/); assert.match(src, /reference: '1234 5678 9012', date: '2026-10-14', channel: 'Demo Bank'/);
});

test('PF_ shared helpers: fill only empty, normalise the read, reuse words, one set of photo error words', () => {
  const P = req('../pay/pay-lib.js');
  const f = { amount: '', reference: 'MINE' };
  assert.deepEqual(P.PF_fill(f, P.PF_fields({ amount: '1235.5', reference: ' 9988 ', date: '2026-10-14T01:00:00Z' }), { amount: 'amount', reference: 'reference' }), ['amount']);
  assert.deepEqual(f, { amount: '1235.50', reference: 'MINE' });
  assert.deepEqual(P.PF_fields({ amount: 0, reference: '', date: 'x' }), { amount: null, reference: null, date: null, channel: null });
  assert.equal(P.PF_priorWords([]), '');
  assert.equal(P.PF_priorWords([{ booking_id: 'abcdef12-0000', match: 'image' }]), 'This screenshot was used before on booking DIR ABCDEF12. Check it is the screenshot of this payment.');
  assert.equal(P.PF_check(null), 'No file picked.'); assert.equal(P.PF_check({ type: 'image/png', size: 0 }), 'That file is empty.');
  assert.equal(P.PF_check({ type: 'image/png', size: 11 * 1024 * 1024 }), 'That file is over 10 MB. Send a smaller photo or a screenshot.');
  assert.equal(P.PF_check({ type: 'application/pdf', size: 9 }, { types: P.PF_IMAGES }), 'Only a JPEG, PNG or WebP photo.');
  assert.equal(P.PF_err('blob'), P.PF_WORDS.image); assert.equal(P.PF_err('nosha'), P.PF_WORDS.upload);
});

test('v6 motion: the From screenshot tags reveal once, on the render that brought them, and not on the next one', async () => {
  const b = await openPay(READ({ amount: 500, reference: '1234 5678 9012' }));
  await fire(b.root, 'change', { target: { id: 'C_file', files: [SHOT] } }); await tick(); await tick();
  assert.match(b.root.innerHTML, /<span class="C_from M_rev" id="C_from_reference">/);
  await fire(b.root, 'click', { target: target({ 'data-act': 'sent' }) }); await tick();
  assert.match(b.root.innerHTML, /<span class="C_from" id="C_from_reference">/);
});
