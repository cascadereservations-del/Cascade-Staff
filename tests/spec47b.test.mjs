// SPEC-47b (Staff 3.4.13): the face on the Today card is an 88 px rounded square on the RIGHT, zoomed on the server's face box. Hand-computed values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, el, read, boot, HOMEWITH, baseHandlers, TODAY } from './_a_harness.mjs';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, (m || '') + ' ' + a + ' vs ' + b);
const BOX = { x: 0.1, y: 0.2, w: 0.2, h: 0.4, src: 'vision' }; // 1000 x 600 stored photo: 200 x 240 px box, scale 88/240
const S = 88 / 240;
const CASES = [ // [rot, left, top] computed by hand: the box centre must land on (44, 44) in the frame
  [0, -29.3333, -44], [90, -161.3333, 44], [180, -249.3333, -88], [270, -117.3333, -176],
];
for (const [rot, left, top] of CASES) {
  test('faceFrame turn ' + rot + ': the face box fills the 88 px frame, centred', () => {
    const f = CS.faceFrame(BOX, 1000, 600, rot, 88);
    near(f.scale, S, 'scale'); near(f.w, 1000 * S, 'w'); near(f.h, 600 * S, 'h'); near(f.left, left, 'left'); near(f.top, top, 'top'); assert.equal(f.fallback, false);
  });
}
test('faceFrame fallback: no box, src none, or bad numbers = 2.2x cover around 22% / 45% of the upright photo, never the whole ID', () => {
  for (const b of [null, undefined, { x: 0.1, y: 0.1, w: 0.2, h: 0.2, src: 'none' }, { x: null, y: 0, w: 0.2, h: 0.2 }, { x: 0.1, y: 0.1, w: 0, h: 0.2 }]) {
    const f = CS.faceFrame(b, 1000, 600, 0, 88); assert.equal(f.fallback, true);
    near(f.scale, 2.2 * 88 / 600, 'scale'); near(f.w, 322.6667, 'w'); near(f.h, 193.6, 'h'); near(f.left, -26.9867, 'left'); near(f.top, -43.12, 'top');
    assert.ok(f.w > 88 * 3, 'zoomed well past the frame, not fitted');
  }
  const r = CS.faceFrame(null, 1000, 600, 90, 88); near(r.left, -64.5333, 'left'); near(r.top, -36.6667, 'top'); // the x offset clamps at 0 so the frame stays covered
});
test('faceFrame: a box at the very edge is clamped so no blank shows; unusable input returns null', () => {
  const f = CS.faceFrame({ x: 0.9, y: 0.7, w: 0.1, h: 0.3, src: 'vision' }, 1000, 600, 0, 88); // right/bottom corner: scale 88/180, image 488.9 x 293.3
  near(f.left, 88 - 1000 * 88 / 180, 'left clamps to the far edge'); near(f.top, 88 - 600 * 88 / 180, 'top clamps to the far edge');
  assert.equal(CS.faceFrame(BOX, 0, 600, 0, 88), null); assert.equal(CS.faceFrame(BOX, 1000, 600, 45, 88), null); assert.equal(CS.faceFrame(BOX, 1000, 600, 0, 0), null);
});

const html = (app) => app.els['v-home'].innerHTML;
const GUEST = (o) => Object.assign({ guest_name: 'Ana Reyes', checkin_date: TODAY, checkout_date: '2026-12-31', checkout_time: '12:00', checkin_time: '14:00', tier: 'regular', tier_line: null, notes: null, notable: [], id_photo_path: 'g/1.jpg' }, o || {});
test('Today card (3.4.73): the face is the FIRST child of the card header (left, 48 px) and carries the box; absent box (SPEC-47c) is the initial placeholder in the same slot', async () => {
  const withBox = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { staff_home_v1: () => HOMEWITH([], { next_guest: GUEST({ id_face_box: BOX, checkin_date: CS.addDays(TODAY, 1) }) }) }) });
  // 3.8.3: the admin Today draws AD_gcard (face 64 px); the next arrival is dated tomorrow here (an arrival today with nobody in the house draws no card, see spec47)
  const h = html(withBox); const who = h.slice(h.indexOf('<div class="TC_top TC_left">'), h.indexOf('</section>', h.indexOf('<div class="TC_top TC_left">')));
  assert.ok(who.indexOf('T_face') < who.indexOf('TC_id'), 'face first (left), then the id column');
  assert.match(who, /<button class="T_face T_small" type="button" data-act="id-full" data-facepath="g\/1.jpg" data-facebox="\[0\.1,0\.2,0\.2,0\.4,&quot;v&quot;\]" data-facepx="76" aria-label="Show the ID photo full screen"><span class="R5_ini" aria-hidden="true">AR<\/span><\/button>(<span class="TC_tick"[^>]*><svg[^>]*><\/svg><\/span>)?<\/span><div class="TC_id">/);
  const cl = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([], { next_guest: GUEST({ id_face_box: BOX }) }) }) });
  assert.match(html(cl), /<span class="T_face T_small" data-facepath="g\/1.jpg" data-facebox="[^"]*" data-facepx="84"><span class="R5_ini" aria-hidden="true">AR<\/span><\/span>(<span class="TC_tick"[^>]*><svg[^>]*><\/svg><\/span>)?<\/span><div class="TC_id">/); assert.doesNotMatch(html(cl), /<button class="T_face/);
  const none = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { staff_home_v1: () => HOMEWITH([], { next_guest: GUEST({ id_photo_path: null, checkin_date: CS.addDays(TODAY, 1) }) }) }) });
  assert.doesNotMatch(html(none), /T_face/);
});
test('css: 88 px rounded square, 12 px radius, positioned img, no object-fit; app: alt, no drag, contextmenu blocked on img and box', () => {
  const css = read('styles.css'); const rule = /\.T_face \{[^}]*\}/.exec(css)[0];
  assert.match(rule, /width: 104px; height: 104px;/); assert.match(rule, /border-radius: 12px/); assert.match(rule, /overflow: hidden/); assert.doesNotMatch(rule, /50%/);
  assert.match(/\.T_face img \{[^}]*\}/.exec(css)[0], /position: absolute/); assert.doesNotMatch(/\.T_face img \{[^}]*\}/.exec(css)[0], /object-fit/);
  const src = read('app.js'); assert.match(src, /var A_FACE_PX = 120;/); assert.match(src, /img\.alt = 'Guest photo from ID'/); assert.match(src, /box\.addEventListener\('contextmenu'/);
});

test('fix round 1: name row wraps (chip drops under a long name, no mid-word break); a failed photo keeps the square', () => {
  const css = read('styles.css');
  assert.match(/\.T_namerow \{[^}]*\}/.exec(css)[0], /flex-wrap: wrap; align-items: baseline; gap: 8px; row-gap: 4px/);
  assert.match(css, /\.T_namerow > h2, \.T_namerow > h3 \{ min-width: 0; overflow-wrap: break-word; \}/); assert.doesNotMatch(/\.T_namerow > h2[^}]*\}/.exec(css)[0], /anywhere/);
  assert.match(css, /\.T_face\[data-empty\] \{ background: var\(--v5-sunk\)/);
  const loader = /function A_loadFaces[\s\S]*?\n  \}\n/.exec(read('app.js'))[0]; assert.match(loader, /setAttribute\('data-empty', '1'\)/); assert.doesNotMatch(loader, /removeChild/);
});

test('face placement in the real Home render: Image stub 1000x600 fires load, the style is the hand-computed frame; image is not draggable', async () => {
  const imgs = [], v = el();
  const fb = { attrs: { 'data-facepath': 'g/1.jpg', 'data-facebox': JSON.stringify([0.1, 0.2, 0.2, 0.4, 'v']) }, kids: [], parentNode: {}, innerHTML: '',
    getAttribute: (k) => (k in fb.attrs ? fb.attrs[k] : null), setAttribute(k, x) { fb.attrs[k] = x; }, addEventListener() {}, appendChild(c) { fb.kids.push(c); c.parentNode = fb; } };
  v.querySelectorAll = (q) => (q === '[data-facepath]' ? [fb] : []);
  class I { constructor() { this.l = {}; this.style = {}; this.naturalWidth = 1000; this.naturalHeight = 600; imgs.push(this); } addEventListener(t, f) { (this.l[t] ||= []).push(f); }
    set src(x) { this._s = x; setImmediate(() => (this.l.load || []).forEach((f) => f())); } get src() { return this._s; } }
  class U extends URL { static createObjectURL() { return 'blob:f/1'; } static revokeObjectURL() {} }
  const app = await boot({ role: 'admin', hash: '#home', els: { 'v-home': v }, ctxExtra: { Image: I, URL: U },
    storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'https://signed.test/x' }, error: null }) }) },
    foldFetch: (u) => Promise.resolve(/signed/.test(String(u)) ? { ok: true, blob: () => Promise.resolve({}) } : { ok: false }),
    handlers: baseHandlers('admin', { staff_home_v1: () => HOMEWITH([], { next_guest: GUEST({ id_face_box: BOX }) }), staff_photo_rotation_v1: () => ({ error: null, data: [{ path: 'g/1.jpg', rotation: 0 }] }) }) });
  await app.flush(); await new Promise((r) => setTimeout(r, 20));
  const im = imgs[0]; assert.ok(im, 'an image was made'); assert.equal(im.draggable, false); assert.equal(im.alt, 'Guest photo from ID');
  // 3.11.5: the face alone, 0.92 / 1.7 of the stored box: 108.24 x 129.88 px, scale 120 / 129.88 = 0.923913; x: 60 - 0.2 * 923.913, y: 60 - 0.4 * 554.348
  near(parseFloat(im.style.width), 923.913, 'w'); near(parseFloat(im.style.height), 554.3478, 'h'); near(parseFloat(im.style.left), -124.7826, 'left'); near(parseFloat(im.style.top), -161.7391, 'top'); assert.equal(im.style.transform, ''); assert.equal(im.style.visibility, '', 'shown once it is framed');
});

// 3.4.70 (owner 2026-12-01: "enlarge guest photo a little and optimize its position"): the Today face is 104 px and framed with room around the face.
// Hand values, BOX in a 1000 x 600 photo (200 x 240 px box), frame 104, fill 0.7, eye 0.52: scale 0.7*104/240 = 0.303333, image 303.333 x 182;
// x: 52 - 0.2*303.333 = -8.6667; y: 0.52*104 - 0.4*182 = 54.08 - 72.8 = -18.72 (neither clamps).
test('3.4.70 faceFrame Today fit: face box takes 70% of a 104 px frame, its centre at 52% down', () => {
  const f = CS.faceFrame(BOX, 1000, 600, 0, 104, { fill: 0.7, eye: 0.52 });
  near(f.scale, 0.303333, 'scale'); near(f.w, 303.3333, 'w'); near(f.h, 182, 'h'); near(f.left, -8.6667, 'left'); near(f.top, -18.72, 'top'); assert.equal(f.fallback, false);
  const faceTop = f.top + 0.2 * f.h, faceBot = faceTop + 0.4 * f.h; // the box in frame px: 17.68 above (hair) and 13.52 below (chin)
  near(faceTop, 17.68, 'room above'); near(104 - faceBot, 13.52, 'room below'); assert.ok(faceTop > 104 - faceBot, 'more room above the face than under it');
});
test('3.4.70 faceFrame: no opts or bad opts keep the old tight crop; the fallback ignores eye', () => {
  for (const o of [undefined, null, {}, { fill: 0, eye: 0 }, { fill: 2, eye: 1 }]) { const f = CS.faceFrame(BOX, 1000, 600, 0, 88, o); near(f.left, -29.3333, 'left'); near(f.top, -44, 'top'); }
  const fb = CS.faceFrame(null, 1000, 600, 0, 88, { fill: 0.7, eye: 0.52 }); near(fb.left, -26.9867, 'fallback left'); near(fb.top, -43.12, 'fallback top');
});
test('3.11.5: every size, the KPI faces (44/32) too, is framed on the face alone; no size keeps the wide crop', () => {
  assert.ok(read('app.js').includes('CS.faceFrame(core, img.naturalWidth, img.naturalHeight, d, px)')); assert.doesNotMatch(read('app.js'), /A_FACE_FIT/);
});

// 3.4.86 (layout v8, owner 2026-12-15 "increase the size of the guest photo"): 120 px frame, the face fills 90%, centred.
// Hand values, BOX in a 1000 x 600 photo (200 x 240 px box): scale 0.9*120/240 = 0.45, image 450 x 270;
// x: 60 - 0.2*450 = -30; y: 0.5*120 - 0.4*270 = 60 - 108 = -48 (neither clamps: -330 <= -30 <= 0, -150 <= -48 <= 0).
test('3.4.86 faceFrame Today fit: face box takes 90% of a 120 px frame, centred', () => {
  const f = CS.faceFrame(BOX, 1000, 600, 0, 120, { fill: 0.9, eye: 0.5 });
  near(f.scale, 0.45, 'scale'); near(f.w, 450, 'w'); near(f.h, 270, 'h'); near(f.left, -30, 'left'); near(f.top, -48, 'top'); assert.equal(f.fallback, false);
  const faceTop = f.top + 0.2 * f.h, faceBot = faceTop + 0.4 * f.h; near(faceTop, 6, 'room above'); near(120 - faceBot, 6, 'room below');
});
