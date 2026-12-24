// Staff 3.11.3: the date stands in the upper left of its box, clear of the guest's name, and five small faults on the Calendar tab. The walk (tests/walk.mjs) measures the overlap in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from './_a_harness.mjs';
const css = read('styles.css'), app = read('app.js');

test('calendar day: the date starts at the top left, the name sits at the bottom, a name may run over its own nights', () => {
  assert.match(css, /\.cal \.d \{ display: flex; align-items: flex-start; justify-content: flex-start;[^}]*overflow: visible; \}/);
  assert.match(css, /\.cal \.d \.A_tag \{ top: auto; bottom: 5px;/); assert.doesNotMatch(css, /\.cal \.d \.A_tag \{ top: 24px/);
  assert.match(app, /two && !\(nx\.arrive && !nx\.cont\) && !nx\.clash\.length \? ' two' : ''/, 'a one-night name never runs into the next guest\u2019s box');
});

test('one long note says "Show the whole note", several say how many', () => {
  const f = new Function(/function N_moreWord\(open, n\) \{[^\n]*?\}(?= \/\/)/.exec(app)[0] + '; return N_moreWord;')();
  assert.deepEqual([f(false, 1), f(true, 1), f(false, 9), f(true, 9)], ['Show the whole note', 'Show less', 'Show all 9 notes', 'Show fewer']);
  assert.equal((app.match(/N_moreWord\(/g) || []).length, 3, 'the card and its toggle use the same words');
});

test('the Expenses sheet handle is styled inside the Expenses sheet only: its file stays loaded and drew a second handle on the other sheets', () => {
  assert.doesNotMatch(read('expenses/E_expenses.css'), /^\.E_grab/m); assert.match(read('expenses/E_expenses.css'), /^\.E_sheet \.E_grab \{/m);
});
