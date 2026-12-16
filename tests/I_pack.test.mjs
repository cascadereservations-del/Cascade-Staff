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
  assert.match(h, /Garbage Bags \(Large\)[\s\S]*?<span class="I_pknw">OK<\/span>|Garbage Bags \(Large\)[\s\S]*?<span class="I_s2t I_pkwrap">/);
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
  await e.input('I_f_cl', '0'); assert.equal(e.lib.state().act.vals.qty, '40'); // the live total node is a real-DOM query the fake root does not model; the value behind it is what Save sends
  await e.input('I_f_cp', '1.5'); await e.submit();
  assert.match(e.sheet(), /Enter whole packs and loose units/); assert.equal(counts(e).length, 0);
  await e.input('I_f_cp', '4'); await e.input('I_f_cl', '0'); await e.submit();
  assert.equal(counts(e).length, 1); assert.equal(counts(e)[0][2].p_counted_qty, 40); assert.equal(counts(e)[0][2].p_item_id, 'g1');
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
