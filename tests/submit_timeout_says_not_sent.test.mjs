// Audit B4 S1: a submit that times out (or fails on the network) while the phone is online must say "not sent" and offer Retry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8');

test('a timeout while online says the report was not sent; "No signal" is only for an offline phone', () => {
  assert.equal(src.includes("const offline = !navigator.onLine;"), true);
  assert.equal(src.includes("setStatus(offline ? '📵 No signal — report saved. Will retry when connection returns.' : '⚠ Not sent. Your report is saved. Tap Retry.', 'error');"), true);
  assert.equal(src.includes("showToast(offline ? 'No signal — will retry automatically' : isOffline ? 'Not sent — tap Retry' : 'Submission failed — tap Retry', 'error', 5000);"), true);
});
