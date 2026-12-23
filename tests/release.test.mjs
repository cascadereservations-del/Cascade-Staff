// The version is written in four places. This is the only test that reads it: a release changes the four, and no other test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('release: package.json and app.js carry the same version; sw.js and app.js the same shell', () => {
  const app = read('app.js'), version = JSON.parse(read('package.json')).version;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(/\n\s*version: '([^']+)'/.exec(app)[1], version);
  const shell = /const CACHE_NAME = '([^']+)'/.exec(read('sw.js'))[1];
  assert.match(shell, /^cs-shell-v\d+$/);
  assert.equal(/var PC_SHELL = '([^']+)'/.exec(app)[1], shell);
});
