// 17 Dec (boards Main, Honey, Request, Admin, Flow, Returning, Ask, Tour): Ready for the next booking. The pure RC_ helpers in lib.js, then the Today flows through the app harness.
// Demo names only. Every new server function is feature-detected: the harness answers an unknown name with no data, which turns that read off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CS, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const CAT = { items: [
  { id: 'i-sheet', name: 'Bed sheet set', category: 'Linen', qty: 4, reorderBelow: 2, consumable: false, active: true, usagePerTurnover: 1, photo: 'items/sheet.jpg' },
  { id: 'i-towel', name: 'Bath towels', category: 'Linen', qty: 6, reorderBelow: 2, consumable: false, active: true, usagePerTurnover: 2, photo: null },
  { id: 'i-water', name: 'Water bottle 500ml', category: 'Kitchen', qty: 3, reorderBelow: 4, consumable: true, active: true, usagePerTurnover: 4, photo: 'https://evil.example/x.jpg' },
  { id: 'i-coffee', name: 'Coffee sachets', category: 'Kitchen', qty: 20, reorderBelow: 5, consumable: true, active: true, usagePerTurnover: 2 },
  { id: 'i-tp', name: 'Toilet paper', category: 'Bathroom', qty: 10, reorderBelow: 4, consumable: true, active: true, usagePerTurnover: 1 },
  { id: 'i-mat', name: 'Bath mat', category: 'Linen', qty: 2, consumable: false, active: true, usagePerTurnover: 0 },
  { id: 'i-old', name: 'Old soap', category: 'Bathroom', qty: 1, consumable: true, active: false, usagePerTurnover: 1 }] };
const MEM = { ok: true, returning: true, vip: true, last_stay: { arrive: '2026-10-12', depart: '2026-10-15' },
  items: [{ label: 'Extra pillow', qty: 1, source: 'last_ticks' }, { label: 'Bath mat', qty: null, source: 'last_request' }, { label: 'AC at 24°C', source: 'preference' }, { label: 'Chocolate', source: 'default' },
    { label: 'extra pillow', source: 'last_answer' }, { label: 'Bad', source: 'guessed' }, { label: '  ', source: 'last_ticks' }] };
const REQS = { ok: true, requests: [
  { id: 'r1', stay_key: 'stay-2', requester_name: 'Demo Cleaner', requester_role: 'cleaner', items: [{ item_id: 'i-mat', name: 'Bath mat', qty: 1 }, { item_id: null, name: 'Extra blanket', qty: 2 }], note: 'For the sofa', status: 'open', created_at: '2026-10-15T01:14:00Z' },
  { id: 'r2', stay_key: 'stay-2', requester_name: 'Demo Laundry', requester_role: 'laundry', items: [{ item_id: 'i-towel', name: 'Hand towels', qty: 1 }], note: '', status: 'open', created_at: '2026-10-15T02:00:00Z' },
  { id: 'r3', stay_key: 'stay-9', requester_name: 'Demo Cleaner', requester_role: 'cleaner', items: [{ name: 'Fan', qty: 1 }], status: 'open' },
  { id: 'r4', stay_key: 'stay-2', requester_role: 'cleaner', items: [{ name: 'Slippers', qty: 99 }], status: 'cant_get', resolved_note: 'None in town' }] };
const NEXT = (o) => Object.assign({ uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'vip', stay_count: 8, notes: null, id_photo_path: null, guest_id: null }, o || {});
const CUR = () => ({ uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, tier: 'returning', notes: null, id_photo_path: null });

test('RC_catalogue: active items only, by name; a photo is only an items/ storage path; RC_level says Out, Low with the count, or OK', () => {
  const c = CS.RC_catalogue(CAT);
  assert.deepEqual(c.map((x) => x.id), ['i-mat', 'i-towel', 'i-sheet', 'i-coffee', 'i-tp', 'i-water']);
  assert.equal(c.find((x) => x.id === 'i-sheet').photo, 'items/sheet.jpg'); assert.equal(c.find((x) => x.id === 'i-water').photo, null, 'never a foreign link');
  assert.equal(c.find((x) => x.id === 'i-mat').usage, null);
  assert.equal(CS.RC_level(c.find((x) => x.id === 'i-water')), 'Low · 3 left'); assert.equal(CS.RC_level({ qty: 0, reorder: 2 }), 'Out'); assert.equal(CS.RC_level({ qty: 9, reorder: 2 }), 'OK');
  assert.equal(CS.RC_catalogue(null), null); assert.equal(CS.RC_catalogue({ ok: false }), null);
});

test('RC_memory merges what the server remembers: known sources only, one line per thing, quantities 1 to 20, the last stay range', () => {
  const m = CS.RC_memory(MEM);
  assert.deepEqual(m.items.map((x) => [x.label, x.source, x.qty]), [['Extra pillow', 'last_ticks', 1], ['Bath mat', 'last_request', null], ['AC at 24°C', 'preference', null], ['Chocolate', 'default', null]]);
  assert.equal(CS.RC_range(m.last), '12 to 15 Oct');
  assert.equal(CS.RC_lastLine(m), 'extra pillow, asked for bath mat, AC at 24°C.');
  assert.equal(CS.RC_memory({ ok: false }), null); assert.equal(CS.RC_memory(null), null);
  const items = CS.RC_memItems(m, 'L', CS.RC_perks('vip', 'L', false));
  assert.deepEqual(items.map((x) => [x.id, x.sub]), [['L:m:extra-pillow', 'Prepared last time'], ['L:m:bath-mat', 'Asked for last time'], ['L:m:ac-at-24-c', 'Saved preference']], 'the default perk is already a perk line');
});

test('RC_groups: perks first, then from last stay, then each request for this team, then the standard set folded; ids stay per team', () => {
  const cat = CS.RC_catalogue(CAT), mem = CS.RC_memory(MEM), reqs = CS.RC_requests(REQS);
  const L = CS.RC_groups({ g: NEXT(), lane: 'L', sk: 'stay-2', mem, reqs, mine: {}, cat });
  assert.deepEqual(L.map((g) => g.key), ['perk', 'mem', 'req', 'std']);
  assert.equal(L[0].title, 'VIP perks'); assert.deepEqual(L[0].items.map((x) => [x.id, x.qty]), [['L:p:choc', 1], ['L:p:water', 2], ['L:p:note', 1]]);
  assert.equal(L[2].title, 'Asked for by Demo'); assert.equal(L[2].note, 'For the sofa');
  assert.deepEqual(L[2].items.map((x) => [x.id, x.title, x.sub, x.qty]), [['L:r:r1:0', 'Bath mat', 'Also asked for last stay', 1], ['L:r:r1:1', 'Extra blanket', '', 2]]);
  assert.ok(L[3].fold); assert.equal(L[3].title, 'Standard set');
  assert.deepEqual(L[3].items.map((x) => [x.id, x.qty]), [['L:s:i-towel', 2], ['L:s:i-sheet', 1], ['L:s:i-coffee', 2], ['L:s:i-tp', 1], ['L:s:i-water', 4]], 'linen first, then each consumable with its usual amount');
  const C = CS.RC_groups({ g: NEXT(), lane: 'C', sk: 'stay-2', mem, reqs, mine: { r1: 1 }, cat, tasks: [{ id: 'n:x', title: 'Fill the drums', src: 'water', tag: 'Water' }, { id: 'p:std', title: 'perk task', src: 'perk' }] });
  assert.deepEqual(C.map((g) => g.key), ['perk', 'mem', 'req', 'task', 'std']);
  assert.equal(C[0].title, 'VIP perks to set out'); assert.equal(C[2].title, 'Asked for by Demo', 'laundry asked; my own request is not on my list');
  assert.deepEqual(C[3].items.map((x) => x.id), ['n:x'], 'the perk tasks are the perk group, not twice');
  assert.equal(C[4].title, 'Standard set from laundry'); assert.equal(C[4].items.at(-1).id, 's:pack'); assert.equal(C[4].items.at(-1).title, 'Consumables pack');
  assert.match(C[4].line, /^Bath towels, bed sheet set, consumables pack, filled from the usual amounts$/);
  assert.deepEqual(CS.RC_groups({ g: NEXT({ tier: null, stay_count: 1 }), lane: 'L', sk: 'stay-2', mem: null, reqs: null, cat: null }), [], 'a first stay with nothing loaded: nothing to tick');
});

test('RC_count and RC_short: "6 of 14 ready · water short" for laundry, "done · next" for the cleaner, never the ID line as next', () => {
  const cat = CS.RC_catalogue(CAT);
  const L = CS.RC_groups({ g: NEXT(), lane: 'L', sk: 'stay-2', cat }), sh = CS.RC_short(L, cat);
  assert.deepEqual(sh, [{ id: 'i-water', name: 'Water bottle 500ml', have: 3, need: 6, perk: true }]);
  assert.equal(CS.RC_shortNote(sh[0], 'VIP'), 'Water bottle 500ml short. 3 on the shelf, 6 needed with the VIP extras.');
  assert.equal(CS.RC_count(L, { 'L:p:choc': 1 }, 'L', sh).line, '1 of 8 ready · water bottle 500ml short');
  const C = CS.RC_groups({ g: NEXT({ id_photo_path: 'ids/x.jpg' }), lane: 'C', sk: 'stay-2', cat });
  assert.equal(C[0].items[0].key, 'id');
  assert.equal(CS.RC_count(C, {}, 'C').line, '0 of 7 done · chocolate and 2 extra water first');
  assert.equal(CS.RC_count(C, { 'p:std': 1 }, 'C').line, '1 of 7 done · set saved preferences before arrival next');
  assert.equal(CS.RC_groupCount(C[0], { 'p:std': 1 }), '1 of 4');
});

test('Requests: normalised, routed to the other team, the status on its own line in words', () => {
  const r = CS.RC_requests(REQS);
  assert.deepEqual(r.map((x) => [x.id, x.who, x.status]), [['r1', 'Demo', 'open'], ['r2', 'Demo', 'open'], ['r3', 'Demo', 'open'], ['r4', 'Cleaner', 'cant_get']]);
  assert.equal(r[3].items[0].qty, 20, 'at most 20 of a thing');
  assert.deepEqual(CS.RC_forLane(r, 'L', 'stay-2', {}).map((x) => x.id), ['r1']); assert.deepEqual(CS.RC_forLane(r, 'C', 'stay-2', {}).map((x) => x.id), ['r2']);
  assert.deepEqual(CS.RC_reqStatus(r[0], { mine: true }), { tone: 'info', text: 'Sent, waiting' });
  assert.deepEqual(CS.RC_reqStatus(r[0], { ticked: true, by: 'Laundry' }), { tone: 'info', text: 'Laundry is on it' });
  assert.deepEqual(CS.RC_reqStatus(r[3], {}), { tone: 'warn', text: 'Can’t get it: None in town' });
  assert.deepEqual(CS.RC_reqStatus(Object.assign({}, r[0], { status: 'done' }), {}), { tone: 'ok', text: 'Done' });
  assert.equal(CS.RC_requests({ ok: false }), null); assert.equal(CS.RC_requests(null), null);
});

test('Request items payload, and the older-server fallback: stock ids go to supply_remind_v1, a typed thing rides in its note', () => {
  const sel = { 'i-mat': { name: 'Bath mat', qty: 2 } };
  assert.deepEqual(CS.RC_reqItems(sel, ' rubber slippers, 2 pairs '), { items: [{ item_id: 'i-mat', name: 'Bath mat', qty: 2 }, { item_id: null, name: 'rubber slippers, 2 pairs', qty: 1 }], err: '' });
  assert.equal(CS.RC_reqItems({}, '').err, 'none');
  const many = {}; for (let i = 0; i < 11; i++) many['i' + i] = { name: 'x' + i, qty: 1 }; assert.equal(CS.RC_reqItems(many, '').err, 'many');
  assert.deepEqual(CS.RC_remindArgs('prop-1', CS.RC_reqItems(sel, 'slippers').items, 'For the sofa'), { p_property_id: 'prop-1', p_item_ids: ['i-mat'], p_note: 'For the sofa Also: slippers' });
  assert.equal(CS.RC_remindArgs('prop-1', [{ item_id: null, name: 'slippers', qty: 1 }], ''), null, 'nothing from stock: the old function cannot carry it');
});

test('Anything else: the save payload, and an empty answer is refused before it is sent', () => {
  assert.deepEqual(CS.RC_askArgs('prop-1', 'stay-2', { mode: 'will_prepare', picks: { Flowers: true, Fruit: false, Hack: true }, details: ' sunflowers in the blue vase ', photo: null }),
    { args: { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_mode: 'will_prepare', p_picks: ['Flowers'], p_details: 'sunflowers in the blue vase', p_photo_path: null } });
  assert.deepEqual(CS.RC_askArgs('prop-1', 'stay-2', { picks: {} }), { err: 'empty' });
  const a = CS.RC_answers({ ok: true, answers: [{ id: 'a1', answered_by_name: 'Demo Cleaner', mode: 'prepared', picks: ['Flowers'], details: 'In the blue vase', photo_path: 'x' }, { mode: 'other' }] });
  assert.equal(a.length, 1); assert.equal(a[0].who, 'Demo'); assert.equal(CS.RC_answerLine(a[0]), 'flowers · In the blue vase (photo)');
});

test('Mark ready is a tick on the shared marks, in Manila minutes; the latest one says when', () => {
  assert.equal(CS.RC_readyKey('2026-12-17T02:40:00Z'), 'L:ready:2026-12-17T10:40');
  assert.ok(!CS.RC_readyKey('nope'));
  assert.deepEqual(CS.RC_readyAt({ 'L:ready:2026-12-17T10:40': 1, 'L:ready:2026-12-17T09:05': 1, 'L:p:choc': 1 }), { key: 'L:ready:2026-12-17T10:40', day: '2026-12-17', clock: '10:40 am' });
  assert.equal(CS.RC_readyAt({ 'L:p:choc': 1 }), null);
});

test('What\'s new tour: the steps per role, once per app version per role, a missing target is skipped', () => {
  assert.deepEqual(CS.RC_tourSteps('laundry').map((s) => s.key), ['prep', 'photo', 'tick', 'req']);
  assert.deepEqual(CS.RC_tourSteps('cleaner').map((s) => s.key), ['prep', 'photo', 'tick', 'ask', 'today']);
  for (const r of ['owner', 'admin']) assert.deepEqual(CS.RC_tourSteps(r).map((s) => s.key), ['perks', 'ireq', 'done', 'today', 'news']);
  assert.ok(CS.RC_tourSteps('cleaner').every((s) => s.title && s.text && s.hint && !/\u2014/.test(s.title + s.text + s.hint)), 'every step says what to tap; no em dashes');
  assert.equal(CS.RC_tourKey('3.4.97', 'cleaner'), 'cs-wn-3.4.97-cleaner'); assert.notEqual(CS.RC_tourKey('3.4.98', 'cleaner'), CS.RC_tourKey('3.4.97', 'cleaner'));
  const st = CS.RC_tourSteps('laundry');
  assert.equal(CS.RC_tourNext(st, 0, (k) => k !== 'prep'), 1); assert.equal(CS.RC_tourNext(st, 2, () => false), -1); assert.equal(CS.RC_tourNext(st, 4, () => true), -1);
});

test('Guest card perks: the tier words; nothing for a first stay; Last time comes from memory', () => {
  assert.deepEqual(CS.RC_guestPerks('vip'), { label: 'VIP perks:', line: 'chocolate and 2 extra water, handwritten welcome note, mid-stay refresh.' });
  assert.equal(CS.RC_guestPerks(null), null);
});

const handlers = (role, more) => baseHandlers(role, Object.assign({
  staff_home_v1: () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY), stayRow('Demo Guest Two', TODAY, '2026-10-18')], { current_guest: CUR(), next_guest: NEXT() }),
  get_inventory_catalogue_v1: () => ({ error: null, data: CAT }), guest_prep_memory_v1: () => ({ error: null, data: MEM }),
  item_requests_v1: (a) => ({ error: null, data: a.p_scope === 'mine' ? { ok: true, requests: [] } : REQS }), stay_prep_answers_v1: () => ({ error: null, data: { ok: true, answers: [] } }) }, more || {}));
const prep = (h) => h.slice(h.indexOf('data-tc="prep"'), h.indexOf('data-tc="who"'));

test('Laundry Today: one Prepare row holds the list in board order, item photos signed through upload-photo, Mark ready and Request items; Mark ready saves a shared tick', async () => {
  const fnHandlers = { 'upload-photo': (b) => ({ data: { urls: Object.fromEntries(b.paths.map((p) => [p, 'https://cdn.example/' + p])) }, error: null }) };
  const app = await boot({ role: 'laundry', hash: '#home', handlers: handlers('laundry'), fnHandlers });
  const h = app.els['v-home'].innerHTML, p = prep(h);
  assert.equal((h.match(/data-tc="prep"/g) || []).length, 1, 'no second card');
  const o = ['aria-label="VIP perks"', 'aria-label="From last stay"', 'aria-label="Asked for by Demo"', '<b>Standard set</b>'].map((s) => p.indexOf(s));
  assert.ok(o.every((x, i) => x > 0 && (i === 0 || x > o[i - 1])), 'perks, last stay, asked for, standard set: ' + o);
  assert.match(p, /<b>Prepare<\/b><span>0 of 13 ready · water bottle 500ml short<\/span>/);
  assert.match(p, /Water bottle 500ml short\. 3 on the shelf, 6 needed with the VIP extras\./);
  assert.match(p, /<details class="RC_fold" data-rc="L-std">/);
  assert.match(p, /<button class="RC_th" type="button" data-act="rc-zoom" data-src="https:\/\/cdn\.example\/items\/sheet\.jpg" data-alt="Bed sheet set" aria-label="Show Bed sheet set large"><img src="https:\/\/cdn\.example\/items\/sheet\.jpg" alt="" width="48" height="48"/);
  assert.ok(app.calls.some((c) => c[0] === 'fn:upload-photo' && c[1].action === 'sign' && c[1].purpose === 'inventory' && c[1].paths.join() === 'items/sheet.jpg'));
  assert.match(p, /data-act="rc-ready" data-stay="stay-2" data-v="1">Mark ready and tell the cleaner<\/button>/);
  assert.match(p, /data-act="ireq-open">[^<]*<svg[^>]*><\/svg>Request items<\/button>/);
  assert.match(p, /<b>Anything else for Demo\?<\/b>/);
  await app.click({ 'data-act': 'rc-ready', 'data-stay': 'stay-2', 'data-v': '1' });
  const t = app.calls.filter((c) => c[0] === 'staff_prep_tick_v1').pop();
  assert.deepEqual(t[1], { p_stay_key: 'stay-2', p_item_id: 'L:ready:2026-10-15T12:30', p_done: true });
  assert.match(prep(app.els['v-home'].innerHTML), /Marked ready at 12:30 pm\./);
});

test('Cleaner Today: laundry\'s hand-off note with what is short, the list in board order, and nothing cached but tick ids', async () => {
  const store = {}; const ls = { getItem: (k) => (k in store ? store[k] : (k === 'cs_seen_v3' ? '1' : null)), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const app = await boot({ role: 'cleaner', hash: '#home', ls, handlers: handlers('cleaner', { staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: { 'L:ready:2026-10-15T10:40': true, 'L:s:i-sheet': true, 's:i-sheet': true } } }) }) });
  const p = prep(app.els['v-home'].innerHTML);
  assert.match(p, /<b>Prepare<\/b><span>1 of \d+ done · chocolate and 2 extra water next<\/span>/);
  assert.match(p, /Laundry marked it ready at 10:40 am\. <b>Short: Bath towels, coffee sachets, toilet paper and 1 more\.<\/b>/);
  assert.match(p, /data-act="rc-short" data-stay="stay-2">Tell laundry: 2 short<\/button>/, 'the cleaner ticked the sheets; towels and the pack are still missing');
  assert.match(p, /Asked for by Demo/); assert.doesNotMatch(p, /Extra blanket/, 'the cleaner\'s own request is not on the cleaner\'s list');
  const all = JSON.stringify(store); assert.doesNotMatch(all, /Demo Guest|Demo Cleaner|Demo Laundry|Bath mat|Extra pillow|For the sofa/, 'no guest name, request or memory kept on the phone: tick ids only');
});

test('Request items sheet: stock rows with 44 px steppers, a typed thing, Send names the count; item_request_create_v1, and supply_remind_v1 when it is missing', async () => {
  for (const missing of [false, true]) {
    const more = missing ? {} : { item_request_create_v1: (a) => ({ error: null, data: { ok: true, request_id: 'r9' } }) };
    if (missing) more.supply_remind_v1 = () => ({ error: null, data: { ok: true, sent: 1 } });
    const app = await boot({ role: 'cleaner', hash: '#home', handlers: handlers('cleaner', more) });
    await app.click({ 'data-act': 'ireq-open' });
    let b = app.els['cs-body'].innerHTML;
    assert.match(b, /<h2 class="ttl" id="cs-h" tabindex="-1">Request items<\/h2>/); assert.match(b, /For Demo Guest Two, arriving today, 2:00 pm/);
    assert.match(b, /<label for="rc-q">Search stock<\/label>/); assert.match(b, /placeholder="For example: rubber slippers, 2 pairs"/);
    assert.match(b, /class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="i-mat" data-d="1" aria-label="One more Bath mat"/);
    assert.match(b, /Who gets told:<\/b> owner and admins, and laundry\. One phone alert each\./);
    await app.click({ 'data-act': 'rc-step', 'data-id': 'i-mat', 'data-d': '1' }); await app.click({ 'data-act': 'rc-step', 'data-id': 'i-mat', 'data-d': '1' });
    app.input('rc-free', 'rubber slippers'); app.input('rc-note', 'For the sofa');
    await app.click({ 'data-act': 'ireq-send' });
    if (!missing) assert.deepEqual(app.calls.filter((c) => c[0] === 'item_request_create_v1').pop()[1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_items: [{ item_id: 'i-mat', name: 'Bath mat', qty: 2 }, { item_id: null, name: 'rubber slippers', qty: 1 }], p_note: 'For the sofa' });
    else assert.deepEqual(app.calls.filter((c) => c[0] === 'supply_remind_v1').pop()[1], { p_property_id: 'prop-1', p_item_ids: ['i-mat'], p_note: 'For the sofa Also: rubber slippers' });
  }
});

test('Owner Today: Item requests, the status on its own line, Done and Can\'t get it (a short reason first) through item_request_resolve_v1; the guest card says the perks and Last time', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner', { item_request_resolve_v1: () => ({ error: null, data: { ok: true } }) }) });
  const h = app.els['v-home'].innerHTML;
  assert.match(h, /<b>Item requests<\/b><span>3 open<\/span>/);
  assert.match(h, /<b>Bath mat, extra blanket ×2<\/b><span>From Demo, 9:14 am · for the arrival today<\/span><span>For the sofa<\/span><span class="RC_st RC_st-info">New<\/span>/);
  assert.match(h, /data-act="ireq-done" data-id="r1">Done<\/button><button class="btn btn-secondary RC_ab" type="button" data-act="ireq-no" data-id="r1">Can’t get it<\/button>/);
  assert.match(h, /<b>VIP perks:<\/b> chocolate and 2 extra water, handwritten welcome note, mid-stay refresh\.<span class="RC_last"><b>Last time:<\/b> extra pillow, asked for bath mat, AC at 24°C\.<\/span>/);
  assert.match(h, /<b>Prepare<\/b><span>Laundry 0 of \d+ · Cleaner 0 of \d+<\/span>/);
  await app.click({ 'data-act': 'ireq-done', 'data-id': 'r1' });
  assert.deepEqual(app.calls.filter((c) => c[0] === 'item_request_resolve_v1').pop()[1], { p_request_id: 'r1', p_status: 'done', p_note: null });
  await app.click({ 'data-act': 'ireq-no', 'data-id': 'r2' });
  assert.match(app.els['cs-body'].innerHTML, /<label for="rc-why">A short reason for Demo<\/label>/);
  await app.click({ 'data-act': 'ireq-no-send' }); assert.match(app.els['cs-body'].innerHTML, /Write a short reason first\./);
  app.input('rc-why', 'None in town'); await app.click({ 'data-act': 'ireq-no-send' });
  assert.deepEqual(app.calls.filter((c) => c[0] === 'item_request_resolve_v1').pop()[1], { p_request_id: 'r2', p_status: 'cant_get', p_note: 'None in town' });
});

test('Anything else sheet: I prepared / I will prepare, quick picks, details, Save through stay_prep_answer_save_v1; missing says so and keeps the sheet', async () => {
  for (const missing of [false, true]) {
    const app = await boot({ role: 'cleaner', hash: '#home', handlers: handlers('cleaner', missing ? {} : { stay_prep_answer_save_v1: () => ({ error: null, data: { ok: true, id: 'a1' } }) }) });
    await app.click({ 'data-act': 'ask-open', 'data-stay': 'stay-2' });
    const b = app.els['cs-body'].innerHTML;
    assert.match(b, /Anything else for Demo\?<\/h2>[\s\S]*?<p class="sub" style="margin-top:6px">VIP · arrives Thu 15 Oct, 2:00 pm<\/p>/);
    assert.match(b, /data-act="ask-mode" data-v="prepared" aria-pressed="true">I prepared<\/button><button class="chip" type="button" data-act="ask-mode" data-v="will_prepare" aria-pressed="false">I will prepare/);
    assert.match(b, /data-act="ask-pick" data-v="Flowers" aria-pressed="false">Flowers/); assert.match(b, /id="ask-file" type="file"/);
    await app.click({ 'data-act': 'ask-save' }); assert.match(app.els['cs-body'].innerHTML, /Pick something, or write what you prepared\./);
    await app.click({ 'data-act': 'ask-mode', 'data-v': 'will_prepare' }); await app.click({ 'data-act': 'ask-pick', 'data-v': 'Flowers' }); app.input('ask-det', 'sunflowers in the blue vase');
    await app.click({ 'data-act': 'ask-save' });
    assert.deepEqual(app.calls.filter((c) => c[0] === 'stay_prep_answer_save_v1').pop()[1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_mode: 'will_prepare', p_picks: ['Flowers'], p_details: 'sunflowers in the blue vase', p_photo_path: null });
    if (missing) assert.match(app.els['cs-body'].innerHTML, /Available after the next update\./);
    else assert.match(prep(app.els['v-home'].innerHTML), /You said: flowers · sunflowers in the blue vase/);
  }
});

test('Without the new server functions Today still draws: the perks and the cleaner\'s own tasks, no request card, no errors', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Demo Guest Two', TODAY, '2026-10-18')], { next_guest: NEXT() }) }) });
  const h = app.els['v-home'].innerHTML;
  assert.doesNotMatch(h, /Item requests|RC_last/); assert.match(h, /<b>Prepare<\/b><span>Laundry 0 of 3 · Cleaner 0 of 4<\/span>/);
  const n = app.calls.length; await app.click({ 'data-act': 'refresh-none' }); await app.flush();
  assert.equal(app.calls.filter((c) => /item_requests_v1|guest_prep_memory_v1|get_inventory_catalogue_v1/.test(c[0])).length, 4, 'each missing read was tried once, then left alone');
  assert.ok(app.calls.length >= n);
});

test('I_stock: inside the app the one button is Request items and it opens the shell\'s sheet', () => {
  const src = readFileSync(new URL('../stock/I_stock.js', import.meta.url), 'utf8');
  assert.match(src, /b\('rm-open', reqItems\(\) \? 'Request items' : 'Remind about supplies'\)/);
  assert.match(src, /if \(reqItems\(\)\) \{ try \{ M\.opts\.requestItems\(\); \}/);
});

// Addendum A (fix round): the hand-off pushes and Leave one out. Each new server function is feature-detected: missing keeps what was there before.
test('Mark ready: after the shared tick, prep_handoff_v1 laundry_ready names what laundry left unticked; missing keeps the tick alone, silently', async () => {
  for (const missing of [false, true]) {
    const app = await boot({ role: 'laundry', hash: '#home', handlers: handlers('laundry', missing ? {} : { prep_handoff_v1: () => ({ error: null, data: { ok: true } }) }) });
    await app.click({ 'data-act': 'rc-ready', 'data-stay': 'stay-2', 'data-v': '1' });
    const names = app.calls.map((c) => c[0]), ti = names.lastIndexOf('staff_prep_tick_v1'), hi = names.lastIndexOf('prep_handoff_v1');
    assert.ok(ti >= 0 && hi > ti, 'the tick first, then the hand-off');
    assert.deepEqual(app.calls[hi][1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_kind: 'laundry_ready', p_short: 'Bath towels, bed sheet set, coffee sachets, toilet paper, water bottle 500ml' });
    assert.match(app.els['cs-toast'].textContent, /^Marked ready\. The cleaner sees it on Today\.$/, 'the same words either way');
    assert.match(prep(app.els['v-home'].innerHTML), /Marked ready at 12:30 pm\./);
    await app.click({ 'data-act': 'rc-ready', 'data-stay': 'stay-2', 'data-v': '' }); await app.click({ 'data-act': 'rc-ready', 'data-stay': 'stay-2', 'data-v': '1' });
    assert.equal(app.calls.filter((c) => c[0] === 'prep_handoff_v1').length, missing ? 1 : 2, 'a missing function is tried once a visit');
    assert.equal(app.calls.filter((c) => c[0] === 'staff_prep_tick_v1' && c[1].p_done).length, 2, 'the tick stays the record');
  }
});

test('Tell laundry: prep_handoff_v1 tell_laundry with what is short, no item request; an older server gets item_request_create_v1 as before', async () => {
  const marks = { staff_stay_marks_v1: () => ({ error: null, data: { ok: true, ticks: { 'L:ready:2026-10-15T10:40': true, 'L:s:i-sheet': true, 's:i-sheet': true } } }) };
  for (const missing of [false, true]) {
    const more = Object.assign({ item_request_create_v1: () => ({ error: null, data: { ok: true, request_id: 'r9' } }) }, marks);
    if (!missing) more.prep_handoff_v1 = () => ({ error: null, data: { ok: true } });
    const app = await boot({ role: 'cleaner', hash: '#home', handlers: handlers('cleaner', more) });
    await app.click({ 'data-act': 'rc-short', 'data-stay': 'stay-2' });
    const h = app.calls.filter((c) => c[0] === 'prep_handoff_v1'), r = app.calls.filter((c) => c[0] === 'item_request_create_v1');
    assert.equal(h.length, 1); assert.deepEqual(h[0][1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_kind: 'tell_laundry', p_short: 'Bath towels ×2, consumables pack ×3' });
    if (!missing) assert.equal(r.length, 0, 'no item request row, no shopping list');
    else assert.deepEqual(r[0][1], { p_property_id: 'prop-1', p_stay_key: 'stay-2', p_items: [{ item_id: 'i-towel', name: 'Bath towels', qty: 2 }, { item_id: null, name: 'Consumables pack', qty: 3 }], p_note: 'Short from the laundry set' });
    assert.equal(app.els['cs-toast'].textContent, 'Laundry is told.');
    if (missing) { await app.click({ 'data-act': 'rc-short', 'data-stay': 'stay-2' }); assert.equal(app.calls.filter((c) => c[0] === 'prep_handoff_v1').length, 1, 'once missing, straight to the item request'); assert.equal(app.calls.filter((c) => c[0] === 'item_request_create_v1').length, 2); }
  }
  const bad = await boot({ role: 'cleaner', hash: '#home', handlers: handlers('cleaner', Object.assign({ prep_handoff_v1: () => ({ error: { code: '42501', message: 'no' }, data: null }) }, marks)) });
  await bad.click({ 'data-act': 'rc-short', 'data-stay': 'stay-2' });
  assert.equal(bad.els['cs-toast'].textContent, 'That did not send. Check your signal and try again.'); assert.equal(bad.calls.filter((c) => c[0] === 'item_request_create_v1').length, 0, 'a refusal is not a missing function');
});

test('Leave one out (board Returning): owner and admin only, once per From last stay line; the line goes at once, Undo in the toast; missing puts it back', async () => {
  const hide = [], unhide = [];
  const app = await boot({ role: 'owner', hash: '#home', handlers: handlers('owner', { guest_prep_memory_hide_v1: (a) => { hide.push(JSON.parse(JSON.stringify(a))); return { error: null, data: { ok: true } }; }, guest_prep_memory_unhide_v1: (a) => { unhide.push(JSON.parse(JSON.stringify(a))); return { error: null, data: { ok: true } }; } }) });
  let p = prep(app.els['v-home'].innerHTML);
  assert.equal((p.match(/data-act="rc-hide"/g) || []).length, 3, 'extra pillow, bath mat, AC; on the laundry list only, not twice');
  assert.match(p, /<button class="TC_lnk" type="button" data-act="rc-hide" data-stay="stay-2" data-v="Extra pillow" aria-label="Leave Extra pillow out of later stays"><svg[^>]*data-i="x"[^>]*><\/svg>Leave one out<\/button>/);
  await app.click({ 'data-act': 'rc-hide', 'data-stay': 'stay-2', 'data-v': 'Extra pillow' });
  assert.deepEqual(hide, [{ p_property_id: 'prop-1', p_stay_key: 'stay-2', p_label: 'Extra pillow' }]);
  let h = app.els['v-home'].innerHTML; p = prep(h);
  assert.doesNotMatch(p, /Extra pillow/); assert.match(p, /<b>Bath mat<\/b>/);
  assert.match(h, /<b>Last time:<\/b> asked for bath mat, AC at 24°C\./, 'the guest card forgets it too');
  const t = app.els['cs-toast'].innerHTML;
  assert.match(t, /Left out\. It will not come back for this guest\./); assert.match(t, /data-act="rc-unhide" data-task="u1" aria-label="Undo: keep Extra pillow">Undo<\/button>/);
  await app.click({ 'data-act': 'rc-unhide', 'data-task': 'u1' });
  assert.deepEqual(unhide, [{ p_property_id: 'prop-1', p_stay_key: 'stay-2', p_label: 'Extra pillow' }]);
  assert.match(prep(app.els['v-home'].innerHTML), /<b>Extra pillow<\/b>/); assert.equal(app.els['cs-toast'].textContent, 'Back on the list.');
  await app.click({ 'data-act': 'rc-unhide', 'data-task': 'u1' }); assert.equal(unhide.length, 1, 'one Undo per leave-out');

  for (const r of ['laundry', 'cleaner', 'finance']) {
    const o = await boot({ role: r, hash: '#home', handlers: handlers(r) });
    assert.doesNotMatch(o.els['v-home'].innerHTML, /rc-hide|Leave one out/, r + ' never sees it');
  }

  const old = await boot({ role: 'admin', hash: '#home', handlers: handlers('admin') });
  await old.click({ 'data-act': 'rc-hide', 'data-stay': 'stay-2', 'data-v': 'Bath mat' });
  assert.equal(old.calls.filter((c) => c[0] === 'guest_prep_memory_hide_v1').length, 1);
  p = prep(old.els['v-home'].innerHTML);
  assert.match(p, /<b>Bath mat<\/b>/, 'an older server: the line comes back'); assert.doesNotMatch(p, /Leave one out/, 'and the control goes for the visit');
  assert.equal(old.els['cs-toast'].textContent, 'Available after the next update.');
});
