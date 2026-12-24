// Lane I (s85 ui-b2): Inventory controls. One icon system (ICON), unit plurals, one chip row, scan pill, group footer, segmented control.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { here, setup, mockClient, item } from './I_harness.mjs';

const css = fs.readFileSync(path.join(here, '..', 'stock', 'I_stock.css'), 'utf8');
const src = fs.readFileSync(path.join(here, '..', 'stock', 'I_stock.js'), 'utf8');
const rule = (sel) => { const m = new RegExp(sel.replace(/[.[\]()]/g, '\\$&') + ' \\{[^}]*\\}').exec(css); assert.ok(m, 'no rule for ' + sel); return m[0]; };
const cat = () => ({ items: [item('i1', 'Toilet paper', 1, 12, { codes: ['4800000000011'] }), item('i2', 'Hand soap', 2, 3, { category: 'Kitchen', unit: 'bottles', purchaseUnit: null, unitsPerPurchase: 1, codes: [] }), item('i3', 'Bath towels', 0, 10, { category: 'Linen', consumable: false, unit: 'piece', codes: [] })] });
const make = (role = 'owner') => setup({ role, client: mockClient({ catalogue: cat(), shop: [{ id: 's1', item_id: 'i1', item_name: 'Toilet paper', quantity: 1, purchase_unit: 'rolls', reason: '', status: 'proposed', proposed_at: '2026-10-12T02:00:00Z', proposed_by: 'x' }, { id: 's2', item_id: 'i2', item_name: 'Hand soap', quantity: 2, purchase_unit: 'bottles', reason: '', status: 'approved', proposed_at: '2026-10-11T02:00:00Z', proposed_by: 'x' }] }) });
const GLYPHS = /[✕▲✓○▥↶−✗✔]/;

test('I_b2 unit plurals: 1 roll, 2 rolls, 1 bottle, 2 bottles on the list, the card and every confirm', async () => {
  const e = await make('owner');
  await e.mount('');
  assert.match(e.html(), /1 of 12 rolls/); assert.doesNotMatch(e.html(), /1 rolls/); // s107 B5: a low row reads 'Low · 1 of 12 rolls'
  assert.match(e.html(), /2 of 3 bottles/); assert.doesNotMatch(e.html(), /2 bottle(?!s)/);
  assert.match(e.html(), /0 of 10 pieces/); // zero is plural
  await e.open('i1');
  assert.match(e.sheet(), /1 roll[^s]/); assert.doesNotMatch(e.sheet(), /1 rolls/);
  await e.begin('recv'); // s132: the Bought form shows the pack and the before-to-after picture instead of a confirm step
  assert.match(e.sheet(), /1 pack = 12 rolls/);
  assert.match(e.sheet(), /1<\/b><small>now<\/small>[\s\S]*13<\/b><small>after<\/small>/);
  assert.match(e.sheet(), /Save \u00b7 \+12 rolls/);
});

test('I_b2 unit plurals: the Record use confirm and the Undo bar say 1 roll', async () => {
  const e = await setup({ role: 'cleaner', client: mockClient({ catalogue: cat(), rpc: { record_inventory_usage: () => ({ data: { ok: true, rows: 1, movementIds: ['m1'] }, error: null }) } }) });
  await e.mount(''); await e.open('i1'); await e.begin('used');
  assert.match(e.sheet(), /Save \u00b7 1 used/); assert.doesNotMatch(e.sheet(), /1 rolls/); // s132: one tap saves, Undo replaces the confirm
  await e.submit();
  assert.match(e.undo(), /Logged 1 roll of Toilet paper as used/); assert.doesNotMatch(e.undo(), /1 rolls/);
});

test('I_b2 the shopping list and its card read 1 roll and 2 bottles', async () => {
  const e = await make('owner');
  await e.mount('shopping');
  assert.match(e.html(), /1 roll[^s]/); assert.doesNotMatch(e.html(), /1 rolls/); assert.match(e.html(), /2 bottles/);
});

test('I_b2 no Unicode glyph is drawn anywhere: every mark is an ICON svg', async () => {
  const e = await make('owner');
  await e.mount('');
  assert.doesNotMatch(e.html(), GLYPHS);
  assert.match(e.html(), /<svg class="i s16"/); assert.match(e.html(), /<svg class="i" /); // pills 16 px, summary 20 px
  await e.open('i1'); assert.doesNotMatch(e.sheet(), GLYPHS);
  await e.begin('count'); assert.doesNotMatch(e.sheet(), GLYPHS); assert.match(e.sheet(), /<svg class="i" [^>]*><path d="M5 12h14"\/><\/svg>/); // stepper minus
  await e.input('I_f_qty', 'x'); await e.submit(); assert.doesNotMatch(e.sheet(), GLYPHS); assert.match(e.sheet(), /class="err"><svg/);
  const s = await make('owner'); await s.mount('shopping'); assert.doesNotMatch(s.html(), GLYPHS); assert.match(s.html(), /<svg class="i s16"/);
  // the source strings hold none either
  const strs = src.split('\n').filter((l) => GLYPHS.test(l));
  assert.deepEqual(strs, []);
});

test('I_b2 3.11.0 (board Main): one line of three views, no pill row; the camera sits in the search box; Filter and Add are icon buttons with names', async () => {
  const e = await make('owner');
  await e.mount('');
  assert.doesNotMatch(e.html(), /class="chip|I_chips|I_pills/);
  const views = /<div class="LC_seg I_views" role="group" aria-label="Show">([\s\S]*?)<\/div>/.exec(e.html())[1];
  assert.deepEqual([...views.matchAll(/data-k="(\w+)"/g)].map((m) => m[1]), ['first', 'low']); // To count joins them once the server sends count dates (I_count-walk)
  assert.match(e.html(), /class="I_scanbtn" type="button" data-act="scan" aria-label="Scan a barcode"><svg/); // s107 B4: an icon button with a name
  assert.match(e.html(), /id="I_fbtn" type="button" data-act="lf-open" aria-haspopup="dialog" aria-label="Filter"><svg/); assert.match(e.html(), /data-act="add-new" aria-label="Add item"><svg/);
  assert.match(rule('.I_find'), /position: sticky/); assert.match(rule('.I_find'), /background: var\(--bg\)/); // B4
});

test('I_b2 segmented control: selected = surface + shadow, unselected = plain', () => {
  const shell = fs.readFileSync(path.join(here, '..', 'styles.css'), 'utf8'); // 3.11.0: one segmented control for the whole app
  const get = (s) => { const i = shell.indexOf(s + ' {'); assert.ok(i >= 0, s); return shell.slice(i, shell.indexOf('}', i)); };
  const sel = get('.LC_seg > [aria-pressed="true"], .LC_seg > [aria-selected="true"], .LC_seg > [aria-current="page"]'), base = get('.LC_seg > button, .LC_seg > a');
  assert.match(sel, /background: var\(--v5-surf\)/); assert.match(sel, /box-shadow: var\(--v5-shadow-card\)/);
  assert.match(base, /background: transparent/); assert.match(base, /min-height: 44px/);
});

test('I_b2 3.11.0 (board Main): Update all is a text link on the heading line of its group, for owner and cleaner, only where a group has more than one item', async () => {
  for (const role of ['owner', 'cleaner']) {
    const e = await make(role);
    await e.mount('');
    assert.doesNotMatch(e.html(), /I_gupd/, role + ': three groups of one item, each row has its own Update');
    const two = cat(); two.items.push(item('i4', 'Shampoo', 5, 2, { codes: [] }));
    const g = await setup({ role, client: mockClient({ catalogue: two }) }); await g.mount('');
    assert.match(g.html(), /<div class="I_ghrow"><h2 class="I_gh"[^>]*><span>Bathroom<\/span><\/h2>[\s\S]{0,60}?<button class="LC_link I_gupd" type="button" data-act="group-open" data-cat="Bathroom" aria-label="Update all in Bathroom, 2 items">Update all<\/button><\/div><div class="card list I_list">/, role);
    assert.equal(g.html().match(/I_gupd/g).length, 1, role);
    assert.doesNotMatch(e.html(), /I_gcount/);
  }
  const f = await make('finance'); await f.mount(''); assert.doesNotMatch(f.html(), /I_gcount|I_gupd/);
});

const rowOf = (h, id) => (new RegExp('<div class="I_it">(?:(?!<div class="I_it">)[\s\S])*?data-id="' + id + '"[\s\S]*?</div>').exec(h) || [''])[0];
const qaOf = (h, id) => (new RegExp('data-act="quick" data-kind="([a-z]+)" data-id="' + id + '"').exec(h) || [])[1];

test('I_b2 each row carries one quick action by role: owner adds low items to the list, counts the rest, the cleaner records use', async () => {
  const o = await make('owner'); await o.mount('');
  assert.equal(qaOf(o.html(), 'i3'), 'update'); // s132: every tile carries one Update button
  assert.equal(qaOf(o.html(), 'i1'), 'update');
  assert.match(o.html(), />Update</);
  const c = await make('cleaner'); await c.mount('');
  assert.equal(qaOf(c.html(), 'i1'), 'update'); assert.equal(qaOf(c.html(), 'i3'), 'update');
  const l = await make('laundry'); await l.mount(''); assert.equal(qaOf(l.html(), 'i1'), 'update');
  const f = await make('finance'); await f.mount('');
  assert.doesNotMatch(f.html(), /data-kind="count"|data-kind="used"/); // finance neither counts nor records use
  assert.match(o.html(), /<button class="rowi I_row I_irow" type="button" data-act="open" data-id="i1"/); // the open hook is unchanged
});

test('I_b2 the quick action opens the card straight on the form with the current amount filled in; nothing is sent until confirmed', async () => {
  const o = await make('owner'); await o.mount('');
  await o.act('quick', { 'data-id': 'i1', 'data-kind': 'update' });
  assert.match(o.sheet(), /Toilet paper/); assert.match(o.sheet(), /Recount/);
  await o.begin('count'); assert.match(o.sheet(), /id="I_f_cp"[^>]*value="0"/); assert.match(o.sheet(), /id="I_f_cl"[^>]*value="1"/); assert.match(o.sheet(), /<b data-i-ptot>1 roll<\/b>/); // the Recount form opens with the current amount filled in (Toilet paper is a pack of 12: 0 packs + 1)
  assert.equal(o.client.rpcCalls('reconcile_inventory_baseline_v1').length, 0);
  const c = await make('cleaner'); await c.mount('');
  await c.act('quick', { 'data-id': 'i1', 'data-kind': 'update' });
  assert.match(c.sheet(), /Used up/);
  const x = await make('finance'); await x.mount('');
  await x.act('quick', { 'data-id': 'i1', 'data-kind': 'recv' }); // a hand-made click for something not allowed does nothing
  assert.doesNotMatch(x.sheet(), /Stock received|How many/);
});

test('I_b2 rows say what needs action and the summary says it in plain words', async () => {
  const o = await make('owner'); await o.mount('');
  assert.match(o.html(), /<span class="s I_l3 I_l3ok">On the shopping list<\/span>/); // 3.11.0: words in place of a small mark
  assert.match(o.html(), /Low <span class="LC_n">3<\/span>/); assert.match(o.html(), /I_ghn">1 out</); assert.match(o.html(), /Shopping list <span class="LC_n">2<\/span>/); // s133 counts, now on the views, the group and the tab
  assert.doesNotMatch(o.html(), /\d items low/);
});
