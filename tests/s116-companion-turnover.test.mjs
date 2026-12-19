// s116 (Staff 3.4.35): whose face is on the ID (id_photo_name), the face on Up next, and the turnover-today tag. Hand-computed expectations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, baseHandlers, stayRow } from './_a_harness.mjs';

const GUEST = (o) => Object.assign({ guest_name: 'Joseph Ewing', checkin_date: '2026-10-13', checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 4, repeat: false, stay_count: 1, tier: null, notes: null, id_photo_path: 'g/1.jpg', id_face_box: { x: 0.2, y: 0.2, w: 0.3, h: 0.3, src: 'model' } }, o || {});
const homeHtml = async (role, extra, cal) => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH(cal || [stayRow('Joseph Ewing', '2026-10-13', '2026-10-17')], extra) }) })).els['v-home'].innerHTML;
const calHtml = async (g) => (await boot({ role: 'owner', hash: '#calendar/house', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Joseph Ewing', '2026-10-13', '2026-10-17')], { current_guest: g }) }) })).els['v-calendar'].innerHTML;

test('s116 CS.photoOwnerName: case and space insensitive; equal, empty or missing gives null', () => {
  const n = (a, b) => CS.photoOwnerName({ guest_name: a, id_photo_name: b });
  assert.equal(n('Joseph Ewing', 'Eliza Acaso'), 'Eliza Acaso');
  assert.equal(n('Joseph Ewing', '  Eliza   Acaso '), 'Eliza Acaso', 'trimmed, inner spaces collapsed');
  assert.equal(n('Joseph Ewing', 'joseph  EWING'), null);
  assert.equal(n('Joseph Ewing', ' Joseph Ewing '), null);
  assert.equal(n('Joseph Ewing', ''), null); assert.equal(n('Joseph Ewing', '   '), null); assert.equal(n('Joseph Ewing', null), null);
  assert.equal(CS.photoOwnerName({ guest_name: 'Joseph Ewing' }), null, 'key absent (old server)'); assert.equal(CS.photoOwnerName(null), null);
  assert.equal(CS.stayingLine({ guest_name: 'Joseph Ewing', id_photo_name: 'Eliza Acaso' }), 'Staying: Eliza Acaso');
  assert.equal(CS.idOfLine({ guest_name: 'Joseph Ewing', id_photo_name: 'Eliza Acaso' }), 'ID of Eliza Acaso, travelling with Joseph Ewing');
  assert.equal(CS.stayingLine({ guest_name: 'Joseph Ewing', id_photo_name: 'joseph ewing' }), null); assert.equal(CS.idOfLine({ guest_name: 'A', id_photo_name: 'a' }), null);
});

test('s116 Staying line: Today card, Up next and the calendar guest card when the photo name differs; nothing when equal or null', async () => {
  const cur = GUEST({ id_photo_name: 'Eliza Acaso' }), nxt = GUEST({ guest_name: 'Ben Cruz', checkin_date: '2026-10-17', checkout_date: '2026-10-19', id_photo_name: 'Mara Cruz' });
  for (const role of ['cleaner']) { // 3.8.3: the owner/admin Today (AD_gcard) shows the people with the guest, not the ID photo owner's name; the Calendar guest card below still does
    const h = await homeHtml(role, { current_guest: cur, next_guest: nxt });
    assert.match(h, /<h2 class="A_name">Joseph Ewing<\/h2>[\s\S]*?<p class="sub T_stay">Staying: Eliza Acaso<\/p>/, role);
    // 3.4.73: a Next card that is two days out is collapsed, so the Staying line is on the open card (nobody in the house) and on the Calendar guest card
    const hn = await homeHtml(role, { current_guest: null, next_guest: nxt });
    assert.match(hn, /T_arr[\s\S]*?Ben Cruz[\s\S]*?<p class="sub T_stay">Staying: Mara Cruz<\/p>/, role);
    assert.equal((h.match(/class="sub T_stay"/g) || []).length, 1, role);
  }
  const cal = await calHtml(cur);
  assert.match(cal, /<h3 class="ttl">Joseph Ewing<\/h3>[\s\S]*?<p class="sub T_stay">Staying: Eliza Acaso<\/p>/);
  assert.match(cal, /<p class="help T_idof"[^>]*>ID of Eliza Acaso, travelling with Joseph Ewing<\/p>/);
  for (const same of [GUEST({ id_photo_name: 'joseph  ewing' }), GUEST({ id_photo_name: null }), GUEST()]) {
    assert.doesNotMatch(await homeHtml('owner', { current_guest: same }), /T_stay|Staying:/);
    assert.doesNotMatch(await calHtml(same), /T_stay|T_idof|ID of /);
  }
});

test('s116 Up next shows a 48 px face square (3.4.73; the Now card 64 px) (initial without a located face, nothing without a photo)', async () => {
  const cur = GUEST(), nxt = GUEST({ guest_name: 'Ben Cruz', checkin_date: '2026-10-17', checkout_date: '2026-10-19', id_photo_path: 'g/2.jpg' });
  for (const role of ['owner', 'cleaner']) {
    const h = await homeHtml(role, { current_guest: cur, next_guest: nxt });
    assert.match(h.slice(h.indexOf(role === 'owner' ? 'AD_next' : 'T_upnext')), /<div class="TC_top TC_left"><span class="TC_ph">(<button class="T_face T_small"|<span class="T_face T_small")[^>]*data-facepath="g\/2\.jpg"/, role);
    const up = h.slice(h.indexOf(role === 'owner' ? 'AD_next' : 'T_upnext')), face = up.match(/<(button|span) class="T_face T_small"[^>]*>/);
    assert.ok(face, 'face drawn: ' + role);
    if (role === 'owner') { assert.equal(face[1], 'button'); assert.match(face[0], /data-act="id-full"/); } else { assert.equal(face[1], 'span'); assert.doesNotMatch(face[0], /data-act/); }
  }
  const ph = await homeHtml('owner', { current_guest: cur, next_guest: Object.assign({}, nxt, { id_face_box: null }) });
  assert.match(ph.slice(ph.indexOf('AD_next')), /<button class="T_face T_ph[^"]*" type="button" data-act="id-full" data-idpath="g\/2\.jpg"[^>]*>B<\/button>/);
  const none = await homeHtml('owner', { current_guest: cur, next_guest: Object.assign({}, nxt, { id_photo_path: null }) });
  assert.doesNotMatch(none.slice(none.indexOf('AD_next')), /T_face/); assert.match(none.slice(none.indexOf('AD_next')), /<span class="TC_ini" aria-hidden="true">BC<\/span>/, 'v7: initials when there is no photo');
  assert.match(read('styles.css'), /\.T_face \{[^}]*width: 104px; height: 104px/); assert.match(read('styles.css'), /\.TC_top \.T_face\[data-facepx="72"\] \{ width: 72px; height: 72px;/);
});

test('s116 Turnover today tag: every role, only when a checkout is today; the admin Today has no Turnover card (the Unit status card carries the out time)', async () => {
  const out = [stayRow('Joseph Ewing', '2026-10-12', '2026-10-15')], cur = GUEST({ checkin_date: '2026-10-12', checkout_date: '2026-10-15', checkout_time: '11:00:00' });
  for (const role of ['cleaner', 'laundry']) { const h = await homeHtml(role, { current_guest: cur }, out); assert.doesNotMatch(h, /A_turntag/, '3.7.0: no tag on the staff Today: ' + role); if (role === 'cleaner') assert.match(h, /Joseph leaves at 11\sam/, 'To do today says the same out time'); }
  for (const role of ['owner', 'admin', 'finance']) {
    const h = await homeHtml(role, { current_guest: cur }, out);
    // 3.8.0 (admin revamp): no tag; the Unit status card above the guest cards carries the out time
    assert.doesNotMatch(h, /A_turntag/, role);
    const us = h.match(/<section class="card glass A_card F_span US_card"[\s\S]*?<\/section>/); assert.ok(us, 'unit status drawn: ' + role); assert.match(us[0], /11:00 am/, role);
    assert.doesNotMatch(h, /aria-label="Turnover today"/, '3.8.3: the Turnover card is gone from the admin Today: ' + role);
    assert.ok(h.indexOf('US_card') > h.indexOf('aria-label="Today in the house"'), '3.8.1 (owner): unit status sits below the guest cards: ' + role);
    assert.doesNotMatch(h, /A_turnnow/, role);
  }
  const noTime = await homeHtml('admin', { current_guest: Object.assign({}, cur, { checkout_time: null }) }, [stayRow('Joseph Ewing', '2026-10-12', '2026-10-15', { checkout_time: null })]);
  assert.match(noTime.match(/<section class="card glass A_card F_span US_card"[\s\S]*?<\/section>/)[0], /12:00 noon/, 'house time fallback (on the Unit status card)');
  assert.match(await homeHtml('cleaner', { current_guest: Object.assign({}, cur, { checkout_time: null }) }, [stayRow('Joseph Ewing', '2026-10-12', '2026-10-15', { checkout_time: null })]), /Joseph leaves at noon/, '3.7.0: To do today, house time fallback');
  for (const role of ['owner', 'cleaner']) assert.doesNotMatch(await homeHtml(role, { current_guest: GUEST() }), /A_turntag|A_turnnow/, role);
});

test('s116 the demo carries a guest whose ID photo name differs; release is 3.4.70 / cs-shell-v135', () => {
  assert.match(read('demo.js'), /id_photo_name: 'Demo Companion One'/);
  assert.equal(JSON.parse(read('package.json')).version, '3.8.3'); assert.match(read('app.js'), /version: '3.8.3'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v135'/); assert.match(read('app.js'), /var PC_SHELL = 'cs-shell-v135';/);
});
