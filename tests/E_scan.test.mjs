// D-479 L3 (Staff 3.4.93): Scan a receipt (expenses/E_scan.js, lazy) inside Expenses (expenses/E_expenses.js).
// Both scripts run in a vm sandbox with a tiny fake DOM and a fake Supabase client that records every call. E_scan.js is evaluated ONLY when the lazy loader asks for it.
// Contract: docs/receipt-upload-ocr-20261216/contracts.md (ocr-receipt mode scan, the receipt_scan_* functions, "L1 as built"). Hand-computed expectations throughout.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const LIBJS = createRequire(import.meta.url)('../lib.js'), PAYLIB = createRequire(import.meta.url)('../pay/pay-lib.js');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const EXP = read('expenses/E_expenses.js'), SCAN = read('expenses/E_scan.js'), SCSS = read('expenses/E_scan.css'), ECSS = read('expenses/E_expenses.css'), APP = read('app.js'), SW = read('sw.js'), STOCK = read('stock/I_stock.js');
const NOW = Date.parse('2026-11-23T03:00:00Z'), PROP = '6ae230f4-c189-4547-84b1-cb6e0b2cc9bd';
const tick = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const plain = (x) => JSON.parse(JSON.stringify(x));

class Node { constructor() { this.html = ''; this.textContent = ''; } set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; } }
class FakeEl {
  constructor() { this.html = ''; this.l = {}; this.kids = {}; this.q = {}; }
  set innerHTML(v) { this.html = String(v); this.kids = {}; }
  get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] ||= []).push(f); }
  removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelector(sel) { if (sel === '.RC_view' || sel === '.RC_live') return (this.kids[sel] ||= new Node()); return (this.q[sel] ||= { disabled: undefined, scrollIntoView() {} }); }
  all() { return this.html + (this.kids['.RC_view'] ? this.kids['.RC_view'].html : ''); }
}
function loadModules() {
  const win = { ICON: (n) => `<i data-ic="${n}"></i>`, CS: { PF_pickPair: LIBJS.PF_pickPair, RM_earlier: LIBJS.RM_earlier }, CSPay: PAYLIB };
  const ctx = { window: win, navigator: { onLine: true }, Intl, Date, Promise, JSON, Math, console, setTimeout: (f, ms) => { const t = setTimeout(f, ms); if (t && t.unref) t.unref(); return t; }, clearTimeout, setInterval() {}, clearInterval() {}, Uint8Array, atob, URL: { createObjectURL: () => 'blob:thumb', revokeObjectURL() {} }, Blob: class {} };
  vm.createContext(ctx); vm.runInContext(EXP, ctx, { filename: 'E_expenses.js' }); win.E_Expenses._setClock(() => NOW);
  return { win, ctx, loadScan: () => vm.runInContext(SCAN, ctx, { filename: 'E_scan.js' }) };
}
const ROW = (o = {}) => ({ id: 'r1', date: '2026-11-22', amount: '1200.00', category: 'supplies', label: 'Supplies', payee: 'Sample hardware', notes: 'Bulbs', status: 'confirmed', chip: 'manual', has_receipt: false, locked: false, amount_locked: false, stock: null, lookalike_id: null, created_at: '2026-11-22T02:00:00Z', receipt_ref: null, receipt_can: { add: true, replace: false, remove: false }, ...o });
const SCREEN = (o = {}) => ({ ok: true, month: '2026-11-01', total: 3000, count: 1, prev_total: 0, basis: 0, basis_months: [], pending: { count: 0, total: 0 }, by_category: [], rows: [ROW()], unpriced: { count: 0, items: [] }, unlinked: 0, categories: [{ slug: 'supplies', label: 'Supplies' }], can_write: true, more: false, ...o });

// a receipt like the approved mockup (frame 3): a matched alias line, a pack line, a Suggested line, a new item and a home line
const IT = (id, name, unit = 'pc', per = 1) => ({ id, name, unit, units_per_purchase: per, purchase_unit: null, last_unit_cost: 10 });
const LN = (o) => ({ line_no: 1, description: 'X', qty: 1, pack_size: null, line_total: 10, match_item_id: null, match_score: 0, match_source: null, suggest_item_id: null, suggest_confidence: null, item: null, suggest_item: null, ...o });
const LINES = () => [
  LN({ line_no: 1, description: 'JOY DW LIQ 250ML', qty: 2, line_total: 179.5, match_item_id: 'i-joy', match_score: 1, match_source: 'alias', item: IT('i-joy', 'Dishwashing Liquid (Joy)') }),
  LN({ line_no: 2, description: 'BREEZE PWD 6+1', qty: 5, pack_size: 7, line_total: 610, match_item_id: 'i-br', match_score: 0.95, match_source: 'score', item: IT('i-br', 'Breeze (sachet)', 'sachet', 7) }),
  LN({ line_no: 3, description: 'ARPLUS DW LIQ 250ML', qty: 1, line_total: 98.5, suggest_item_id: 'i-gen', suggest_confidence: 0.7, suggest_item: { id: 'i-gen', name: 'Generic Dish Liquid' } }),
  LN({ line_no: 4, description: 'PLEDGE AIR FRESH 300ML', qty: 1, line_total: 289 }),
  LN({ line_no: 5, description: 'SINANDOMENG RICE 5KG', qty: 1, line_total: 405 })
];
const CATS = [{ id: 'c-clean', name: 'Cleaning' }, { id: 'c-sup', name: 'Supplies' }];
const READ = (o = {}, lines = LINES()) => ({ ok: true, draft: { id: 'd1', status: 'scan_review', vendor: 'KCC Mall', purchased_on: '2026-11-22', total: 1581.5, paid: true, payment_method: 'card', card_last4: '7070', receipt_path: 'p', transaction_id: null, created_at: 'x', ...o }, lines, categories: CATS, decisions: null });
const POSTED = (o = {}) => ({ ok: true, status: 'scan_posted', stock_txn_id: 's1', stock_txn_status: 'confirmed', expense_txn_ids: ['e1'], stock_total: 888, expense_total: 289, replay: false, new_items: [], ...o });
const JPG = { name: 'r.jpg', type: 'image/jpeg', size: 1000 };
const SHRINK = () => Promise.resolve({ base64: 'QUJD', mime: 'image/jpeg' });

function fakeClient({ rpc = {}, fn = {} } = {}) {
  const calls = [], fns = [];
  const reply = (r) => Promise.resolve(r && typeof r.then === 'function' ? r : { data: r, error: null });
  return {
    calls, fns,
    rpc(name, args) { calls.push([name, plain(args || {})]); const h = rpc[name]; if (!h) return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.' + name } }); const r = h(args); return r && r.error !== undefined && r.data !== undefined ? Promise.resolve(r) : reply(r); },
    functions: { invoke(name, o) { fns.push([name, plain(o.body)]); const h = fn[o.body.mode]; if (!h) return Promise.resolve({ data: null, error: { context: { status: 404, json: () => Promise.resolve({}) } } }); const r = h(o.body); return Promise.resolve({ data: r, error: null }); } }
  };
}
let keyN = 0;
async function boot({ role = 'owner', screen = SCREEN(), rpc = {}, fn = {}, readFile, scanLoads } = {}) {
  const env = loadModules(), el = new FakeEl(), nav = [], toasts = [], loads = { n: 0 };
  const client = fakeClient({ rpc: { expenses_screen_v1: () => screen, ...rpc }, fn });
  env.E = env.win.E_Expenses;
  env.E.mount(el, { client, role, propertyId: PROP, navigate: (h) => nav.push(h), toast: (m) => toasts.push(m), haptic() {}, newKey: (p) => `${p}-${String(++keyN).padStart(8, '0')}`, shrinkImage: SHRINK, readFile, loadScan: () => { loads.n++; env.loadScan(); return env.win.E_Scan; } });
  await tick();
  const fire = async (type, ev) => { for (const f of el.l[type] || []) f(ev); await tick(); };
  const fireNow = (type, ev) => { for (const f of el.l[type] || []) f(ev); }; // no wait: a second tap before the first answer
  const target = (attrs, extra = {}) => { const t = { ...extra, getAttribute: (k) => (k in attrs ? attrs[k] : null), closest: (sel) => { const m = /^\[([\w-]+)\]$/.exec(sel); return m && m[1] in attrs ? t : null; } }; return t; };
  const sAttrs = (act, id, i) => ({ 'data-s': act, ...(id !== undefined ? { 'data-id': id } : {}), ...(i !== undefined ? { 'data-i': String(i) } : {}) });
  return { ...env, el, client, nav, toasts, loads, html: () => el.all(), text: () => el.all().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
    e: (act, id) => fire('click', { type: 'click', target: target({ 'data-e': act, ...(id !== undefined ? { 'data-id': id } : {}) }) }),
    k: (k) => fire('click', { type: 'click', target: target({ 'data-e': 'lf-tick', 'data-k': k }) }), // 3.11.0: a tick in the shared Filter sheet
    s: (act, id, i) => fire('click', { type: 'click', target: target(sAttrs(act, id, i)) }),
    sNow: (act, id, i) => fireNow('click', { type: 'click', target: target(sAttrs(act, id, i)) }),
    type: (f, value) => fire('input', { type: 'input', target: target({ 'data-sf': f }, { value }) }),
    change: (f, value) => fire('change', { type: 'change', target: target({ 'data-sf': f }, { value }) }),
    pick: (file) => fire('change', { type: 'change', target: target({ 'data-s': 'file' }, { files: [file], value: '' }) }),
    sent: (name) => client.calls.filter((x) => x[0] === name), view: () => el.kids['.RC_view'] };
}
const SCAN_OK = (o = {}) => ({ ok: true, draft_id: 'd1', auto_saved: false, ...o });
// a boot that is one tap and one file away from the check page
async function atReview({ read = READ(), post, fn, rpc = {}, screen } = {}) {
  const b = await boot({ screen, fn: { scan: () => SCAN_OK(), ...fn }, rpc: { receipt_scan_read_v1: () => read, receipt_scan_post_v1: post || (() => POSTED()), receipt_scan_wait_v1: () => ({ ok: true, status: 'scan_waiting' }), receipt_scan_cancel_v1: () => ({ ok: true }), receipt_scan_undo_v1: () => ({ ok: true }), ...rpc } });
  await b.e('scan'); await b.pick(JPG); return b;
}

// ------------------------------------------------------------------------------------------------ the bar, the role gate, the lazy load
test('L3 bar: one large "Add expense" and the camera button "Scan a receipt" (3.11.0, board ExpensesAfter) for a role with approve_payment; a read-only screen has no bar', async () => {
  for (const role of ['owner', 'admin', 'finance']) { const b = await boot({ role }); assert.match(b.html(), /class="E_sticky"><button class="btn btn-primary" type="button" data-e="add">Add expense<\/button><button class="btn btn-secondary E_cam" type="button" data-e="scan" aria-label="Scan a receipt"[^>]*>(<i[^>]*><\/i>)?<\/button>/, role); }
  const ro = await boot({ screen: SCREEN({ can_write: false }) }); assert.doesNotMatch(ro.html(), /E_sticky|Scan a receipt/);
  const L = (await boot()).E.lib; assert.equal(L.canScan('owner'), true); assert.equal(L.canScan('finance'), true); assert.equal(L.canScan('cleaner'), false); assert.equal(L.canScan('laundry'), false); assert.equal(L.canScan(undefined), false);
  assert.match(ECSS, /\.E_sticky \{[^}]*grid-template-columns: 1fr 64px;/);
});
test('L3 lazy: E_scan.js is not read until the tap, loads once, and the scan opens as ONE page (no sheet on a sheet)', async () => {
  const b = await boot(); assert.equal(b.loads.n, 0); assert.equal(b.win.E_Scan, undefined);
  await b.e('scan'); assert.equal(b.loads.n, 1); assert.ok(b.win.E_Scan);
  assert.match(b.html(), /Scan a receipt<\/h2>/); assert.match(b.html(), /Take a photo/); assert.match(b.html(), /Choose a file/); assert.match(b.html(), /data-s="file"/);
  assert.doesNotMatch(b.html(), /E_sheet|E_scrim|E_chooser/, 'no sheet on the scan page'); assert.doesNotMatch(b.html(), /E_sticky/, 'the list is not under the page');
  await b.e('scan'); assert.equal(b.loads.n, 1, 'a second tap does not load again');
  assert.match(SW, /'\.\/expenses\/E_scan\.js', '\.\/expenses\/E_scan\.css'/, 'the shell caches the two files');
  assert.doesNotMatch(read('index.html'), /E_scan/, 'never a static tag');
});
test('L3 lazy: a failed load is not remembered and says so', async () => {
  const env = loadModules(), el = new FakeEl(), toasts = []; let n = 0;
  env.win.E_Expenses.mount(el, { client: fakeClient({ rpc: { expenses_screen_v1: () => SCREEN() } }), role: 'owner', propertyId: PROP, toast: (m) => toasts.push(m), loadScan: () => { n++; return Promise.reject(new Error('load')); } }); await tick();
  const fire = async () => { for (const f of el.l.click) f({ type: 'click', target: { getAttribute: (k) => (k === 'data-e' ? 'scan' : null), closest: () => ({ getAttribute: (k) => (k === 'data-e' ? 'scan' : null) }) } }); await tick(); };
  await fire(); await fire(); assert.equal(n, 2); assert.match(toasts[0], /could not open/); assert.match(el.html, /E_sticky/, 'the list stays');
});

// ------------------------------------------------------------------------------------------------ the read
test('L3 read: request body is exactly { mode, file_base64, mime_type } and the draft is then read', async () => {
  const b = await atReview(); assert.equal(b.client.fns.length, 1); assert.equal(b.client.fns[0][0], 'ocr-receipt');
  assert.deepEqual(b.client.fns[0][1], { mode: 'scan', file_base64: 'QUJD', mime_type: 'image/jpeg' });
  assert.deepEqual(b.sent('receipt_scan_read_v1')[0][1], { p_draft_id: 'd1' });
  assert.match(b.html(), /Check the receipt/);
});
test('receipts to stock: a scan that looks like one already in stock says so above the lines; saving stays possible, and no answer means no note', async () => {
  const earlier = { kind: 'order', waiting: false, vendor: 'Sample Mart', purchased_on: '2026-11-20', added_at: '2026-11-21T03:00:00Z', added_by: 'Demo Admin', items: [{ name: 'Hand <b>soap', units: 2, unit: 'bottles' }] };
  const b = await atReview({ rpc: { receipt_lookalike_v1: () => ({ ok: true, earlier }) } }); await tick();
  assert.deepEqual(b.sent('receipt_lookalike_v1').map((c) => c[1]), [{ p_draft_id: 'd1' }]);
  assert.match(b.text(), /Already added\? This order number is already in stock\./); assert.match(b.html(), /Hand &lt;b&gt;soap \+2 bottles · Sample Mart · bought 20 Nov · added 21 Nov by Demo Admin/); assert.match(b.html(), /data-s="save"/);
  for (const rpc of [{ receipt_lookalike_v1: () => ({ ok: true, earlier: null }) }, {}]) { const c = await atReview({ rpc }); await tick(); assert.doesNotMatch(c.text(), /Already added\?/); assert.match(c.html(), /Check the receipt/); }
});
test('L3 read: a PDF goes up as application/pdf; HEIC and other types are refused before any call', async () => {
  const b = await boot({ fn: { scan: () => SCAN_OK() }, rpc: { receipt_scan_read_v1: () => READ() }, readFile: () => Promise.resolve({ base64: 'UERG', mime: 'application/pdf' }) });
  await b.e('scan'); await b.pick({ name: 'r.heic', type: 'image/heic', size: 1000 }); assert.equal(b.client.fns.length, 0); assert.match(b.text(), /Use a JPG, PNG, WebP or PDF/); assert.match(b.html(), /data-s="file"/, 'back on the pick page');
  await b.pick({ name: 'r.gif', type: 'image/gif', size: 1000 }); assert.equal(b.client.fns.length, 0);
  await b.pick({ name: 'r.pdf', type: 'application/pdf', size: 1000 }); assert.deepEqual(b.client.fns[0][1], { mode: 'scan', file_base64: 'UERG', mime_type: 'application/pdf' });
  await b.pick({ name: 'big.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 }); assert.equal(b.client.fns.length, 1, 'a PDF over 5 MB never goes up'); assert.match(b.text(), /over 5 MB/);
  const L = b.E.lib; assert.equal(L.scanTypeCheck({ type: 'image/webp' }), ''); assert.equal(L.scanTypeCheck({ type: '', name: 'a.PNG' }), ''); assert.notEqual(L.scanTypeCheck({ type: 'image/heif' }), '');
});
test('L3 read: could not read (ocr_failed) says a task was opened and Try again returns to the pick page; the other refusals have their own words', async () => {
  const b = await boot({ fn: { scan: () => ({ ok: false, error: 'ocr_failed' }) } }); await b.e('scan'); await b.pick(JPG);
  assert.match(b.text(), /could not be read\. A task was opened so it is not lost\./); assert.match(b.html(), /role="alert"/); assert.match(b.text(), /Try again/); assert.match(b.text(), /Enter by hand/);
  await b.s('again'); assert.match(b.html(), /Take a photo/);
  const lim = await boot({ fn: { scan: () => ({ ok: false, error: 'daily_limit' }) } }); await lim.e('scan'); await lim.pick(JPG); assert.match(lim.text(), /used today’s scans/);
  const L = b.win.E_Scan.lib; assert.match(L.readFail({ net: true }), /connection dropped/); assert.match(L.readFail({ code: 'file_too_large' }), /too big/); assert.match(L.readFail({ status: 404 }), /not available in this version/);
});
test('L3 read: duplicate_receipt from the scan shows its own page and offers no way to save', async () => {
  const b = await boot({ fn: { scan: () => ({ ok: false, error: 'duplicate_receipt', transaction_id: 't0' }) } }); await b.e('scan'); await b.pick(JPG);
  assert.match(b.text(), /already saved, so it is not saved twice/); assert.doesNotMatch(b.html(), /data-s="save"/); assert.equal(b.sent('receipt_scan_read_v1').length, 0);
  await b.s('back'); assert.match(b.html(), /E_sticky/, 'back to the list');
});
test('L3 read: manual hand-off opens the old Add expense sheet', async () => {
  const b = await boot(); await b.e('scan'); await b.s('manual'); assert.match(b.html(), /Add expense<\/h2>/); assert.match(b.html(), /E_sheet/);
});

test('L3 fix1: a 409 duplicate_receipt with a draft_id opens that draft by its status', async () => {
  const run = async (status, dec) => { const b = await boot({ fn: { scan: () => ({ ok: false, error: 'duplicate_receipt', draft_id: 'd9' }) }, rpc: { receipt_scan_read_v1: () => ({ ...READ({ status, paid: false }), decisions: dec }) } }); await b.e('scan'); await b.pick(JPG); assert.deepEqual(b.sent('receipt_scan_read_v1')[0][1], { p_draft_id: 'd9' }); return b; };
  assert.match((await run('scan_review')).html(), /data-s="save"/, 'review resumes');
  assert.match((await run('scan_waiting', [{ line_no: 1, kind: 'home' }])).html(), /data-s="receive"/, 'waiting opens Mark received');
  const p = await run('scan_posted'); assert.match(p.text(), /already saved, so it is not saved twice/); assert.doesNotMatch(p.text(), /not open any more/); assert.doesNotMatch(p.html(), /data-s="save"/);
});
test('L3 fix1: Mark received refusal words, a failed cancel stays put, waiting rows only under All', async () => {
  const b = await atReview(); const F = b.win.E_Scan.lib.failWords, x = { error: 'bad_lines', line_no: 2, reason: 'controlled_item' };
  assert.match(F(x, false), /expense only/); assert.doesNotMatch(F(x, true), /expense only/); assert.match(F(x, true), /Cancel this order and scan it again/);
  const c = await atReview({ rpc: { receipt_scan_cancel_v1: () => ({ data: null, error: { message: 'failed to fetch' } }) } }); await c.s('cancel'); assert.match(c.text(), /connection dropped/); assert.match(c.html(), /data-s="save"/, 'still on the review page');
  const w = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT } }); assert.match(w.text(), /ShopSuki/); await w.k('stock'); assert.doesNotMatch(w.text(), /ShopSuki/);
});

// ------------------------------------------------------------------------------------------------ the review card
test('L3 review: states of every line; Suggested is never preselected and blocks Save', async () => {
  const b = await atReview(); const h = b.html(), t = b.text();
  assert.match(t, /KCC Mall/); assert.match(t, /5 lines read/); assert.match(t, /JOY DW LIQ 250ML/); assert.match(t, /Dishwashing Liquid \(Joy\)/); assert.match(t, /Matched/);
  assert.match(t, /Suggested · tap to confirm/); assert.match(t, /Generic Dish Liquid\?/); assert.match(t, /New item/);
  assert.match(t, /1 line needs you: ARPLUS DW LIQ 250ML/); assert.match(h, /class="btn btn-primary btn-block I_save" type="button" data-s="save" disabled/);
  const d = b.win.E_Scan.lib.decideAll(READ().lines, CATS); assert.equal(d[2].kind, null, 'a suggestion is not a decision'); assert.equal(d[2].item_id, null); assert.equal(d[0].kind, 'stock'); assert.equal(d[3].kind, 'new');
  await b.s('save'); assert.equal(b.sent('receipt_scan_post_v1').length, 0, 'Save does nothing while a line is undecided');
  assert.match(t, /For Cascade/); assert.match(t, /₱1,581\.50/); assert.match(t, /of ₱1,581\.50 on the receipt/); assert.match(t, /Card ending 7070 · read from the receipt/);
});
test('L3 review: the pack sum, with packSplit shared with Inventory', async () => {
  const b = await atReview(); assert.match(b.text(), /5 packs of 7 = \+35 sachets/); assert.doesNotMatch(b.text(), /2 packs of/, 'a line sold singly has no pack text');
  const L = b.win.E_Scan.lib; assert.equal(L.packSum(1, 10, 'bag'), '1 pack of 10 = +10 bags'); assert.equal(L.packSum(2.5, 10, 'bag'), '2 packs + 5 of 10 = +25 bags'); assert.equal(L.packSum(3, 1, 'bag'), ''); assert.equal(L.packSum(null, 7, 'bag'), '');
  // the fallback copy gives what Inventory gives for every case in the L4 test list
  const iw = {}; const ictx = { window: iw, console, Intl, Date, Promise, JSON, Math, setTimeout, clearTimeout, setInterval() {}, clearInterval() {} }; vm.createContext(ictx); vm.runInContext(STOCK, ictx);
  for (const [q, p] of [[31, 10], [101, 50], [12, 7], [12.5, 10], [5, 10], [10, 10], [4, 1], [4, null], [null, 10], [0, 10]]) assert.deepEqual(plain(L.packSplit(q, p)), plain(iw.I_Stock.lib.packSplit(q, p)), q + '/' + p);
  assert.match(SCAN, /W\.I_Stock && W\.I_Stock\.lib && W\.I_Stock\.lib\.packSplit/, 'uses the shared one when Inventory is loaded');
});
test('L3 review: confirming the Suggested line (one tap in the sheet) makes it a stock item that is remembered', async () => {
  const b = await atReview(); await b.s('line', undefined, 2);
  assert.match(b.html(), /role="dialog"/); assert.match(b.html(), /aria-labelledby="RC_sh"/); assert.match(b.html(), /<option value="i-gen" selected>Generic Dish Liquid \(suggested\)<\/option>/); assert.match(b.html(), /Remember this name/); assert.match(b.html(), /aria-checked="true" data-s="sh-rem"/);
  await b.s('sh-ok'); assert.doesNotMatch(b.html(), /needs you/); assert.doesNotMatch(b.html(), /class="btn btn-primary btn-block I_save" type="button" data-s="save" disabled/);
  assert.equal(b.view().html.includes('role="dialog"'), false);
});
test('L3 review: Expense only asks for a category and defaults to Supplies (F14)', async () => {
  const b = await atReview(); await b.s('line', undefined, 3); await b.s('sh-kind', 'expense');
  assert.match(b.html(), /<option value="c-sup" selected>Supplies<\/option>/); assert.match(b.html(), /<option value="c-clean">Cleaning<\/option>/); assert.match(b.html(), /<label for="RC_cat">Category<\/label>/);
  await b.s('sh-ok'); assert.match(b.text(), /Expense only · Supplies/);
  await b.s('line', undefined, 3); await b.s('sh-kind', 'expense'); await b.change('cat', 'c-clean'); await b.s('sh-ok'); assert.match(b.text(), /Expense only · Cleaning/);
  assert.equal(b.win.E_Scan.lib.supplies(CATS), 'c-sup'); assert.equal(b.win.E_Scan.lib.supplies([{ id: 'z', name: 'Other' }]), 'z');
});
test('L3 review: the sheet validates its fields and live-updates the pack sum', async () => {
  const b = await atReview(); await b.s('line', undefined, 3); await b.s('sh-kind', 'new'); await b.type('name', 'x'); await b.type('total', '12.345'); await b.s('sh-ok');
  assert.match(b.text(), /at least 2 letters/); assert.match(b.text(), /up to two decimal places/); assert.match(b.html(), /role="alert"/);
  await b.type('name', 'Pledge Air Freshener'); await b.type('total', '289'); await b.type('packs', '0'); await b.s('sh-ok'); assert.match(b.text(), /more than zero/);
  await b.s('qty+'); await b.s('qty+'); assert.match(b.html(), /id="RC_pk" data-sf="packs" inputmode="decimal" aria-label="Packs or pieces" value="2"/);
});
test('L3 review: unticking a line leaves it out as home and ticking brings it back; the Cascade total follows', async () => {
  const b = await atReview(); await b.s('line', undefined, 2); await b.s('sh-ok'); assert.match(b.text(), /₱1,581\.50/);
  await b.s('tick', undefined, 4); assert.match(b.text(), /Home · left out/); assert.match(b.text(), /₱1,177\.00/); assert.match(b.text(), /4 of 5 lines · 1 home line left out/); assert.match(b.html(), /aria-checked="false" aria-label="Home\. Tick to count it for Cascade: SINANDOMENG RICE 5KG"/);
  await b.s('tick', undefined, 4); assert.match(b.text(), /₱1,581\.50/);
});

// ------------------------------------------------------------------------------------------------ the post
async function ready(opts = {}) { const b = await atReview(opts); await b.s('line', undefined, 2); await b.s('sh-ok'); await b.s('tick', undefined, 4); return b; }
test('L3 post: the arguments follow the contract, with one idempotency key', async () => {
  const b = await ready(); await b.s('save'); const [name, a] = b.sent('receipt_scan_post_v1')[0];
  assert.equal(name, 'receipt_scan_post_v1'); assert.deepEqual(Object.keys(a).sort(), ['p_draft_id', 'p_idempotency_key', 'p_lines', 'p_payment']); assert.equal(a.p_draft_id, 'd1'); assert.match(a.p_idempotency_key, /^scan-post-\d+$/);
  assert.deepEqual(a.p_payment, { method: 'card', card_last4: '7070' });
  assert.deepEqual(a.p_lines, [
    { line_no: 1, kind: 'stock', line_total: 179.5, packs: 2, pack_size: 1, item_id: 'i-joy', remember: false },
    { line_no: 2, kind: 'stock', line_total: 610, packs: 5, pack_size: 7, item_id: 'i-br', remember: true },
    { line_no: 3, kind: 'stock', line_total: 98.5, packs: 1, pack_size: 1, item_id: 'i-gen', remember: true },
    { line_no: 4, kind: 'new', line_total: 289, packs: 1, pack_size: 1, new_item: { name: 'PLEDGE AIR FRESH 300ML', unit: 'pc', category: 'Uncategorised' } },
    { line_no: 5, kind: 'home' }]);
});
test('L3 post: a double tap sends once; a dropped answer keeps the key; a refusal takes a new one', async () => {
  let n = 0; const b = await ready({ post: () => (++n === 1 ? { data: null, error: { message: 'failed to fetch' } } : n === 2 ? { ok: false, error: 'bad_status' } : POSTED()) });
  b.sNow('save'); await b.s('save'); assert.equal(b.sent('receipt_scan_post_v1').length, 1, 'two taps, one call');
  assert.match(b.text(), /connection dropped before an answer came/); const k1 = b.sent('receipt_scan_post_v1')[0][1].p_idempotency_key;
  await b.s('save'); assert.equal(b.sent('receipt_scan_post_v1')[1][1].p_idempotency_key, k1, 'the same key after a drop: a repeat is safe'); assert.match(b.text(), /already saved or cancelled/);
  await b.s('save'); assert.notEqual(b.sent('receipt_scan_post_v1')[2][1].p_idempotency_key, k1, 'a new key after the server refused');
  assert.match(b.html(), /Saved<\/h2>/);
});
test('L3 post: needs a way paid, and card digits are 4 or empty', async () => {
  const b = await ready({ read: READ({ payment_method: null, card_last4: null }) }); assert.match(b.text(), /Choose how you paid to save/); assert.match(b.html(), /data-s="save" disabled/);
  await b.s('method', 'cash'); assert.doesNotMatch(b.html(), /data-s="save" disabled/); await b.s('method', 'card'); assert.match(b.html(), /<label for="RC_l4">Card last 4 digits \(optional\)<\/label>/); await b.type('l4', '12a');
  await b.s('save'); assert.match(b.text(), /last 4 digits only/); assert.equal(b.sent('receipt_scan_post_v1').length, 0); await b.type('l4', '4242'); await b.s('save'); assert.deepEqual(b.sent('receipt_scan_post_v1')[0][1].p_payment, { method: 'card', card_last4: '4242' });
});
test('L3 post: Saved shows the pack gain and Undo; Done puts the 15 minute Undo bar on the list', async () => {
  const b = await ready(); await b.s('save'); const t = b.text();
  assert.match(t, /Saved ₱1,177\.00 · 4 items in stock/); assert.match(t, /\+35 sachets/); assert.doesNotMatch(t, /Saved, needs review/); assert.match(b.html(), /data-s="undo"/); assert.match(t, /Undo for 15 minutes/);
  await b.s('done'); assert.match(b.html(), /E_sticky/); assert.match(b.html(), /class="I_undo" role="status"><span class="I_undot">Saved · ₱1,177(\.00)? KCC Mall<\/span>/);
  assert.ok(b.sent('expenses_screen_v1').length >= 2, 'the list reloads after the save');
  await b.e('undo'); assert.deepEqual(b.sent('receipt_scan_undo_v1')[0][1], { p_draft_id: 'd1', p_reason: 'Undone right after saving' }); assert.doesNotMatch(b.html(), /I_undo/); assert.ok(b.toasts.includes('Undone.')); assert.equal(b.sent('expense_void_v1').length, 0);
});
test('L3 undo: from the Saved page it calls receipt_scan_undo_v1 with the draft and says it is undone', async () => {
  const b = await ready(); await b.s('save'); await b.s('undo'); assert.deepEqual(b.sent('receipt_scan_undo_v1')[0][1], { p_draft_id: 'd1', p_reason: 'Undone right after saving' });
  assert.match(b.text(), /Undone\. Stock and the books are back as they were/); assert.doesNotMatch(b.html(), /data-s="undo"/); await b.s('done'); assert.doesNotMatch(b.html(), /I_undo/, 'nothing to undo again');
  const f = await ready({ rpc: { receipt_scan_undo_v1: () => ({ ok: false, error: 'bad_status' }) } }); await f.s('save'); await f.s('undo'); assert.match(f.text(), /could not be undone/); assert.match(f.html(), /data-s="undo"/);
});
test('L3 F6: when the server says the stock row is pending_review the page says Saved, needs review', async () => {
  const b = await ready({ post: () => POSTED({ stock_txn_status: 'pending_review' }) }); await b.s('save'); assert.match(b.text(), /Saved, needs review/); assert.match(b.html(), /Saved, needs review<\/h2>/); assert.match(b.html(), /role="status"/);
  const ok = await ready({ post: () => POSTED({ stock_txn_status: 'confirmed' }) }); await ok.s('save'); assert.doesNotMatch(ok.text(), /needs review/);
});
test('L3 post: duplicate_receipt and the L1 controlled-item refusal', async () => {
  const d = await ready({ post: () => ({ ok: false, error: 'duplicate_receipt', draft_id: 'd0' }) }); await d.s('save'); assert.match(d.text(), /already saved, so it is not saved twice/); assert.doesNotMatch(d.html(), /data-s="save"/);
  const c = await ready({ post: () => ({ ok: false, error: 'bad_lines', line_no: 2, reason: 'controlled_item' }) }); await c.s('save'); assert.match(c.text(), /Line 2 is a controlled item\. Only an owner or admin/);
  const L = c.win.E_Scan.lib; assert.match(L.failWords({ error: 'bad_lines', reason: 'nothing_to_post' }), /Every line is left out/); assert.match(L.failWords({ error: 'bad_method' }), /how you paid/); assert.match(L.failWords({ error: 'bad_lines', line_no: 4 }), /Line 4 could not be saved/);
});
test('L3 post: every line left out cannot be saved', async () => {
  const b = await atReview({ read: READ({}, [LN({ line_no: 1, description: 'RICE', line_total: 405 })]) }); await b.s('tick', undefined, 0); assert.match(b.html(), /data-s="save" disabled/); await b.s('save'); assert.equal(b.sent('receipt_scan_post_v1').length, 0);
});
test('L3 waiting: not paid yet saves as waiting (nothing posted), Cancel forgets the draft', async () => {
  const b = await ready(); await b.s('paid'); assert.match(b.text(), /Check the order|Not paid yet/); assert.match(b.text(), /Save as waiting/); assert.doesNotMatch(b.html(), /aria-pressed="true" data-s="method"|data-s="method"/); await b.s('save');
  assert.equal(b.sent('receipt_scan_post_v1').length, 0); const [, a] = b.sent('receipt_scan_wait_v1')[0]; assert.deepEqual(a.p_payment, {}); assert.equal(a.p_lines.length, 5); assert.match(b.text(), /Saved as waiting · KCC Mall/); assert.match(b.text(), /tap Mark received in Needs review/); assert.doesNotMatch(b.html(), /data-s="undo"/);
  await b.s('done'); assert.doesNotMatch(b.html(), /I_undo/);
  const c = await atReview(); await c.s('cancel'); assert.deepEqual(c.sent('receipt_scan_cancel_v1')[0][1], { p_draft_id: 'd1' }); assert.match(c.html(), /E_sticky/); const d = await atReview(); await d.s('back'); assert.equal(d.sent('receipt_scan_cancel_v1').length, 1, 'the back arrow cancels too');
});
test('L3 auto-saved: the page says it saved itself, with Undo', async () => {
  const b = await atReview({ fn: { scan: () => SCAN_OK({ auto_saved: true, post: POSTED({ stock_total: 245, expense_total: 0 }) }) }, read: READ({ status: 'scan_posted', vendor: 'Mercury Drug', total: 245 }, [LN({ line_no: 1, item: IT('i-a', 'A'), match_source: 'alias', match_item_id: 'i-a' }), LN({ line_no: 2, item: IT('i-b', 'B'), match_source: 'alias', match_item_id: 'i-b' })]) });
  assert.match(b.text(), /Read and saved by itself · Mercury Drug ₱245\.00 · all 2 lines matched/); assert.match(b.html(), /data-s="undo"/); assert.equal(b.sent('receipt_scan_post_v1').length, 0, 'the function posted; the app does not post again');
});

// ------------------------------------------------------------------------------------------------ Needs review: waiting rows
const WAIT = { ok: true, rows: [{ id: 'w1', vendor: 'ShopSuki #257158', purchased_on: '2026-11-23', total: 3006, line_count: 8, created_at: 'x' }] };
test('L3 waiting: the rows are read lazily, apart from expenses_screen_v1, and each has Mark received', async () => {
  const b = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT } }); assert.equal(b.sent('expenses_screen_v1').length, 1); assert.deepEqual(b.sent('receipt_scan_waiting_v1')[0][1], { p_property_id: PROP });
  assert.match(b.text(), /Needs review/); assert.match(b.text(), /ShopSuki #257158/); assert.match(b.text(), /23 Nov, not paid yet/); assert.match(b.text(), /₱3,006\b/);
  await b.e('wait', 'w1'); assert.match(b.text(), /₱3,006\.00/); assert.match(b.text(), /Not paid yet/); assert.match(b.text(), /8 lines/); // 3.11.0 (board ExpensesAfter): the row opens a sheet that holds Mark received
  assert.match(b.html(), /data-e="recv" data-id="w1"[^>]*>(<i[^>]*><\/i>)?Mark received/);
  assert.equal(b.loads.n, 0, 'the scan code stays unloaded');
  const ro = await boot({ screen: SCREEN({ can_write: false }), rpc: { receipt_scan_waiting_v1: () => WAIT } }); assert.equal(ro.sent('receipt_scan_waiting_v1').length, 0); assert.doesNotMatch(ro.text(), /ShopSuki/);
  const none = await boot(); assert.doesNotMatch(none.text(), /Mark received/, 'an older server (function missing) just shows no rows'); assert.match(none.html(), /E_sticky/);
});
test('L3 waiting: Mark received reads the draft, asks only how it was paid, and sends receive with a key', async () => {
  const dec = [{ line_no: 1, kind: 'stock', item_id: 'i-joy', packs: 2, pack_size: 1, line_total: 179.5 }, { line_no: 2, kind: 'stock', item_id: 'i-br', packs: 5, pack_size: 7, line_total: 610 }, { line_no: 3, kind: 'home' }];
  const read = { ...READ({ status: 'scan_waiting', paid: false, payment_method: null, card_last4: null, vendor: 'ShopSuki #257158', total: 789.5 }, LINES().slice(0, 3)), decisions: dec };
  const b = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT, receipt_scan_read_v1: () => read, receipt_scan_receive_v1: () => POSTED({ stock_total: 789.5, expense_total: 0 }) } });
  await b.e('recv', 'w1'); assert.equal(b.loads.n, 1); assert.deepEqual(b.sent('receipt_scan_read_v1')[0][1], { p_draft_id: 'w1' });
  const t = b.text(); assert.match(t, /Mark received<\/h2>|Mark received/); assert.match(t, /₱789\.50/); assert.match(t, /Dishwashing Liquid \(Joy\)/); assert.match(t, /5 packs of 7 = \+35 sachets/); assert.match(t, /Home · left out/); assert.match(t, /Choose how you paid to save/); assert.match(b.html(), /data-s="receive" disabled/);
  await b.s('receive'); assert.equal(b.sent('receipt_scan_receive_v1').length, 0, 'no method, no call');
  await b.s('method', 'gcash'); await b.s('receive'); const [, a] = b.sent('receipt_scan_receive_v1')[0]; assert.deepEqual(plain(a), { p_draft_id: 'w1', p_payment: { method: 'gcash', card_last4: null }, p_idempotency_key: a.p_idempotency_key }); assert.match(a.p_idempotency_key, /^scan-post-\d+$/);
  assert.match(b.text(), /Saved ₱789\.50/); await b.s('done'); assert.match(b.html(), /I_undo/); assert.equal(b.sent('receipt_scan_post_v1').length, 0);
  const c = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT, receipt_scan_read_v1: () => read, receipt_scan_cancel_v1: () => ({ ok: true }) } }); await c.e('recv', 'w1'); await c.s('cancel-order'); assert.deepEqual(c.sent('receipt_scan_cancel_v1')[0][1], { p_draft_id: 'w1' });
});
test('L3 waiting: a draft that is not open any more says so instead of drawing a card', async () => {
  const b = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT, receipt_scan_read_v1: () => ({ ok: false, error: 'not_found' }) } }); await b.e('recv', 'w1'); assert.match(b.text(), /not open any more/); assert.doesNotMatch(b.html(), /data-s="receive"/);
});

// ------------------------------------------------------------------------------------------------ audit fixes
test('L3 audit: the Expenses screen reads expenses_screen_v1 once on load (the shell Today card skips its own read while Expenses is open)', async () => {
  const b = await boot(); assert.equal(b.sent('expenses_screen_v1').length, 1, 'one call on mount'); assert.equal(b.sent('expenses_screen_v1')[0][1].p_limit, 100);
  assert.match(APP, /function A_loadExpenses\(\) \{\n[^\n]*\n    if \(current === 'expenses'\) \{ state\.expensesLate = true; return; \}/, 'the Today card read is skipped while Expenses is the screen');
  assert.match(APP, /leaveDoor\(\); render\(v\); H_recGo\(\);\n    if \(v === 'home' && state\.expensesLate\) \{ state\.expensesLate = false; A_loadExpenses\(\); \}/, 'and caught up when Today opens');
  assert.equal((EXP.match(/callRpc\('expenses_screen_v1'/g) || []).length, 2, 'only load() and the row refresh after a receipt change; neither runs on mount twice');
});
test('L3 audit: titles stop at 2 lines, no chips are left (3.11.0), taps are 44 px', () => {
  assert.match(ECSS, /\.E_lr \.E_t \{[^}]*-webkit-line-clamp: 2;[^}]*overflow: hidden;/);
  assert.doesNotMatch(ECSS + EXP, /E_chip/, 'the filter chips became ticks in the shared Filter sheet');
  assert.match(ECSS, /\.E_page button, \.E_sheet button, \.E_opt \{ min-height: 44px; \}/);
  for (const sel of ['.RC_tick', '.RC_body', '.RC_step button', '.RC_step input', '.RC_4 .I_pk', '.RC_paid .sw', '.RC_sw']) assert.match(SCSS, new RegExp(sel.replace(/[.\[\]()]/g, '\\$&') + ' \\{[^}]*(height|min-height): 44px'), sel + ' is 44 px');
});

// ------------------------------------------------------------------------------------------------ accessibility and the stylesheet
test('L3 a11y: a live region, a label for every input, radio and switch roles, a focused heading', async () => {
  const b = await atReview(); const el = b.el; assert.match(el.html, /class="RC_live" role="status" aria-live="polite"/);
  await b.s('line', undefined, 3); await b.s('sh-kind', 'new'); const h = b.html();
  for (const m of h.matchAll(/<input[^>]*\bid="([^"]+)"/g)) assert.match(h, new RegExp('<label for="' + m[1] + '"|aria-label="[^"]*"[^>]*id="' + m[1] + '"|id="' + m[1] + '"[^>]*aria-label'), 'label for ' + m[1]);
  assert.match(h, /role="radiogroup" aria-label="What is it\?"/); assert.match(h, /role="radio" aria-checked="true" data-s="sh-kind" data-id="new"/); assert.match(h, /role="switch"/); assert.match(h, /id="RC_h" tabindex="-1"/);
  assert.match(h, /class="E_x" type="button" data-s="sh-x" aria-label="Close"/);
  assert.match(SCAN, /st\.live\.textContent = st\.say/);
});
test('L3 css: E_scan.css is tokens only, one prefix (RC_ as in the approved mockup) and no new font size; works in light and dark through the variables', () => {
  const css = SCSS.replace(/\/\*[^]*?\*\//g, '');
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/); assert.doesNotMatch(css, /rgba?\(|hsla?\(/); assert.doesNotMatch(css, /font-size:\s*[\d.]+(px|rem|em)/); assert.doesNotMatch(css, /font:[^;]*\b\d+(\.\d+)?px/);
  const sizes = new Set([...css.matchAll(/font(?:-size)?:[^;]*?var\((--v5-t-[a-z0-9-]+)\)/g)].map((m) => m[1])); for (const s of sizes) assert.ok(['--v5-t-min', '--v5-t-label', '--v5-t-body', '--v5-t-num'].includes(s), s);
  const sels = [...css.matchAll(/(^|\})\s*([^{}]+)\{/g)].flatMap((m) => m[2].split(',').map((x) => x.trim())).filter(Boolean); assert.ok(sels.length > 30);
  for (const s of sels) assert.match(s, /^\.RC_/, 'selector outside the RC_ prefix: ' + s);
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
});
test('L3 guard: both scripts parse, E_scan adds one global and no top-level name repeats', () => {
  assert.doesNotThrow(() => new vm.Script(SCAN, { filename: 'E_scan.js' })); assert.ok(!/<\/?script/i.test(SCAN));
  const names = [...SCAN.matchAll(/^  (?:function|var) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]); assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  const env = loadModules(); const before = Object.keys(env.win); env.loadScan(); assert.deepEqual(Object.keys(env.win).filter((k) => !before.includes(k)), ['E_Scan']); assert.deepEqual(Object.keys(env.win.E_Scan).sort(), ['lib', 'start']);
  assert.doesNotMatch(SCAN, /service_role|api[_-]?key|Bearer |localStorage|sessionStorage|console\./i);
});

// ------------------------------------------------------------------------------------------------ D-479 cleanup: the audit minors
const spy = (b, sel) => { const n = { n: 0, focus() { this.n++; } }; b.el.q[sel] = n; return n; };
test('L3 cleanup: new lines show a bare quantity, a Suggested line is muted, and the line count agrees with the total', async () => {
  const b = await atReview(); const h = b.html();
  assert.match(h, /<b>₱289\.00<\/b><span>1<\/span>/, 'new item: "1", as in the mockup'); assert.match(h, /<span>5 packs<\/span>/);
  assert.match(h, /class="RC_ln RC_wait"/); assert.equal((h.match(/RC_wait/g) || []).length, 1); assert.match(SCSS, /\.RC_wait \.RC_amt b \{ color: var\(--v5-ink-3\)/);
  assert.match(b.text(), /4 of 5 lines/); assert.match(b.text(), /₱1,483\.50/, 'the suggestion is in neither');
  assert.doesNotMatch(h, /class="chk" aria-checked/); assert.match(SCSS, /\.RC_tick\[aria-checked="true"\] \.chk \{/);
});
test('L3 cleanup: a name over 80 letters and more than 4 decimals are refused with plain words, in the sheet and at Save', async () => {
  const b = await atReview(); await b.s('line', undefined, 3); await b.s('sh-kind', 'new');
  await b.type('name', 'x'.repeat(81)); await b.type('packs', '1.00001'); await b.type('size', '2.12345'); await b.s('sh-ok');
  assert.match(b.text(), /80 letters at most/); assert.equal((b.text().match(/no more than 4 decimal places/g) || []).length, 2);
  await b.type('name', 'x'.repeat(80)); await b.type('packs', '1.0001'); await b.type('size', '2'); await b.s('sh-ok'); assert.doesNotMatch(b.html(), /role="dialog"/);
  const long = await atReview({ read: READ({}, [LN({ description: 'y'.repeat(81), line_total: 5 })]) }); await long.s('save');
  assert.equal(long.sent('receipt_scan_post_v1').length, 0, 'a name read from the receipt is checked too'); assert.match(long.text(), /Line 1: Use a shorter name/);
});
test('L3 cleanup: focus moves into the line sheet and goes back to the button that opened the scan', async () => {
  const b = await atReview(); const sheetHead = spy(b, '#RC_sh'); await b.s('line', undefined, 3); assert.equal(sheetHead.n, 1); assert.match(b.html(), /id="RC_sh" tabindex="-1"/);
  const scanBtn = spy(b, '[data-e="scan"]'); await b.s('sh-x'); await b.s('back'); assert.ok(scanBtn.n >= 1);
  const w = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT, receipt_scan_read_v1: () => ({ ok: false, error: 'not_found' }) } }); const recv = spy(w, '[data-e="wait"][data-id="w1"]');
  await w.e('recv', 'w1'); await w.s('back'); assert.ok(recv.n >= 1);
});
test('L3 cleanup: the 15 minute Undo bar is timed from the save, not from Done', async () => {
  const b = await ready(); await b.s('save'); b.E._setClock(() => NOW + 16 * 60000); await b.s('done'); assert.doesNotMatch(b.html(), /I_undo/);
  const c = await ready(); await c.s('save'); c.E._setClock(() => NOW + 5 * 60000); await c.s('done'); assert.match(c.html(), /I_undo/);
});
test('L3 cleanup: the waiting orders are fetched with no filter on only', async () => {
  const b = await boot({ rpc: { receipt_scan_waiting_v1: () => WAIT } }); await b.k('stock'); assert.equal(b.sent('receipt_scan_waiting_v1').length, 1);
});
test('L3 cleanup: the page takes the 16 px the header band bleeds, so RC_root has no width excess', () => {
  assert.match(SCSS, /\.RC_root \{[^}]*margin: 0 -16px;/); assert.match(SCSS, /\.RC_view \.I_uform \{ padding: 0 16px; \}/);
});

test('L3: a Suggested line starts unticked; a tick accepts it and adds it to the total', async () => {
  const b = await atReview(); const tick = () => b.html().match(/aria-checked="(true|false)"[^>]*data-s="tick" data-i="2"/)[1];
  assert.equal(tick(), 'false'); assert.match(b.text(), /4 of 5 lines/); assert.match(b.text(), /₱1,483\.50/); assert.match(b.text(), /1 line needs you/);
  await b.s('tick', undefined, 2); assert.equal(tick(), 'true'); assert.match(b.text(), /5 of 5 lines/); assert.match(b.text(), /₱1,582\.00/); assert.doesNotMatch(b.text(), /needs you/);
  await b.s('tick', undefined, 2); assert.equal(tick(), 'false'); assert.match(b.text(), /₱1,483\.50/, 'unticked: out of the total again');
  await b.s('tick', undefined, 2); assert.equal(tick(), 'true');
  await b.s('save'); const line = b.sent('receipt_scan_post_v1')[0]; assert.match(JSON.stringify(line), /"item_id":"i-gen","remember":true/);
});
