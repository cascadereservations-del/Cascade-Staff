// 3.5.2 (boards 16 and 17): the day sheet's stays as cards with the face on file and the Out, Clean, In bar; Unit ready on the Next card with its sparkles once per stay.
// Demo names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const CUR = () => ({ uid: 'stay-1', guest_name: 'Demo Guest One', checkin_date: '2026-10-12', checkout_date: TODAY, checkin_time: '14:00', checkout_time: '12:00', nights: 3, notes: null, id_photo_path: null });
const NEXT = () => ({ uid: 'stay-2', guest_name: 'Demo Guest Two', checkin_date: TODAY, checkout_date: '2026-10-18', checkin_time: '14:00', checkout_time: '12:00', nights: 3, notes: null, id_photo_path: 'ids/two.jpg', id_face_box: { x: 0.3, y: 0.2, w: 0.3, h: 0.3, src: 'vision' } });
const home = () => HOMEWITH([stayRow('Demo Guest One', '2026-10-12', TODAY), stayRow('Demo Guest Two', TODAY, '2026-10-18')], { current_guest: CUR(), next_guest: NEXT() });
const marks = (room) => () => ({ error: null, data: { ok: true, ticks: {}, answers: {}, room_ready: room } });
const memLs = (seed) => { const m = Object.assign({}, seed || {}); return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };

test('Unit ready: once the room is marked ready on the arrival day, the Next card says Unit ready with the time, the Clean part turns green with a tick, and the sparkles play once', async () => {
  const room = { day: TODAY, at: '2026-10-15T03:40:00Z' }; // 11:40 in Manila
  for (const role of ['cleaner']) { // 3.8.3 (owner 19 Dec): the admin Next card has no ring or timeline; Unit status carries Ready
    const app = await boot({ role, hash: '#home', ls: memLs(), handlers: baseHandlers(role, { staff_home_v1: home, staff_stay_marks_v1: marks(room) }) });
    const h = app.els['v-home'].innerHTML, card = h.slice(h.indexOf('aria-label="Next arrival"'));
    assert.match(card, /<div class="TC_unit" role="status" data-ur="2026-10-15\|Demo Guest Two">/, role);
    assert.match(card, /<b>Unit ready<\/b><span class="sub">Marked ready at 11:40 am<\/span>/, role + ': the time only, never who');
    assert.match(card, /class="UR_sp UR_play" aria-hidden="true"><i><\/i><i><\/i><i><\/i>/, role + ': three sparkles, hidden from screen readers');
    assert.doesNotMatch(card, /class="TC_ring"/, role + ': the readiness box is replaced');
  }
  // 3.8.3 (owner 19 Dec): the admin Next card has no unit-ready block; these checks run for the cleaner, who still has it
  const own = (await boot({ role: 'cleaner', hash: '#home', ls: memLs(), handlers: baseHandlers('cleaner', { staff_home_v1: home, staff_stay_marks_v1: marks(room) }) })).els['v-home'].innerHTML;
  assert.match(own, /TC_s-cleaned/); assert.match(own, /Clean ✓/); assert.match(own, /the clean is done/, 'the bar says it to a screen reader');
  // seen on this phone: no second twinkle
  const seen = await boot({ role: 'cleaner', hash: '#home', ls: memLs({ cs_ur_seen: JSON.stringify({ '2026-10-15|Demo Guest Two': 1 }) }), handlers: baseHandlers('cleaner', { staff_home_v1: home, staff_stay_marks_v1: marks(room) }) });
  assert.match(seen.els['v-home'].innerHTML, /class="UR_sp" aria-hidden="true"/); assert.doesNotMatch(seen.els['v-home'].innerHTML, /UR_play/);
  // not marked: no Unit ready
  const not = await boot({ role: 'cleaner', hash: '#home', ls: memLs(), handlers: baseHandlers('cleaner', { staff_home_v1: home, staff_stay_marks_v1: marks(null) }) });
  assert.doesNotMatch(not.els['v-home'].innerHTML, /Unit ready|TC_s-cleaned/);
});

test('Unit ready CSS: tokens only, motion is opacity and transform, gold sparkles, no new nowrap', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8'), at = css.indexOf('/* 3.5.2 board 17'), b = css.slice(at);
  assert.ok(at > 0);
  assert.match(b, /@keyframes UR_tw \{[^@]*\}/); const kf = /@keyframes UR_tw \{([^@]*?)\} \}/.exec(b)[1]; for (const prop of kf.match(/[a-z-]+(?=:)/g)) assert.ok(['opacity', 'transform'].includes(prop), prop);
  assert.match(b, /background: var\(--v5-gold\)/); assert.doesNotMatch(b, /#[0-9a-fA-F]{3,8}\b|rgba?\(|white-space: nowrap/);
});

test('Day sheet: each stay is a card with who, the dates and Edit booking; the face shows only where an ID photo is on file; the arrival day draws the Out, Clean, In bar', async () => {
  const app = await boot({ role: 'owner', hash: '#calendar', handlers: baseHandlers('owner', { staff_home_v1: home }) });
  await app.click({ 'data-day': TODAY });
  const b = app.els['cs-body'] && app.els['cs-body'].innerHTML;
  assert.ok(b && /DS_stay/.test(b), 'the day sheet opened');
  assert.match(b, /<section class="card glass DS_stay" aria-label="Checks out: Demo Guest One"><div class="DS_top"><div class="DS_id">/, 'no photo on file: no empty circle');
  assert.match(b, /<section class="card glass DS_stay" aria-label="Arrives: Demo Guest Two"><div class="DS_top"><(button|span) class="T_face T_small"[^>]*data-facepath="ids\/two\.jpg"/, 'the face from the ID photo on file');
  assert.match(b, /class="TC_tl" role="img" aria-label="Demo Guest One leaves noon, clean noon to 2 pm/, 'the same bar as the Next card');
});
