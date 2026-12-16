// D-479 L4 pack counter: packSplit, the Stock row and item sheet text, the two-stepper count sheet, and Edit details "Bought as".
// Fixtures: the live Garbage Bags rows, and the live-shape worst case (units_per_purchase and purchase_unit both null).
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, mockClient, item, NOW } from './I_harness.mjs';

const cat = () => ({ items: [
  item('g1', 'Garbage Bags (Large)', 31, 10, { category: 'Cleaning', unit: 'bags', purchaseUnit: 'pack', unitsPerPurchase: 10 }),
  item('g2', 'Garbage Bags (Small)', 101, 20, { category: 'Cleaning', unit: 'bags', purchaseUnit: 'roll', unitsPerPurchase: 50 }),
  item('g3', 'Breeze (sachet)', 12, 14, { category: 'Laundry', unit: 'sachets', purchaseUnit: 'pack', unitsPerPurchase: 7 }),
  item('w1', 'Worst case', 12, 4, { category: 'Cleaning', unit: 'pcs', purchaseUnit: null, unitsPerPurchase: null })], sourceAsOf: NOW });
const shopRow = { id: 's1', item_id: 'g1', item_name: 'Garbage Bags (Large)', quantity: 2, purchase_unit: 'pack', reason: null, status: 'approved', proposed_by: 'x', proposed_at: '2026-10-12T02:00:00Z' };
const make = (role = 'owner', shop = []) => setup({ role, client: mockClient({ catalogue: cat(), shop }) });
const updates = (e) => e.client.rpcCalls('inventory_item_update_v1');
const counts = (e) => e.client.rpcCalls('reconcile_inventory_baseline_v1');

test('I_pack packSplit: hand-computed splits, no pack for per 1 or empty or no count, decimals keep their decimals in loose', async () => {
  const { lib } = await make();
  assert.deepEqual({ ...lib.packSplit(31, 10) }, { packs: 3, loose: 1 });
  assert.deepEqual({ ...lib.packSplit(101, 50) }, { packs: 2, loose: 1 });
  assert.deepEqual({ ...lib.packSplit(12, 7) }, { packs: 1, loose: 5 });
  assert.deepEqual({ ...lib.packSplit(20, 10) }, { packs: 2, loose: 0 });
  assert.deepEqual({ ...lib.packSplit(0, 10) }, { packs: 0, loose: 0 });
  assert.deepEqual({ ...lib.packSplit(12.5, 10) }, { packs: 1, loose: 2.5 });
  assert.deepEqual({ ...lib.packSplit('31', '10') }, { packs: 3, loose: 1 }); // text from a form
  for (const [q, p] of [[31, 1], [31, null], [31, ''], [31, undefined], [31, 0], [null, 10], [undefined, 10], ['', 10], [-1, 10]]) assert.equal(lib.packSplit(q, p), null, q + '/' + p);
});

test('I_pack Stock rows and the item sheet show the pack split beside the single count; a non-pack item shows none', async () => {
  const e = await make(); await e.mount('');
  const h = e.html();
  assert.match(h, /<span class="I_pknw">31 bags<\/span><span class="I_pkc"> · 3 packs \+ 1<\/span>/);
  assert.match(h, /<span class="I_pknw">101 bags<\/span><span class="I_pkc"> · 2 rolls \+ 1<\/span>/);
  assert.match(h, /1 pack \+ 5<\/span>/); // Breeze 12 of 7 per pack
  assert.doesNotMatch(h, /Worst case[\s\S]{0,400}I_pkc/); // null units_per_purchase: no pack text at all
  await e.open('g1');
  const s = e.sheet();
  assert.match(s, /31 bags · 3 packs \+ 1/);
  assert.match(s, /<dt>On hand<\/dt><dd>31 bags \(3 packs \+ 1\)<\/dd>/);
  assert.match(s, /<dt>Reorder at<\/dt><dd>10 bags \(1 pack\)<\/dd>/);
  assert.match(s, /<dt>Bought as<\/dt><dd>Pack of 10 bags<\/dd>/);
  await e.act('close'); await e.open('w1');
  assert.doesNotMatch(e.sheet(), /Bought as|packs/); assert.match(e.sheet(), /<dt>On hand<\/dt><dd>12 pcs<\/dd>/);
});

test('I_pack count sheet: two steppers and a total; Save sends the one total in units as before; a bad pack count sends nothing', async () => {
  const e = await make(); await e.mount(''); await e.open('g1'); await e.begin('update'); await e.act('upd-pick', { 'data-kind': 'count' });
  let s = e.sheet();
  assert.match(s, /Full packs \(10 bags each\)/); assert.match(s, /Loose bags/);
  assert.match(s, /id="I_f_cp"[^>]*value="3"/); assert.match(s, /id="I_f_cl"[^>]*value="1"/); assert.match(s, /<b data-i-ptot>31 bags<\/b>/);
  assert.doesNotMatch(s, /id="I_f_qty"/);
  await e.act('step', { 'data-f': 'cp', 'data-d': '1', 'data-z': '1' }); // 4 packs + 1 = 41
  assert.match(e.sheet(), /id="I_f_cp"[^>]*value="4"/); assert.match(e.sheet(), /<b data-i-ptot>41 bags<\/b>/);
  await e.input('I_f_cl', '0'); assert.equal(e.lib.state().act.vals.qty, '40'); assert.equal(e.root.querySelector('[data-i-ptot]').textContent, '40 bags');
  await e.input('I_f_cp', '1.5'); await e.submit();
  assert.match(e.sheet(), /Enter whole packs and loose units/); assert.equal(counts(e).length, 0);
  await e.input('I_f_cp', '4'); await e.input('I_f_cl', '0'); await e.submit();
  assert.equal(counts(e).length, 1); assert.equal(counts(e)[0][2].p_counted_qty, 40); assert.equal(counts(e)[0][2].p_item_id, 'g1');
});

test('I_pack under one full pack there is no pack text anywhere: 4 rolls, never 0 packs + 4 (row, sheet, Details, help)', async () => {
  const e = await setup({ role: 'owner', client: mockClient({ catalogue: { items: [item('z1', 'Tissue', 4, 2, { category: 'Cleaning', unit: 'rolls', purchaseUnit: 'pack', unitsPerPurchase: 10 })], sourceAsOf: NOW } }) });
  await e.mount(''); assert.doesNotMatch(e.html(), /I_pkc|packs? \+|0 packs/); assert.match(e.html(), /4 rolls/);
  await e.open('z1'); assert.doesNotMatch(e.sheet(), /packs? \+|0 packs|\(1 pack\)/); assert.match(e.sheet(), /<dt>On hand<\/dt><dd>4 rolls<\/dd>/); assert.match(e.sheet(), /<dt>Reorder at<\/dt><dd>2 rolls<\/dd>/);
  assert.equal(e.lib.packText(4, { perPack: 10, purchaseUnit: 'pack' }), ''); assert.equal(e.lib.packText(10, { perPack: 10, purchaseUnit: 'pack' }), '1 pack');
  await e.act('close'); await e.open('z1'); await e.begin('levels'); assert.doesNotMatch(e.sheet(), /will show as/);
  await e.act('close'); await e.open('z1'); await e.begin('update'); await e.act('upd-pick', { 'data-kind': 'count' });
  assert.match(e.sheet(), /id="I_f_cp"[^>]*value="0"/); assert.match(e.sheet(), /id="I_f_cl"[^>]*value="4"/); // the steppers still show 0 full packs + 4 loose
});

test('I_pack a cleaner opens Edit details without the pack fields and sends no pack keys (the server refuses them with 42501)', async () => {
  const e = await make('cleaner'); await e.mount(''); await e.open('g1'); await e.begin('levels');
  assert.doesNotMatch(e.sheet(), /I_f_bought|I_f_per|Bought as/); assert.match(e.sheet(), /id="I_f_name"/);
  await e.input('I_f_name', 'Garbage Bags (Big)'); await e.submit(); await e.submit();
  assert.deepEqual(JSON.parse(JSON.stringify(updates(e)[0][2].p_patch)), { name: 'Garbage Bags (Big)' });
});

test('I_pack a +/- tap on a pack count updates the total in place (no redraw, so the status node is not rebuilt)', async () => {
  const e = await make(); await e.mount(''); await e.open('g1'); await e.begin('update'); await e.act('upd-pick', { 'data-kind': 'count' });
  await e.act('step', { 'data-f': 'cp', 'data-d': '1', 'data-z': '1' }); // first tap changes the note field, so it may redraw
  const before = e.sheet();
  await e.act('step', { 'data-f': 'cp', 'data-d': '1', 'data-z': '1' }); // 5 packs + 1 = 51
  assert.equal(e.sheet(), before); assert.equal(e.lib.state().act.vals.qty, '51'); assert.equal(e.root.querySelector('#I_f_cp').value, '5');
  assert.equal(e.root.querySelector('[data-i-ptot]').textContent, '51 bags');
  await e.act('step', { 'data-f': 'cp', 'data-d': '-1', 'data-z': '1' }); assert.equal(e.root.querySelector('[data-i-ptot]').textContent, '41 bags');
});

test('I_pack a +/- tap clears the bad-count message (pack steppers and the steppers of several products)', async () => {
  const e = await make(); await e.mount(''); await e.open('g1'); await e.begin('update'); await e.act('upd-pick', { 'data-kind': 'count' });
  await e.input('I_f_cp', '1.5'); await e.submit(); assert.match(e.sheet(), /Enter whole packs and loose units/);
  await e.act('step', { 'data-f': 'cl', 'data-d': '1', 'data-z': '1' }); assert.doesNotMatch(e.sheet(), /Enter whole packs and loose units, such/);
  const OPTS = { ok: true, item_id: 'g1', options: [{ id: 'o1', supplier_id: 's1', supplier: 'S', title: 'Brand A', brand: 'A', usual: true, available: true, qty_on_hand: 20 }, { id: 'o2', supplier_id: 's1', supplier: 'S', title: 'Brand B', brand: 'B', usual: false, available: true, qty_on_hand: 11 }] };
  const m = await setup({ role: 'owner', client: mockClient({ catalogue: cat(), rpc: { inventory_item_options_v1: () => ({ data: OPTS, error: null }) } }) });
  await m.mount(''); await m.open('g1'); await m.begin('update'); await m.act('upd-pick', { 'data-kind': 'count' });
  await m.input('I_f_cq_o1', 'x'); await m.submit(); assert.match(m.sheet(), /Enter a number such as/);
  await m.act('step', { 'data-f': 'cq_o2', 'data-d': '1', 'data-z': '1' }); assert.doesNotMatch(m.sheet(), /Enter a number such as/);
});

test('I_pack an item with several products counts by brand: a bad number gets the plain message, not the pack message', async () => {
  const OPTS = { ok: true, item_id: 'g1', options: [
    { id: 'o1', supplier_id: 's1', supplier: 'S', title: 'Brand A', brand: 'A', pack_label: null, pack_size: null, image_url: null, source_url: null, usual: true, available: true, qty_on_hand: 20 },
    { id: 'o2', supplier_id: 's1', supplier: 'S', title: 'Brand B', brand: 'B', pack_label: null, pack_size: null, image_url: null, source_url: null, usual: false, available: true, qty_on_hand: 11 }] };
  const e = await setup({ role: 'owner', client: mockClient({ catalogue: cat(), rpc: { inventory_item_options_v1: () => ({ data: OPTS, error: null }) } }) });
  await e.mount(''); await e.open('g1'); await e.begin('update'); await e.act('upd-pick', { 'data-kind': 'count' });
  const v = e.lib.state().act.vals; assert.ok(!('cp' in v) && !('cl' in v)); assert.match(e.sheet(), /cq_o1/); assert.doesNotMatch(e.sheet(), /I_f_cp/);
  e.lib.state().act.bad = true; await e.act('step', { 'data-f': 'cq_o1', 'data-d': '1', 'data-z': '1' });
  await e.input('I_f_cq_o1', 'x'); await e.submit();
  assert.doesNotMatch(e.sheet(), /whole packs and loose/);
});

test('I_pack count sheet: a non-pack item (live-shape nulls) keeps the single stepper', async () => {
  const e = await make(); await e.mount(''); await e.open('w1'); await e.begin('update'); await e.act('upd-pick', { 'data-kind': 'count' });
  assert.match(e.sheet(), /id="I_f_qty"[^>]*value="12"/); assert.doesNotMatch(e.sheet(), /I_f_cp|data-i-ptot/);
});

test('I_pack Edit details: Bought as + units in one pack; confirm shows old to new, says the units stay, and warns about open shopping rows (F13)', async () => {
  const e = await make('owner', [shopRow]); await e.mount(''); await e.open('g1'); await e.begin('levels');
  let s = e.sheet();
  assert.match(s, /<option value="Pack" selected>Pack<\/option>/); for (const o of ['Single', 'Roll', 'Box']) assert.match(s, new RegExp('<option value="' + o + '">'));
  assert.match(s, /<label for="I_f_per">Bags in one pack<\/label>/); assert.match(s, /id="I_f_per"[^>]*value="10"/); assert.match(s, /31 bags will show as 3 packs \+ 1\./);
  await e.input('I_f_per', '12'); await e.submit();
  s = e.sheet();
  assert.match(s, /<dt>Bought as<\/dt><dd><s>Pack of 10 bags<\/s> → Pack of 12 bags<\/dd>/);
  assert.match(s, /The units on hand stay 31 bags\./);
  assert.match(s, /1 open row on the shopping list counts Garbage Bags \(Large\) in packs\. It keeps the number now shown\./);
  assert.equal(updates(e).length, 0);
  await e.submit();
  assert.equal(updates(e).length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(updates(e)[0][2])), { p_item_id: 'g1', p_patch: { units_per_purchase: 12, purchase_unit: 'pack' } });
  assert.match(e.undo(), /Details saved for Garbage Bags \(Large\)/);
});

test('I_pack Edit details: no warning without open rows; Single sends 1 and null; Undo restores the old pack; an untouched Bought as sends nothing', async () => {
  const e = await make(); await e.mount(''); await e.open('g1'); await e.begin('levels');
  await e.input('I_f_bought', 'Single');
  assert.doesNotMatch(e.sheet(), /id="I_f_per"/);
  await e.submit();
  assert.match(e.sheet(), /<dt>Bought as<\/dt><dd><s>Pack of 10 bags<\/s> → Single<\/dd>/); assert.doesNotMatch(e.sheet(), /shopping list count/);
  await e.submit();
  assert.deepEqual(JSON.parse(JSON.stringify(updates(e)[0][2].p_patch)), { units_per_purchase: 1, purchase_unit: null });
  assert.match(e.undo(), /Garbage Bags \(Large\)/);
  await e.act('undo', { 'data-id': /data-id="(u\d+)"/.exec(e.undo())[1] }); await e.submit();
  assert.equal(updates(e).length, 2); assert.equal(updates(e)[1][2].p_patch.units_per_purchase, 10); assert.equal(updates(e)[1][2].p_patch.purchase_unit, 'pack'); // Undo puts the old pack back
  // a name-only edit never carries pack keys
  const n = await make(); await n.mount(''); await n.open('g1'); await n.begin('levels'); await n.input('I_f_name', 'Garbage Bags (Big)'); await n.submit(); await n.submit();
  assert.deepEqual(JSON.parse(JSON.stringify(updates(n)[0][2].p_patch)), { name: 'Garbage Bags (Big)' });
});

test('I_pack Edit details at the live-shape worst case: Single shown, Roll needs a whole pack size of 2 or more, then sends units_per_purchase and purchase_unit', async () => {
  const e = await make(); await e.mount(''); await e.open('w1'); await e.begin('levels');
  assert.match(e.sheet(), /<option value="Single" selected>Single<\/option>/); assert.doesNotMatch(e.sheet(), /id="I_f_per"/);
  await e.input('I_f_name', 'Worst case 2'); await e.submit(); await e.submit(); // untouched pack fields: only the name is sent
  assert.deepEqual(JSON.parse(JSON.stringify(updates(e)[0][2].p_patch)), { name: 'Worst case 2' });
  const f = await make(); await f.mount(''); await f.open('w1'); await f.begin('levels');
  await f.input('I_f_bought', 'Roll'); assert.match(f.sheet(), /<label for="I_f_per">Pcs in one roll<\/label>/);
  await f.submit(); assert.match(f.sheet(), /Enter a whole number, 2 or more/); assert.equal(updates(f).length, 0);
  await f.input('I_f_per', '1'); await f.submit(); assert.match(f.sheet(), /Enter a whole number, 2 or more/);
  await f.input('I_f_per', '6'); await f.submit(); assert.match(f.sheet(), /<dt>Bought as<\/dt><dd><s>Single<\/s> → Roll of 6 pcs<\/dd>/); await f.submit();
  assert.deepEqual(JSON.parse(JSON.stringify(updates(f)[0][2].p_patch)), { units_per_purchase: 6, purchase_unit: 'roll' });
});
