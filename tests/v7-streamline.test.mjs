// v7 streamline items 1 to 3: one payment-proof read, one photo helper (check, shrink, words), one camera-or-library picker. Pure helpers with fake browser parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const CS = req('../lib.js'), P = req('../pay/pay-lib.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('PF_pickPair: two labels, each wrapping its own input; only the camera one asks for the back camera; the guest page markup is unchanged', () => {
  const h = CS.PF_pickPair({ camId: 'a-cam', libId: 'a', attr: 'data-pick="a"', icon: (n) => '[' + n + ']', library: 'Choose photos', multiple: true });
  assert.equal(h, '<div class="row-wrap"><label class="btn btn-secondary">[camera]Take a photo<input class="sr" id="a-cam" data-pick="a" type="file" accept="image/*" capture="environment"></label>' +
    '<label class="btn btn-secondary">[image]Choose photos<input class="sr" id="a" data-pick="a" type="file" accept="image/*" multiple></label></div>');
  const e = CS.PF_pickPair({ cls: 'MN_photo', input: 'E_file', attr: 'data-e="file"', camera: 'Reading <x>', libAccept: 'image/*,application/pdf', disabled: true });
  assert.match(e, /^<div class="MN_photo"><label class="btn btn-secondary">Reading &lt;x&gt;<input class="E_file" data-e="file" type="file" accept="image\/\*" capture="environment" disabled><\/label>/);
  assert.match(e, /Choose a photo<input class="E_file" data-e="file" type="file" accept="image\/\*,application\/pdf" disabled><\/label><\/div>$/);
});

// a fake browser: a 3200 x 1600 picture, a canvas that records what was drawn
function fakeWin(o = {}) {
  const log = [];
  const W = {
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => log.push('revoke') },
    Image: class { set src(v) { this.naturalWidth = o.w ?? 3200; this.naturalHeight = o.h ?? 1600; setImmediate(() => (o.bad ? this.onerror() : this.onload())); } },
    document: { createElement: () => { const cv = { getContext: () => ({ set fillStyle(v) { log.push('fill ' + v); }, fillRect: (...a) => log.push('rect ' + a.join(',')), drawImage: (i, x, y, w, h) => log.push('draw ' + w + 'x' + h) }),
      toBlob: (cb, type, q) => { log.push('blob ' + type + ' ' + q); cb(o.noBlob ? null : { size: 10, type }); }, toDataURL: (type, q) => { log.push('url ' + type + ' ' + q); return 'data:image/jpeg;base64,QUJD'; } }; return cv; } },
  };
  return { W, log };
}

test('PF_shrink: 1600 px on the long side, never enlarged; each screen keeps its quality; white under when asked; base64 for the ID and receipt paths', async () => {
  let f = fakeWin(); let b = await P.PF_shrink({}, { win: f.W, quality: 0.82 });
  assert.deepEqual(f.log, ['revoke', 'draw 1600x800', 'blob image/jpeg 0.82']); assert.equal(b.type, 'image/jpeg');
  f = fakeWin({ w: 300, h: 200 }); await P.PF_shrink({}, { win: f.W, white: true, quality: 0.8 });
  assert.deepEqual(f.log, ['revoke', 'fill #FFFFFF', 'rect 0,0,300,200', 'draw 300x200', 'blob image/jpeg 0.8']);
  f = fakeWin(); assert.deepEqual(await P.PF_shrink({}, { win: f.W, white: true, quality: 0.85, as: 'base64' }), { base64: 'QUJD', mime: 'image/jpeg' });
  f = fakeWin({ bad: true }); await assert.rejects(P.PF_shrink({}, { win: f.W }), /image/);
  f = fakeWin({ noBlob: true }); await assert.rejects(P.PF_shrink({}, { win: f.W }), /blob/);
  assert.equal(P.PF_err('image'), 'That picture could not be opened. Take it again.');
});

test('the screens use the shared pieces: Mark as Paid and Bills (toJpegBlob), staff claim, Add payment, Expenses, Cassy reply, ID scan', () => {
  assert.match(read('pay/pay-lib.js'), /function toJpegBlob\(file\) \{ return PF_shrink\(file, \{ quality: 0\.85 \}\); \}/);
  assert.match(read('pay/pay.js'), /function toJpeg\(file\) \{ return P\.PF_shrink\(file, \{ quality: 0\.82 \}\); \}/);
  const rp = read('record/R_payments.js');
  assert.match(rp, /function defaultShrink\(file\) \{ return window\.CSPay\.PF_shrink\(file, \{ white: true, quality: 0\.85, as: 'base64' \}\); \}/);
  assert.match(rp, /function checkFile\(f\) \{ return window\.CSPay\.PF_check\(f, \{ types: TYPES, max: MAX_BYTES \}\); \}/);
  const ex = read('expenses/E_expenses.js');
  assert.match(ex, /W\.CSPay\.PF_shrink\(file, \{ white: true, quality: 0\.8 \}\)/); assert.match(ex, /W\.CS\.PF_pickPair\(\{ cls: 'MN_photo'/);
  assert.match(read('app.js'), /window\.CSPay\.PF_shrink\(file, \{ white: true, quality: 0\.82, max: CS\.REPLY_MAX_EDGE \}\)/);
  assert.match(read('guest/guest.js'), /return CS\.PF_pickPair\(\{ camId: id \+ '-cam', libId: id/);
  assert.match(read('pay/C_admin.js'), /P\.PF_read\(sb, READ_MODE,/);
  for (const f of ['pay/pay.js', 'record/R_payments.js', 'expenses/E_expenses.js', 'app.js', 'pay/pay-lib.js']) {
    const n = (read(f).match(/\.toBlob\(|toDataURL\('image\/jpeg'/g) || []).length;
    assert.equal(n, f === 'pay/pay-lib.js' ? 2 : 0, f + ': no own JPEG shrink left');
  }
  assert.equal(P.PF_WORDS.open, 'That file could not be opened.');
  assert.equal(P.PF_check({ type: 'image/png', size: 11 * 1024 * 1024 }, { max: 10 * 1024 * 1024 }), 'That file is over 10 MB. Send a smaller photo or a screenshot.');
});
