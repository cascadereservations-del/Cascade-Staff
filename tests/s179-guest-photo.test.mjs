// Staff 3.11.5: a round guest photo shows the face, never the print on the ID. Every layout here is made up; no real ID is in this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, el, read, boot, HOMEWITH, baseHandlers, TODAY } from './_a_harness.mjs';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.0002, (m || '') + ' ' + a + ' vs ' + b);
// What the server stores for a face it found (id-face-locate boxFromModel, PAD 0.35 on every side, clamped to the photo, 4 decimals). px in a W x H photo.
const stored = (W, H, f) => { const c = (n) => Math.min(1, Math.max(0, n)), r = (n) => Math.round(n * 1e4) / 1e4, x = c((f.x - 0.35 * f.w) / W), y = c((f.y - 0.35 * f.h) / H), xe = c((f.x + 1.35 * f.w) / W), ye = c((f.y + 1.35 * f.h) / H);
  return { x: r(x), y: r(y), w: r(xe - x), h: r(ye - y), src: 'vision' }; };
// the part of the photo a frame of px shows, in photo px (rot 0)
const seen = (f, px) => ({ l: -f.left / f.scale, t: -f.top / f.scale, r: (px - f.left) / f.scale, b: (px - f.top) / f.scale });
const SIZES = [32, 40, 44, 56, 64, 72, 76, 84, 120];

test('faceCore takes the 35% margin off again and keeps 92% of the face, in the same place', () => {
  const c = CS.faceCore(stored(1000, 600, { x: 200, y: 150, w: 150, h: 200 }), 1000, 600);
  near(c.x + c.w / 2, 0.275, 'centre x'); near(c.y + c.h / 2, 250 / 600, 'centre y'); near(c.w, 0.15 * 0.92, 'w'); near(c.h, 200 / 600 * 0.92, 'h');
});
test('faceCore: a face against the edge of the photo stays centred within a fifth of its own size', () => {
  for (const f of [{ x: 10, y: 150, w: 150, h: 200 }, { x: 0, y: 0, w: 150, h: 200 }, { x: 840, y: 390, w: 150, h: 200 }, { x: 30, y: 20, w: 150, h: 200 }]) {
    const c = CS.faceCore(stored(1000, 600, f), 1000, 600), dx = (c.x + c.w / 2) * 1000 - (f.x + f.w / 2), dy = (c.y + c.h / 2) * 600 - (f.y + f.h / 2);
    assert.ok(Math.abs(dx) < f.w * 0.2 && Math.abs(dy) < f.h * 0.2, JSON.stringify([f, dx, dy]));
  }
});

// Card layouts: the portrait on the card, the face in it (hair to chin and a little over, as the reader boxes it) and where print starts. The first is the shape of the fault: print 0.56 of a face height
// from the middle of the face, a date strip 0.65 under it.
const CARDS = {
  'print close beside the photo, a date strip under it': { W: 1010, H: 640, f: { x: 137, y: 180, w: 160, h: 205 }, right: 332, below: 416, above: 100, left: 0 },
  'passport: print beside, two code lines below': { W: 1200, H: 820, f: { x: 120, y: 230, w: 230, h: 300 }, right: 414, below: 640, above: 165, left: 0 },
  'small school card': { W: 900, H: 560, f: { x: 95, y: 150, w: 140, h: 180 }, right: 294, below: 402, above: 105, left: 0 },
  'photo on the right, print on the left': { W: 1000, H: 640, f: { x: 720, y: 200, w: 170, h: 220 }, right: 1000, below: 470, above: 130, left: 670 },
};
for (const [name, c] of Object.entries(CARDS)) test('no print in the round photo: ' + name, () => {
  for (const px of SIZES) for (const k of [0.9, 1, 1.1]) for (const [ox, oy] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]]) { // the reader is off by up to 10% in size and 5% in place
    const f = { w: c.f.w * k, h: c.f.h * k }; f.x = c.f.x + c.f.w / 2 - f.w / 2 + ox * c.f.w; f.y = c.f.y + c.f.h / 2 - f.h / 2 + oy * c.f.h;
    const core = CS.faceCore(stored(c.W, c.H, f), c.W, c.H), v = seen(CS.faceFrame(core, c.W, c.H, 0, px), px);
    assert.ok(v.r <= c.right && v.l >= c.left && v.b <= c.below && v.t >= c.above, px + ' px, reader ' + [k, ox, oy] + ': ' + JSON.stringify(v));
    if (k === 1 && !ox && !oy) { const m = 0.08; assert.ok(v.t <= c.f.y + c.f.h * m && v.b >= c.f.y + c.f.h * (1 - m) && v.l <= c.f.x && v.r >= c.f.x + c.f.w, 'and the face is whole'); }
  }
});
test('the crop before 3.11.5 did show the print on the first card (what this release fixes)', () => {
  const c = Object.values(CARDS)[0], v = seen(CS.faceFrame(stored(c.W, c.H, c.f), c.W, c.H, 0, 84), 84); assert.ok(v.r > c.right && v.b > c.below - 30, JSON.stringify(v));
});
test('a box that cannot be a face gives null: a wide or tall strip, none, bad numbers', () => {
  for (const b of [{ x: 0.36, y: 0.35, w: 0.55, h: 0.16, src: 'vision' }, { x: 0.4, y: 0.1, w: 0.1, h: 0.8, src: 'vision' }, { x: 0, y: 0, w: 1, h: 1, src: 'none' }, null, undefined, { x: 0.1, y: 0.1, w: 0, h: 0.2 }, { x: null, y: 0, w: 0.2, h: 0.2 }]) assert.equal(CS.faceCore(b, 1000, 640), null, JSON.stringify(b));
  assert.equal(CS.faceCore({ x: 0.1, y: 0.1, w: 0.2, h: 0.3 }, 0, 0), null); assert.ok(CS.faceCore({ x: 0.2, y: 0.03, w: 0.63, h: 0.31, src: 'vision' }, 560, 900), 'a card stored on its side is still a face');
});

async function draw(facebox, role = 'cleaner') {
  const imgs = [], v = el(), fb = { attrs: { 'data-facepath': 'g/1.jpg', 'data-facebox': JSON.stringify(facebox), 'data-facepx': '84' }, kids: [], parentNode: {}, innerHTML: '<i>AR</i>',
    getAttribute: (k) => (k in fb.attrs ? fb.attrs[k] : null), setAttribute(k, x) { fb.attrs[k] = x; }, addEventListener() {}, appendChild(c) { fb.kids.push(c); c.parentNode = fb; c.early = c.style.visibility; } };
  v.querySelectorAll = (q) => (q === '[data-facepath]' ? [fb] : []);
  class I { constructor() { this.l = {}; this.style = {}; this.naturalWidth = 0; this.naturalHeight = 0; imgs.push(this); } addEventListener(t, f) { (this.l[t] ||= []).push(f); }
    set src(x) { this._s = x; setImmediate(() => { this.naturalWidth = 1000; this.naturalHeight = 640; (this.l.load || []).forEach((f) => f()); }); } get src() { return this._s; } }
  class U extends URL { static createObjectURL() { return 'blob:f/1'; } static revokeObjectURL() {} }
  const app = await boot({ role, hash: '#home', els: { 'v-home': v }, ctxExtra: { Image: I, URL: U }, storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'https://signed.test/x' }, error: null }) }) },
    foldFetch: (u) => Promise.resolve(/signed/.test(String(u)) ? { ok: true, blob: () => Promise.resolve({}) } : { ok: false }),
    handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([], { next_guest: { guest_name: 'Ana Reyes', checkin_date: CS.addDays(TODAY, 1), checkout_date: CS.addDays(TODAY, 3), id_photo_path: 'g/1.jpg', id_face_box: { x: 0.1, y: 0.2, w: 0.2, h: 0.4, src: 'vision' } } }) }) });
  await app.flush(); await new Promise((r) => setTimeout(r, 20)); return { im: imgs[0], fb };
}
test('the photo is hidden until it is framed, and the initials stand under it', async () => {
  const { im, fb } = await draw([0.1, 0.2, 0.2, 0.4, 'v']); assert.equal(im.early, 'hidden', 'nothing of the ID while it loads'); assert.equal(im.style.visibility, '', 'shown once framed'); assert.ok(im.style.width); assert.equal(fb.innerHTML, '<i>AR</i>');
});
test('a box that is no face: the photo stays hidden and the initials come back', async () => {
  const { im, fb } = await draw([0.36, 0.35, 0.55, 0.16, 'v']); assert.equal(im.style.visibility, 'hidden'); assert.ok(!im.style.width); assert.equal(fb.innerHTML, '<i>AR</i>');
});
test('a very small face (a profile picture of a view): the whole photo for owner and admin, initials for the others; an ID portrait keeps the close frame (3.11.20)', async () => {
  const tiny = [0.5324, 0.6334, 0.0612, 0.0663, 'v'], W = 1000, H = 640;
  for (const role of ['owner', 'admin']) { const { im } = await draw(tiny, role); assert.equal(im.style.visibility, '', role); assert.ok(Math.abs(parseFloat(im.style.height) - 84) < 0.01, 'the full height shows'); const l = parseFloat(im.style.left); assert.ok(l <= 0 && l + parseFloat(im.style.width) >= 84 - 0.01, 'no blank'); }
  const c = await draw(tiny); assert.equal(c.im.style.visibility, 'hidden'); assert.equal(c.fb.innerHTML, '<i>AR</i>');
  for (const c2 of Object.values(CARDS)) assert.equal(CS.faceWide(stored(c2.W, c2.H, c2.f)), null); assert.equal(CS.faceWide(null), null);
});
test('one way to frame a face in the whole app: only A_faceTurn places a photo', () => {
  const app = read('app.js'); assert.equal((app.match(/CS\.faceFrame\(/g) || []).length, 2, 'the check in A_face and the turn'); assert.match(app, /CS\.faceFrame\(core, /);
  assert.equal((read('kpi/K_kpi.js').match(/faceFrame\(/g) || []).length, 1, 'the KPI rows only ask whether there is a box; the shell places the photo');
});
