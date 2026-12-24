// Dec 23: the checklist counts a report as sent only on HTTP 2xx with ok:true from submit-cleaning.
// Any other answer (gateway 401 JSON with no ok, a worker limit, an HTML page) keeps the draft and shows the failure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8');

test('submit success needs resp.ok and data.ok === true', () => {
  assert.equal(src.includes('if (resp.ok && data.ok === true) {'), true);
  assert.equal(src.includes('if (data.ok !== false) {'), false, 'the old rule read an error without ok as sent');
});
