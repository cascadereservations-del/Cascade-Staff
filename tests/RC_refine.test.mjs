// Refinements to Staff 3.4.99 (boards 9, 10 and 11, approved 17 Dec "Build them"): the standard set is what is left for the guest plus the linen, one list for both
// teams (the cleaner sees Packed), one Standard set with Packed and Set out for the owner, and guest requests an owner or admin puts down. Demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
const OPEN_PREP = { getItem: (k) => (k === 'cs-tc-prep' || k === 'cs_seen_v3' ? '1' : null), setItem() {}, removeItem() {} };
import { CS, D, boot, HOMEWITH, baseHandlers, stayRow, TODAY, NOW } from './_a_harness.mjs';
import { setup, mockClient, item } from './I_harness.mjs';

const it = (id, name, category, consumable, usage, extra) => Object.assign({ id, name, category, qty: 10, reorderBelow: 2, consumable, active: true, usagePerTurnover: usage }, extra || {});
const OLD = [ // an older server: no guestQty key at all
  it('i-sheet', 'Bed sheet set', 'Linen', false, 1), it('i-towel', 'Bath towels', 'Linen', false, 2), it('i-mat', 'Bath mat', 'Linen', false, 0.3),
  it('i-water', 'Bottled Water', 'Kitchen', true, 1), it('i-coffee', 'Coffee (3-in-1)', 'Kitchen', true, 4), it('i-kit', 'Toiletries (toothbrush, toothpaste, soap)', 'Bathroom', true, 1),
  it('i-breeze', 'Laundry Detergent - Breeze', 'Cleaning', true, 1), it('i-tp', 'Toilet paper', 'Bathroom', true, 2)];
const NEW = OLD.map((x) => Object.assign({}, x, { guestQty: { 'i-water': 2, 'i-coffee': 2, 'i-kit': 2, 'i-towel': 3, 'i-sheet': 0 }[x.id] ?? null }));

test('RC_std (board 9): the guestQty set-out amount, linen by use when it is null, consumables off, Breeze never; no Consumables pack', () => {
  const cat = CS.RC_catalogue({ items: NEW });
  const L = CS.RC_std(cat, 'L'), C = CS.RC_std(cat, 'C');
  assert.deepEqual(L.map((x) => [x.id, x.title, x.qty, x.sub]), [['L:s:i-towel', 'Bath towels', 3, 'Linen'], ['L:s:i-water', 'Bottled Water', 2, 'Left for guests'], ['L:s:i-coffee', 'Coffee (3-in-1)', 2, 'Left for guests'],
    ['L:s:i-kit', 'Toiletries (toothbrush, toothpaste, soap)', 2, 'Left for guests']], 'towels 3 by override, sheets off by 0, the mat under half a piece, detergent and toilet paper off');
  assert.deepEqual(C.map((x) => [x.id, x.pk, x.qty]), L.map((x) => [x.id.slice(2), x.id, x.qty]), 'the same rows for the cleaner, keyed s:<id>, each naming laundry\'s tick');
  assert.ok(![...L, ...C].some((x) => /pack|Breeze/i.test(x.id + x.title)), 'no Consumables pack, no detergent');
  assert.equal(cat.find((x) => x.id === 'i-towel').guest, 3); assert.equal(cat.find((x) => x.id === 'i-tp').guest, null);
  assert.equal(CS.RC_catalogue({ items: [it('x', 'X', 'Kitchen', true, 1, { guestQty: 99 })] })[0].guest, 20, 'at most 20');
});

test('RC_std on an older server (no guestQty key): the linen rule plus water, coffee and toiletries at 2 each, by name', () => {
  const cat = CS.RC_catalogue({ items: OLD });
  assert.equal(cat[0].guest, undefined);
  assert.deepEqual(CS.RC_std(cat, 'L').map((x) => [x.id, x.qty]), [['L:s:i-towel', 2], ['L:s:i-sheet', 1], ['L:s:i-water', 2], ['L:s:i-coffee', 2], ['L:s:i-kit', 2]]);
  assert.deepEqual(CS.RC_std(cat, 'C').map((x) => x.id), ['s:i-towel', 's:i-sheet', 's:i-water', 's:i-coffee', 's:i-kit'], 'the linen keys of 3.4.99 stay, so its ticks survive');
});

test('Board 10: the cleaner\'s rows say Packed or Not packed yet from laundry\'s tick; the folded line is the count only', () => {
  const g = CS.RC_groups({ g: { tier: null }, lane: 'C', sk: 'stay-2', cat: CS.RC_catalogue({ items: NEW }) }), std = g.find((x) => x.key === 'std');
  assert.equal(std.title, 'Standard set'); assert.equal(std.line, undefined);
  const ticks = { 'L:s:i-towel': 1, 'L:s:i-water': 1, 's:i-towel': 1 };
  assert.deepEqual(std.items.map((x) => CS.RC_packed(x, ticks)), ['Packed', 'Packed', 'Not packed', 'Not packed']);
  assert.equal(CS.RC_groupCount(std, ticks), '1 of 4'); assert.equal(CS.RC_groupCount(std, {}), '0 of 4');
  const l = CS.RC_groups({ g: { tier: null }, lane: 'L', sk: 'stay-2', cat: CS.RC_catalogue({ items: NEW }) }).find((x) => x.key === 'std');
  assert.equal(l.title, 'Standard set'); assert.equal(CS.RC_groupCount(l, ticks), '2 of 4'); assert.equal(CS.RC_packed(l.items[0], ticks), '', 'laundry\'s own rows have no Packed line');
});

const REQS = { ok: true, requests: [
  { id: 'g1', stay_key: 'stay-2', requester_name: 'Demo Owner', requester_role: 'owner', items: [{ item_id: null, name: 'Chocolates', qty: 2 }], status: 'open', created_at: '2026-10-15T02:30:00Z', source: 'guest', channel: 'airbnb' },
  { id: 'g2', stay_key: 'stay-2', requester_name: 'Demo Admin', requester_role: 'admin', items: [{ item_id: null, name: 'Baby crib', qty: 1 }], status: 'open', source: 'guest', channel: 'fax' },
  { id: 's1', stay_key: 'stay-2', requester_name: 'Demo Cleaner', requester_role: 'cleaner', items: [{ item_id: null, name: 'Bath mat', qty: 1 }], status: 'open' }] };

test('Guest requests (board 11): on both teams\' lists, the owner\'s own too, as Guest asked with Added by and where; staff requests unchanged', () => {
  const r = CS.RC_requests(REQS);
  assert.deepEqual(r.map((x) => [x.id, x.source, x.channel]), [['g1', 'guest', 'airbnb'], ['g2', 'guest', null], ['s1', 'staff', null]], 'an unknown channel is dropped; no source means staff');
  assert.deepEqual(CS.RC_forLane(r, 'L', 'stay-2', { g1: 1 }).map((x) => x.id), ['g1', 'g2', 's1']);
  assert.deepEqual(CS.RC_forLane(r, 'C', 'stay-2', {}).map((x) => x.id), ['g1', 'g2'], 'the cleaner\'s own staff request stays under My requests');
  assert.deepEqual(CS.RC_forLane(r, 'L', 'stay-9', {}).map((x) => x.id), [], 'another stay');
  for (const lane of ['L', 'C']) {
    const q = CS.RC_groups({ g: { tier: null }, lane, sk: 'stay-2', reqs: r, mine: {} }).filter((x) => x.key === 'req' && x.guest);
    assert.deepEqual(q.map((x) => [x.title, x.aside, x.items[0].id, x.items[0].title, x.items[0].sub, x.items[0].qty]), [['Extra items · Requested by guest', 'Added by Demo · Airbnb chat', (lane === 'L' ? 'L:' : '') + 'r:g1:0', 'Chocolates', '', 2], ['Extra items · Requested by guest', 'Added by Demo', (lane === 'L' ? 'L:' : '') + 'r:g2:0', 'Baby crib', '', 1]]);
  }
  assert.equal(CS.RC_groups({ g: { tier: null }, lane: 'L', sk: 'stay-2', reqs: r, mine: {} }).find((x) => x.req === 's1').title, 'Extra items · Requested by Demo');
  assert.deepEqual(CS.RC_guestArgs('prop-1', 'stay-2', [{ item_id: null, name: 'Chocolates', qty: 2 }], '  ', 'messenger'), { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_items: [{ item_id: null, name: 'Chocolates', qty: 2 }], p_note: null, p_channel: 'messenger' });
  assert.equal(CS.RC_guestArgs('p', 's', [], 'x', 'pigeon').p_channel, null);
});

const NEXT = () => ({ uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'vip', stay_count: 8, notes: null, id_photo_path: null, guest_id: null });
const CURG = () => ({ uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: null, stay_count: 1, notes: null, id_photo_path: null, guest_id: null });
const handlers = (role, more) => baseHandlers(role, Object.assign({
  staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY), stayRow('Demo Guest Two', TODAY, '2026-10-18')], { current_guest: CURG(), next_guest: NEXT() }), // 3.8.3: the admin Next card needs a guest in the house (a turnover) or a later arrival
  get_inventory_catalogue_v1: () => ({ error: null, data: { items: NEW } }),
  item_requests_v1: (a) => ({ error: null, data: a.p_scope === 'mine' ? { ok: true, requests: [] } : REQS }) }, more || {}));
const prep = (h) => { const i = h.indexOf('data-tc="prep"'); if (i < 0) { const a = h.indexOf('AD_gc AD_next'); return a < 0 ? '' : h.slice(a, h.indexOf('</section>', a)); } return h.slice(i, h.indexOf('data-tc="who"') > 0 ? h.indexOf('data-tc="who"') : undefined); }; // 3.8.3: owner and admin: the Next card's Details fold

test('Owner Prepare (board 10): one Standard set with Packed and Set out, the lanes keep perks and requests, Guest asked on both; Guest request and Edit list here, not on the guest card (Dec 18)', async () => {
  const app = await boot({ role: 'owner', hash: '#home', ls: OPEN_PREP, handlers: handlers('owner', { staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: { 'L:s:i-towel': true } } }) }) });
  const h = app.els['v-home'].innerHTML, p = prep(h);
  assert.equal((p.match(/aria-label="Standard set"/g) || []).length, 1, 'one standard set, not two'); assert.doesNotMatch(p, /data-rc="[LC]-std"|Standard set from laundry|Consumables pack/);
  assert.match(p, /<p class="RC_gh">[^]*?<span>Standard set<\/span><span class="RC_cols" aria-hidden="true"><span>Packed<\/span><span>Set out<\/span><\/span><\/p>/);
  assert.match(p, /<div class="TC_tk RC_tk RC_two"><span class="RC_th" aria-hidden="true">[^<]*<\/span><span class="TC_tt"><b>Bath towels<\/b><span class="num">3<\/span><\/span><label class="RC_col"><input type="checkbox" class="TC_cb" data-act="v7-tick" data-stay="stay-2" data-id="L:s:i-towel" checked aria-label="Packed by the supplies team: Bath towels">[^]*?<label class="RC_col"><input type="checkbox" class="TC_cb" data-act="v7-tick" data-stay="stay-2" data-id="s:i-towel" aria-label="Set out by the cleaning team: Bath towels">/);
  assert.equal((p.match(/aria-label="Extra items · Requested by guest"/g) || []).length, 2, 'two guest requests, each drawn once for both lanes');
  assert.match(p, /<div class="RC_grp RC_g-req RC_g-guest" role="group" aria-label="Extra items · Requested by guest"><p class="RC_gh">[^]*?<span class="RC_cols" aria-hidden="true"><span>Packed<\/span><span>Set out<\/span><\/span>/, 'a guest request on the owner view has Packed and Set out columns');
  assert.match(p, /Extra items · Requested by guest <span class="RC_ga num">Added by Demo · Airbnb chat<\/span>[^]*?<b>Chocolates<\/b><span class="num">\d+<\/span><\/span>/);
  assert.match(p, /<p class="AD_gl">Prepare · Supplies 1 of \d+ · Cleaner 0 of \d+( · \d+ requests? open)?<\/p>/, 'each lane still counts its own ticks');
  assert.match(p, /<div class="TC_btns RC_top"><button class="btn btn-secondary TC_btn" type="button" data-act="greq-open" data-stay="stay-2"><svg[^>]*data-i="plus"[^>]*><\/svg>Guest request<\/button><button class="btn btn-secondary TC_btn" type="button" data-act="ed-open" data-stay="stay-2"><svg[^>]*><\/svg>Edit list<\/button><\/div>/, 'Dec 18 (board 14): both at the top of Prepare');
  assert.doesNotMatch(h, /RC_gq/, 'Dec 18: no longer on the guest card');
  assert.match(p, /aria-label="Extra items · Requested by guest">[^]*?<div class="TC_ans RC_ians RC_inl"><button class="btn btn-primary RC_ab" type="button" data-act="ireq-done" data-id="[^"]+">Done<\/button>/, 'an open request on the list carries its own Done and Can\u2019t get');
  assert.doesNotMatch(h, /<b>Chocolates ×2<\/b><span>Requested by guest · Added by Demo/, 'so the Extra items requested card does not show it twice');
  await app.click({ 'data-act': 'v7-tick', 'data-stay': 'stay-2', 'data-id': 's:i-towel', checked: true });
  assert.ok(app.calls.some((c) => c[0] === 'staff_prep_tick_v1' && c[1].p_item_id === 's:i-towel'), 'Set out is the cleaner\'s tick');
});

test('Staff never get Add guest request; laundry and the cleaner both see Guest asked', async () => {
  for (const role of ['laundry', 'cleaner', 'finance']) {
    const app = await boot({ role, hash: '#home', handlers: handlers(role) });
    const h = app.els['v-home'].innerHTML;
    assert.doesNotMatch(h, /greq-open|Add guest request|ed-open/, role);
    if (role !== 'finance') { const i = h.indexOf('data-tc="prep"'), p = h.slice(i, h.indexOf('</section>', i)); assert.match(p, /<p class="S7_glab">(?:Guest )?Demo asked for<\/p>[^]*?<b>Chocolates[^<]*<\/b>/, role); } // 3.7.0: staff and laundry see the guest's ask as "<guest> asked for" in their own card
  }
});

test('Guest request dialog (3.5.2 board 15): the type box first, 3 suggestions and Show more, stay requests with their fee, where the guest asked, Cancel and Add; sends item_request_guest_v1', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: handlers('admin', { item_request_guest_v1: () => ({ error: null, data: { ok: true, request_id: 'g9' } }) }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': 'stay-2' });
  let b = app.els['cs-body'].innerHTML;
  assert.match(b, /<h2 class="ttl" id="cs-h" tabindex="-1">Guest request<\/h2>[^]*?<p class="sub" style="margin-top:6px">Demo Guest Two · arrives today, 2:00 pm<\/p><div class="field RC_type"><label for="rc-free">What did the guest ask for\?<\/label>/, 'the type box comes first');
  assert.match(b, /placeholder="Type any item, for example: baby crib"[^]*?Stock items that match show under the box as you type\./);
  assert.ok(b.indexOf('id="rc-free"') < b.indexOf('id="rc-quick"'), 'the box is above the suggestions');
  assert.doesNotMatch(b, /More items|Search stock/, 'no separate stock fold: typing finds stock');
  assert.match(b, /id="rc-list" role="group" aria-label="Matching stock" hidden>/, 'nothing typed, nothing listed');
  const quick = b.slice(b.indexOf('id="rc-quick"'), b.indexOf('Stay requests'));
  assert.equal((quick.match(/class="RC_rqrow"/g) || []).length, 3, 'three suggestions');
  assert.match(quick, /data-act="greq-more" aria-expanded="false">Show 3 more/);
  assert.doesNotMatch(b, /data-rcq="[^"]+">[1-9]/, 'nothing is picked for them');
  assert.match(b, /<p class="A_label RC_lbl">Stay requests<\/p><div class="row-wrap RC_picks" role="group" aria-label="Stay requests"><button class="chip" type="button" data-act="greq-stay" data-v="early" aria-pressed="false">Early check-in<\/button><button class="chip" type="button" data-act="greq-stay" data-v="late" aria-pressed="false">Late check-out<\/button><button class="chip" type="button" data-act="greq-stay" data-v="bed" aria-pressed="false">Extra bed<\/button><\/div><p class="help RC_help">Early check-in and late check-out have a fee: charge it in Edit booking once you agree the time with the guest\. The booking times do not change by themselves\. The extra bed is in the room rate, so it is free; it only tells the team to prepare it\.<\/p>/);
  assert.match(b, /Where the guest asked \(optional\)<\/p><div class="row-wrap RC_picks" role="group" aria-label="Where the guest asked"><button class="chip" type="button" data-act="greq-ch" data-v="airbnb" aria-pressed="false">Airbnb chat<\/button><button class="chip" type="button" data-act="greq-ch" data-v="messenger" aria-pressed="false">Messenger<\/button><button class="chip" type="button" data-act="greq-ch" data-v="call" aria-pressed="false">Call or text<\/button>/);
  assert.match(b, /<b>Who gets told:<\/b> The supplies team, the cleaning team, the owner and the other admins, one phone alert each\./);
  assert.match(b, /data-act="sheet-close">Cancel<\/button><button class="btn btn-primary TC_btn" type="button" id="rc-send" data-act="greq-send">Add<\/button><\/div>/);
  await app.click({ 'data-act': 'greq-send' }); assert.match(app.els['cs-body'].innerHTML, /Pick at least one item, or type one\./);
  await app.click({ 'data-act': 'greq-more' }); b = app.els['cs-body'].innerHTML;
  assert.equal((b.slice(b.indexOf('id="rc-quick"'), b.indexOf('Stay requests')).match(/class="RC_rqrow"/g) || []).length, 6); assert.match(b, /aria-expanded="true">Show fewer/);
  await app.click({ 'data-act': 'rc-step', 'data-id': 'i-water', 'data-d': '1' }); await app.click({ 'data-act': 'rc-step', 'data-id': 'i-water', 'data-d': '1' });
  app.input('rc-free', 'Chocolates'); await app.click({ 'data-act': 'greq-ch', 'data-v': 'messenger' }); await app.click({ 'data-act': 'greq-ch', 'data-v': 'airbnb' });
  await app.click({ 'data-act': 'greq-stay', 'data-v': 'late' });
  b = app.els['cs-body'].innerHTML;
  assert.match(b, /“Chocolates” is added as written\.<\/span><button class="TC_lnk" type="button" data-act="greq-typed" data-v="off">Remove<\/button>/);
  assert.match(b, /data-v="late" aria-pressed="true">Late check-out/);
  assert.match(b, /data-v="airbnb" aria-pressed="true"/); assert.match(b, /data-v="messenger" aria-pressed="false"/); assert.match(b, /data-act="greq-send">Add 3 items<\/button>/);
  await app.click({ 'data-act': 'greq-send' });
  assert.deepEqual(app.calls.filter((c) => c[0] === 'item_request_guest_v1').pop()[1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_items: [{ item_id: 'i-water', name: 'Bottled Water', qty: 2 }, { item_id: null, name: 'Chocolates', qty: 1 }, { item_id: null, name: 'Late check-out · fee due', qty: 1 }], p_note: null, p_channel: 'airbnb' });
  assert.equal(app.els['cs-toast'].textContent, 'Added to both checklists as Extra items.');
  assert.ok(app.calls.filter((c) => c[0] === 'item_requests_v1').length >= 4, 'the requests are read again');
  const src = (await import('node:fs')).readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(src, /if \(RC_isReqSheet\(S\)\) return !S\.sent && /); assert.match(src, /function RC_isReqSheet\(S\) \{ return !!S && \(S\.kind === 'ireq' \|\| S\.kind === 'greq' \|\| S\.kind === 'edadd'\); \}/, 'a guest request being put together is not thrown away by Escape or the scrim');
  assert.match(src, /greq: '\[data-act="greq-open"\]'/, 'the tour finds the button');
});

test('Guest request (3.5.2): typing lists matching stock under the box; picking one makes the typed words a search, and a pick stays in view', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner', { item_request_guest_v1: () => ({ error: null, data: { ok: true, request_id: 'g9' } }) }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': 'stay-2' });
  const stock = app.els['cs-body'].innerHTML.match(/data-act="rc-step" data-id="([^"]+)"/g) || [];
  app.input('rc-free', 'zzzz-nothing'); let l = app.els['rc-list'] ? app.els['rc-list'].innerHTML : '';
  assert.equal(l, '', 'no match, no list');
  assert.match(app.els['rc-typed'].innerHTML, /“zzzz-nothing” is added as written\./);
  assert.match(app.els['rc-send'].textContent, /^Add 1 item$/);
  await app.click({ 'data-act': 'greq-typed', 'data-v': 'off' });
  assert.match(app.els['rc-typed'].innerHTML, /is only a search\.<\/span><button class="TC_lnk" type="button" data-act="greq-typed" data-v="on">Add as written<\/button>/);
  assert.equal(app.els['rc-send'].textContent, 'Add');
  assert.ok(stock.length >= 3);
  app.input('rc-free', 'a'); l = app.els['rc-list'].innerHTML; const ids = [...l.matchAll(/data-act="rc-step" data-id="([^"]+)" data-d="1"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 1 && ids.length <= 6, 'up to 6 stock matches: ' + ids.length);
  await app.click({ 'data-act': 'rc-step', 'data-id': ids[0], 'data-d': '1' });
  assert.match(app.els['rc-typed'].innerHTML, /“a” is only a search\./, 'a stock pick turns the typed words into a search');
  app.input('rc-free', ''); assert.match(app.els['rc-list'].innerHTML, new RegExp('data-rcq="' + ids[0] + '">1<'), 'the pick stays in view after the box is cleared');
});

test('Add guest request on a server without item_request_guest_v1: "Available after the next update." and the sheet stays with what was picked', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner', { item_request_guest_v1: () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null }) }) });
  await app.click({ 'data-act': 'greq-open', 'data-stay': 'stay-2' });
  app.input('rc-free', 'Baby crib'); await app.click({ 'data-act': 'greq-send' });
  assert.equal(app.els['cs-toast'].textContent, 'Available after the next update.');
  const b = app.els['cs-body'].innerHTML; assert.match(b, /Guest request<\/h2>/); assert.match(b, /value="Baby crib"/); assert.match(b, /data-act="greq-send">Add 1 item<\/button>/);
  await app.click({ 'data-act': 'greq-send' }); assert.equal(app.calls.filter((c) => c[0] === 'item_request_guest_v1').length, 1, 'tried once a visit');
});

test('Inventory item (board 9): Left for guests switch and Set out per booking, owner and admin, saved with inventory_item_guest_qty_set_v1', async () => {
  const raw = () => ({ items: [item('i1', 'Coffee (3-in-1)', 18, 10, { category: 'Kitchen', guestQty: null, optional: false, critical: false }), item('i2', 'Laundry Detergent - Breeze', 3, 1, { category: 'Cleaning', guestQty: 2, optional: false, critical: false })] });
  const e = await setup({ role: 'owner', client: mockClient({ catalogue: raw(), rpc: { inventory_item_guest_qty_set_v1: (a) => ({ data: { ok: true, guestQty: a.p_qty }, error: null }) } }) }); await e.mount('');
  await e.open('i1'); assert.match(e.sheet(), /data-kind="guest"><span class="LC_ot">Left for guests</); await e.begin('guest');
  let s = e.sheet();
  assert.match(s, /Edit Coffee \(3-in-1\)/); assert.match(s, /role="switch" aria-checked="false" data-act="gq-sw"><span class="I_swt"><b>Left for guests<\/b><small>Off by the usual rule: only linen goes in by itself<\/small>/);
  assert.match(s, /Usage learning and shopping amounts stay as they are; this switch only decides what goes on the checklist and how many\./); assert.doesNotMatch(s, /Set out per booking/);
  await e.submit(); assert.match(e.sheet(), /Nothing has changed yet\./); assert.equal(e.client.rpcCalls('inventory_item_guest_qty_set_v1').length, 0);
  await e.act('gq-sw'); s = e.sheet();
  assert.match(s, /aria-checked="true" data-act="gq-sw"><span class="I_swt"><b>Left for guests<\/b><small>On: goes in every booking’s standard set<\/small>/); assert.match(s, /<label for="I_f_gq">Set out per booking<\/label>/);
  await e.act('step', { 'data-f': 'gq', 'data-d': '1', 'data-z': '0' }); await e.submit();
  assert.deepEqual(e.client.rpcCalls('inventory_item_guest_qty_set_v1')[0][2], { p_item_id: 'i1', p_qty: 2 });
  assert.match(JSON.stringify(e.toasts), /Saved for Coffee \(3-in-1\)\./);
  await e.open('i2'); await e.begin('guest'); await e.act('gq-sw'); await e.submit();
  assert.deepEqual(e.client.rpcCalls('inventory_item_guest_qty_set_v1')[1][2], { p_item_id: 'i2', p_qty: 0 }, 'off is 0');
  assert.equal(e.lib.guestQtyOf({ guestQty: null }, { on: true, gq: '21' }) !== e.lib.guestQtyOf({ guestQty: null }, { on: true, gq: '21' }), true, 'more than 20 is refused');
  const c = await setup({ role: 'cleaner', client: mockClient({ catalogue: raw() }) }); await c.mount(''); await c.open('i1');
  assert.doesNotMatch(c.sheet(), /data-kind="guest"/);
  const old = await setup({ role: 'owner', client: mockClient({ catalogue: { items: [item('i1', 'Coffee (3-in-1)', 18, 10)] } }) }); await old.mount(''); await old.open('i1');
  assert.doesNotMatch(old.sheet(), /data-kind="guest"/, 'not before the catalogue says guestQty');
});

test('Left for guests: linen on the usual rule shows On, Save with nothing changed sends nothing, Use the usual rule sends null', async () => {
  const raw = () => ({ items: [item('i3', 'Bath towels', 12, 4, { category: 'Linen', guestQty: null, usagePerTurnover: 2 }), item('i4', 'Coffee (3-in-1)', 18, 10, { category: 'Kitchen', guestQty: 2 })] });
  const e = await setup({ role: 'owner', client: mockClient({ catalogue: raw(), rpc: { inventory_item_guest_qty_set_v1: (a) => ({ data: { ok: true, guestQty: a.p_qty }, error: null }) } }) }); await e.mount('');
  await e.open('i3'); await e.begin('guest'); let s = e.sheet();
  assert.match(s, /aria-checked="true" data-act="gq-sw"><span class="I_swt"><b>Left for guests<\/b><small>On by the usual rule: linen used each booking<\/small>/);
  assert.match(s, /id="I_f_gq" inputmode="decimal" autocomplete="off" value="2"/); assert.doesNotMatch(s, /data-act="gq-reset"/, 'nothing set: no reset');
  await e.submit(); assert.match(e.sheet(), /Nothing has changed yet\./); assert.equal(e.client.rpcCalls('inventory_item_guest_qty_set_v1').length, 0);
  await e.open('i4'); await e.begin('guest'); assert.match(e.sheet(), /data-act="gq-reset">Use the usual rule</);
  await e.act('gq-reset'); assert.match(e.sheet(), /Save to go back to the usual rule\./); await e.submit();
  assert.deepEqual(e.client.rpcCalls('inventory_item_guest_qty_set_v1')[0][2], { p_item_id: 'i4', p_qty: null });
  assert.equal(e.lib.guestRuleQty({ category: 'Linen', usage: 0.4 }), 0); assert.equal(e.lib.guestRuleQty({ category: 'Kitchen', usage: 4 }), 0);
});

test('Left for guests on a server without the setter: "Available after the next update." and the action goes for the visit', async () => {
  const raw = { items: [item('i1', 'Coffee (3-in-1)', 18, 10, { category: 'Kitchen', guestQty: null })] };
  const e = await setup({ role: 'admin', client: mockClient({ catalogue: raw, rpc: { inventory_item_guest_qty_set_v1: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) } }) }); await e.mount('');
  await e.open('i1'); await e.begin('guest'); await e.act('gq-sw'); await e.submit();
  assert.match(JSON.stringify(e.toasts) + e.root.kids.live.textContent, /Available after the next update\./);
  assert.doesNotMatch(e.sheet(), /data-kind="guest"/);
});

test('Demo: the catalogue says what is left for guests; the requests include a guest request; Add guest request answers in memory', async () => {
  const sb = D.client('owner', NOW);
  const cat = (await sb.rpc('get_inventory_catalogue_v1', {})).data.items;
  assert.ok(cat.every((x) => 'guestQty' in x)); assert.deepEqual(cat.filter((x) => x.guestQty > 0).map((x) => x.name), ['Water bottles', 'Coffee sachets']);
  const r = (await sb.rpc('item_requests_v1', { p_scope: 'open' })).data.requests;
  assert.deepEqual(r.map((x) => [x.source, x.channel]), [['staff', null], ['guest', 'airbnb'], ['guest', 'site']]);
  assert.equal((await sb.rpc('item_request_guest_v1', { p_stay_key: 'demo-stay-2', p_items: [] })).data.ok, true);
  assert.equal((await D.client('cleaner', NOW).rpc('item_request_guest_v1', {})).data.ok, false);
  assert.deepEqual((await D.client('cleaner', NOW).rpc('item_requests_v1', { p_scope: 'mine' })).data.requests, []);
});
