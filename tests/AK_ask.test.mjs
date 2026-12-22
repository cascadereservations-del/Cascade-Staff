// 3.9.1 Ask Cassy (#ask): owner and admin only, read only, one question at a time, nothing stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const AK = require('../ask/AK_ask.js');

function fakeEl() {
  const h = {};
  return { innerHTML: '', addEventListener(t, f) { h[t] = f; }, removeEventListener(t) { delete h[t]; }, querySelector() { return null; }, fire(t, ev) { return h[t] && h[t](ev); } };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('a cleaner or other role sees "Not available" and makes no call', () => {
  for (const role of ['cleaner', 'finance', 'laundry', 'inspector', undefined]) {
    let calls = 0; const el = fakeEl();
    AK.mount(el, { role, client: { functions: { invoke() { calls++; } } } });
    assert.match(el.innerHTML, /Not available for your role/); assert.equal(calls, 0);
    AK.unmount();
  }
});

test('the empty screen matches the board: intro, Read only chip, four suggestions, composer', () => {
  const el = fakeEl(); AK.mount(el, { role: 'admin', demo: true });
  assert.match(el.innerHTML, /Cassy can look things up but can.+t change anything/);
  assert.match(el.innerHTML, /Read only/);
  for (const q of AK.SUGGEST) assert.ok(el.innerHTML.includes(q.replace("'", '&#39;')), q);
  assert.match(el.innerHTML, /<label class="sr" for="AK_q">Your question<\/label>/);
  assert.match(el.innerHTML, /aria-label="Send"/);
  AK.unmount();
});

test('a suggestion asks the server function with the question only, then shows the answer with its source and link', async () => {
  const el = fakeEl(); const seen = [];
  const client = { functions: { invoke(fn, o) { seen.push([fn, o.body]); return Promise.resolve({ data: { ok: true, decision: 'Two items are low.', lines: ['Tissue, 1 left'], sources: ['Inventory', 'Nope'], asOf: '2026-12-21T02:00:00Z' } }); } } };
  AK.mount(el, { role: 'owner', client });
  el.fire('click', { target: { closest: () => ({ getAttribute: (k) => (k === 'data-act' ? 'ak-sug' : '1') }) } });
  assert.match(el.innerHTML, /role="status">Checking/);
  await tick(); await tick();
  assert.deepEqual(seen, [['admin-ask-cassy', { question: "What's low on stock?" }]]);
  assert.match(el.innerHTML, /Two items are low\./);
  assert.match(el.innerHTML, /From Inventory, as of 10:00 AM/);
  assert.match(el.innerHTML, /href="#stock">Open Inventory/);
  assert.doesNotMatch(el.innerHTML, /Nope/);
  assert.doesNotMatch(el.innerHTML, /Try asking/); // suggestions give way to the conversation
  AK.unmount();
});

test('a failed call keeps the question and offers Try again; the daily cap says so plainly', async () => {
  const el = fakeEl(); let n = 0;
  const client = { functions: { invoke() { n++; return Promise.resolve(n === 1 ? { error: { context: { status: 502 } }, data: null } : { error: { context: { status: 429 } }, data: { ok: false, error: 'daily_cap_reached' } }); } } };
  AK.mount(el, { role: 'admin', client });
  el.fire('input', { target: { id: 'AK_q', value: 'How many nights in January?' } });
  el.fire('submit', { preventDefault() {} });
  await tick(); await tick();
  assert.match(el.innerHTML, /role="alert"><p>Cassy couldn.+t answer just now\. Your question is still in the box\./);
  assert.match(el.innerHTML, /value="How many nights in January\?"/);
  el.fire('click', { target: { closest: () => ({ getAttribute: () => 'ak-retry' }) } });
  await tick(); await tick();
  assert.match(el.innerHTML, /Today.+s questions are used up/);
  assert.doesNotMatch(el.innerHTML, /data-act="ak-retry"/);
  AK.unmount();
});

test('the shell wires #ask for owner and admin only, with a More row and an offline copy', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /ask:\s+\{ src: 'ask\/AK_ask\.js', css: 'ask\/AK_ask\.css', global: 'AK_Ask', title: 'Ask Cassy', roles: \['owner', 'admin'\]/);
  assert.match(app, /\['Ask Cassy', \/\^\(owner\|admin\)\$\/\.test\(role\(\) \|\| ''\) \? row\(\{ icon: 'sparkles', title: 'Ask Cassy', sub: 'Look up stays, guests, stock or figures', href: '#ask' \}\)/);
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /id="v-ask"/);
  assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /'\.\/ask\/AK_ask\.js', '\.\/ask\/AK_ask\.css'/);
});
