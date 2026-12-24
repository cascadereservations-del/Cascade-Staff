// s136 (Staff 3.4.90, owner 2026-12-16 "Start items 1 and 2"): optional and critical stock items, Remind about supplies, the Today Supplies card
// and the read-only Automatic reminders card. Mockups Main.dc.html and Remind.dc.html (16 Dec). Names are invented; times are worked out by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, mockClient, item } from './I_harness.mjs';
import { CS, boot, baseHandlers } from './_a_harness.mjs';

const raw = () => ({ items: [
  item('i1', 'Toilet paper', 4, 12, { critical: true, optional: false }),
  item('i2', 'Drinking water', 0, 4, { category: 'Kitchen', unit: 'gallons', critical: true, optional: false }),
  item('i3', 'Scented candles', 0, 2, { optional: true, critical: false }),
  item('i4', 'Welcome snacks', 1, 4, { category: 'Kitchen', optional: true, critical: false }),
  item('i5', 'Dish soap', 9, 2, { category: 'Kitchen', unit: 'bottles', optional: false, critical: false })
] });
const make = (role, rpc = {}) => setup({ role, client: mockClient({ catalogue: raw(), rpc }) });
const okd = (d) => () => ({ data: { ok: true, ...d }, error: null });

test('s136 1: optional items are never Low or Out: a grey "0 left" pill with "No alerts", out of the Low chip and the low-items list', async () => {
  const e = await make('owner'); await e.mount('');
  const L = e.lib, items = L.K().items, by = (id) => items.find((i) => i.id === id);
  assert.equal(L.level(by('i3')), 'ok'); assert.equal(L.shown(by('i3')), 'zero');
  assert.equal(L.level(by('i4')), 'ok', 'below its reorder level but optional'); assert.equal(L.shown(by('i4')), 'ok');
  assert.equal(L.level(by('i2')), 'out'); assert.equal(L.level(by('i1')), 'low');
  assert.deepEqual(L.visible(items, 'low', '').map((i) => i.id), ['i2', 'i1']);
  assert.deepEqual(L.lowItems(items, [], null).map((l) => l.itemId), ['i2', 'i1']);
  assert.deepEqual(JSON.parse(JSON.stringify(L.summary(items))), { low: 2, out: 1 });
  const h = e.html();
  assert.match(h, /Scented candles<span class="I_flag I_flago">Optional<\/span><\/span><span class="s I_s2"><span class="I_lw I_zero"><svg[^>]*>[\s\S]*?<\/svg> 0 left<\/span> <span class="I_s2t">No alerts/);
  assert.match(h, /Drinking water<span class="I_flag I_flagc">Critical<\/span>/);
  assert.match(h, /data-k="low"[^>]*>Low <span class="LC_n">2<\/span>/);
});

test('s136 1: the fold of low-stock warnings drops an item marked optional', () => {
  const w = (n, d) => ({ kind: 'inventory', title: 'Low stock: ' + n, detail: Object.assign({ qty: 0, unit: 'pc', reorder_below: 2 }, d || {}) });
  const out = CS.foldLowStock([w('candles', { optional: true }), w('soap'), w('towels')]);
  assert.equal(out.length, 1); assert.equal(out[0].title, '2 items running low');
  assert.equal(CS.foldLowStock([w('candles', { is_optional: true })]).length, 0);
});

test('s136 2: the Critical items tick lists only critical items, and there is no such tick before the server sends the flags', async () => {
  const e = await make('cleaner'); await e.mount('');
  await e.act('lf-open'); assert.match(e.sheet(), /data-k="crit"[\s\S]*?Critical items[\s\S]*?<span class="LC_n num">2<\/span>/); // 3.11.0: in the Filter sheet
  assert.deepEqual(e.lib.visible(e.lib.filterItems(e.lib.K().items, { crit: true }), 'first', '').map((i) => i.id), ['i2', 'i1']);
  await e.act('lf-tick', { 'data-k': 'crit' }); assert.match(e.sheet(), /Show 2 items/); await e.act('lf-show'); assert.equal(e.sheet(), '');
  const list = e.root.kids.list.innerHTML;
  assert.match(list, /Toilet paper/); assert.match(list, /Drinking water/); assert.doesNotMatch(list, /Scented candles|Dish soap/);
  const old = { items: raw().items.map((x) => { const y = { ...x }; delete y.optional; delete y.critical; return y; }) };
  const o = await setup({ role: 'owner', client: mockClient({ catalogue: old }) }); await o.mount(''); await o.act('lf-open');
  assert.match(o.sheet(), /Consumables only/); assert.doesNotMatch(o.html(), /data-k="crit"/);
});

test('s136 3: the two switches exclude each other (pure)', async () => {
  const e = await make('owner'); await e.mount('');
  const t = e.lib.flagsToggle, p = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(p(t({ optional: false, critical: false }, 'optional')), { optional: true, critical: false });
  assert.deepEqual(p(t({ optional: true, critical: false }, 'critical')), { optional: false, critical: true });
  assert.deepEqual(p(t({ optional: false, critical: true }, 'optional')), { optional: true, critical: false });
  assert.deepEqual(p(t({ optional: true, critical: false }, 'optional')), { optional: false, critical: false });
  assert.deepEqual(p(t({ optional: true }, 'bogus')), { optional: true, critical: false });
});

test('s136 3: owner edit sheet: the copy, one switch turns the other off, Save sends inventory_item_flags_v1', async () => {
  const e = await make('owner', { inventory_item_flags_v1: okd({ item_id: 'i3', optional: false, critical: true }) }); await e.mount('');
  await e.open('i3'); assert.match(e.sheet(), /data-kind="flags"><span class="LC_ot">Optional or critical</);
  await e.begin('flags');
  const s = e.sheet();
  assert.match(s, /Edit Scented candles/); assert.match(s, /Only owners and admins see these two switches\./);
  assert.match(s, /role="switch" aria-checked="true" data-act="fl-sw" data-f="optional"><span class="I_swt"><b>Optional<\/b><small>No alerts when it runs out<\/small>/);
  assert.match(s, /aria-checked="false" data-act="fl-sw" data-f="critical"><span class="I_swt"><b>Critical<\/b><small>Alert everyone the moment it hits zero<\/small>/);
  assert.match(s, /Optional items still appear in the Sunday count, without an alert\./); assert.match(s, />Save</);
  await e.act('fl-sw', { 'data-f': 'critical' });
  assert.match(e.sheet(), /aria-checked="false" data-act="fl-sw" data-f="optional"/); assert.match(e.sheet(), /aria-checked="true" data-act="fl-sw" data-f="critical"/);
  await e.submit();
  assert.deepEqual(e.client.rpcCalls('inventory_item_flags_v1')[0][2], { p_item_id: 'i3', p_optional: false, p_critical: true });
  assert.match(e.root.kids.live.textContent, /Saved for Scented candles\./);
  assert.ok(e.client.rpcCalls('get_inventory_catalogue_v1').length >= 2, 'the list is read again after the save');
});

test('s136 3: the server reason shows in the sheet; nothing changed does not send; cleaners never get the switches', async () => {
  const e = await make('admin', { inventory_item_flags_v1: () => ({ data: { ok: false, reason: 'not_found' }, error: null }) }); await e.mount('');
  await e.open('i5'); await e.begin('flags');
  await e.submit(); assert.match(e.sheet(), /Nothing has changed yet\./); assert.equal(e.client.rpcCalls('inventory_item_flags_v1').length, 0);
  await e.act('fl-sw', { 'data-f': 'optional' }); await e.submit();
  assert.match(e.sheet(), /<div class="errbox" role="alert">.*That item is no longer in the list\. Reload and try again\./s);
  const c = await make('cleaner'); await c.mount(''); await c.open('i3');
  assert.doesNotMatch(c.sheet(), /data-kind="flags"/); await c.begin('flags'); assert.doesNotMatch(c.sheet(), /fl-sw/);
});

test('s136 4: Remind about supplies: every role, low and out pre-ticked, Low/Out/OK words, the exact payload', async () => {
  for (const role of ['cleaner', 'laundry', 'owner']) {
    const e = await make(role, { supply_remind_v1: okd({ sent: ['i2', 'i1'], skipped: [], push: 'now' }) }); await e.mount('');
    assert.match(e.root.kids.list.innerHTML, /data-act="rm-open"><span class="LC_ot"><b>Remind about supplies</, role);
    await e.act('rm-open');
    const s = e.sheet();
    assert.match(s, /Remind about supplies/); assert.match(s, /Owners and admins get one push\. Each item can be sent once every 6 hours\./);
    assert.match(s, /data-id="i2" checked><span class="I_rmn">Drinking water<\/span><span class="I_rmlv I_rm_out">Out</);
    assert.match(s, /data-id="i1" checked><span class="I_rmn">Toilet paper<\/span><span class="I_rmlv I_rm_low">Low</);
    assert.match(s, /data-id="i5"><span class="I_rmn">Dish soap<\/span><span class="I_rmlv I_rm_ok">OK</);
    assert.match(s, /<label for="I_f_note">Note \(optional\)<\/label><div class="input"><textarea id="I_f_note" rows="2" maxlength="200">/);
    assert.match(s, />Send reminder</);
    assert.ok(s.indexOf('data-id="i2"') < s.indexOf('data-id="i1"') && s.indexOf('data-id="i1"') < s.indexOf('data-id="i5"'), 'Out, then Low, then the rest');
    await e.act('rm-tick', { 'data-id': 'i5' }); await e.act('rm-tick', { 'data-id': 'i1' });
    await e.input('I_f_note', '  Guests arrive tomorrow  ');
    await e.submit();
    assert.deepEqual(e.client.rpcCalls('supply_remind_v1')[0][2], { p_property_id: e.lib.PROPERTY_ID, p_item_ids: ['i2', 'i5'], p_note: 'Guests arrive tomorrow' }, role);
    assert.equal(e.sheet(), '', 'nothing skipped: the sheet closes'); assert.match(e.root.kids.live.textContent, /Reminder sent\. Added to shopping\./);
  }
});

test('s136 4: an empty note goes as null; none ticked or more than 10 does not send; skipped items show their next time; too_soon says when', async () => {
  const L = (await make('owner')).lib;
  assert.deepEqual(JSON.parse(JSON.stringify(L.remindCall('p', ['a'], '   '))), { fn: 'supply_remind_v1', args: { p_property_id: 'p', p_item_ids: ['a'], p_note: null } });
  assert.equal(L.remindCall('p', ['a'], 'x'.repeat(250)).args.p_note.length, 200);
  assert.equal(L.clock12('2026-10-15T06:14:00Z'), '2:14 PM'); assert.equal(L.clock12('2026-10-15T16:05:00Z'), '12:05 AM');
  let answer = { data: { ok: true, sent: ['i2'], skipped: [{ item_id: 'i1', next_at: '2026-10-15T08:00:00Z' }], push: 'now' }, error: null };
  const e = await make('cleaner', { supply_remind_v1: () => answer }); await e.mount(''); await e.act('rm-open');
  await e.act('rm-tick', { 'data-id': 'i2' }); await e.act('rm-tick', { 'data-id': 'i1' }); await e.submit();
  assert.match(e.sheet(), /Tick at least one item\./); assert.equal(e.client.rpcCalls('supply_remind_v1').length, 0);
  await e.act('rm-tick', { 'data-id': 'i2' }); await e.act('rm-tick', { 'data-id': 'i1' }); await e.submit();
  const d = e.sheet();
  assert.match(d, /Reminder sent/); assert.match(d, /Drinking water\. Added to shopping\./);
  assert.match(d, /Sent in the last 6 hours<\/h3><ul class="I_rmskip"><li>Toilet paper<span class="help">Can go again at 4:00 PM<\/span><\/li><\/ul>/);
  await e.act('close'); answer = { data: { ok: false, reason: 'too_soon', next_at: '2026-10-15T23:00:00Z' }, error: null };
  await e.act('rm-open'); await e.submit();
  assert.match(e.sheet(), /These items were sent in the last 6 hours\. You can send them again at Oct 16, 7:00 AM\./);
  const many = await setup({ role: 'owner', client: mockClient({ catalogue: { items: Array.from({ length: 12 }, (_, k) => item('m' + k, 'Thing ' + String(k).padStart(2, '0'), 0, 2)) } }) });
  await e.act('close'); answer = { data: { ok: false, reason: 'bad_items' }, error: null }; await e.act('rm-open'); await e.submit();
  assert.match(e.sheet(), /One of these items is no longer active\. Reload and try again\./);
  await many.mount(''); await many.act('rm-open');
  assert.equal((many.sheet().match(/ checked>/g) || []).length, 10, 'at most 10 pre-ticked');
  await many.act('rm-tick', { 'data-id': 'm11' }); await many.submit(); assert.match(many.sheet(), /Tick up to 10 items\./);
});

test('s136 5: Automatic reminders, read-only, the five rows of the mockup, owner and admin only', async () => {
  const rows = ['Day before arrival', '4 PM: what is low for that stay', 'Critical out', 'At once, any hour but 9 PM to 7 AM', 'Daily', '7 AM, only when something is newly low', 'Sunday', '5 PM: count items not counted in a week', 'Not bought', 'Proposed item after 48 hours'];
  for (const role of ['owner', 'admin']) {
    const e = await make(role); await e.mount(''); const l = e.root.kids.list.innerHTML;
    assert.match(l, /<details class="I_auto"><summary class="LC_opt"><span class="LC_ot"><b>Automatic reminders<\/b>/, role);
    assert.match(l, new RegExp('<dl class="I_ar">' + [0, 2, 4, 6, 8].map((k) => '<div><dt>' + rows[k] + '</dt><dd>' + rows[k + 1] + '</dd></div>').join('') + '</dl>'));
    assert.doesNotMatch(l.slice(l.indexOf('I_auto')), /<button/, 'nothing to press');
  }
  for (const role of ['cleaner', 'laundry', 'finance']) { const e = await make(role); await e.mount(''); assert.doesNotMatch(e.root.kids.list.innerHTML, /Automatic reminders/, role); }
});

test('s136 6: ?demo shows the tags, the 0 left pill, the switches and a reminder; a second send in the same visit lists it as skipped', async () => {
  const e = await setup({ role: 'owner', demo: true }); await e.mount('');
  const h = e.html();
  assert.match(h, /Toilet paper<span class="I_flag I_flagc">Critical<\/span>/); assert.match(h, /Scented candles<span class="I_flag I_flago">Optional<\/span>/);
  assert.match(h, /Welcome snacks<span class="I_flag I_flago">Optional<\/span>/); assert.match(h, /0 left<\/span> <span class="I_s2t">No alerts/); assert.match(h, /Automatic reminders/);
  await e.open('d16'); await e.begin('flags'); assert.match(e.sheet(), /Edit Scented candles/);
  await e.act('close'); await e.act('rm-open'); await e.submit(); assert.match(e.root.kids.live.textContent, /Reminder sent\. Demo only, nothing was saved\./);
  await e.act('rm-open'); await e.submit(); assert.match(e.sheet(), /These items were sent in the last 6 hours\./);
});

test('s136 7: Today Supplies card: names joined, who and when, warn card; hidden when empty or the call fails', () => {
  const s = CS.suppliesToday([{ at: '2026-10-15T06:14:00Z', by_name: 'Zz Ana', items: [{ item_id: 'a', name: 'Toilet paper', level: 'low' }, { item_id: 'b', name: 'Drinking water', level: 'out' }], note: ' Guests arrive tomorrow ' }]);
  assert.equal(s.title, 'Toilet paper and drinking water are running low');
  assert.equal(s.sub, 'Reminder from Zz Ana, 2:14 PM. Added to shopping.'); assert.equal(s.note, 'Guests arrive tomorrow');
  assert.equal(CS.suppliesToday([{ at: 'x', by_name: '', items: [{ name: 'Dish soap' }] }]).title, 'Dish soap is running low');
  const four = CS.suppliesToday([{ at: '2026-10-15T01:00:00Z', items: [{ item_id: 'a', name: 'A1' }, { item_id: 'b', name: 'Bb' }] }, { at: '2026-10-15T00:00:00Z', items: [{ item_id: 'a', name: 'A1' }, { item_id: 'c', name: 'Cc' }, { item_id: 'd', name: 'Dd' }] }]);
  assert.equal(four.title, 'A1, bb, cc and 1 more are running low', 'each item once across the day'); assert.equal(four.sub, 'Reminder from staff, 9:00 AM. Added to shopping.');
  for (const bad of [null, [], {}, [{ items: [] }], 'x']) assert.equal(CS.suppliesToday(bad), null, JSON.stringify(bad));
});

test('s136 7: the shell draws the Supplies card on Today for staff and admin, and none when the RPC fails or is empty', async () => {
  const day = [{ at: '2026-10-15T06:14:00Z', by_name: 'Zz Ana', items: [{ item_id: 'a', name: 'Toilet paper', level: 'low' }, { item_id: 'b', name: 'Drinking water', level: 'out' }], note: null }];
  { // 3.8.0 (admin revamp): the owner and admin read it as a count on the Inventory row of House, with the items as its line
    const app = await boot({ role: 'owner', hash: '#home', handlers: baseHandlers('owner', { supply_reminders_today_v1: () => ({ error: null, data: day }) }) });
    const h = app.els['v-home'].innerHTML; assert.doesNotMatch(h, /S136_sup/); assert.match(h, /<span class="t">Inventory<\/span><span class="s num">1 supply reminder<\/span>/, '3.8.3: the House tile says the count; the items are on the Inventory screen');
  }
  { // 3.8.3 (board): the supplies reminder left the cleaner Today (the Inventory row in More has the count)
    const app = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { supply_reminders_today_v1: () => ({ error: null, data: day }) }) });
    assert.doesNotMatch(app.els['v-home'].innerHTML, /S136_sup/, 'cleaner');
  }
  const fail = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { supply_reminders_today_v1: () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }) }) });
  assert.doesNotMatch(fail.els['v-home'].innerHTML, /S136_sup/);
  const empty = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { supply_reminders_today_v1: () => ({ error: null, data: [] }) }) });
  assert.doesNotMatch(empty.els['v-home'].innerHTML, /S136_sup|supply reminder/);
});

test('s136 refinement: the row shows the last bought price for owner, admin and finance, and nothing for a cleaner', async () => {
  const priced = () => ({ items: [item('p1', 'Toilet paper', 4, 12, { critical: true, optional: false, lastPrice: 18 }), item('p2', 'Dish soap', 9, 2, { optional: false, critical: false })] });
  for (const role of ['owner', 'admin', 'finance']) {
    const e = await setup({ role, client: mockClient({ catalogue: priced() }) }); await e.mount('');
    assert.match(e.html(), /Toilet paper<span class="I_flag I_flagc">Critical<\/span><\/span><span class="s I_s2">[\s\S]*?4 of 12 rolls<\/span><\/span><span class="s I_l3">Last bought ₱18 each<\/span>/, role);
    assert.equal((e.html().match(/Last bought/g) || []).length, 1, role + ': no price line where none is known');
  }
  const c = await setup({ role: 'cleaner', client: mockClient({ catalogue: priced() }) }); await c.mount('');
  assert.doesNotMatch(c.html(), /Last bought/);
});
