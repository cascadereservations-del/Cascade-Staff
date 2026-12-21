// Dec 18 round (boards 12 to 14, "Build them"): Prepare is editable for this stay only (remove, change a count, add from stock or typed), the guest request
// is a dialog of common asks with the rest of stock folded, and Prepare is folded for admins. Demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const it = (id, name, category, consumable, usage, guestQty) => ({ id, name, category, qty: 10, reorderBelow: 2, consumable, active: true, usagePerTurnover: usage, guestQty });
const CAT = [it('i-towel', 'Bath towels', 'Linen', false, 2, 3), it('i-water', 'Bottled Water', 'Kitchen', true, 1, 2), it('i-coffee', 'Coffee (3-in-1)', 'Kitchen', true, 4, 2),
  it('i-kit', 'Toiletries (toothbrush, toothpaste, soap)', 'Bathroom', true, 1, 2), it('i-pan', 'Frying pan', 'Kitchen', false, 0, null)];
const NEXT = () => ({ uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: null, stay_count: 1, notes: null, id_photo_path: null, guest_id: null });
// 3.8.3: the admin Today draws the Next card only after a guest in the house (a turnover) or for a later arrival, so the fixture has Demo One checking out today
const CURG = () => ({ uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: null, stay_count: 1, notes: null, id_photo_path: null, guest_id: null });
const handlers = (role, more) => baseHandlers(role, Object.assign({
  staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY), stayRow('Demo Guest Two', TODAY, '2026-10-18')], { current_guest: CURG(), next_guest: NEXT() }),
  get_inventory_catalogue_v1: () => ({ error: null, data: { items: CAT } }),
  item_requests_v1: () => ({ error: null, data: { ok: true, requests: [] } }),
  staff_prep_tick_v1: () => ({ error: null, data: { ok: true } }),
  prep_list_changed_v1: () => ({ error: null, data: { ok: true, push: true } }) }, more || {}));
const prep = (h) => { const s = h.indexOf('AD_gc AD_next'); return s < 0 ? '' : h.slice(s, h.indexOf('</section>', s)); }; // 3.8.3: the Prepare list is in the Next card's Details fold (AD_det)
const ticks = (app) => app.calls.filter((c) => c[0] === 'staff_prep_tick_v1').map((c) => [c[1].p_item_id, c[1].p_done]);
const row = (t, v, q0) => ({ 'data-stay': 'stay-2', 'data-t': t, 'data-v': v, 'data-q0': String(q0) });

test('RC_edits reads the edit marks: removed, the larger count, added items once by key; anything else is ignored', () => {
  const e = CS.RC_edits({ 'E:x:Si-water': true, 'E:q:Si-towel:4': true, 'E:q:Si-towel:2': true, 'E:q:Si-kit:0': true, 'E:q:Si-kit:21': true,
    'E:a:ab12cd34:-:Baby crib': true, 'E:a:ab12cd34:-:Again': true, 'E:a:zz99zz99:i-pan:Frying pan': true, 'E:x:bad target': true, 'E:a:x:-:short key': true, 'E:x:Si-off': false, 's:i-towel': true });
  assert.deepEqual(e.x, { 'Si-water': 1 }); assert.deepEqual(e.q, { 'Si-towel': 4 }, '0 and 21 are out of range; two counts read as the larger');
  assert.deepEqual(e.add, [{ k: 'ab12cd34', itemId: null, name: 'Again' }, { k: 'zz99zz99', itemId: 'i-pan', name: 'Frying pan' }], 'two marks with one key: the first in key order is kept');
  assert.equal(CS.RC_edits({ 'E:a:ab12cd34:-:Baby crib': true, 'E:a:ab12cd34:-:Again': true }).add.length, 1, 'one key, one added item');
  assert.equal(CS.RC_editKey({ k: 'ab12cd34', itemId: null, name: ' Baby: crib\n ' }), 'E:a:ab12cd34:-:Baby crib', 'a colon or a line break in the name cannot break the mark');
  assert.ok(CS.RC_isEdit('E:q:Si-x:2') && !CS.RC_isEdit('s:i-towel'));
});

test('RC_groups with edit marks: a removed row is gone from both lanes, a new count shows as changed, added items get their own group with laundry\'s key', () => {
  const cat = CS.RC_catalogue({ items: CAT }), tk = { 'E:x:Si-water': true, 'E:q:Si-towel:5': true, 'E:a:ab12cd34:-:Baby crib': true, 'E:q:Aab12cd34:2': true };
  for (const lane of ['L', 'C']) {
    const g = CS.RC_groups({ g: { tier: null }, lane, sk: 'stay-2', cat, ticks: tk }), std = g.find((x) => x.key === 'std'), add = g.find((x) => x.key === 'add');
    assert.ok(!std.items.some((x) => x.itemId === 'i-water'), lane + ': water removed');
    const tw = std.items.find((x) => x.itemId === 'i-towel'); assert.equal(tw.qty, 5, lane); assert.ok(tw.chg, lane + ': marked as changed');
    assert.equal(add.title, 'Extra items · Added for this stay');
    assert.deepEqual(add.items.map((x) => [x.id, x.title, x.qty, x.ek]), [[(lane === 'L' ? 'L:' : '') + 'a:ab12cd34', 'Baby crib', 2, 'Aab12cd34']], lane);
    if (lane === 'C') assert.equal(add.items[0].pk, 'L:a:ab12cd34', 'the cleaner sees laundry\'s Packed for it');
  }
  assert.ok(!CS.RC_groups({ g: { tier: null }, lane: 'L', sk: 'stay-2', cat, ticks: {} }).some((x) => x.key === 'add'), 'no group with nothing added');
});

test('Guest request quick rows: the six common asks matched to stock, last stay\'s asks first, and the button says what is added', () => {
  const cat = CS.RC_catalogue({ items: CAT }), q = CS.RC_quickRows(cat, null);
  assert.deepEqual(q.map((r) => [r.key, r.title]), [['i-towel', 'Extra towels'], ['q:pillow', 'Extra pillow'], ['q:blanket', 'Extra blanket'], ['i-water', 'Bottled water'], ['i-coffee', 'Coffee'], ['i-kit', 'Toiletries']]);
  assert.equal(q[0].sub, 'Often asked by guests'); assert.equal(q[1].sub, 'Often asked · not in stock'); assert.ok(!q.some((r) => /pan/i.test(r.title)), 'the frying pan is not a common ask; typing finds it');
  const m = CS.RC_quickRows(cat, { items: [{ source: 'last_request', label: 'Bottled water' }, { source: 'last_request', label: 'Chocolates' }] });
  assert.deepEqual(m.slice(0, 2).map((r) => [r.title, r.sub]), [['Bottled water', 'Requested last time · Bottled Water'], ['Chocolates', 'Requested last time']]);
  assert.equal(CS.RC_greqLabel([], q), 'Add'); assert.equal(CS.RC_greqLabel([{ key: 'i-towel', qty: 2 }], q), 'Add 2 towels'); assert.equal(CS.RC_greqLabel([{ key: 'i-water', qty: 1 }], q), 'Add 1 bottle of water');
  assert.equal(CS.RC_greqLabel([{ key: 'i-towel', qty: 1 }, { key: 'q:x', qty: 1 }], q), 'Add 2 items');
  assert.equal(CS.RC_reqItems({ 'q:pillow': { qty: 1, name: 'Extra pillow' } }, '').items[0].item_id, null, 'a common ask not in stock goes as a typed line');
});

test('3.5.2 suggestions: a saved preference and last request come first with their reason; stay requests never come back as a suggestion or a memory line', () => {
  const cat = CS.RC_catalogue({ items: CAT });
  const m = CS.RC_quickRows(cat, { items: [{ source: 'preference', label: 'Chocolates' }, { source: 'last_request', label: 'Early check-in · fee due' }, { source: 'last_answer', label: 'Extra towels' }] });
  assert.deepEqual(m.slice(0, 2).map((r) => [r.title, r.sub]), [['Chocolates', 'Saved preference'], ['Extra towels', 'Requested last time · Bath towels']]);
  assert.ok(!m.some((r) => /check-in/i.test(r.title)), 'no stay request among the suggestions');
  assert.equal(CS.RC_QUICK_SHOW, 3);
  const mem = CS.RC_memory({ items: [{ source: 'last_request', label: 'Late check-out · fee due', qty: 1 }, { source: 'last_request', label: 'Extra bed · fee due' }, { source: 'last_request', label: 'Chocolates' }] });
  assert.deepEqual(mem.items.map((x) => x.label), ['Chocolates'], 'a past stay request is not something to prepare again');
  for (const l of ['Early check-in', 'early checkin', 'Late check out', 'EXTRA BED please']) assert.ok(CS.RC_isStayAsk(l), l);
  for (const l of ['Bed sheet', 'Extra bedding', 'Check-in kit', 'Late fee']) assert.ok(!CS.RC_isStayAsk(l), l);
  assert.deepEqual(CS.RC_reqItems({}, '', ['bed', 'early']).items, [{ item_id: null, name: 'Early check-in · fee due', qty: 1 }, { item_id: null, name: 'Extra bed · to prepare', qty: 1 }], 'stay requests in the house order, one line each');
  assert.equal(CS.RC_reqItems({}, '', ['nope']).err, 'none');
});

test('Edit list (board 13): owner or admin only; remove, change a count, Undo, add typed and from stock; each change is a mark through staff_prep_tick_v1, one alert on Done', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner') });
  assert.match(prep(app.els['v-home'].innerHTML), /data-act="ed-open" data-stay="stay-2"/);
  await app.click({ 'data-act': 'ed-open', 'data-stay': 'stay-2' });
  let p = prep(app.els['v-home'].innerHTML);
  assert.match(p, /<p class="AD_gl">Prepare · For Demo only<\/p>/);
  assert.match(p, /For Demo only\. The supplies team and the cleaning team tick the list you leave here\.<\/p><button class="btn btn-primary RC_ab" type="button" data-act="ed-done" data-stay="stay-2">Done<\/button>/);
  assert.match(p, /aria-label="Standard set"[^]*?<b>Bath towels<\/b>[^]*?<span class="RC_sq num">3<\/span>[^]*?data-act="ed-x" data-stay="stay-2" data-t="Si-towel"/);
  assert.match(p, /data-act="ed-add" data-stay="stay-2" data-v="stock">[^]*?From stock<\/button>[^]*?data-act="ed-add" data-stay="stay-2" data-v="type">[^]*?Type an item<\/button>/);

  await app.click(Object.assign({ 'data-act': 'ed-x' }, row('Si-water', 'Bottled Water', 2)));
  assert.deepEqual(ticks(app), [['E:x:Si-water', true]]);
  p = prep(app.els['v-home'].innerHTML);
  assert.match(p, /aria-label="Removed for this stay"[^]*?<div class="RC_rqrow RC_erow RC_gone">[^]*?<b>Bottled Water<\/b>[^]*?data-act="ed-un"/);
  await app.click(Object.assign({ 'data-act': 'ed-q', 'data-d': '1' }, row('Si-towel', 'Bath towels', 3)));
  assert.deepEqual(ticks(app).slice(1), [['E:q:Si-towel:4', true]]);
  await app.click(Object.assign({ 'data-act': 'ed-q', 'data-d': '-1' }, row('Si-towel', 'Bath towels', 3)));
  assert.deepEqual(ticks(app).slice(2), [['E:q:Si-towel:4', false]], 'back to the usual count: the extra mark goes');
  await app.click(Object.assign({ 'data-act': 'ed-un' }, row('Si-water', 'Bottled Water', 2)));
  assert.deepEqual(ticks(app).slice(3), [['E:x:Si-water', false]]);
  await app.click(Object.assign({ 'data-act': 'ed-x' }, row('Si-coffee', 'Coffee (3-in-1)', 2)));

  await app.click({ 'data-act': 'ed-add', 'data-stay': 'stay-2', 'data-v': 'type' });
  let b = app.els['cs-body'].innerHTML;
  assert.match(b, /Add to the list<\/h2>[^]*?<p class="sub" style="margin-top:6px">For Demo only · arrives today<\/p>/);
  assert.match(b, /<label for="rc-free">Type an item<\/label>/); assert.match(b, /data-act="ed-add-send">Add<\/button>/);
  await app.click({ 'data-act': 'ed-add-send' }); assert.match(app.els['cs-body'].innerHTML, /Pick at least one item, or type one\./);
  app.input('rc-free', 'Baby crib'); await app.click({ 'data-act': 'ed-add-send' });
  const add = ticks(app).slice(5); assert.equal(add.length, 1); assert.match(add[0][0], /^E:a:[0-9a-z]{8}:-:Baby crib$/); assert.equal(add[0][1], true);
  p = prep(app.els['v-home'].innerHTML);
  assert.match(p, /aria-label="Added for this stay"[^]*?<b>Baby crib<\/b><span>Not in stock<\/span>/);

  await app.click({ 'data-act': 'ed-done', 'data-stay': 'stay-2' });
  const chg = app.calls.filter((c) => c[0] === 'prep_list_changed_v1');
  assert.equal(chg.length, 1);
  assert.deepEqual(chg[0][1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_summary: 'Removed Coffee (3-in-1); Added Baby crib' }, 'a change undone says nothing');
  assert.equal(app.els['cs-toast'].textContent, 'Saved. The supplies team and the cleaning team are told.');
  p = prep(app.els['v-home'].innerHTML);
  assert.match(p, /<p class="AD_gl">Prepare · (?!For Demo only)/); assert.doesNotMatch(p, /data-act="ed-done"/);
  assert.match(p, /Extra items · Added for this stay[^]*?<b>Baby crib<\/b>/, 'the added item is on the list both teams tick');
  assert.doesNotMatch(p, /<b>Coffee \(3-in-1\)<\/b>/, 'the removed row is off it');
});

test('Edit list: a change the server does not take goes back with a toast; Done with nothing changed sends no alert; staff never edit', async () => {
  const app = await boot({ role: 'admin', hash: '#home', handlers: handlers('admin', { staff_prep_tick_v1: () => ({ error: { code: 'XX000', message: 'boom' }, data: null }) }) });
  await app.click({ 'data-act': 'ed-open', 'data-stay': 'stay-2' });
  await app.click(Object.assign({ 'data-act': 'ed-x' }, row('Si-water', 'Bottled Water', 2)));
  assert.equal(app.els['cs-toast'].textContent, 'That did not save. Check your signal and try again.');
  assert.doesNotMatch(prep(app.els['v-home'].innerHTML), /aria-label="Removed for this stay"/, 'the row is back');
  await app.click({ 'data-act': 'ed-done', 'data-stay': 'stay-2' });
  assert.equal(app.calls.filter((c) => c[0] === 'prep_list_changed_v1').length, 0);
  for (const role of ['laundry', 'cleaner']) {
    const s = await boot({ role, hash: '#home', handlers: handlers(role) });
    await s.click({ 'data-act': 'ed-open', 'data-stay': 'stay-2' });
    assert.doesNotMatch(s.els['v-home'].innerHTML, /data-act="ed-done"|Prepare · editing/, role);
  }
});

test('Admin Prepare is folded by default: the list sits in the Next card\'s Details fold (3.8.3), no separate Prepare fold', async () => {
  for (const role of ['admin', 'owner']) {
    const a = await boot({ role, hash: '#home', handlers: handlers(role) }), h = a.els['v-home'].innerHTML, p = prep(h);
    assert.match(p, /<details class="AD_det" data-tc="ad-next" data-def="0"><summary>[^]*?Details<\/summary><div class="AD_db">[^]*?<p class="AD_gl">Prepare · [^]*?data-act="ed-open"/, role + ': Prepare inside the folded Details of the Next card'); // no open attribute: shut by default
    assert.doesNotMatch(h, /data-tc="prep"/, role + ': the old Prepare fold is gone');
  }
});

test('Review fixes: a change half taken by the server is undone in full and left out of Done; a refused alert never says laundry was told; a past "pillowcase" is not the pillow ask', async () => {
  let n = 0;
  const app = await boot({ role: 'admin', hash: '#home', ls: { getItem: (k) => (k === 'cs-tc-prep' || k === 'cs_seen_v3' ? '1' : null), setItem() {}, removeItem() {} }, handlers: handlers('admin', {
    staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: { 's:i-water': true } } }),
    staff_prep_tick_v1: () => (++n === 2 ? { error: { code: 'XX000', message: 'boom' }, data: null } : { error: null, data: { ok: true } }) }) });
  await app.click({ 'data-act': 'ed-open', 'data-stay': 'stay-2' });
  await app.click(Object.assign({ 'data-act': 'ed-x' }, row('Si-water', 'Bottled Water', 2)));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.els['cs-toast'].textContent, 'That did not save. Check your signal and try again.');
  assert.deepEqual(ticks(app).slice(0, 2), [['E:x:Si-water', true], ['s:i-water', false]]);
  assert.deepEqual(ticks(app)[2], ['E:x:Si-water', false], 'the mark the server already took is taken back');
  await app.click({ 'data-act': 'ed-done', 'data-stay': 'stay-2' });
  assert.equal(app.calls.filter((c) => c[0] === 'prep_list_changed_v1').length, 0, 'nothing that failed goes in the alert');

  const b = await boot({ role: 'admin', hash: '#home', handlers: handlers('admin', { prep_list_changed_v1: () => ({ error: null, data: { ok: false, reason: 'not_authorized' } }) }) });
  await b.click({ 'data-act': 'ed-open', 'data-stay': 'stay-2' });
  await b.click(Object.assign({ 'data-act': 'ed-x' }, row('Si-water', 'Bottled Water', 2)));
  await b.click({ 'data-act': 'ed-done', 'data-stay': 'stay-2' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(b.els['cs-toast'].textContent, 'Saved. The supplies team and the cleaning team see it on Today.');

  const q = CS.RC_quickRows(CS.RC_catalogue({ items: CAT }), { items: [{ source: 'last_request', label: 'Pillowcase' }] });
  assert.ok(!q.find((r) => r.title === 'Extra pillow').asked, 'a pillowcase is not an extra pillow');
});
