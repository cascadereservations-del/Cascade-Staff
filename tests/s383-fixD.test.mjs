// Staff 3.8.3 fix D: laundry From the house group, Reports still owed row (only when owed; 3.11.13: rows of the not-sent card), desktop Refresh button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { read, boot, baseHandlers } from './_a_harness.mjs';
const require = createRequire(import.meta.url);

test('laundry Today: From the house has Notices, What\u2019s new and Contact admin handlers', async () => {
  const app = await boot({ role: 'laundry', hash: '#home', handlers: baseHandlers('laundry') }); await app.flush();
  const h = app.els['v-home'].innerHTML, g = /aria-label="From the house"[^]*?<\/nav>/.exec(h);
  assert.ok(g, 'group drawn'); assert.match(g[0], /href="#calendar\/notices"/); assert.match(g[0], /data-act="whatsnew"/);
  assert.ok(h.indexOf('From the house') < h.indexOf('data-act="signout"'), 'above Sign out');
  const dm = await boot({ role: 'laundry', hash: '#home', demo: true, handlers: baseHandlers('laundry') }); await dm.flush(); assert.match(/aria-label="From the house"[^]*?<\/nav>/.exec(dm.els['v-home'].innerHTML)[0], /data-act="contact-open"/); // demo carries a contact number
});

const owedToday = async (owed) => {
  const N = require('../pay/C_paid-notice.js');
  const app = await boot({ role: 'cleaner', hash: '#home', winInit: (w) => { w.C_PaidNotice = N; },
    handlers: baseHandlers('cleaner', { staff_pay_candidates_v1: () => ({ error: null, data: { ok: true, reports_owed: owed, missing_reports: [] } }) }) });
  await app.flush(); await app.flush(); return app.els['v-home'].innerHTML;
};
test('Reports still owed: no card of its own since 3.11.13 (owner 25 Dec); its dates are rows of the "not sent yet" card, none when nothing is owed', async () => {
  const h = await owedToday([{ date: '2026-10-14', ref: 'R1', status: 'paid' }, { date: '2026-10-11', ref: 'R1', status: 'paid' }]);
  assert.doesNotMatch(h, /S94_owed|Reports still owed|C_notice|Thank|[Pp]aid ahead/);
  assert.match(h, /2 cleaning reports are not sent yet/);
  assert.doesNotMatch(await owedToday([]), /S94_owed|Reports still owed|S_miss/);
});

test('refresh: the admin hero Refresh button shows only with a mouse; "pull down" only on touch (CSS media, no UA sniffing)', () => {
  const css = read('styles.css');
  assert.match(css, /\.A_rfdesk \{ display: none; \}/); assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) \{ \.A_rfdesk \{ display: inline-flex; \} \.A_ptrcap \{ display: none; \} \}/);
  assert.doesNotMatch(read('app.js').match(/function A_hero[^]*?function /)[0], /userAgent/);
});
