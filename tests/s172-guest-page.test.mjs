// 3.11.0 less clutter, the guest page (board GuestAfter): one title, a top card, This stay, Other stays, About the guest. Each check also says where a moved function lives now, per role.
// The module runs against a stub element and a fake client. Invented data only; the clock stands at 22 Dec 2026, 11:00 am in Manila.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-22T03:00:00Z'), GID = '0a1b2c3d-0000-4000-8000-000000000001', OWN = 'own-1', BEN = 'ben-1', PROP = 'p1';
const tick = async (n = 14) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const json = (x) => JSON.parse(JSON.stringify(x));

class El { // redraws replace the html; the two nodes of a row that opens (its button and its panel) answer in place, like the DOM
  constructor() { this.html = ''; this.l = {}; this.paints = 0; this.focused = []; }
  set innerHTML(v) { this.html = String(v); this.paints++; } get innerHTML() { return this.html; }
  addEventListener(t, f) { (this.l[t] ||= []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); }
  querySelectorAll() { return []; }
  querySelector(sel) {
    const id = String(sel).slice(1), self = this; if (!/^G_(fb|fp)_|^G_(h|who|msg|cerr|iderr)$/.test(id) || !this.html.includes('id="' + id + '"')) return null;
    const tag = (f) => { self.html = self.html.replace(new RegExp('<[^>]*\\bid="' + id + '"[^>]*>'), f); };
    return { focus() { self.focused.push(id); }, scrollIntoView() {}, setAttribute(k, v) { tag((t) => t.replace(new RegExp(k + '="[^"]*"'), k + '="' + v + '"')); }, set hidden(v) { tag((t) => t.replace(' hidden', '').replace(/>$/, v ? ' hidden>' : '>')); } };
  }
  tap(act, a = {}) { const at = { 'data-act': act }; for (const k in a) at['data-' + k] = a[k]; const t = { getAttribute: (k) => at[k] ?? null, closest: () => t }; for (const f of this.l.click || []) f({ target: t }); return tick(); }
  seen() { return this.html.replace(/<div class="G_fp[^>]* hidden>[^]*?(?=<\/div><\/div>(?:<div class="G_fw"|<a class="rowi"|<button class="rowi"|<\/div>))/g, '').replace(/<span class="sr">[^]*?<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); } // what shows with the rows closed
}
const GUEST = { id: GID, name: 'Demo Guest One', phone: '0900-000-0000', email: 'demo@example.com', tier: 'returning', total_stays: 2, last_stay_date: '2026-12-21', property_id: PROP };
const PROFILE = { guest_id: GID, stay_preferences: '2026-12-20: Quiet room || 2026-12-20: Late arrival || 2026-12-19: Extra towels', tags: [], vip: false, vip_reason: null, version: 4, contact_number: null, birthday: null, id_on_file: true };
const PEOPLE = [{ id: OWN, name: 'Demo Guest One', id_type: 'passport', id_photo_path: 'x/own.jpg' }, { id: BEN, name: 'Demo Companion', id_type: null, id_photo_path: null }];
const STAY = { uid: 'cal-1', checkin_date: '2026-12-21', checkout_date: '2026-12-24', booked_guests: 2, guest_count: null, version: 0 };
const L = (source, a, b, nights, paid = null, owed = null, uid = null) => ({ source, uid, checkin_date: a, checkout_date: b, nights, total: null, paid, owed, proof: null });
const STAYS = [L('direct', '2026-12-31', '2027-01-02', 2, 2700, 2700), L('airbnb', '2026-12-21', '2026-12-24', 3, null, null, 'cal-1'), L('direct', '2026-11-26', '2026-11-28', 2, 4800, 0), L('airbnb', '2026-10-25', '2026-10-27', 2)];
const OLD = { guest_id: true, preferences: true, replace_id: true, remove_id: true }, NEW = { ...OLD, add_id: true, set_id_type: true };
async function page(o = {}) {
  const calls = [], signed = [], titles = [], win = {}, el = new El();
  win.fetch = () => Promise.resolve({ ok: true, blob: () => Promise.resolve({}) }); win.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  const ctx = vm.createContext({ window: win, self: win, console, setTimeout, clearTimeout, Date, Promise, JSON, Math, Intl, document: {} });
  for (const f of ['icons.js', 'lib.js', 'guests/G_guests.js']) vm.runInContext(read(f), ctx, { filename: f });
  win.G_Guests._setClock(() => NOW);
  const rpcs = { list_guest_companions_v1: PEOPLE, staff_guest_stay_v1: STAY, staff_guest_ledger_v1: { ok: true, money: true, truncated: false, stays: STAYS }, ...o.rpcs };
  const tables = { guests: { ...GUEST, ...o.guest }, guest_profile_details: { ...PROFILE, ...o.profile } };
  const chain = (t) => { const c = new Proxy({}, { get: (_, k) => (k === 'then' ? (a, b) => Promise.resolve({ data: tables[t] ? json(tables[t]) : [], error: null }).then(a, b) : () => c) }); return c; };
  const cl = { from: (t) => { calls.push('from:' + t); return chain(t); },
    rpc: (n, a) => { calls.push([n, json(a || {})]); const h = rpcs[n], p = Promise.resolve(h ? { data: json(typeof h === 'function' ? h(a) : h), error: null } : { data: null, error: { code: 'PGRST202', message: 'x' } }); p.select = () => p; return p; },
    functions: { invoke: (n, b) => { calls.push(['fn', json(b.body)]); if (b.body.action === 'context') return Promise.resolve({ data: { ok: true, features: o.feat || OLD }, error: null }); return Promise.resolve(o.fn ? o.fn(b.body) : { data: { ok: true, saved: [] }, error: null }); } },
    storage: { from: () => ({ createSignedUrl: (p) => { signed.push(p); return Promise.resolve(o.noSign ? { data: null, error: { message: 'x' } } : { data: { signedUrl: 'https://signed.test/' + p }, error: null }); } }) } };
  win.G_Guests.mount(el, { client: cl, demo: false, role: o.role || 'owner', sub: 'sub' in o ? o.sub : GID, propertyId: PROP, navigate() {}, toast() {}, haptic() {}, setTitle: (t) => titles.push(t), editBooking() {} });
  await tick();
  return { el, calls, signed, titles, M: win.G_Guests, fn: () => calls.filter((c) => c[0] === 'fn' && c[1].action !== 'context').map((c) => c[1]) };
}
const panel = (h, k) => { const i = h.indexOf('id="G_fp_' + k + '"'); assert.ok(i > 0, 'row ' + k); const e = h.slice(i + 1).search(/<div class="G_fw"|<a class="rowi" href="#guests|<h2 |<button class="rowi" type="button" data-act="add-open"/); return h.slice(i, e < 0 ? undefined : i + 1 + e); };
const isOpen = (h, k) => { const b = new RegExp('id="G_fb_' + k + '"[^>]*aria-expanded="(\\w+)"').exec(h)[1], p = new RegExp('<div class="G_fp[^>]*id="G_fp_' + k + '"[^>]*>').exec(h)[0]; assert.equal(b === 'true', !/ hidden/.test(p), 'the button and its panel agree'); return b === 'true'; };

test('board GuestAfter: the page reads as drawn, for the owner and for an admin', async () => {
  for (const role of ['owner', 'admin']) {
    const { el, titles } = await page({ role }), h = el.html;
    assert.deepEqual(titles, ['Demo Guest One'], role + ': the name is the app bar title');
    assert.equal(el.seen(), 'All guests D Here until 24 Dec Returning, 2nd stay. ID on file Message Call Edit details' +
      ' This stay 21 to 24 Dec, 3 nights Airbnb Number of guests Booked for 2 2 Guest ID On file' +
      ' Other stays 31 Dec to 2 Jan, 2 nights Direct ₱2,700 owed 26 to 28 Nov, 2 nights Direct Paid 25 to 27 Oct, 2 nights Airbnb' +
      ' About the guest Contact and email 0900-000-0000 Notes 3 on file More details 0 of 3 filled Companions Demo Companion, no ID yet Add from text, screenshot or photo', role);
    assert.deepEqual([...h.matchAll(/<h([1-6])[ >]/g)].map((m) => m[1]), ['2', '2', '2'], 'the bar has the h1, the page three h2');
    assert.match(h, /₱2,700 owed<\/span>/); assert.match(h, /LC_st num LC_warn">₱2,700 owed</); assert.match(h, /LC_st num LC_ok">Paid</); assert.match(h, /LC_warn G_w">no ID yet</);
    const top = h.slice(h.indexOf('G_top'), h.indexOf('id="G_staywrap"')); assert.doesNotMatch(top, /class="(?:btn|pill|chip|T_chip)/, 'links, not buttons or pills');
    assert.doesNotMatch(h.replace(/<[^>]+>/g, ''), /\p{Extended_Pictographic}|→|·/u); assert.doesNotMatch(h, /<details|A_card|card glass/, 'no card in a card');
    assert.doesNotMatch(h.replace(/<span class="sr">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' '), /Demo Guest One/, 'the name is not written again');
  }
});

test('the page is for the owner and the admins only: every other role reads nothing and sees nothing', async () => {
  for (const role of ['cleaner', 'laundry', 'supplies', 'finance', '']) { const { el, calls } = await page({ role: role || ' ' }); assert.equal(calls.length, 0, role); assert.match(el.html, /Guests are for the owner and the admins\./); assert.doesNotMatch(el.html, /Demo|data-act/); }
});

test('every function of the old page is reachable, and where: owner and admin', async () => {
  for (const role of ['owner', 'admin']) {
    const { el } = await page({ role, feat: NEW, guest: { name: 'Demo' }, profile: { messenger_psid: '123', contact_number: '0911 111 1111', birthday: '1990-12-25', tags: ['quiet'], vip: true, vip_reason: 'Friend', contact_provenance: { facebook_name: 'Demo Sample' } }, rpcs: { list_guest_companions_v1: [{ ...PEOPLE[0], name: 'Demo' }, { ...PEOPLE[1], id_photo_path: 'x/ben.jpg' }, { id: 'c3', name: 'Demo Friend', id_photo_path: null }], staff_guest_ledger_v1: { ok: true, money: true, truncated: true, stays: [...STAYS, ...[1, 2, 3].map((n) => L('airbnb', '2026-0' + n + '-01', '2026-0' + n + '-03', 2))] } } });
    let h = el.html; const top = h.slice(0, h.indexOf('id="G_staywrap"')), stay = h.slice(h.indexOf('id="G_staywrap"'), h.indexOf('id="G_ldgwrap"')), about = h.slice(h.indexOf('id="G_ab"'));
    for (const re of [/href="#guests">All guests/, /href="#inbox\/123"[^>]*>Message</, /href="tel:09111111111"[^>]*>Call</, /data-act="edit">Edit details</, /Returning, 2nd stay\. VIP\. ID on file/, /Birthday in 3 days/]) assert.match(top, re, role);
    assert.match(stay, /id="G_stdates" href="#calendar\/2026-12-21"/); assert.match(stay, /data-act="stay-dec"/); assert.match(stay, /data-act="stay-inc"/);
    const id = panel(h, 'id'); for (const re of [/data-act="show-id" data-id="own-1"/, /data-pick="replace" data-id="own-1"/, /data-act="rot-own"/, /data-act="remove-photo" data-id="own-1"/, /data-act="id-type"[^>]*data-v="passport" aria-pressed="true"/]) assert.match(id, re, 'Guest ID row');
    assert.equal((h.match(/href="#calendar\//g) || []).length, 6, 'the stay and five others'); assert.match(h, /data-act="ldg-more">Show earlier stays</);
    assert.match(panel(h, 'tel'), /data-act="edit"[^]*0911 111 1111[^]*href="mailto:demo@example\.com"/); assert.match(about, new RegExp('href="#guests/' + GID + '/notes"'));
    const more = panel(h, 'more'); assert.match(more, /25 Dec 1990/); assert.match(more, />quiet</); assert.match(more, /Yes, Friend/); assert.match(about, /3 of 3 filled/);
    assert.match(panel(h, 'fb'), /data-act="fb-name"[^]*Use this name[^]*href="#inbox\/123"[^]*Open chat/);
    const ppl = panel(h, 'ppl'); assert.match(ppl, /data-act="comp-open" data-id="ben-1"/); assert.match(ppl, /data-pick="addid" data-id="c3"/); assert.match(ppl, /id="G_newc"/); assert.match(ppl, /data-pick="newid"/); assert.match(ppl, /data-act="add-comp"/);
    assert.match(about, /Demo Companion, Demo Friend, <span class="LC_warn G_w">1 with no ID yet/);
    await el.tap('fold', { k: 'ppl' }); await el.tap('comp-open', { id: BEN }); const p2 = panel(el.html, 'ppl'); assert.ok(isOpen(el.html, 'ppl'));
    for (const re of [/data-act="show-id" data-id="ben-1"/, /data-pick="replace" data-id="ben-1"/, /data-act="remove-photo" data-id="ben-1"/, /data-act="remove-comp" data-id="ben-1"/]) assert.match(p2, re, 'one person');
    await el.tap('add-open'); assert.match(el.html, /data-act="read"/, 'Add from text opens the reader');
    await el.tap('add-cancel'); await el.tap('edit'); h = el.html;
    assert.match(h, /aria-pressed="true">Info<[^]*href="#stay\/cal-1"[^>]*>People<[^]*data-act="stay-edit"[^>]*>Booking</); assert.match(h, /data-act="save-edit"/); assert.match(h, /Fill from text, screenshot or photo/);
  }
});

test('rows are closed at first, open in place, and stay open through a redraw', async () => {
  const { el } = await page(); for (const k of ['id', 'tel', 'more', 'ppl']) assert.equal(isOpen(el.html, k), false, k);
  const n = el.paints; await el.tap('fold', { k: 'more' }); assert.ok(isOpen(el.html, 'more')); assert.equal(el.paints, n, 'no redraw, so the button keeps its focus');
  await el.tap('stay-inc'); await el.tap('comp-add-open'); assert.ok(el.paints > n, 'redrawn'); assert.ok(isOpen(el.html, 'more'), 'still open'); assert.equal(isOpen(el.html, 'tel'), false);
  await el.tap('edit'); await el.tap('edit-cancel'); assert.ok(isOpen(el.html, 'more'), 'and after a form');
  await el.tap('fold', { k: 'more' }); assert.equal(isOpen(el.html, 'more'), false);
});

test('Guest ID: opening the row shows and signs nothing; Show, then Remove with its question, then the same call; an error is said in the row', async () => {
  const p = await page({ fn: () => ({ data: { ok: true, saved: [{ what: 'id_photo_removed', ok: true }] }, error: null }) }), { el } = p;
  assert.equal(p.signed.length, 0); await el.tap('fold', { k: 'id' }); assert.equal(p.signed.length, 0, 'nothing shown by itself'); assert.doesNotMatch(panel(el.html, 'id'), /<img/);
  await el.tap('show-id', { id: OWN }); assert.deepEqual(p.signed, ['x/own.jpg']); assert.match(panel(el.html, 'id'), /<img class="G_img" src="blob:x"/);
  await el.tap('remove-photo', { id: OWN }); assert.match(panel(el.html, 'id'), /Remove this ID photo\?[^]*data-act="remove-photo-yes" data-id="own-1"/); assert.equal(p.fn().length, 0, 'asked first');
  await el.tap('remove-photo-yes', { id: OWN }); assert.deepEqual(p.fn(), [{ action: 'remove_id', guest_id: GID, companion_id: OWN, reason: 'ID photo changed in the Staff app' }]);
  const bad = await page({ noSign: true }); await bad.el.tap('fold', { k: 'id' }); await bad.el.tap('show-id', { id: OWN });
  assert.match(panel(bad.el.html, 'id'), /The ID photo could not be opened/); assert.doesNotMatch(panel(bad.el.html, 'ppl'), /could not be opened/); assert.ok(isOpen(bad.el.html, 'id'));
  await bad.el.tap('fold', { k: 'id' }); assert.equal(isOpen(bad.el.html, 'id'), false); assert.doesNotMatch(bad.el.html, /could not be opened/, 'closing drops it'); assert.equal(bad.el.focused.at(-1), 'G_fb_id');
});

test('something to say opens its row: a companion error, and people that could not load with Try again', async () => {
  const p = await page(); await p.el.tap('add-comp'); assert.ok(isOpen(p.el.html, 'ppl')); assert.match(panel(p.el.html, 'ppl'), /full name/); assert.equal(isOpen(p.el.html, 'id'), false);
  const e = await page({ rpcs: { list_guest_companions_v1: () => { throw new Error('network'); } } });
  assert.ok(isOpen(e.el.html, 'ppl')); assert.match(panel(e.el.html, 'ppl'), /data-act="detail-retry"/); assert.doesNotMatch(e.el.html, /G_fb_id/, 'no guess about the ID');
});

test('a missing ID, no stay, another role of money, and the Message link', async () => {
  const none = await page({ profile: { id_on_file: false }, rpcs: { list_guest_companions_v1: [{ ...PEOPLE[0], id_photo_path: null }], staff_guest_stay_v1: null, staff_guest_ledger_v1: { ok: true, money: false, stays: STAYS } }, guest: { phone: null } });
  const h = none.el.html, about = h.slice(h.indexOf('id="G_ab"')); assert.doesNotMatch(h, /G_staywrap/); assert.match(about, /Guest ID<\/span><span class="s"><span class="LC_warn G_w">Missing</, 'no stay card: Guest ID leads About the guest');
  assert.match(h, /id="G_ldgh">Stays</); assert.equal((h.match(/href="#calendar\//g) || []).length, 4); assert.doesNotMatch(h, /₱|>Paid<|owed/, 'no money rights, no money'); assert.match(h, /Last stay 21 Dec 2026/);
  assert.doesNotMatch(h, />Message<|>Call</, 'no number and no chat: no link'); assert.match(h, /None added/);
  assert.match((await page()).el.html, /href="sms:09000000000"[^>]*>Message</, 'no Messenger chat: a text message');
  const direct = await page({ rpcs: { staff_guest_ledger_v1: { ok: true, money: true, stays: [L('direct', '2026-12-21', '2026-12-24', 3, 1000, 500)] } } });
  assert.match(direct.el.html, /id="G_stdates"[^]*?Direct[^]*?₱500 owed/, 'the stay under way keeps its own money'); assert.doesNotMatch(direct.el.html, /Other stays/, 'and is not listed twice');
});

test('names and notes from the data are escaped in every new place', async () => {
  const x = '<img src=x onerror=1>', { el } = await page({ guest: { name: x, phone: x + '0900' }, rpcs: { list_guest_companions_v1: [{ id: 'z', name: x, id_photo_path: null }, { id: 'y', name: x + 'b', id_photo_path: null }] } });
  assert.doesNotMatch(el.html, /<img src=x/); assert.match(el.html, /&lt;img src=x/);
});

test('the list: one switch in the shared style, the same three choices and calls', async () => {
  const { el, calls } = await page({ sub: '' }); await tick();
  assert.match(el.html, /<div class="LC_seg" role="group" aria-label="Show"><button type="button" data-act="filter" data-v="recent" aria-pressed="true">Recent</); assert.doesNotMatch(el.html, /G_chips?"|class="chip/);
  assert.match(el.html, /data-v="in" aria-pressed="false">In house</); assert.match(el.html, /data-v="arr" aria-pressed="false">Arriving</); assert.ok(calls.includes('from:airbnb_reservations'));
  await el.tap('filter', { v: 'arr' }); assert.match(el.html, /data-v="arr" aria-pressed="true"/); assert.match(el.html, /No arrivals in the next 14 days\./);
});

test('no endless motion on the guest screens; the ID wash stays as a still look', () => {
  for (const f of ['guests/G_guests.css', 'guest/index.html']) { const c = read(f); assert.doesNotMatch(c, /infinite|G_drift/, f); assert.match(c, /\.G_idzone::before \{[^}]*radial-gradient/, f); }
  const css = read('guests/G_guests.css'), mine = css.slice(css.indexOf('/* 3.11.0 (board GuestAfter): the guest page'));
  assert.doesNotMatch(mine, /#[0-9a-f]{3,8}\b(?! \.)|nowrap|font-size: [\d.]|rgba?\(/i); assert.match(css, /\.G_fp\[hidden\] \{ display: none; \}/); assert.match(css, /\.G_stb \{ width: 44px; height: 44px/);
});
