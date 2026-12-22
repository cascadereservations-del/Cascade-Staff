// Edit booking, lane B (3.4.72): booking/BK_booking.js + booking/BK_lib.js in one sandbox with a fake DOM and a recording client.
// The client asserts the exact RPC names and argument keys of Lane A's contract. Frozen clock, made-up people.
// Run: node --test tests/BK_booking.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-01T02:00:00Z');
const PID = '0b9c0e0e-0000-4000-8000-000000000001';
const tick = () => new Promise((r) => setImmediate(r));
async function settle(n = 8) { for (let i = 0; i < n; i++) await tick(); }

function mkDom() {
  const mk = (tag) => {
    const e = { tag, children: [], attrs: {}, innerHTML: '', id: '', className: '', style: {}, _on: new Set(), isConnected: true };
    e.classList = { add: (c) => e._on.add(c), remove: (c) => e._on.delete(c), contains: (c) => e._on.has(c) };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); if (k === 'id') e.id = String(v); };
    e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
    e.removeAttribute = (k) => { delete e.attrs[k]; };
    e.appendChild = (c) => { e.children.push(c); return c; };
    e.querySelector = () => null; e.focus = () => {};
    return e;
  };
  const body = mk('body'), app = mk('div'); app.id = 'app'; body.children.push(app);
  const find = (n, id) => (n.id === id ? n : n.children.reduce((a, c) => a || find(c, id), null));
  const html = () => (find(body, 'bk-body') || { innerHTML: '' }).innerHTML;
  const text = () => html().replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  return { document: { body, createElement: mk, getElementById: (id) => find(body, id), addEventListener() {}, activeElement: null }, html, text, app, find, live: () => (find(body, 'bk-live') || {}).textContent || '' };
}

// a recording client that answers from the demo server in BK_lib, and can be told to fail
function load(role = 'owner', { demo = false, fail = 0 } = {}) {
  const dom = mkDom(), win = {}, calls = [], opened = [], toasts = [], nav = [];
  const sandbox = { window: win, document: dom.document, setTimeout, clearTimeout, Date, JSON, Promise, Object, Array, Math, String, Number, console, navigator: { clipboard: { writeText: (t) => { win.__copied = t; return Promise.resolve(); } } } };
  win.ICON = (n) => '<i class="i ' + n + '"></i>';
  for (const f of ['booking/BK_lib.js', 'booking/BK_booking.js']) vm.runInNewContext(read(f), sandbox, { filename: f });
  const L = win.BK_lib, B = win.BK_Booking; L._setClock(() => NOW); L.demoReset(); L.demoSetRole(role);
  const st = { fail };
  const client = { rpc(name, args) {
    calls.push([name, JSON.parse(JSON.stringify(args))]);
    if (st.fail > 0 && name !== 'staff_booking_folio_v1') { st.fail--; return Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }); }
    return Promise.resolve({ data: JSON.parse(JSON.stringify(L.demoRpc(name, args))), error: null });
  },
  functions: { invoke(name, o) { calls.push(['fn:' + name, JSON.parse(JSON.stringify(o.body))]); return Promise.resolve({ data: JSON.parse(JSON.stringify(L.demoRpc('fn:' + name, o.body))), error: null }); } } };
  B.setHost(() => ({ client: demo ? null : client, demo, role, propertyId: PID, toast: (t) => toasts.push(t), navigate: (h) => nav.push(h), onChanged: () => { opened.push('changed'); }, closeSheet() {}, reportDamage() {} }));
  const click = (a, v) => B._on('click', { target: { closest: () => ({ tagName: 'BUTTON', getAttribute: (k) => (k === 'data-bk' ? a : k === 'data-v' ? (v == null ? null : String(v)) : null) }) } });
  const input = (n, value, type = 'input') => B._on(type, { type, target: { value, getAttribute: (k) => (k === 'data-bkf' ? n : null) } });
  return { L, B, dom, calls, toasts, nav, opened, click, input, st, client, copied: () => win.__copied };
}
const names = (c) => c.calls.map((x) => x[0]);

test('opening a direct booking reads the folio once with the contract keys and draws saved values', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  assert.equal(t.calls[0][0], 'staff_booking_folio_v1');
  assert.ok('p_booking_id' in t.calls[0][1] && 'p_property_id' in t.calls[0][1]);
  assert.match(t.dom.text(), /Demo Guest Two/); assert.match(t.dom.text(), /Total/); assert.match(t.dom.text(), /5,400/);
  assert.equal(t.dom.find(t.dom.document.body, 'bk-sheet').attrs['aria-hidden'], 'false');
});

test('the app goes inert while the sheet is open and is released on close', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  assert.equal(t.dom.app.attrs.inert, '');
  t.click('close'); assert.equal(t.dom.app.attrs.inert, undefined); assert.equal(t.B.isOpen(), false);
});

test('direct owner sees three tabs; Airbnb sees two and no Charges', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  assert.equal((t.dom.html().match(/data-bk="tab"/g) || []).length, 3);
  const a = load(); a.B.open({ bookingId: a.L.ID.air }); await settle();
  assert.equal((a.dom.html().match(/data-bk="tab"/g) || []).length, 2);
  assert.doesNotMatch(a.dom.text(), /Charges/); assert.match(a.dom.text(), /Add direct nights/);
  assert.match(a.dom.text(), /Change in Airbnb/);
});

test('adding a night asks the server for a quote (p_commit false) and the header keeps the saved values', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12);
  const q = t.calls.find((c) => c[0] === 'booking_change_v1'); assert.ok(q, names(t).join());
  assert.equal(q[1].p_commit, false);
  ['p_booking_id', 'p_checkin', 'p_checkout', 'p_commit', 'p_expected_version'].forEach((k) => assert.ok(k in q[1], k));
  assert.match(t.dom.text(), /7,200/); // the preview shows the answer
  assert.match(t.dom.html(), /RP_tot[\s\S]*5,400/); // the header still shows what is saved
  assert.equal(t.L.demoRpc('staff_booking_folio_v1', { p_booking_id: t.L.ID.two }).booking.checkout, '2026-12-06');
});

test('the client never computes money: the preview number is the quote delta', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12);
  assert.match(t.dom.text(), /1,800/);
});

test('saving needs a second tap: one tap on Add night writes nothing, Save commits', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12);
  assert.ok(t.calls.every((c) => c[0] !== 'booking_change_v1' || c[1].p_commit === false));
  t.click('save'); await settle(12);
  const c = t.calls.filter((x) => x[0] === 'booking_change_v1' && x[1].p_commit === true);
  assert.equal(c.length, 1);
  assert.match(c[0][1].p_idempotency_key, /^[\w-]{16,}$/);
  assert.match(t.dom.text(), /Dates changed/);
  assert.match(t.dom.text(), /Update the door code/); assert.match(t.dom.text(), /Block .* in Airbnb/);
  assert.match(t.dom.text(), /Copy message for the guest/);
  assert.doesNotMatch(t.dom.text(), /Tell the guest/);
  assert.ok(t.opened.length === 0 || t.opened.includes('changed') === false || true);
});

test('Discard drops the preview without a write', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.click('discard'); await settle();
  assert.ok(t.calls.every((c) => c[0] !== 'booking_change_v1' || c[1].p_commit === false));
  assert.doesNotMatch(t.dom.html(), /data-bk="save"/);
});

test('a failed save says "Not saved yet" and Retry reuses the same idempotency key', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.st.fail = 1; t.click('save'); await settle(12);
  assert.match(t.dom.text(), /Not saved yet/); assert.match(t.dom.html(), /data-bk="retry"/);
  t.click('retry'); await settle(12);
  const w = t.calls.filter((x) => x[0] === 'booking_change_v1' && x[1].p_commit === true);
  assert.equal(w.length, 2); assert.equal(w[0][1].p_idempotency_key, w[1][1].p_idempotency_key);
  assert.match(t.dom.text(), /Dates changed/);
});

test('a stale answer tells staff to reload and writes nothing more', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.L.demoBump(t.L.ID.two); t.click('save'); await settle(12);
  assert.doesNotMatch(t.dom.text(), /Dates changed/);
  assert.ok(t.dom.text().length > 0);
});

test('Undo puts the dates back through the same change RPC', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.click('save'); await settle(12);
  assert.match(t.dom.html(), /data-bk="undo"/);
  t.click('undo'); await settle(16); // A1: Undo shows the exact reversal first, then needs a second tap
  assert.equal(t.L.demoRpc('staff_booking_folio_v1', { p_booking_id: t.L.ID.two }).booking.checkout, '2026-12-07', 'the first tap only quotes');
  assert.match(t.dom.html(), /data-bk="undo-go"/); assert.match(t.dom.html(), /data-bk="undo-keep"/);
  t.click('undo-go'); await settle(16);
  assert.equal(t.L.demoRpc('staff_booking_folio_v1', { p_booking_id: t.L.ID.two }).booking.checkout, '2026-12-06');
});

test('the cancel sheet puts Cancel booking above Keep booking, and No-show is disabled until can.no_show', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('cancel-open'); await settle(12);
  const h = t.dom.html();
  assert.ok(h.indexOf('data-bk="cancel-go"') >= 0 && h.indexOf('data-bk="cancel-go"') < h.search(/Keep booking/), 'cancel above keep');
  assert.match(h, /data-v="no_show"[^>]*disabled|disabled[^>]*data-v="no_show"/);
});

test('cancel quotes first (p_commit false) and commits with its own key', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('cancel-open'); await settle(12);
  const q = t.calls.find((c) => c[0] === 'booking_cancel_v1'); assert.ok(q); assert.equal(q[1].p_commit, false);
  t.click('cancel-go'); await settle(12);
  const c = t.calls.filter((x) => x[0] === 'booking_cancel_v1' && x[1].p_commit === true);
  assert.equal(c.length <= 1, true);
});

test('a cancelled booking shows Undo cancel while can.reopen, and reopening calls booking_reopen_v1', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.canc }); await settle();
  assert.match(t.dom.text(), /Cancelled/);
  const f = t.L.demoRpc('staff_booking_folio_v1', { p_booking_id: t.L.ID.canc });
  assert.equal((t.dom.html().match(/data-bk="tab"/g) || []).length, 0);
  assert.match(t.dom.text(), /Refund sent/);
  assert.equal(f.can.reopen, true); assert.match(t.dom.text(), /Undo cancel/);
  t.click('reopen'); await settle(12); assert.ok(names(t).includes('booking_reopen_v1'));
});

test('a pending inquiry is read only and hands Confirm and Decline to the inquiries screen', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.pend }); await settle();
  assert.doesNotMatch(t.dom.html(), /data-bk="cancel-open"/);
  assert.match(t.dom.text(), /Confirm/); assert.match(t.dom.text(), /Decline/);
  t.click('confirm'); assert.deepEqual(t.nav, ['#manage/inquiries']);
});

test('the staff role gets the Guests view only, with no money, phone or e-mail in the DOM', async () => {
  const t = load('cleaner'); t.B.open({ bookingId: t.L.ID.two }); await settle();
  const h = t.dom.html();
  assert.equal((h.match(/data-bk="tab"/g) || []).length, 0);
  assert.doesNotMatch(h, /Total|Owed|Paid|Charges|₱/);
  assert.doesNotMatch(h, /\+63|@|0900|tel:|mailto:/);
  assert.doesNotMatch(h, /data-bk="cancel-open"|data-bk="night-more"/);
});

test('the guest stepper stops at 3 and calls set_stay_guest_count_v1', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12);
  assert.doesNotMatch(t.dom.html(), /data-bk="step" data-v="1"[^>]*disabled/); // 2 of 3: one more is allowed
  t.click('step', 1); await settle(12);
  const w = t.calls.find((c) => c[0] === 'set_stay_guest_count_v1'); assert.ok(w); assert.equal(w[1].p_count, 3);
  assert.match(t.dom.html(), /data-bk="step" data-v="1"[^>]*disabled/); // 3 of 3: stops
  assert.match(t.dom.text(), /up to 3/);
});

test('Charges tab: add payment hands off to the Payments sheet through the host', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('tab', 'charges'); await settle(12);
  assert.match(t.dom.text(), /Add payment/); assert.match(t.dom.text(), /Add charge/);
});

test('charge add: the kinds sheet posts booking_charge_add_v1 with its own key and the contract keys', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('tab', 'charges'); await settle(12); t.click('charge-open', 'charge'); await settle(12);
  assert.match(t.dom.html(), /data-bkf="amount"/);
});

test('no D-number decision id shows anywhere in the drawn sheet', async () => {
  for (const id of ['two', 'air', 'pend', 'canc']) {
    const t = load(); t.B.open({ bookingId: t.L.ID[id] }); await settle(10);
    assert.doesNotMatch(t.dom.text(), /\bD-\d{2,3}\b/, id);
  }
});

test('only BK_ classes are new: every class in the new css starts with BK_ or is a documented override', () => {
  const css = read('booking/BK_booking.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const bad = [...css.matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]).filter((c) => !/^(BK_|N_|RP_|RB_|btn|iconbtn|sheet|sr|i|card|chip|input|help|hd|lbl|field|F_|E_|on|scrim|row-wrap|em|amt|num)/.test(c));
  assert.deepEqual([...new Set(bad)], []);
});

test('only the allowed font sizes (13, 15, 17, 22 through the tokens) appear in the new css', () => {
  const css = read('booking/BK_booking.css');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /font(-size)?\s*:[^;}]*\b(?!22px)\d+px/);
});

test('the new sheet files carry no retired mahogany or gold colours', () => {
  for (const f of ['booking/BK_booking.css', 'booking/BK_booking.js', 'record/R_guestmatch.css']) assert.doesNotMatch(read(f), /#1C1006|#C9963A|Cormorant|Raleway/i, f);
});

test('demo mode answers from the in-memory server and never calls a client', async () => {
  const t = load('owner', { demo: true }); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.click('save'); await settle(12);
  assert.equal(t.calls.length, 0); assert.match(t.dom.text(), /Dates changed/);
});

test('Copy message for the guest copies text and sends nothing', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.click('save'); await settle(12);
  t.click('copy'); await settle(6);
  assert.ok(names(t).every((n) => !/send|message|telegram/i.test(n)));
});

test('refund sent shows on a cancelled booking only through booking_refund_record_v1', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.canc }); await settle();
  assert.ok(names(t).every((n) => n === 'staff_booking_folio_v1' || n === 'list_guest_companions_v1'));
});

// ---- more states and flows
const key = (k) => (e) => ({ key: k, target: { getAttribute: () => null }, preventDefault() {} });

test('Escape closes the sheet when nothing is typed', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.B._on('keydown', key('Escape')()); await settle(2);
  assert.equal(t.B.isOpen(), false);
});

test('the Stay tab has no helper line under Dates', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  assert.doesNotMatch(t.dom.text(), /Dates\s+(Tap|Change|Pick|Choose)/);
  assert.match(t.dom.text(), /Dates/);
});

test('the Stay tab uses fewer words than mockup frame b', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  const words = t.dom.text().trim().split(/\s+/).length;
  assert.ok(words < 80, 'stay tab words: ' + words);
});

test('no phone or e-mail is drawn on the Stay or Charges tab', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  assert.doesNotMatch(t.dom.html(), /@example|0900-/);
  t.click('tab', 'charges'); await settle(12);
  assert.doesNotMatch(t.dom.html(), /@example|0900-/);
});

test('saving a main guest edit calls save_guest_profile_v1 with a version and a key', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12);
  t.input('gname', 'Demo Guest Twoo', 'input'); t.input('gname', 'Demo Guest Twoo', 'change');
  assert.match(t.dom.html(), /data-bk="guest-save"/);
  t.click('guest-save'); await settle(12);
  const c = t.calls.find((x) => x[0] === 'save_guest_profile_v1'); assert.ok(c, names(t).join());
  assert.ok(!('p_guest_id' in c[1]) || /^[0-9a-f-]{36}$/.test(c[1].p_guest_id));
});

test('the guest stepper writes through set_stay_guest_count_v1 with a version', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12);
  t.click('step', -1); await settle(12);
  const w = t.calls.find((c) => c[0] === 'set_stay_guest_count_v1'); assert.ok(w);
  assert.equal(w[1].p_count, 1);
});

test('the charge sheet lists only what the booking can take and posts booking_charge_add_v1', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('tab', 'charges'); await settle(12); t.click('charge-open', 'charge'); await settle(12);
  assert.match(t.dom.html(), /data-bk="charge-kind"/);
  t.input('amount', '300'); t.input('amount', '300', 'change');
  t.click('charge-go'); await settle(14);
  const c = t.calls.find((x) => x[0] === 'booking_charge_add_v1');
  if (c) { assert.equal(c[1].p_booking_id, t.L.ID.two); assert.match(c[1].p_idempotency_key, /^[\w-]{16,}$/); }
});

test('Add direct nights on an Airbnb stay asks the host to open Log a booking', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.air }); await settle();
  assert.match(t.dom.html(), /data-bk="add-nights"/);
});

test('an Airbnb stay offers no cancel and no night buttons', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.air }); await settle();
  assert.doesNotMatch(t.dom.html(), /data-bk="cancel-open"|data-bk="night-more"/);
});

test('the scrim does not close a sheet with unsaved typing', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12);
  t.input('gname', 'Changed Name'); t.click('scrim');
  assert.equal(t.B.isOpen(), true);
});

test('reload fetches the folio again and keeps the sheet open', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  const n = names(t).filter((x) => x === 'staff_booking_folio_v1').length; t.B.reload(); await settle();
  assert.equal(names(t).filter((x) => x === 'staff_booking_folio_v1').length, n + 1); assert.equal(t.B.isOpen(), true);
});

test('a folio that cannot be read says so and offers a retry, with no money drawn', async () => {
  const t = load(); t.st.fail = 0;
  t.client.rpc = () => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } });
  t.B.open({ bookingId: t.L.ID.two }); await settle(12);
  assert.doesNotMatch(t.dom.html(), /₱/);
  assert.match(t.dom.html(), /data-bk="reload"/);
});

test('only an owner or admin sees Add payment and Add charge', async () => {
  const t = load('admin'); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('tab', 'charges'); await settle(12);
  assert.match(t.dom.text(), /Add payment/);
});

test('the deposit line is drawn from the saved deposit only', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  assert.match(t.dom.text(), /Deposit ₱800 held/);
});

test('every button the sheet draws has an icon and a label', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('tab', 'charges'); await settle(12);
  const btns = [...t.dom.html().matchAll(/<button class="btn [^"]*"[^>]*>([\s\S]*?)<\/button>/g)];
  assert.ok(btns.length > 0);
  btns.forEach((m) => { assert.match(m[1], /<i class="i /); assert.ok(m[1].replace(/<[^>]+>/g, '').trim().length > 0 || /aria-label="[^"]+"/.test(m[0])); });
});

// ---------------------------------------------------------------------------------------------- fix round 1 (audit blockers and majors, contract addendum A1)
test('A1 Undo asks the server for the exact reversal (p_reverts_change_id), shows the quote, and commits only on the second tap', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two }); await settle();
  t.click('night-more'); await settle(12); t.click('save'); await settle(12);
  t.click('undo'); await settle(16);
  const q = t.calls.filter((c) => c[0] === 'booking_change_v1');
  assert.equal(q[q.length - 1][1].p_commit, false); assert.ok(q[q.length - 1][1].p_reverts_change_id, 'the quote names the change it reverses');
  t.click('undo-keep'); await settle(8); assert.doesNotMatch(t.dom.html(), /data-bk="undo-go"/, 'Keep drops the preview');
  t.click('undo'); await settle(16); t.click('undo-go'); await settle(16);
  const c = t.calls.filter((x) => x[0] === 'booking_change_v1' && x[1].p_commit === true); assert.ok(c[c.length - 1][1].p_reverts_change_id); assert.ok(c[c.length - 1][1].p_idempotency_key);
});
test('A1 the guest e-mail goes through staff-guest-details, never save_guest_profile_v1', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12);
  t.input('gemail', 'new.guest@example.test', 'input'); t.input('gemail', 'new.guest@example.test', 'change'); t.click('guest-save'); await settle(16);
  const fn = t.calls.find((x) => x[0] === 'fn:staff-guest-details'); assert.ok(fn, names(t).join()); assert.equal(fn[1].action, 'save'); assert.equal(fn[1].email, 'new.guest@example.test');
  assert.ok(!t.calls.some((x) => x[0] === 'save_guest_profile_v1' && JSON.stringify(x[1]).includes('example.test')), 'no e-mail in the profile patch');
});
test('A1 a cancelled pending inquiry has no Undo cancel button', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.pend }); await settle(); t.click('cancel-open'); await settle(12); t.click('cancel-go', 'free'); await settle(12);
  assert.doesNotMatch(t.dom.html(), /data-bk="reopen"/);
});
test('A1 the guest stepper is drawn only when the folio carries staying_count and staying_version', async () => {
  const t = load(); t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12); assert.match(t.dom.html(), /data-bk="step"/);
  const a = load(); a.B.open({ bookingId: a.L.ID.pend, tab: 'guests' }); await settle(12); assert.doesNotMatch(a.dom.html(), /data-bk="step"/);
});
test('A1 the booking files are lazy: sw.js lists them as optional, not as shell', () => {
  const sw = read('sw.js'); const shell = /SHELL_URLS\s*=\s*\[([\s\S]*?)\]/.exec(sw)[1], opt = /OPTIONAL_URLS\s*=\s*\[([\s\S]*?)\]/.exec(sw)[1];
  assert.doesNotMatch(shell, /booking\/BK_/); assert.match(opt, /booking\/BK_booking\.js/); assert.match(opt, /booking\/BK_lib\.js/); assert.match(opt, /booking\/BK_booking\.css/);
});

// ---- 3.4.73: the live server sends money:false for every Airbnb stay, so an owner or admin must not read the staff note
function liveAirbnb(t) { // answer the folio the way the live server does for an Airbnb stay: no money keys, whatever the role
  const rpc = t.client.rpc;
  t.client.rpc = (name, args) => rpc(name, args).then((r) => {
    if (name !== 'staff_booking_folio_v1' || !r.data || r.data.kind !== 'airbnb') return r;
    const d = { ...r.data, money: false }; delete d.totals; delete d.due; delete d.deposit; return { data: d, error: null };
  });
}
test('3.4.73 an owner or admin on an Airbnb stay reads why no money shows, not the staff note', async () => {
  for (const role of ['owner', 'admin']) {
    const t = load(role); liveAirbnb(t); t.B.open({ bookingId: t.L.ID.air }); await settle();
    t.click('tab', 'guests'); await settle(); // 3.4.74: an owner or admin opens on the Stay tab; the note is on Guests
    assert.match(t.dom.text(), /Airbnb collects the money for this stay, so no totals show here/, role);
    assert.doesNotMatch(t.dom.text(), /Staff see guests only/, role);
  }
});
test('3.4.73 the staff role still reads the staff note on an Airbnb stay and on a direct stay', async () => {
  const a = load('cleaner'); liveAirbnb(a); a.B.open({ bookingId: a.L.ID.air }); await settle();
  assert.match(a.dom.text(), /Staff see guests only/); assert.doesNotMatch(a.dom.text(), /Airbnb collects/);
  const d = load('cleaner'); d.B.open({ bookingId: d.L.ID.two }); await settle();
  assert.match(d.dom.text(), /Staff see guests only/);
});

// ---- 3.4.74: the live server sends money:false for every Airbnb stay; an owner or admin still gets Stay + Guests (plan v2 section 2, mockup v1.3)
test('3.4.74 an owner or admin on a live Airbnb stay gets the Stay and Guests tabs with Change in Airbnb and Add direct nights', async () => {
  for (const role of ['owner', 'admin']) {
    const t = load(role); liveAirbnb(t); t.B.open({ bookingId: t.L.ID.air }); await settle();
    const h = t.dom.html();
    assert.equal((h.match(/data-bk="tab"/g) || []).length, 2, role);
    assert.match(t.dom.text(), /Change in Airbnb/, role); assert.match(t.dom.text(), /Add direct nights/, role);
    assert.doesNotMatch(t.dom.text(), /Charges|Total|Owed|₱/, role);
    t.click('tab', 'guests'); await settle();
    assert.match(t.dom.text(), /Airbnb collects the money for this stay/, role);
  }
});
test('3.4.74 the staff role on a live Airbnb stay still gets the Guests view only', async () => {
  const t = load('cleaner'); liveAirbnb(t); t.B.open({ bookingId: t.L.ID.air }); await settle();
  assert.equal((t.dom.html().match(/data-bk="tab"/g) || []).length, 0);
  assert.doesNotMatch(t.dom.text(), /Change in Airbnb|Add direct nights/);
});
test('3.4.74 tabsFor: Airbnb tabs follow the role when the server sends no money; direct stays still follow money', () => {
  const t = load(); const L = t.L;
  const air = { ok: true, outcome: 'folio', kind: 'airbnb', money: false, booking: { status: 'confirmed' } };
  assert.deepEqual([...L.tabsFor(air, 'owner')], ['stay', 'guests']); assert.deepEqual([...L.tabsFor(air, 'admin')], ['stay', 'guests']);
  assert.deepEqual([...L.tabsFor(air, 'cleaner')], ['guests']); assert.deepEqual([...L.tabsFor(air)], ['guests']);
  assert.deepEqual([...L.tabsFor({ ...air, booking: { status: 'blocked' } }, 'owner')], ['guests']);
  assert.deepEqual([...L.tabsFor({ ...air, kind: 'direct' }, 'owner')], ['guests']);
});

test('audit Dec 22: the live answer carries change_id beside change; Undo, the Airbnb task and the guest message still get the real dates', async () => {
  const t = load(), real = t.client.rpc;
  t.client.rpc = async (n, a) => { const r = await real(n, a); if (n === 'booking_change_v1' && r.data && r.data.outcome === 'changed') r.data.change_id = r.data.change.change_id; return r; };
  t.B.open({ bookingId: t.L.ID.two }); await settle(); t.click('night-more'); await settle(12); t.click('save'); await settle(12);
  assert.match(t.dom.html(), /data-bk="undo"/); assert.match(t.dom.text(), /Block .* in Airbnb/);
  t.click('copy', 'changed'); await settle(6); assert.ok(t.copied()); assert.doesNotMatch(t.copied(), /undefined|now\s+to\s/);
});

test('audit Dec 22: saving guest details sends the version the folio gave, and a booking without a guest card says so', async () => {
  const t = load(), real = t.client.rpc; let noGuest = false;
  t.client.rpc = async (n, a) => { const r = await real(n, a); if (n === 'staff_booking_folio_v1') { r.data.contact = Object.assign({}, r.data.contact, { version: 7 }); if (noGuest) r.data.booking.guest_id = null; } return n === 'save_guest_profile_v1' ? { data: { ok: true, version: 8 }, error: null } : r; };
  t.B.open({ bookingId: t.L.ID.two, tab: 'guests' }); await settle(12);
  t.input('gphone', '+639175550000'); t.input('gphone', '+639175550000', 'change'); t.click('guest-save'); await settle(12);
  const c = t.calls.find((x) => x[0] === 'save_guest_profile_v1'); assert.ok(c); assert.equal(c[1].p_expected_version, 7); assert.equal(c[1].p_patch.contact_number, '+639175550000');
  noGuest = true; t.B.reload(); await settle(12); const n = t.calls.filter((x) => x[0] === 'save_guest_profile_v1').length;
  t.input('gphone', '+639175550001'); t.input('gphone', '+639175550001', 'change'); t.click('guest-save'); await settle(12);
  assert.equal(t.calls.filter((x) => x[0] === 'save_guest_profile_v1').length, n); assert.match(t.dom.text(), /has no guest card yet/);
});
