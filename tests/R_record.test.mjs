// Lane R (Log a booking, phase 1) tests, 3.4.59. Frozen clock (R_Record._setClock). The fake client asserts the exact RPC and function names and argument keys (contract B1, B5).
// Run: node --test tests/R_record.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { settle, mkClient, load as loadX, mountIt, PSID, listRow, thread } from './X_harness.mjs';

const SRC = new URL('../record/R_record.js', import.meta.url);
// 2026-12-01 10:00 in Manila (02:00Z)
const NOW = Date.parse('2026-12-01T02:00:00Z');
const plain = (x) => JSON.parse(JSON.stringify(x));

// a very small DOM: elements by id, appended under body, classList, attributes, innerHTML as a plain string
function mkDom() {
  const mk = (tag) => {
    const e = { tag, children: [], attrs: {}, innerHTML: '', id: '', className: '', style: {}, _on: new Set(), isConnected: true };
    e.classList = { add: (c) => e._on.add(c), remove: (c) => e._on.delete(c), contains: (c) => e._on.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
    e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
    e.removeAttribute = (k) => { delete e.attrs[k]; };
    e.appendChild = (c) => { e.children.push(c); return c; };
    e.focus = () => { dom.focused.push(e.id || tag); };
    return e;
  };
  const dom = { focused: [], listeners: {} };
  const body = mk('body'), app = mk('div'); app.id = 'app'; body.children.push(app);
  const find = (n, id) => (n.id === id ? n : n.children.reduce((a, c) => a || find(c, id), null));
  dom.document = { body, createElement: mk, getElementById: (id) => find(body, id), addEventListener: (t, f) => { (dom.listeners[t] = dom.listeners[t] || []).push(f); }, activeElement: null };
  dom.app = app; dom.html = () => (find(body, 'rb-body') || { innerHTML: '' }).innerHTML; dom.sheet = () => find(body, 'rb-sheet'); dom.scrim = () => find(body, 'rb-scrim');
  return dom;
}

function load() {
  const dom = mkDom(), store = { local: [], session: [], console: [] };
  const spy = (b) => ({ getItem: (k) => { store[b].push(['get', k]); return null; }, setItem: (k) => { store[b].push(['set', k]); }, removeItem: (k) => { store[b].push(['remove', k]); } });
  const win = {};
  const sandbox = { window: win, document: dom.document, localStorage: spy('local'), sessionStorage: spy('session'), console: { log: () => store.console.push('log'), warn: () => store.console.push('warn'), error: () => store.console.push('error') },
    setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, Uint8Array, encodeURIComponent, isFinite, parseFloat, parseInt, RegExp, Error };
  vm.runInNewContext(fs.readFileSync(SRC, 'utf8'), sandbox, { filename: 'R_record.js' });
  const R = win.R_Record; R._setClock(() => NOW);
  return { R, dom, store, win };
}

// events
const attrsOf = (o) => (k) => (k in o ? o[k] : null);
const tap = async (R, ra, v, more) => { const t = Object.assign({ getAttribute: attrsOf(Object.assign({ 'data-ra': ra, 'data-v': v == null ? null : String(v) }, more || {})) }); t.closest = () => t; R._on('click', { target: t, preventDefault() {} }); await settle(); };
const type = (R, name, value) => { const t = { value, getAttribute: attrsOf({ 'data-rf': name }) }; R._on('input', { type: 'input', target: t }); };
const pick = (R, name, value) => { const t = { value, getAttribute: attrsOf({ 'data-rf': name }) }; R._on('change', { type: 'change', target: t }); };

const GOOD = { checkin: '2026-12-12', checkout: '2026-12-14', name: 'Maria Santos', pax: '2', total: '5400', paid: '5400', channel: 'facebook', paidBy: 'gcash', reference: 'GC-1234' };
const fill = (R, o = {}) => { const f = Object.assign({}, GOOD, o); for (const k of ['checkin', 'checkout', 'name', 'pax', 'total', 'paid', 'reference', 'note', 'phone', 'email']) if (f[k] != null) type(R, k, f[k]); if (f.paidBy) pick(R, 'paidBy', f.paidBy); if (f.channel) return tap(R, 'chan', f.channel); return settle(); };
const rec = (o = {}) => Object.assign({ ok: true, outcome: 'recorded', already_processed: false, booking_id: '11111111-2222-4333-8444-555555555555', booking_ref: 'DIR-7F3A21C9', checkin: '2026-12-12', checkout: '2026-12-14', guest_name: 'Maria Santos', balance: 0, blocks_relabelled: [], airbnb_nights_uncovered: [], block_runs_past_stay: false, finance_review_id: null }, o);
const PID = '0b9c0e0e-0000-4000-8000-000000000001';
const opts = (o = {}) => Object.assign({ role: 'owner', propertyId: PID, demo: false, toast() {}, navigate() {} }, o);

const blk = (a, b, extra) => Object.assign({ uid: 'u' + a, source: 'airbnb', status: 'blocked', checkin_date: a, checkout_date: b, guest_name: 'Reserved' }, extra || {});

// ---------------------------------------------------------------------------------------------- 1. airbnbBlockMissing
test('airbnbBlockMissing: a block covering every night returns none', () => {
  const { R } = load(), L = R.lib;
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-14' }, [blk('2026-12-10', '2026-12-16')])), []);
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-14' }, [blk('2026-12-12', '2026-12-14')])), [], 'the same two nights');
});
test('airbnbBlockMissing: a short block names the open nights', () => {
  const { R } = load(), L = R.lib;
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-15' }, [blk('2026-12-12', '2026-12-13')])), ['2026-12-13', '2026-12-14']);
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-14' }, [])), ['2026-12-12', '2026-12-13'], 'no block at all');
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-30', checkout: '2027-01-02' }, [blk('2026-12-30', '2026-12-31')])), ['2026-12-31', '2027-01-01'], 'across a year end');
  assert.equal(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-14' }, null), null, 'no calendar rows read: unknown, no line');
  assert.equal(L.airbnbBlockMissing({ checkin: '2026-12-14', checkout: '2026-12-12' }, []), null, 'bad dates');
  // a cancelled Airbnb row, a direct row and a manual hold do not cover an Airbnb night
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-13' }, [blk('2026-12-12', '2026-12-13', { status: 'cancelled' }), blk('2026-12-12', '2026-12-13', { source: 'direct', status: 'confirmed' })])), ['2026-12-12']);
});
test('airbnbBlockMissing: two blocks cover together', () => {
  const { R } = load(), L = R.lib;
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-15' }, [blk('2026-12-12', '2026-12-14'), blk('2026-12-14', '2026-12-16')])), []);
  assert.deepEqual(plain(L.airbnbBlockMissing({ checkin: '2026-12-12', checkout: '2026-12-16' }, [blk('2026-12-12', '2026-12-13'), blk('2026-12-14', '2026-12-15')])), ['2026-12-13', '2026-12-15']);
  assert.deepEqual(plain(L.runsOf(['2026-12-13', '2026-12-15'])), [{ from: '2026-12-13', to: '2026-12-14' }, { from: '2026-12-15', to: '2026-12-16' }]);
  assert.equal(L.nightsWords(['2026-12-12', '2026-12-13']), 'Dec 12 and 13');
});

// ---------------------------------------------------------------------------------------------- 2. recordBody, methodFor
test('recordBody maps GCash on Facebook to messenger_gcash', () => {
  const { R } = load(), L = R.lib;
  assert.equal(L.methodFor('facebook', 'gcash'), 'messenger_gcash'); assert.equal(L.methodFor('phone', 'gcash'), 'gcash_qr'); assert.equal(L.methodFor('walk_in', 'gcash'), 'gcash_qr');
  assert.equal(L.methodFor('facebook', 'bank'), 'bank'); assert.equal(L.methodFor('walk_in', 'cash'), 'cash'); assert.equal(L.methodFor('other', 'other'), 'other');
  const b = plain(L.recordBody(Object.assign({}, GOOD, { propertyId: PID, psid: 'abc', send: true, key: 'rb-0123456789abcdef', total: '₱5,400', paid: '2,000.50', phone: '  ', email: '' })));
  assert.deepEqual(Object.keys(b).sort(), ['p_channel', 'p_checkin', 'p_checkout', 'p_guest_email', 'p_guest_name', 'p_guest_phone', 'p_idempotency_key', 'p_method', 'p_note', 'p_override_block_uids', 'p_pax', 'p_paid', 'p_property_id', 'p_psid', 'p_reference', 'p_send_confirmation', 'p_total'].sort());
  assert.equal(b.p_method, 'messenger_gcash'); assert.equal(b.p_total, 5400); assert.equal(b.p_paid, 2000.5); assert.equal(b.p_pax, 2);
  assert.equal(b.p_guest_phone, null, 'empty text is null, never an empty string'); assert.equal(b.p_guest_email, null); assert.equal(b.p_note, null); assert.equal(b.p_override_block_uids, null);
  assert.equal(b.p_send_confirmation, true); assert.equal(b.p_psid, 'abc'); assert.equal(b.p_idempotency_key, 'rb-0123456789abcdef');
  assert.equal(L.recordBody({ total: 'abc' }).p_total, null, 'an unreadable amount is unknown, never 0');
});

// ---------------------------------------------------------------------------------------------- 3. form checks
test('cash requires a note before Review; GCash and bank need the reference', () => {
  const { R } = load(), L = R.lib, today = '2026-12-01';
  assert.ok(L.validateForm(Object.assign({}, GOOD, { paidBy: 'cash', reference: '' }), today).note);
  assert.equal(L.validateForm(Object.assign({}, GOOD, { paidBy: 'cash', reference: '', note: 'Received by Cassy' }), today).note, undefined);
  assert.ok(L.validateForm(Object.assign({}, GOOD, { reference: '' }), today).reference); assert.ok(L.validateForm(Object.assign({}, GOOD, { paidBy: 'bank', reference: ' ' }), today).reference);
  assert.deepEqual(plain(L.validateForm(GOOD, today)), {});
});
test('paid above total + 1000 is refused in the form; partly paid is allowed', () => {
  const { R } = load(), L = R.lib, today = '2026-12-01';
  assert.ok(L.validateForm(Object.assign({}, GOOD, { total: '5400', paid: '6401' }), today).paid);
  assert.equal(L.validateForm(Object.assign({}, GOOD, { total: '5400', paid: '6400' }), today).paid, undefined, 'exactly total + 1000 is allowed');
  assert.equal(L.validateForm(Object.assign({}, GOOD, { total: '5400', paid: '1000' }), today).paid, undefined, 'partly paid (G1)');
  assert.ok(L.validateForm(Object.assign({}, GOOD, { paid: '0' }), today).paid); assert.ok(L.validateForm(Object.assign({}, GOOD, { total: '' }), today).total);
  assert.ok(L.validateForm(Object.assign({}, GOOD, { pax: '5' }), today).pax); assert.ok(L.validateForm(Object.assign({}, GOOD, { pax: '4' }), today).pax, 'Dec 23 booking settings: 3 guests at most'); assert.ok(!L.validateForm(Object.assign({}, GOOD, { pax: '3' }), today).pax); assert.ok(L.validateForm(Object.assign({}, GOOD, { checkout: '2026-12-12' }), today).checkout);
  assert.ok(L.validateForm(Object.assign({}, GOOD, { checkin: '2026-11-28', checkout: '2026-12-01' }), today).checkout, 'a stay that is already over');
});

// ---------------------------------------------------------------------------------------------- 4. every outcome in plain words
test('outcomeText covers every contract outcome', () => {
  const { R } = load(), L = R.lib;
  assert.equal(L.OUTCOMES.length, 11); assert.ok(L.OUTCOMES.includes('invalid_state')); assert.ok(L.CONFLICT_REASONS.includes('manual_block'));
  for (const o of L.OUTCOMES) { const r = o === 'recorded' ? { ok: true, outcome: o } : { ok: false, outcome: o }; const t = L.outcomeText(r); assert.ok(t.title && t.text && ['ok', 'bad', 'warn', 'info'].includes(t.kind), o); assert.ok(!/undefined|null|\[object/.test(t.title + t.text), o); }
  for (const why of L.CONFLICT_REASONS) { const t = L.outcomeText({ ok: false, outcome: 'conflict', reason: why }); assert.equal(t.kind, 'bad'); assert.match(t.text, /Nothing was saved/); }
  assert.notEqual(L.outcomeText({ outcome: 'conflict', reason: 'airbnb_stay' }).text, L.outcomeText({ outcome: 'conflict', reason: 'active_hold' }).text);
  assert.equal(L.outcomeText({ ok: false, outcome: 'thread_has_pending' }).kind, 'info');
  assert.match(L.outcomeText({ ok: false, outcome: 'conflict', reason: 'manual_block' }).text, /hold/); assert.match(L.outcomeText({ ok: false, outcome: 'invalid_state' }).text, /no longer confirmed/);
  assert.match(L.outcomeText({ ok: false, outcome: 'reference_reused', prior_ref: 'DIR-AAAA1111' }).text, /DIR AAAA1111/);
  assert.equal(L.outcomeText({ ok: false, outcome: 'invalid_input', field: 'p_pax' }).field, 'pax');
  assert.match(L.outcomeText({ ok: false, outcome: 'something_new' }).text, /Nothing was saved/, 'an unknown outcome claims nothing');
  assert.match(L.outcomeText({ ok: true, outcome: 'recorded', already_processed: true }).text, /already saved/);
  assert.match(L.outcomeText({ outcome: 'network' }).text, /will not make a second booking/);
});

// ---------------------------------------------------------------------------------------------- 5. who may open it
test('the button is absent for a cleaner; the sheet will not open for anyone but owner or admin', async () => {
  const { R, dom } = load();
  for (const role of ['cleaner', 'laundry', 'staff', '', undefined, 'finance']) assert.equal(R.open(opts({ role })), false, String(role));
  assert.equal(R.isOpen(), false); assert.equal(dom.sheet(), null, 'no sheet was ever built');
  assert.equal(R.open(opts({ role: 'admin' })), true); assert.equal(R.isOpen(), true); R.close();
  // the Inbox thread: the header button
  const env = loadX(), c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: thread(), error: null }) } });
  const opened = [];
  const a = await mountIt(env, c, { role: 'owner', sub: PSID, openRecord: (o) => opened.push(o) });
  assert.ok(a.el.button('record'), 'owner sees Log booking'); await a.el.click('record'); assert.equal(opened.length, 1); assert.equal(opened[0].psid, PSID); assert.equal(opened[0].channel, 'facebook');
  assert.match(a.el.all(), /aria-label="Log a booking for this guest"[^>]*>(<svg[^>]*><\/svg>)?Booking<\/button>/);
  const env2 = loadX(); const b2 = await mountIt(env2, c, { role: 'cleaner', sub: PSID, openRecord: (o) => opened.push(o) });
  assert.equal(b2.el.button('record'), null, 'a cleaner has no button'); assert.doesNotMatch(b2.el.all(), /Log booking/);
  const env3 = loadX(); const c3 = await mountIt(env3, c, { role: 'owner', sub: PSID });
  assert.equal(c3.el.button('record'), null, 'no opener from the shell: no button');
});

// ---------------------------------------------------------------------------------------------- 6. demo mode
test('demo mode saves without a network call', async () => {
  const { R, dom, store } = load(), client = mkClient();
  assert.equal(R.open(opts({ demo: true, client, calRows: () => [] })), true);
  await fill(R); await tap(R, 'review'); assert.match(dom.html(), /Save this booking/);
  await tap(R, 'save'); await settle();
  assert.equal(client.calls.length, 0, 'not one rpc, function or table call');
  assert.match(dom.html(), /Booking saved/); assert.match(dom.html(), /Maria Santos/); assert.match(dom.html(), /Not blocked on Airbnb yet/, 'no Airbnb block in the rows: the amber line');
  assert.equal(store.local.length + store.session.length, 0);
});
test('demo mode reads the chat from a built-in sample, offline, and marks each value with its source', async () => {
  const { R, dom } = load(), client = mkClient();
  R.open(opts({ demo: true, client, psid: 'demo-psid' })); await settle();
  assert.equal(client.calls.length, 0); const html = dom.html();
  assert.match(html, /Filled in from the chat/); assert.match(html, /value="Maria"/); assert.match(html, /from the chat/); assert.match(html, /from the quote/); assert.match(html, /Read \d+:\d\d (am|pm)/);
});

// ---------------------------------------------------------------------------------------------- 7. the live path
test('live save: the exact rpc name and p_ keys, one idempotency key per sheet open, kept over a retry', async () => {
  const { R, dom } = load(); let n = 0;
  const client = mkClient({ rpc: { record_offline_booking_v1: () => (++n === 1 ? { data: null, error: { message: 'failed to fetch' } } : { data: rec(), error: null }) } });
  const saved = []; R.open(opts({ client, psid: null, calRows: () => [blk('2026-12-12', '2026-12-14')], onSaved: (d, i) => saved.push(i) }));
  await fill(R, { send: false }); await tap(R, 'send'); await tap(R, 'review'); await tap(R, 'save');
  assert.equal(client.calls.length, 1); assert.equal(client.calls[0][0], 'rpc'); assert.equal(client.calls[0][1], 'record_offline_booking_v1');
  const a = client.calls[0][2]; assert.match(a.p_idempotency_key, /^.{16,100}$/); assert.equal(a.p_property_id, PID); assert.equal(a.p_method, 'messenger_gcash'); assert.equal(a.p_send_confirmation, true); assert.equal(a.p_psid, null);
  assert.match(dom.html(), /Not confirmed|will not make a second booking/, 'a dropped connection says it is not confirmed'); assert.equal(saved.length, 0);
  await tap(R, 'save'); // the retry
  assert.equal(client.calls.length, 2); assert.equal(client.calls[1][2].p_idempotency_key, a.p_idempotency_key, 'the same key, so the server cannot book twice');
  assert.match(dom.html(), /Booking saved/); assert.doesNotMatch(dom.html(), /Not blocked on Airbnb yet/, 'the block covers both nights'); assert.equal(saved.length, 1); assert.equal(saved[0].label, 'Dec 12–14');
  // a new open makes a new key
  R.close(); R.open(opts({ client })); await fill(R); await tap(R, 'review'); await tap(R, 'save'); assert.notEqual(client.calls[2][2].p_idempotency_key, a.p_idempotency_key);
});
test('nothing saves without the Save tap, and a second tap while saving does nothing', async () => {
  const { R, dom } = load(); let resolve; const client = mkClient({ rpc: { record_offline_booking_v1: () => new Promise((r) => { resolve = r; }) } });
  R.open(opts({ client })); await fill(R); await tap(R, 'review'); assert.equal(client.calls.length, 0, 'Review is not a save'); await tap(R, 'back'); await tap(R, 'review'); assert.equal(client.calls.length, 0);
  await tap(R, 'save'); await tap(R, 'save'); await tap(R, 'save'); assert.equal(client.calls.length, 1, 'one call in flight'); assert.match(dom.html(), /Saving/);
  resolve({ data: rec(), error: null }); await settle(); assert.match(dom.html(), /Booking saved/);
});
test('the airbnb nights the server names win over the local guess', async () => {
  const { R, dom } = load(); const client = mkClient({ rpc: { record_offline_booking_v1: () => ({ data: rec({ airbnb_nights_uncovered: ['2026-12-13'] }), error: null }) } });
  R.open(opts({ client, calRows: () => [blk('2026-12-12', '2026-12-14')] })); await fill(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.html(), /Not blocked on Airbnb yet/); assert.match(dom.html(), /multicalendar\/1523827999359515793/); assert.match(dom.html(), /data-ra="copy"/); assert.match(dom.html(), /Dec 13/);
});
test('partly paid shows the balance owed on Review and on the result', async () => {
  const { R, dom } = load(); const client = mkClient({ rpc: { record_offline_booking_v1: () => ({ data: rec({ balance: 3400 }), error: null }) } });
  R.open(opts({ client })); await fill(R, { paid: '2000' }); await tap(R, 'review'); assert.match(dom.html(), /₱3,400 owed/); await tap(R, 'save'); assert.match(dom.html(), /₱3,400 still owed/);
});

// ---------------------------------------------------------------------------------------------- 8. the outcomes on screen
test('thread_has_pending opens the existing confirm flow', async () => {
  const { R, dom } = load(); const navs = [], client = mkClient({ rpc: { record_offline_booking_v1: () => ({ data: { ok: false, outcome: 'thread_has_pending' }, error: null }) } });
  R.open(opts({ client, psid: 'abc', navigate: (h) => navs.push(h) })); await fill(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.html(), /A request is waiting in this chat/); assert.match(dom.html(), /data-ra="inquiries"/);
  await tap(R, 'inquiries'); assert.deepEqual(navs, ['#bookings']); assert.equal(R.isOpen(), false);
});
test('a taken date shows the reason and keeps what was typed; a labelled block can be ticked and replaced', async () => {
  const { R, dom } = load(); let n = 0;
  const client = mkClient({ rpc: { record_offline_booking_v1: () => (++n === 1 ? { data: { ok: false, outcome: 'conflict', reason: 'airbnb_stay' }, error: null } : n === 2 ? { data: { ok: false, outcome: 'conflict', reason: 'labelled_block', blocks: [{ uid: 'b-1', reason: 'Dec trip', from: '2026-12-12', to: '2026-12-14' }] }, error: null } : { data: rec({ blocks_relabelled: ['b-1'] }), error: null }) } });
  R.open(opts({ client })); await fill(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.html(), /These dates are taken/); assert.match(dom.html(), /Airbnb guest already has some of these nights/); await tap(R, 'back'); assert.match(dom.html(), /value="Maria Santos"/, 'the typed values stay');
  await tap(R, 'review'); await tap(R, 'save'); assert.match(dom.html(), /Labelled “Dec trip”/); assert.match(dom.html(), /disabled/, 'Replace waits for a tick');
  await tap(R, 'tick', 0); await tap(R, 'save'); assert.deepEqual(client.calls[2][2].p_override_block_uids, ['b-1']); assert.match(dom.html(), /Booking saved/);
});
test('reference_reused and invalid_input return to the form on the right line', async () => {
  const { R, dom } = load(); let n = 0;
  const client = mkClient({ rpc: { record_offline_booking_v1: () => (++n === 1 ? { data: { ok: false, outcome: 'reference_reused', prior_ref: 'DIR-AAAA1111' }, error: null } : { data: { ok: false, outcome: 'invalid_input', field: 'p_total' }, error: null }) } });
  R.open(opts({ client })); await fill(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.html(), /That reference was used before/); assert.match(dom.html(), /aria-invalid="true"/); assert.match(dom.html(), /value="GC-1234"/);
  await tap(R, 'review'); await tap(R, 'save'); assert.match(dom.html(), /Check the total price/);
});

// ---------------------------------------------------------------------------------------------- 9. reading the chat
test('staff-reply-context: the call, the fill, the stale note, and values the person changed are kept', async () => {
  const { R, dom } = load(); let release;
  const ctx = { ok: true, stage: 'awaiting_payment', link: 'none', stale: true, read_at: '2026-12-01T02:00:00Z', values: { first_name: { v: 'Maria', src: 'facebook', at: null }, checkin_date: { v: '2026-12-12', src: 'chat', at: null }, checkout_date: { v: '2026-12-14', src: 'chat', at: null }, guests: { v: 2, src: 'chat', at: null }, total: { v: 5400, src: 'quote', at: null }, paid: { v: null, src: null, at: null } } };
  const client = mkClient({ fn: { 'staff-reply-context': () => new Promise((r) => { release = () => r({ data: ctx, error: null }); }) } });
  R.open(opts({ client, psid: 'abc' })); await settle(); assert.match(dom.html(), /Reading the chat/);
  type(R, 'name', 'Maria S.'); release(); await settle();
  assert.deepEqual(client.calls[0].slice(0, 3), ['fn', 'staff-reply-context', { psid: 'abc' }]);
  const h = dom.html(); assert.match(h, /value="Maria S\."/, 'what the person typed while it loaded is not overwritten'); assert.match(h, /value="2026-12-12"/); assert.match(h, /value="5400"/);
  assert.match(h, /The guest wrote again/); assert.match(h, /Read 10:00 am/);
});
test('staff-reply-context failing leaves the form empty and usable', async () => {
  const { R, dom } = load(); const client = mkClient({ fn: { 'staff-reply-context': () => ({ data: null, error: { message: 'x' } }) } });
  R.open(opts({ client, psid: 'abc' })); await settle(); assert.match(dom.html(), /Could not read the chat/); assert.match(dom.html(), /Review and save/);
  const { R: R2, dom: d2 } = load(); R2.open(opts({ client: mkClient(), psid: '../bad psid' })); await settle(); assert.doesNotMatch(d2.html(), /Reading the chat/, 'a malformed chat id is not sent anywhere');
});
test('picked_differs_from_thread shows one warning; values.deposit never fills Paid', async () => {
  const { R, dom } = load(); const ctx = { ok: true, link: 'booking', picked_differs_from_thread: true, values: { first_name: { v: 'Maria', src: 'booking' }, deposit: { v: 2000, src: 'booking' }, paid: { v: null, src: null } } };
  const f = plain(R.lib.contextFill(ctx)); assert.equal(f.differs, true); assert.equal(f.f.paid, undefined); assert.equal(f.f.deposit, undefined);
  R.open(opts({ client: mkClient({ fn: { 'staff-reply-context': () => ({ data: ctx, error: null }) } }), psid: 'abc' })); await settle();
  assert.match(dom.html(), /not the one linked to this chat/); assert.match(dom.html(), /id="rb-f-paid"[^>]*value=""/);
  assert.equal(plain(R.lib.contextFill({ ok: true, values: {} })).differs, false);
  const d = R.lib.demoContext(NOW); assert.equal(d.picked_differs_from_thread, false); assert.equal(d.values.deposit.v, 2000); assert.equal(plain(R.lib.contextFill(d)).f.paid, undefined);
});
test('contextFill: only values that exist, tagged by source; a missing value stays missing', () => {
  const { R } = load(), f = plain(R.lib.contextFill({ ok: true, link: 'booking', values: { first_name: { v: 'Maria', src: 'facebook' }, guests: { v: 9, src: 'chat' }, total: { v: 0, src: 'quote' }, paid: { v: null, src: null }, checkin_date: { v: 'garbage', src: 'chat' } }, stale: false, read_at: 'bad' }));
  assert.equal(f.f.name, 'Maria'); assert.equal(f.f.total, undefined, 'a zero total is not a value to pre-fill'); assert.equal(f.src.name, 'facebook'); assert.equal(f.f.pax, undefined, '9 guests is out of range'); assert.equal(f.f.checkin, undefined); assert.equal(f.readAt, null);
  assert.deepEqual(plain(R.lib.contextFill(null).f), {}); assert.deepEqual(plain(R.lib.contextFill({ ok: false }).f), {});
});

// ---------------------------------------------------------------------------------------------- 10. memory only, Manila time, sign-out
test('nothing is stored: no localStorage, sessionStorage or console, a context value or a reference never leaves memory', async () => {
  const { R, dom, store, win } = load(); const client = mkClient({ fn: { 'staff-reply-context': () => ({ data: { ok: true, link: 'none', values: { first_name: { v: 'Maria', src: 'chat' } } }, error: null }) }, rpc: { record_offline_booking_v1: () => ({ data: rec(), error: null }) } });
  R.open(opts({ client, psid: 'abc' })); await settle(); await fill(R); await tap(R, 'review'); await tap(R, 'save');
  assert.deepEqual(store.local, []); assert.deepEqual(store.session, []); assert.deepEqual(store.console, []);
  assert.doesNotMatch(JSON.stringify(Object.keys(win)), /Maria/);
  R.close(); assert.equal(dom.html(), '', 'closing empties the sheet'); assert.equal(R._state(), null);
  const src = fs.readFileSync(SRC, 'utf8'); assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|location\.hash\s*=|history\.(push|replace)State|console\./, 'the module has no way to store or log');
});
test('reset (sign-out) closes the sheet and drops everything; the page behind is inert only while it is open', async () => {
  const { R, dom } = load(); R.open(opts({ client: mkClient() })); assert.equal(dom.app.getAttribute('inert'), ''); assert.ok(dom.sheet().classList.contains('on')); assert.equal(dom.sheet().getAttribute('role'), 'dialog');
  type(R, 'name', 'Maria'); R.reset(); assert.equal(R.isOpen(), false); assert.equal(dom.app.getAttribute('inert'), null); assert.ok(!dom.sheet().classList.contains('on'));
  R.open(opts({ client: mkClient() })); assert.doesNotMatch(dom.html(), /Maria/, 'a new open starts empty');
});
test('Escape and the scrim never throw away typed text; Close does', async () => {
  const { R, dom } = load(); R.open(opts({ client: mkClient() })); type(R, 'name', 'Maria');
  R._on('keydown', { key: 'Escape' }); assert.equal(R.isOpen(), true); assert.match(dom.html(), /Close button to discard/);
  await tap(R, 'scrim'); assert.equal(R.isOpen(), true); await tap(R, 'close'); assert.equal(R.isOpen(), false);
  R.open(opts({ client: mkClient() })); R._on('keydown', { key: 'Escape' }); assert.equal(R.isOpen(), false, 'nothing typed: Escape closes');
});
test('every day is read in Asia/Manila, not the phone zone', () => {
  const { R } = load(), L = R.lib;
  assert.equal(L.manilaDay(Date.parse('2026-12-12T15:30:00Z')), '2026-12-12', '23:30 in Manila');
  assert.equal(L.manilaDay(Date.parse('2026-12-12T16:30:00Z')), '2026-12-13', '00:30 the next day in Manila');
  assert.equal(L.rangeLabel('2026-12-12', '2026-12-14'), 'Dec 12 → 14'); assert.equal(L.rangeLabel('2026-12-30', '2027-01-02'), 'Dec 30 → Jan 2'); assert.equal(L.rangeCompact('2026-12-12', '2026-12-14'), 'Dec 12–14');
  assert.equal(L.fmtMoney(5400), '₱5,400'); assert.equal(L.fmtMoney(1234567.5), '₱1,234,567.50'); assert.equal(L.dayShort('2026-12-12'), 'Sat Dec 12');
  // the form's own "already over" check follows the Manila day: at 00:30 Manila on Dec 13 a stay ending Dec 13 is over
  const late = load(); late.R._setClock(() => Date.parse('2026-12-12T16:30:00Z')); late.R.open(opts({ client: mkClient() }));
  assert.equal(late.R._state().today, '2026-12-13');
});
test('the host defaults reach the sheet and a deep-link open carries its date; a day-sheet open chains onSaved', async () => {
  const { R, dom } = load(); const seen = [];
  R.setHost((over) => ({ client: mkClient({ rpc: { record_offline_booking_v1: () => ({ data: rec(), error: null }) } }), role: 'owner', propertyId: PID, demo: false, calRows: () => [], onSaved: () => seen.push('base') }));
  assert.equal(R.openFrom({ source: 'link', checkin: '2026-12-12', onSaved: () => seen.push('mine') }), true);
  assert.match(dom.html(), /value="2026-12-12"/); assert.match(dom.html(), /value="2026-12-13"/, 'check-out defaults to the next day');
  await fill(R); await tap(R, 'review'); await tap(R, 'save'); assert.deepEqual(seen, ['base', 'mine']);
  R.setHost(() => ({ role: 'cleaner' })); assert.equal(R.openFrom({}), false);
});

// ---------------------------------------------------------------------------------------------- fix round 1 (audit C-1 to C-6, contract item 7)
test('C-1 a booking opened from the calendar or the link has no method and no channel picked; Review is refused until both are chosen; the summary shows the method', async () => {
  const { R, dom } = load(); R.open(opts({ client: mkClient() }));
  assert.equal(R._state().f.paidBy, ''); assert.equal(R._state().f.channel, '');
  assert.match(dom.html(), /<option value="" selected>Choose<\/option>/); assert.doesNotMatch(dom.html(), /aria-pressed="true"/, 'no chip is pressed');
  assert.equal(R.lib.validateForm(Object.assign({}, GOOD, { paidBy: '' }), '2026-12-01').paidBy, 'Pick how it was paid');
  await fill(R, { paidBy: '', channel: '', reference: '' }); await tap(R, 'review');
  assert.equal(R._state().step, 'form'); assert.match(dom.html(), /Pick how it was paid/); assert.match(dom.html(), /Pick how the guest booked/);
  await tap(R, 'chan', 'phone'); pick(R, 'paidBy', 'gcash'); type(R, 'reference', 'GC-1029384756'); await tap(R, 'review');
  assert.equal(R._state().step, 'review'); assert.match(dom.html(), /<dt>Paid by<\/dt><dd>GCash · ref GC-10293…<\/dd>/);
  const th = load(); th.R.open(opts({ client: mkClient(), psid: 'demo-psid' })); assert.equal(th.R._state().f.channel, 'facebook', 'an Inbox thread starts on Facebook'); assert.equal(th.R._state().f.paidBy, '', 'but never on a payment method');
  const ch = load(); ch.R.open(opts({ client: mkClient(), channel: 'facebook' })); assert.equal(ch.R._state().f.channel, 'facebook');
});

test('C-3 a network error on Replace and save is shown on the conflict screen', async () => {
  const { R, dom } = load(); let n = 0;
  const client = mkClient({ rpc: { record_offline_booking_v1: () => (++n === 1 ? { data: { ok: false, outcome: 'conflict', reason: 'labelled_block', blocks: [{ uid: 'b-1', reason: 'Dec trip', from: '2026-12-12', to: '2026-12-14' }] }, error: null } : { data: null, error: { message: 'failed to fetch' } }) } });
  R.open(opts({ client })); await fill(R); await tap(R, 'review'); await tap(R, 'save'); await tap(R, 'tick', 0); await tap(R, 'save');
  assert.equal(R._state().step, 'conflict'); assert.match(dom.html(), /connection dropped/); assert.match(dom.html(), /Labelled “Dec trip”/, 'the block list stays');
});

test('C-6 a redraw keeps the focus and the caret; the nights line follows a date change', async () => {
  const { R, dom } = load(); R.open(opts({ client: mkClient() }));
  const probe = { id: 'rb-f-name', calls: [], focus() { this.calls.push('focus'); }, setSelectionRange(a, b) { this.calls.push([a, b]); } };
  const orig = dom.document.getElementById; dom.document.getElementById = (id) => (id === 'rb-f-name' ? probe : orig(id));
  dom.document.activeElement = { id: 'rb-f-name', selectionStart: 3, selectionEnd: 5 };
  pick(R, 'checkin', '2026-12-12'); assert.deepEqual(probe.calls, ['focus', [3, 5]]); assert.doesNotMatch(dom.html(), /nights?<\/p>/);
  pick(R, 'checkout', '2026-12-14'); assert.match(dom.html(), /Sat Dec 12 → Mon Dec 14 · 2 nights/);
  pick(R, 'checkout', '2026-12-15'); assert.match(dom.html(), /· 3 nights/);
});

test('contract item 7: invalid_state and invalid_input on idempotency_key say clear things and claim nothing was saved', () => {
  const { R } = load(), L = R.lib;
  const a = L.outcomeText({ ok: false, outcome: 'invalid_state', status: 'cancelled', booking_id: '11111111-2222-4333-8444-555555555555' });
  assert.equal(a.kind, 'bad'); assert.match(a.text, /no longer confirmed/); assert.doesNotMatch(a.text, /11111111|cancelled/, 'no ids or raw statuses in staff text');
  const k = L.outcomeText({ ok: false, outcome: 'invalid_input', field: 'idempotency_key' });
  assert.equal(k.kind, 'bad'); assert.equal(k.text, 'This save was already used for another booking. Close and start again. Nothing was saved.'); assert.equal(k.field, undefined, 'no form line to point at');
  assert.notEqual(L.outcomeText({ outcome: 'invalid_input', field: 'p_pax' }).text, k.text);
});

test('C-2 the Inbox forgets the Booked chip at sign-out (reset)', async () => {
  const env = loadX(), c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow()], error: null }), concierge_thread_v1: () => ({ data: thread(), error: null }) } });
  const opened = [];
  const a = await mountIt(env, c, { role: 'owner', sub: PSID, openRecord: (o) => opened.push(o) });
  await a.el.click('record'); opened[0].onSaved({}, { label: 'Dec 12–14' }); await settle(); assert.match(a.el.all(), /✓ Booked · Dec 12–14/);
  env.X.reset(); env.X.unmount();
  const b = await mountIt(env, c, { role: 'owner', sub: PSID, openRecord: (o) => opened.push(o) }); assert.doesNotMatch(b.el.all(), /Booked · /);
});

// BS2: without record/R_payments.js (the shared ID photo control) the result keeps today's link to the second page, and the saved line carries the check icon slot.
test('result without the shared ID control keeps the Add guest IDs link', async () => {
  const { R, dom } = load(), client = mkClient({ rpc: { record_offline_booking_v1: () => ({ data: rec(), error: null }) } });
  R.open(opts({ client })); await fill(R); await tap(R, 'review'); await tap(R, 'save');
  assert.match(dom.html(), /<a class="btn btn-secondary btn-sm" href="\.\/guest\/\?for=id#direct%3A11111111-2222-4333-8444-555555555555">Add guest IDs<\/a>/);
  assert.match(dom.html(), /class="RB_lead RB_leadi"/); assert.match(dom.html(), /id="rb-done"/);
});

// ---------------------------------------------------------------------------------------------- Edit booking lane B, fix round 1 (guest match list as an accessible combobox, A1)
function loadGM() {
  const dom = mkDom(), win = {};
  const sandbox = { window: win, document: dom.document, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, Uint8Array, encodeURIComponent, isFinite, parseFloat, parseInt, RegExp, Error };
  win.ICON = (n) => '<i class="i ' + n + '"></i>';
  for (const f of ['booking/BK_lib.js', 'record/R_guestmatch.js', 'record/R_record.js']) vm.runInNewContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sandbox, { filename: f });
  const R = win.R_Record; R._setClock(() => NOW); win.BK_lib._setClock(() => NOW); win.BK_lib.demoReset(); win.BK_lib.demoSetRole('owner');
  return { R, dom, win };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function typeName(t, v) { type(t.R, 'name', v); await wait(420); }

test('B1-1 without the guest list the name field is a plain text box', () => {
  const { R, dom } = load(); R.open(opts({ client: mkClient() }));
  assert.doesNotMatch(dom.html(), /role="combobox"/); assert.doesNotMatch(dom.html(), /aria-activedescendant/);
});
test('B1-2 an open list makes the name field a combobox that controls the list', async () => {
  const t = loadGM(); t.R.open(opts({ demo: true })); await typeName(t, 'demo');
  const h = t.dom.html(); assert.match(h, /id="rb-f-name"[^>]*role="combobox"/); assert.match(h, /aria-controls="rb-gm"/); assert.match(h, /aria-expanded="true"/); assert.match(h, /role="listbox" id="rb-gm"/);
  assert.doesNotMatch(h.match(/<input id="rb-f-name"[^>]*>/)[0], /aria-activedescendant/, 'nothing highlighted yet');
});
test('B1-3 the arrow keys move aria-activedescendant to the highlighted option id', async () => {
  const t = loadGM(); t.R.open(opts({ demo: true })); await typeName(t, 'demo');
  const key = (k) => t.R._on('keydown', { type: 'keydown', key: k, target: { id: 'rb-f-name', getAttribute: attrsOf({ 'data-rf': 'name' }) }, preventDefault() {} });
  key('ArrowDown'); assert.match(t.dom.html().match(/<input id="rb-f-name"[^>]*>/)[0], /aria-activedescendant="rb-gm-0"/); assert.match(t.dom.html(), /id="rb-gm-0"[^>]*aria-selected="true"/);
});
test('B1-4 Escape closes the list and the name field stops being a combobox', async () => {
  const t = loadGM(); t.R.open(opts({ demo: true })); await typeName(t, 'demo');
  t.R._on('keydown', { type: 'keydown', key: 'Escape', target: { id: 'rb-f-name', getAttribute: attrsOf({ 'data-rf': 'name' }) }, preventDefault() {} });
  assert.doesNotMatch(t.dom.html(), /role="combobox"/); assert.doesNotMatch(t.dom.html(), /id="rb-gm"/);
});
test('B1-5 picking a row fills the name, keeps no guest id in the markup, and shows Not this guest with an icon', async () => {
  const t = loadGM(); t.R.open(opts({ demo: true })); await typeName(t, 'demo'); await tap(t.R, 'gm-pick', 0);
  const h = t.dom.html(); assert.match(h, /Filled from a past guest/); assert.match(h, /data-ra="gm-not"[^>]*><i class="i x">/); assert.doesNotMatch(h, /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}/);
});
test('B1-6 the New guest row keeps what was typed and closes the list', async () => {
  const t = loadGM(); t.R.open(opts({ demo: true })); await typeName(t, 'demo guest'); await tap(t.R, 'gm-new');
  assert.doesNotMatch(t.dom.html(), /id="rb-gm"/); assert.match(t.dom.html(), /value="demo guest"/);
});
test('B1-7 a list answer that is not ok shows no list and no combobox', async () => {
  const t = loadGM(); const orig = t.win.BK_lib.demoRpc; t.win.BK_lib.demoRpc = (n, a) => (n === 'staff_guest_match_v1' ? { ok: false, outcome: 'forbidden' } : orig(n, a));
  t.R.open(opts({ demo: true })); await typeName(t, 'demo'); assert.doesNotMatch(t.dom.html(), /role="listbox"/); assert.doesNotMatch(t.dom.html(), /role="combobox"/);
});
test('B1-8 the combobox attributes never reach the phone or e-mail fields', async () => {
  const t = loadGM(); t.R.open(opts({ demo: true })); await typeName(t, 'demo');
  for (const n of ['phone', 'email', 'total']) assert.doesNotMatch(t.dom.html().match(new RegExp('<input id="rb-f-' + n + '"[^>]*>'))[0], /combobox/, n);
});
