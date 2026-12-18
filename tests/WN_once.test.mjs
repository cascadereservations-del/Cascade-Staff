// Staff 3.5.2, Dec 18 (owner: "the guide or tour should only show once and would stop showing when the user have completed... annoying if it shows on every open"):
// the What's new tour is once per phone and role, never again on a new app version, and an older per-version mark counts as seen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CS } from './_a_harness.mjs';

const mem = (o) => { const m = Object.assign({}, o); return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, key: (i) => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; }, m }; };

test('RC_tourKey has no app version in it, so a new release does not play the tour again', () => {
  assert.equal(CS.RC_tourKey('admin'), 'cs-wn-' + CS.RC_TOUR_ID + '-admin');
  assert.doesNotMatch(CS.RC_tourKey('admin'), /\d+\.\d+/);
});

test('RC_tourSeen: a fresh phone has not seen it; the new mark, or an old 3.5.1 mark for the same role, counts as seen', () => {
  assert.equal(CS.RC_tourSeen(mem({}), 'admin'), false);
  assert.equal(CS.RC_tourSeen(mem({ ['cs-wn-' + CS.RC_TOUR_ID + '-admin']: '1' }), 'admin'), true);
  assert.equal(CS.RC_tourSeen(mem({ 'cs-wn-3.5.1-admin': '1' }), 'admin'), true, 'seen on 3.5.1: not again on 3.5.2');
  assert.equal(CS.RC_tourSeen(mem({ 'cs-wn-3.4.99-cleaner': '1' }), 'admin'), false, 'another role on the same phone still gets its own tour');
  assert.equal(CS.RC_tourSeen(null, 'admin'), true, 'no storage: never shown, rather than shown on every open');
  assert.equal(CS.RC_tourSeen({ getItem() { throw new Error('blocked'); } }, 'admin'), true);
});

test('app.js: Today checks RC_tourSeen, and ending the tour (done, Skip or Escape) marks it seen', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(CS\.RC_tourSeen\(ls, role\(\)\)\) return;/);
  assert.doesNotMatch(app, /RC_tourKey\(CFG\.version/);
  assert.match(app, /function WN_end\(\) \{\n\s+if \(WN\.on\) \{ try \{ var ls0 = store\('localStorage'\); if \(ls0\) ls0\.setItem\(CS\.RC_tourKey\(role\(\)\), '1'\);/);
});
