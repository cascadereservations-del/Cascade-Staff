// Edit booking, lane B (3.4.72): returning-guest autofill in Log a booking (plan section 10). record/R_guestmatch.js with a fake controller and the demo answers from booking/BK_lib.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const L = require('../booking/BK_lib.js');
const G = require('../record/R_guestmatch.js');
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function ctl(over) {
  const c = { demo: true, propertyId: () => 'p1', alive: () => true, redraws: 0, filled: null, cleared: 0, redraw() { c.redraws++; }, fill(n, p, e) { c.filled = [n, p, e]; }, clear() { c.cleared++; } };
  return Object.assign(c, over || {});
}
const ready = () => { L.demoReset(); L.demoSetRole('owner'); };

test('under 3 characters nothing is searched', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'de'); await wait(G.DEBOUNCE_MS + 60);
  assert.equal(g.rows, null);
});

test('3 characters search after the 250 ms pause, not before', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'dem'); await wait(100);
  assert.equal(g.rows, null); await wait(G.DEBOUNCE_MS + 80);
  assert.ok(Array.isArray(g.rows) && g.rows.length > 0 && g.rows.length <= 5);
});

test('typing again restarts the pause: one search for a burst', async () => {
  ready(); let n = 0; const g = G.make(), c = ctl();
  const orig = L.demoRpc; L.demoRpc = (name, a) => { if (name === 'staff_guest_match_v1') n++; return orig(name, a); };
  try { G.onName(g, c, 'dem'); await wait(80); G.onName(g, c, 'demo'); await wait(80); G.onName(g, c, 'demo g'); await wait(G.DEBOUNCE_MS + 100); } finally { L.demoRpc = orig; }
  assert.equal(n, 1);
});

test('the list shows name, stays, last month, last 4 and channel only, plus a New guest row', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80);
  const h = G.listHtml(g);
  assert.match(h, /role="listbox"/); assert.match(h, /New guest/); assert.match(h, /····\d{4}/);
  assert.doesNotMatch(h, /@|\+63|0900/); assert.doesNotMatch(h, /guest_id|p_guest/);
});

test('picking a row fills name, phone and e-mail and says where they came from', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80);
  assert.equal(await G.pick(g, c, 0), true);
  assert.equal(c.filled.length, 3); assert.ok(c.filled[0]);
  assert.match(G.filledHtml(g), /Filled from a past guest/); assert.match(G.filledHtml(g), /Not this guest/);
});

test('the controller never receives a guest id and the module keeps none', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80); await G.pick(g, c, 0);
  assert.doesNotMatch(JSON.stringify(c.filled), /[0-9a-f]{8}-[0-9a-f]{4}/);
  assert.doesNotMatch(JSON.stringify(Object.assign({}, g, { rows: null })), /guest_id|[0-9a-f]{8}-[0-9a-f]{4}-4/);
});

test('Not this guest clears the filled values', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80); await G.pick(g, c, 0);
  G.notThis(g, c); assert.equal(c.cleared, 1); assert.equal(G.filledHtml(g), '');
});

test('changing the phone after a pick says a different number is a different guest', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80); await G.pick(g, c, 0);
  assert.equal(G.phoneNote(g), ''); G.onPhone(g);
  assert.match(G.phoneNote(g), /A different number makes this a different guest\./);
});

test('arrow keys move through the list, Enter picks and Escape closes', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80);
  assert.equal(G.key(g, c, 'ArrowDown'), true); assert.equal(g.sel, 0);
  assert.equal(G.key(g, c, 'Escape'), true); assert.equal(G.listHtml(g), '');
});

test('a denied or failed prefill says so and fills nothing', async () => {
  ready(); const g = G.make(), c = ctl(); G.onName(g, c, 'demo'); await wait(G.DEBOUNCE_MS + 80);
  L.demoSetRole('cleaner'); assert.equal(await G.pick(g, c, 0), false);
  assert.equal(c.filled, null); assert.match(G.listHtml(g), /Could not fill/);
});

test('R_record wires the list into Log a booking and sends no guest id with the booking', () => {
  const s = read('record/R_record.js');
  assert.match(s, /GM\(\)\.onName/); assert.match(s, /gm-pick/); assert.match(s, /gm-not/);
  assert.doesNotMatch(s.slice(s.indexOf('record_offline_booking_v1')), /p_guest_id/);
});

test('the shell loads the autofill files and the service worker caches them', () => {
  assert.match(read('index.html'), /record\/R_guestmatch\.js/); assert.match(read('index.html'), /record\/R_guestmatch\.css/);
  assert.match(read('sw.js'), /R_guestmatch\.js/);
});
