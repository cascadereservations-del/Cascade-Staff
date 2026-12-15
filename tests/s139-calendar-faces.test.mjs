// 3.4.89 (owner 2026-12-15): the Calendar Now and Next cards showed an empty face circle while Today showed the photo.
// renderCalendar loaded the big ID card (loadIdPhotos) but never the faces (A_loadFaces), which only Today called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const app = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app.js'), 'utf8');

test('s139: renderCalendar loads the guest faces like Today does', () => {
  const i = app.indexOf('function renderCalendar()'), j = app.indexOf('\n  function ', i + 10);
  const body = app.slice(i, j);
  assert.ok(i > 0 && j > i);
  assert.match(body, /A_loadFaces\(el\)/);
  assert.match(body, /loadIdPhotos\(el\)/);
});
