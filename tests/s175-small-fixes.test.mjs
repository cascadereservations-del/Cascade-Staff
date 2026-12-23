// Staff 3.11.1. The two too-wide screens (System, the Edit list on Today) are held by the screen walk; this holds the version line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, boot, baseHandlers } from './_a_harness.mjs';
test('3.11.1: supplies has no More tab, so the version stands in the What\u2019s new row of its Today', async () => {
  const app = await boot({ role: 'supplies', hash: '#home', handlers: baseHandlers('supplies') });
  assert.ok(app.els['v-home'].innerHTML.includes('What changed in version ' + JSON.parse(read('package.json')).version));
});
