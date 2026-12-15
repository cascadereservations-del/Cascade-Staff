// v6 item 6 motion: transform and opacity only, 160 to 300 ms, the ease-out token, Reduce Motion turns each off or leaves a fade. Only existing elements move.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from './_a_harness.mjs';

const css = read('styles.css'), M = css.slice(css.indexOf('/* ---- v6 item 6 motion'), css.indexOf('/* Now and Next: the photo sits'));

test('the motion block animates transform and opacity only, never width, height, padding or margin', () => {
  assert.ok(M.length > 200);
  const props = [...M.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+/)[0]));
  for (const p of props) assert.ok(['opacity', 'transform'].includes(p), 'transition on ' + p);
  for (const k of M.matchAll(/@keyframes (M_\w+) \{([\s\S]*?)\}\s*(?=@|\.|\[|$)/g)) assert.doesNotMatch(k[2], /\b(width|height|padding|margin|top|left|background)\s*:/, k[1]);
  assert.doesNotMatch(M, /transition:[^;]*\b(width|height|padding|margin)\b/);
});

test('one-shot durations sit between 160 and 300 ms on the ease-out token; only the reading line loops, at the Motion board pace', () => {
  const ms = [...M.replace(/@media \(prefers-reduced-motion[\s\S]*$/, '').matchAll(/(\d+)ms/g)].map((m) => +m[1]).filter((n) => n >= 100);
  for (const n of ms) assert.ok(n >= 160 && n <= 300, n + 'ms');
  assert.match(M, /\.C_reading \{ animation: M_pulse 1\.6s ease-in-out infinite; \}/);
  assert.ok((M.match(/var\(--v5-ease-out\)/g) || []).length >= 10);
  assert.match(M, /\.M_shake \{ animation: shake 300ms/, 'the existing shake is reused');
  assert.equal((css.match(/@keyframes shake/g) || []).length, 1);
});

test('Reduce Motion: a fade or nothing for every moving element', () => {
  const r = M.slice(M.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(r, /\.M_in, \.M_pop, \.C_from\.M_rev \{ animation: M_fade 200ms linear both; \}/);
  assert.match(r, /\.M_ok > svg\.i, \[data-act="reply-copy"\] > svg\.i, \[data-act="reply-copy-recent"\] > svg\.i, \.M_shake, \.C_reading \{ animation: none; \}/);
  assert.match(r, /\.TC_box svg\.i, \.chk svg\.i \{ transform: none; transition: opacity 160ms linear; \}/);
  assert.match(r, /\.toast, \.toast\.on \{ transform: translate\(-50%, 0\); transition: opacity 200ms linear; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after \{ transition-duration: 1ms !important; animation-duration: 1ms !important;/, 'the global rule stays');
});

test('the hooks sit on existing elements: Saving, the done check, the From screenshot tags, the settle error and the Prepare count', () => {
  const c = read('pay/C_admin.js'), a = read('app.js');
  assert.match(c, /'<span class="M_in">Saving…<\/span>' : 'Mark as paid'/);
  assert.match(c, /<div class="okbox M_ok" role="status">/);
  assert.match(c, /'<span class="C_from' \+ \(f\.reveal \? ' M_rev' : ''\) \+ '"/);
  assert.match(c, /f\.reveal = false; S\.shake = false;/, 'each plays once');
  assert.equal((c.match(/S\.shake = true;/g) || []).length, 3, 'the three settle failures shake the error');
  assert.match(a, /M_replay\(s, 'M_pop'\)/);
  assert.match(read('lib.js') + a, /class="TC_box"/);
});
