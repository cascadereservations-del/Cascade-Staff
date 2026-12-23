// Staff 3.11.0, companions (owner 23 Dec 2026: "make it easier to distinguish companions from the main booker", "make it easier to edit whos gonna stay or not", the companions' photos).
// Boards: the Who is staying page of the audit canvas. Synthetic names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';

const P = (id, name, o) => Object.assign({ companion_id: id, name, age_group: 'adult', is_lead: false, phone: null, has_id: false, face_path: null }, o || {});
const ANS = (o) => Object.assign({ ok: true, booker: { name: 'Mark Cruz', phone: '0917 000 0001' }, booker_staying: false, names_set: false, lead_set: false, version: 0, people: [], off: [] }, o || {});
const NEXT = { uid: 'stay-2', guest_name: 'Mark Cruz', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, source: 'direct', tier: 'vip', stay_count: 8, guest_id: '22222222-2222-2222-2222-222222222222' };
const H = (role, ans, over) => baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH([stayRow('Mark Cruz', TODAY, '2026-10-18', { uid: 'stay-2' })], { current_guest: null, next_guest: NEXT }), staff_stay_people_v1: () => ({ error: null, data: typeof ans === 'function' ? ans() : ans }) }, over || {}));
const go = (role, hash, ans, over) => boot({ role, hash, handlers: H(role, ans, over) });
const view = (app, v) => app.els['v-' + v].innerHTML;

// a small stand-in for the server rules (set_stay_staying_v1 and staff_stay_people_v1), so taps are checked end to end
function server(names, book, o) {
  const S = Object.assign({ version: 0, named: null, off: [], sent: [], all: names.map((n, i) => P('c' + i, n)) }, o || {}), low = (t) => t.trim().toLowerCase();
  S.read = () => { const on = S.all.filter((x) => !S.off.includes(x.companion_id)), typed = (S.named || []).filter((n) => !S.all.some((x) => low(x.name) === low(n))).map((n) => P(null, n)), ppl = on.concat(typed).map((x) => Object.assign({}, x)); const ld = ppl.find((x) => low(x.name) === low(book)) || ppl[0]; if (ld) ld.is_lead = true;
    return ANS({ booker: { name: book, phone: null }, booker_staying: ppl.some((x) => low(x.name) === low(book)), names_set: !!S.named || S.off.length > 0, version: S.version, people: ppl, off: S.all.filter((x) => S.off.includes(x.companion_id)) }); };
  S.write = (a) => { S.sent.push(a.p_names); if (S.fail) return { error: { code: 'XX000', message: 'boom' }, data: null }; if (a.p_expected_version !== S.version) return { error: { code: '40001', message: 'stale version' }, data: null };
    const l = a.p_names.split(',').map((x) => x.trim()).filter(Boolean), showing = S.read().people.length; S.off = !l.length && showing > 1 ? [] : S.all.filter((x) => !l.some((n) => low(n) === low(x.name))).map((x) => x.companion_id); S.named = l.length ? l : null; S.version++; return { error: null, data: { ok: true, version: S.version, names: a.p_names } }; };
  return S;
}
const live = (role, S, hash) => go(role, hash || '#stay/stay-2', S.read, { set_stay_staying_v1: S.write });
const sw = (h, k) => new RegExp('data-act="r5-sw" data-k="' + k + '" aria-checked="(true|false)"').exec(h)[1];
const tap = async (app, k) => { await app.click({ 'data-act': 'r5-sw', 'data-k': k }); await app.flush(); await app.flush(); };

test('the view: nobody has said who is staying, so the booker counts as staying and leads; never "not staying" on a guess', () => {
  const v = CS.R5_people(ANS({ people: [P('c1', 'Rita Cruz', { is_lead: true }), P('c2', 'Ben Cruz')] }));
  assert.deepEqual([v.lead.name, v.lead.booker, v.bookerStays, v.bookerOff, v.people.length], ['Mark Cruz', true, true, false, 3]); assert.equal(CS.R5_byLine(v), null); assert.equal(CS.R5_compLine(v), '2 companions: Rita and Ben');
  const o = CS.R5_people({ ok: true, booker: { name: 'Mark Cruz' }, booker_staying: false, people: [P('c1', 'Rita Cruz', { is_lead: true })] }); // an older server
  assert.deepEqual(CS.R5_byLine(o), ['Booked by ', 'Mark Cruz', '']); assert.equal(o.bookerOff, false);
});
test('the view: booked for someone else, a chosen lead, a child never leads by itself, three names at most two shown', () => {
  const v = CS.R5_people(ANS({ names_set: true, people: [P('c1', 'Mia Cruz', { is_lead: true, age_group: 'child' }), P('c2', 'Rita Cruz')] }));
  assert.equal(v.lead.name, 'Rita Cruz'); assert.deepEqual(CS.R5_byLine(v), ['Booked by ', 'Mark Cruz', ', not staying']); assert.deepEqual(v.off.map((x) => [x.name, x.booker]), [['Mark Cruz', true]]);
  const s = CS.R5_people(ANS({ names_set: true, lead_set: true, booker_staying: true, people: [P('c0', 'Mark Cruz'), P('c1', 'Rita Cruz', { is_lead: true }), P('c2', 'Ben Cruz'), P('c3', 'Leo Cruz'), P('c4', 'Mia Cruz')] }));
  assert.deepEqual(CS.R5_byLine(s), ['Booked by ', 'Mark Cruz', ', staying too']); assert.equal(CS.R5_compLine(s), '3 companions: Ben, Leo and 1 more', 'the booker is not a companion');
  const n = CS.R5_people(ANS({ names_set: true, off: [P('c1', 'Rita Cruz')] })); assert.equal(n.lead, null); assert.equal(CS.R5_byLine(n), null, 'nobody on the list: no claim'); assert.equal(n.off.length, 2);
});

test('cards: the person in the house is on top, with who booked under it; supplies never get Change', async () => {
  const A = ANS({ names_set: true, version: 2, people: [P('c1', 'Rita Cruz', { is_lead: true, phone: '0917 000 0002' }), P('c2', 'Ben Cruz')] });
  for (const role of ['owner', 'admin']) {
    const h = view(await go(role, '#home', A), 'home'), c = h.slice(h.indexOf('AD_next'));
    assert.match(c, /Rita Cruz<\/a><\/h3><span class="PP_tag PP_ld">[^]*1 companion: Ben[^]*href="#stay\/stay-2"[^>]*>Change<[^]*Booked by <b>Mark Cruz<\/b>, not staying[^]*TC_tier TC_t-vip/, role);
    const cal = view(await go(role, '#calendar/next', A), 'calendar'); assert.match(cal, /<h3 class="ttl">Rita Cruz<\/h3><span class="PP_tag PP_ld">[^]*Booked by <b>Mark Cruz/, role);
  }
  for (const role of ['cleaner', 'laundry']) {
    const h = view(await go(role, '#home', A), 'home'); assert.match(h, /href="#calendar\/next">Rita Cruz<[^]*PP_ld[^]*href="tel:09170000002"[^]*Companion · adult[^]*Booked by <b>Mark Cruz<\/b>, not staying[^]*VIP guest/, role);
    assert.equal(/>Change</.test(h), role === 'cleaner', role); assert.doesNotMatch(h, /Get ready for Mark/, role);
  }
});
test('day sheet: the same name and mark, after the answer lands', async () => {
  const app = await go('admin', '#calendar', ANS({ names_set: true, people: [P('c1', 'Rita Cruz', { is_lead: true })] }));
  await app.click({ 'data-act': 'day', 'data-date': TODAY, 'data-day': TODAY }); await app.flush();
  assert.match(app.els['cs-body'].innerHTML, /Rita Cruz arrives<\/span><span class="PP_tag PP_ld">[^]*Booked by <b>Mark Cruz<\/b>, not staying/);
});

test('switch: saved on the tap, the row stays in place and dimmed; opened again it is under Not staying this time, one tap from coming back', async () => {
  for (const role of ['owner', 'admin', 'cleaner']) {
    const S = server(['Mark Cruz', 'Rita Cruz', 'Ben Cruz'], 'Mark Cruz'), app = await live(role, S);
    let h = view(app, 'stay'); assert.match(h, /<h2>3 people<\/h2>/, role); assert.doesNotMatch(h, /Not staying this time/);
    await tap(app, 'c1'); h = view(app, 'stay');
    assert.deepEqual(S.sent, ['Mark Cruz, Ben Cruz'], role); assert.equal(sw(h, 'c1'), 'false'); assert.match(h, /<h2>2 people<\/h2>/); assert.ok(h.indexOf('Rita Cruz</b>') < h.indexOf('Ben Cruz</b>'), 'nothing moved'); assert.doesNotMatch(h, /PP_offh/);
    const again = await live(role, S); h = view(again, 'stay'); assert.match(h, /PP_offh">Not staying this time<[^]*Rita Cruz<\/b>/, role);
    await tap(again, 'c1'); assert.equal(S.sent.pop(), 'Mark Cruz, Ben Cruz, Rita Cruz'); assert.equal(sw(view(again, 'stay'), 'c1'), 'true');
  }
});
test('switch: the booker off, then the last people off, leaves nobody and never lists everyone again', async () => {
  const S = server(['Rita Cruz', 'Ben Cruz'], 'Mark Cruz'), app = await live('admin', S);
  assert.match(view(app, 'stay'), /<h2>3 people<\/h2>/, 'the booker has no record of their own and still counts');
  await tap(app, 'n:mark cruz'); assert.deepEqual(S.sent, ['Rita Cruz, Ben Cruz']); assert.match(view(app, 'stay'), /<h2>2 people<\/h2>[^]*PP_off[^]*Mark Cruz<\/h3><span class="PP_tag PP_bk">/); assert.match(view(app, 'stay'), /Lead guest · adult/, 'someone else leads now');
  await Promise.all([app.click({ 'data-act': 'r5-sw', 'data-k': 'c0' }), app.click({ 'data-act': 'r5-sw', 'data-k': 'c1' })]); await app.flush(); await app.flush(); await app.flush();
  assert.equal(S.read().people.length, 0, JSON.stringify(S.sent)); assert.match(view(app, 'stay'), /<h2>Nobody yet<\/h2>/);
  assert.match(view(await live('admin', S), 'stay'), /Switch on who is staying, or add someone\.[^]*Not staying this time[^]*Booked this stay/);
});
test('switch: quick taps go out one at a time and end on the last state', async () => {
  const S = server(['Mark Cruz', 'Rita Cruz', 'Ben Cruz'], 'Mark Cruz'), app = await live('admin', S);
  app.click({ 'data-act': 'r5-sw', 'data-k': 'c1' }); app.click({ 'data-act': 'r5-sw', 'data-k': 'c2' }); app.click({ 'data-act': 'r5-sw', 'data-k': 'c1' }); await app.flush(); await app.flush(); await app.flush();
  assert.deepEqual(S.read().people.map((x) => x.name), ['Mark Cruz', 'Rita Cruz']); assert.ok(S.sent.length <= 3); assert.equal(sw(view(app, 'stay'), 'c2'), 'false');
});
test('switch: a failed save flips back and says so; a booker alone with no record cannot be switched off yet', async () => {
  const S = server(['Mark Cruz', 'Rita Cruz'], 'Mark Cruz', { fail: true }), app = await live('admin', S);
  await tap(app, 'c1'); assert.equal(sw(view(app, 'stay'), 'c1'), 'true'); assert.match(Object.values(app.els).map((e) => e.textContent + e.innerHTML).join(' '), /Not saved\. Try again\./);
  const T = server([], 'Mark Cruz'), a2 = await live('admin', T); await tap(a2, 'n:mark cruz'); assert.deepEqual(T.sent, []); assert.equal(sw(view(a2, 'stay'), 'n:mark cruz'), 'true');
});
test('switch: leaving the screen still sends the last tap; sign-out drops what waits', () => {
  const s = read('app.js'), r = s.slice(s.indexOf('function H_resetModules'), s.indexOf('function H_resetModules') + 200); assert.match(r, /R5_swEnd\(true\); R7\.ids = \{\};/); assert.match(s, /if \(S\.busy \|\| !S\.dirty \|\| S\.dead\) return;/);
});

test('photos: a companion\'s face is framed on that person\'s own ID, for every role that sees the people; no face found or no ID keeps the initials; the ID is not opened from it', async () => {
  const box = { x: 0.1, y: 0.2, w: 0.2, h: 0.4, src: 'vision' }, PH = () => ({ error: null, data: { ok: true, photos: [{ companion_id: 'c1', name: 'Rita Cruz', path: 'ids/rita.jpg', box }, { companion_id: 'c2', name: 'Ben Cruz', path: 'ids/ben.jpg', box: { x: 0, y: 0, w: 0, h: 0, src: 'none' } }] } });
  const A = ANS({ names_set: true, people: [P('c1', 'Rita Cruz', { is_lead: true, has_id: true }), P('c2', 'Ben Cruz', { has_id: true }), P('c3', 'Leo Cruz')] });
  for (const [role, hash, v] of [['admin', '#stay/stay-2', 'stay'], ['cleaner', '#stay/stay-2', 'stay'], ['admin', '#home', 'home'], ['cleaner', '#home', 'home'], ['laundry', '#home', 'home'], ['admin', '#calendar/next', 'calendar']]) {
    const h = view(await go(role, hash, A, { staff_stay_id_photos_v1: PH }), v);
    assert.match(h, /<span class="T_face R5_ph[^"]*" style="width:\d+px;height:\d+px" data-facepath="ids\/rita\.jpg" data-facebox="\[0\.1,0\.2,0\.2,0\.4,&quot;v&quot;\]" data-facepx="\d+" aria-hidden="true"><span class="R5_ini">RC</, role + ' ' + hash);
    assert.doesNotMatch(h, /data-facepath="ids\/ben\.jpg"/, role + ': no face found'); assert.doesNotMatch(h, /<button[^>]*data-facepath="ids\/rita/, role);
  }
  const old = view(await go('admin', '#stay/stay-2', A), 'stay'); assert.doesNotMatch(old, /data-facepath/, 'an older server: initials');
});

test('css: the switch and the links are 44 px, the marks use the tokens, and nothing is kept on one line by force', () => {
  const c = read('styles.css'), b = c.slice(c.indexOf('/* 3.11.0 who is who on a stay'), c.indexOf('/* ---- 3.9.3 round 6'));
  assert.match(b, /\.PP_sw \{ min-width: 44px; min-height: 44px;/); assert.match(b, /\.PP_ch \{[^}]*min-height: 44px/); assert.doesNotMatch(b, /nowrap|#[0-9a-f]{3,6}\b/i);
  assert.doesNotMatch(read('app.js'), /R5_rmSend|r5-booker|R5\.hide/);
});

// ---- the review of 23 Dec 2026
test('review: the booking and the ID spell the booker differently, and it is still one person', () => {
  for (const [book, rec] of [['Mark', 'Mark Anthony Cruz'], ['Cruz, Mark', 'Mark Anthony Cruz'], ['Mark  Cruz', 'mark cruz'], ['Mark Cruz', 'Mark Anthony Cruz']]) {
    const v = CS.R5_people(ANS({ booker: { name: book, phone: '0917 000 0001' }, people: [P('c1', rec, { is_lead: true, has_id: true })] }));
    assert.deepEqual([v.people.length, v.lead.id, v.lead.booker, v.bookerStays, v.lead.phone], [1, 'c1', true, true, '0917 000 0001'], book);
    const off = CS.R5_people(ANS({ booker: { name: book }, names_set: true, people: [P('c2', 'Rita Reyes', { is_lead: true })], off: [P('c1', rec)] })); assert.deepEqual([off.off.length, off.off[0].booker, off.bookerOff], [1, true, true], book);
  }
  const two = CS.R5_people(ANS({ booker: { name: 'Mark' }, people: [P('c1', 'Mark Cruz'), P('c2', 'Mark Reyes')] })); assert.equal(two.people.length, 3, 'two could fit: nobody is guessed');
  assert.deepEqual(CS.R5_people(ANS({ names_set: true, booker_staying: false, people: [P('c1', 'Rita Reyes', { is_lead: true }), P(null, 'Rita')] })).people.map((x) => x.name), ['Rita Reyes'], 'a typed first name is the person on record, once');
});
test('review: a comma in a name never splits a person; an answer read before the last change is dropped; faces stay while the photos are asked again', async () => {
  const S = server(['Mark Cruz', 'Reyes, Ana', 'Ben Cruz'], 'Mark Cruz'), app = await live('admin', S); await tap(app, 'c2'); assert.deepEqual(S.sent, []); assert.equal(sw(view(app, 'stay'), 'c2'), 'true');
  const s = read('app.js'); assert.match(s, /cur\.version != null && d\.version < cur\.version/); assert.doesNotMatch(s, /delete R7\.ids/);
  const add = []; const b = await go('admin', '#stay/stay-2', ANS({ people: [P('c1', 'Rita Cruz')] }), { save_guest_companion_v1: (a) => { add.push(a.p_patch.name); return { error: null, data: { ok: true } }; } });
  if (b.els.R5S_nn) { b.els.R5S_nn.value = 'Reyes,  Leo'; await b.click({ 'data-act': 'r5-add' }); await b.flush(); assert.deepEqual(add, ['Reyes Leo']); }
});
test('review: the cleaner is not offered a lead the server would refuse', async () => {
  const A = (o) => ANS(Object.assign({ names_set: true, people: [P('c1', 'Rita Cruz', { is_lead: true }), P('c2', 'Ben Cruz')] }, o));
  assert.match(view(await go('cleaner', '#stay/stay-2', A({ lead_locked: false })), 'stay'), /data-act="r5-menu" data-k="c2"/); assert.doesNotMatch(view(await go('cleaner', '#stay/stay-2', A({ lead_locked: true })), 'stay'), /data-act="r5-menu"/);
});
