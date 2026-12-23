// UI Phase B1 (s85): Today. One primary button per role and day type; a sub-page marks no tab; shorter hero; owner tiles at 768.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, boot, baseHandlers, HOMEWITH, stayRow, ACCESS } from './_a_harness.mjs';

const TODAY = '2026-10-15';
const turnover = () => HOMEWITH([stayRow('Ana', '2026-10-12', TODAY), stayRow('Ben', TODAY, '2026-10-18')]);
const quiet = () => HOMEWITH([]);
const prim = (h) => [...h.matchAll(/data-primary="([a-z-]+)"/g)].map((m) => m[1]);
const home = async (role, home, extra) => { const app = await boot({ role, hash: '#home', handlers: baseHandlers(role, Object.assign({ staff_home_v1: home }, extra || {})) }); return app.els['v-home'].innerHTML; };

test('cleaner on a turnover day: one primary, Start cleaning, the existing checklist door', async () => {
  const h = await home('cleaner', turnover);
  assert.deepEqual(prim(h), ['start-cleaning']);
  assert.match(h, /<a class="btn btn-primary btn-block S7_go" data-primary="start-cleaning" href="[^"]+"[^>]*>Start cleaning<\/a>/); // 3.7.0: To do today
});

test('cleaner on a quiet day: no primary button, not the checklist', async () => {
  const h = await home('cleaner', quiet);
  assert.equal(prim(h).length, 0, '3.4.1: no turnover, no primary button'); assert.doesNotMatch(h, /data-primary="cleaning-fee"/);
});

test('owner (3.8.3): no primary button on the admin Today; Pay staff is a shortcut tile, and a waiting request is a row in Needs you', async () => {
  for (const day of [turnover, quiet]) { const h = await home('owner', day); assert.equal(prim(h).length, 0, 'the Turnover card that carried the primary button is gone'); assert.doesNotMatch(h, /start-cleaning/); }
  const ov = (extra) => baseHandlers('owner', Object.assign({ staff_home_v1: quiet }, extra));
  const mk = async (extra) => (await boot({ role: 'owner', hash: '#home', handlers: ov(extra)})).els['v-home'].innerHTML;
  const waiting = await mk({ staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [{ id: 'r1', status: 'requested' }] } }) });
  const none = await mk({ staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [{ id: 'r1', status: 'paid' }] } }) });
  assert.deepEqual(prim(none), []); assert.deepEqual(prim(waiting), []);
  for (const h of [waiting, none]) assert.match(h, /<a class="rowi AD_owed" href="#payex">[^]*?<span class="t">Pay and expenses<\/span>/); // 3.10.0 (board R6MTodayAdmin): the Pay staff tile is now the Pay and expenses row in the house list
  assert.match(waiting, /href="#payex">[^]*?<span class="AD_paychip">Pay<\/span>/); assert.doesNotMatch(none, /AD_paychip/);
  assert.match(waiting, /class="card glass F_span R6_pay" aria-label="Pay requests waiting"/); assert.doesNotMatch(none, /R6_pay|P_alert/); // 3.9.3 (board R6Today): the pay requests sit inside Needs you, first
});

test('owner primary rule in the source: pay request first, then the top attention item', () => {
  const s = read('app.js'), f = s.slice(s.indexOf('function A_primary'), s.indexOf('function A_turnoverCard'));
  assert.ok(f.indexOf('pay-staff') < f.indexOf('attn-open'));
  assert.match(f, /state\.payWait > 0/);
});

test('a sub-page marks no tab; Today, Calendar, Tasks and More still do', async () => {
  const s = read('app.js'); assert.match(s, /v === 'stock' \|\| v === 'manage' \|\| v === 'guests' \|\| v === 'inbox' \|\| v === 'limited' \|\| v === 'templates' \|\| v === 'supply' \|\| v === 'bills' \|\| v === 'expenses' \|\| v === 'money' \|\| v === 'messages' \|\| v === 'payex' \? '' : v/);
  const tabs = async (hash) => { const app = await boot({ role: 'owner', hash, handlers: baseHandlers('owner') }); return app.els.tabbar.innerHTML; };
  assert.doesNotMatch(await tabs('#stock'), /aria-current/);
  assert.match(await tabs('#home'), /aria-current="page"><span class="ico">[^]*Today/);
  assert.match(await tabs('#more'), /aria-current="page"[^>]*>[^]*More/);
});

test('css: hero shorter, primary 56 px, owner tiles from 48 rem', () => {
  const c = read('styles.css');
  assert.match(c, /#v-home \.A_hero \{ min-height: 9\.5rem;/); assert.match(c, /\.A_primary, \.A_card \.A_primary \{ min-height: 56px;/);
  assert.match(c, /@media \(min-width: 48rem\) \{\s*\.A_body > \.F_group\.A_tiles \{ column-span: all; \}[^]*grid-template-columns: repeat\(2/);
  const s = read('app.js'); assert.equal((s.match(/, true\) \+/g) || []).length >= 1, true); assert.match(s, /class="F_group' \+ \(tiles \? ' A_tiles' : ''\)/);
});

test('r2: the sign-out reset clears payWait so one sign-in never carries a pay count into the next', () => {
  const s = read('app.js'), i = s.indexOf('state.cleanDone = null; state.payWait = 0;');
  assert.ok(i > 0); assert.match(s.slice(s.lastIndexOf('function', i), i), /^function (H_)?[A-Za-z_]*[Rr]eset|^function \w+/);
});
