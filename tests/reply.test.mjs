import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const CS = createRequire(import.meta.url)('../lib.js');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('role gate (s82 decision 5): every signed-in staff role drafts replies; nothing and a stranger do not; the guest-details uploader stays owner and admin', () => {
  for (const r of ['owner', 'admin', 'cleaner', 'inspector', 'maintenance', 'finance']) assert.equal(CS.canDraftReply(r), true, r);
  for (const r of ['guest', '', null, undefined]) assert.equal(CS.canDraftReply(r), false, String(r));
  for (const r of ['owner', 'admin']) assert.equal(CS.canAddGuestDetails(r), true); for (const r of ['cleaner', 'finance', null]) assert.equal(CS.canAddGuestDetails(r), false);
});

test('shrink: longest edge capped at 1600, aspect kept, small pictures untouched, never zero', () => {
  assert.deepEqual(CS.shrinkSize(3200, 1600), { w: 1600, h: 800 });
  assert.deepEqual(CS.shrinkSize(1170, 2532), { w: 739, h: 1600 }); // a phone screenshot
  assert.deepEqual(CS.shrinkSize(1600, 1600), { w: 1600, h: 1600 });
  assert.deepEqual(CS.shrinkSize(800, 600), { w: 800, h: 600 });
  assert.deepEqual(CS.shrinkSize(100000, 10), { w: 1600, h: 1 });
  assert.deepEqual(CS.shrinkSize(0, 0), { w: 1, h: 1 });
  for (const [w, h] of [[4032, 3024], [1170, 2532], [5000, 700], [700, 5000]]) {
    const z = CS.shrinkSize(w, h);
    assert.ok(Math.max(z.w, z.h) <= 1600);
    assert.ok(Math.abs(z.w / z.h - w / h) / (w / h) < 0.01, 'aspect ' + w + 'x' + h);
  }
});

test('problems before sending: empty, too long, no screenshot', () => {
  assert.match(CS.replyProblem({ mode: 'text', text: '   ' }), /Paste what the guest sent/);
  assert.match(CS.replyProblem({ mode: 'text', text: 'x'.repeat(4001) }), /4,000/);
  assert.equal(CS.replyProblem({ mode: 'text', text: 'x'.repeat(4000) }), '');
  assert.equal(CS.replyProblem({ mode: 'text', text: ' Hello ' }), '');
  assert.match(CS.replyProblem({ mode: 'image', image: null }), /screenshot/);
  assert.equal(CS.replyProblem({ mode: 'image', image: { base64: 'QUJD', mime: 'image/jpeg' } }), '');
});

test('body: text sends text only, image sends image only, name is null when empty, platform defaults to messenger', () => {
  const t = CS.replyBody({ mode: 'text', text: '  Is the pool open?  ', guestName: ' Ana ', platform: 'airbnb' });
  assert.deepEqual(t, { text: 'Is the pool open?', guest_name: 'Ana', platform: 'airbnb' });
  assert.equal('image' in t, false);
  const i = CS.replyBody({ mode: 'image', image: { base64: 'QUJD', mime: 'image/jpeg' }, text: 'left over', guestName: '' });
  assert.deepEqual(i, { image: { base64: 'QUJD', mime: 'image/jpeg' }, guest_name: null, platform: 'messenger' });
  assert.equal('text' in i, false);
  assert.equal(CS.replyBody({ mode: 'text', text: 'hi', platform: 'whatsapp' }).platform, 'messenger');
  assert.equal(CS.replyBody({ mode: 'text', text: 'hi', guestName: 'n'.repeat(200) }).guest_name.length, 80);
});

test('every error code gets its own warm sentence: no raw code, no exclamation mark, no Unfortunately', () => {
  const cases = [[400, 'empty'], [400, 'both'], [400, 'too_long'], [400, 'bad_image'], [400, 'bad_json'], [401, 'invalid_or_expired_session'], [403, 'staff_access_denied'],
    [413, 'image_too_large'], [422, 'no_guest_message'], [502, 'draft_failed']];
  const seen = new Set();
  for (const [status, code] of cases) {
    const s = CS.replyErrorText(status, code);
    assert.ok(s.length > 20 && /[.]$/.test(s), code);
    assert.ok(!s.includes('_'), 'raw code leaked: ' + code);
    assert.ok(!/!|unfortunately/i.test(s), code);
    seen.add(s);
  }
  assert.equal(seen.size, cases.length, 'one distinct sentence per code');
  assert.equal(CS.replyErrorText(403, 'staff_access_denied'), 'Only owner and admin accounts can draft guest replies.');
  assert.match(CS.replyErrorText(0, 'network'), /No connection/);
  assert.match(CS.replyErrorText(0, undefined), /No connection/); // fetch threw: status 0
  assert.equal(CS.replyErrorText(403, undefined), CS.replyErrorText(403, 'staff_access_denied')); // status alone is enough
  assert.equal(CS.replyErrorText(502, 'something_new'), CS.replyErrorText(502, 'draft_failed'));
  assert.match(CS.replyErrorText(500, 'boom'), /Try again/);
});

test('a 200 body becomes what the screen draws; a wrong shape is null', () => {
  const ok = { ok: true, guest_name: 'Ana', platform: 'airbnb', guest_text: 'Is breakfast included?', header: 'Two options', replies: ['One', 'Two', 'Three'] };
  assert.deepEqual(CS.replyResult(ok), { guestName: 'Ana', platform: 'airbnb', guestText: 'Is breakfast included?', header: 'Two options', replies: ['One', 'Two', 'Three'], options: [{ label: '', text: 'One' }, { label: '', text: 'Two' }, { label: '', text: 'Three' }] }, 'an older server: replies become unlabelled options, up to three');
  const opt = CS.replyResult({ ok: true, replies: ['Old'], options: [{ label: 'Short', text: 'A' }, { label: 'Warm', text: 'B' }, { label: 'With details', text: 'C' }, { label: 'x', text: 'D' }, { label: 'bad' }] });
  assert.deepEqual(opt.options.map((o) => o.label), ['Short', 'Warm', 'With details']); assert.deepEqual(opt.replies, ['A', 'B', 'C'], 'options win over replies; at most three');
  assert.deepEqual(CS.replyResult({ ok: true, draft: 'Only one' }).options, [{ label: '', text: 'Only one' }], 'the single draft still draws');
  assert.equal(CS.replyResult({ ...ok, guest_name: null }).guestName, '');
  assert.equal(CS.replyResult({ ...ok, platform: 'x' }).platform, 'messenger');
  for (const bad of [null, {}, { ok: false }, { ok: true }, { ok: true, replies: [] }, { ok: true, replies: ['  ', 3] }]) assert.equal(CS.replyResult(bad), null);
});

test('clamp keeps the guest text short and on one line', () => {
  assert.equal(CS.clampText('a\n\n  b   c', 50), 'a b c');
  const c = CS.clampText('word '.repeat(100), 280);
  assert.ok(c.length <= 280 && c.endsWith('…'));
});

test('wiring: the reply view is gated by role in the route, the home and More rows, and posts to the function with a bearer token', () => {
  const app = read('app.js'), html = read('index.html'), sw = read('sw.js');
  assert.match(app, /if \(v === 'reply' && !canReply\(\)\) v = 'home'/);
  assert.equal((app.match(/canReply\(\) \? row\(/g) || []).length, 2, 'the admin home and More (3.7.0: off the staff Today)');
  assert.match(app, /\/functions\/v1\/guest-reply-draft'.*Authorization: 'Bearer ' \+ token/);
  assert.match(html, /id="v-reply"/);
  assert.match(app, /VIEWS = \[[^\]]*'reply'/);
  // the service worker never touches a POST or a function call
  assert.match(sw, /request\.method !== 'GET'\) return/);
  assert.match(sw, /'\/functions\/v1\/'/);
});

// DOM shim: run the Cassy reply section of app.js against a stub page and read back the HTML it would draw.

// s140: opts.demo = the demo (no read); opts.rows = what app_settings answers ({ error } or { data }); the read resolves on the next tick.
function replyHarness(opts) {
  const o = opts || {}, asked = [];
  const sb = { from: (tbl) => ({ select: (cols) => ({ in: (col, keys) => { asked.push([tbl, cols, col, keys.join()]); return Promise.resolve(o.rows || { data: [], error: null }); } }) }) };
  const app = read('app.js').replace(/\r\n/g, '\n'), a = app.indexOf('var RP_NAME'), b = app.indexOf('// ---------------------------------------------------------------- More');
  assert.ok(a > 0 && b > a, 'reply section found');
  const els = { 'rp-body': { innerHTML: '' }, 'rp-live': { textContent: '' } };
  const ctx = { CS, esc: CS.esc, ICON: (n) => '[' + n + ']', appbar: () => '<hdr/>', $: (id) => els[id] || null, state: { reply: null }, current: 'reply', DEMO: !!o.demo, sb,
    window: { scrollTo() {} }, document: { querySelector: () => null }, navigator: {}, setTimeout, clearTimeout, console };
  vm.createContext(ctx); vm.runInContext(app.slice(a, b), ctx);
  return { els, asked, run: (code) => vm.runInContext(code, ctx) };
}
const HOSTILE = '<img src=x onerror=alert(1)>';

test('render: a hostile reply, guest text, header, name and file name are drawn escaped, never as markup', () => {
  const h = replyHarness();
  h.run("renderReply(); state.reply.step='done'; state.reply.result=CS.replyResult({ ok: true, guest_name: " + JSON.stringify(HOSTILE) + ", platform: 'airbnb', guest_text: " + JSON.stringify(HOSTILE) + ", header: " + JSON.stringify(HOSTILE) + ", replies: [" + JSON.stringify(HOSTILE) + ", '<script>alert(2)</script>'] }); renderReply('heading')");
  const html = h.els['rp-body'].innerHTML;
  assert.ok(!/<img|<script/i.test(html), 'no live tag from the data: ' + html);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;') && html.includes('&lt;script&gt;alert(2)&lt;/script&gt;'));
  h.run("state.reply.step='form'; state.reply.mode='image'; state.reply.imageName=" + JSON.stringify(HOSTILE) + "; state.reply.image={base64:'QQ==',mime:'image/jpeg'}; state.reply.name=" + JSON.stringify('"><' + 'img src=x>') + "; renderReply()");
  assert.ok(!/<img/i.test(h.els['rp-body'].innerHTML));
  assert.ok(!/ value="[^"]*"><img/i.test(h.els['rp-body'].innerHTML), 'name cannot break out of the attribute');
});

test('render: Write the reply is disabled while the screenshot shrinks; a 401 offers Sign out; other errors do not', () => {
  const h = replyHarness();
  h.run("renderReply(); state.reply.step='form'; state.reply.mode='image'; state.reply.shrinking=true; renderReply()");
  assert.match(h.els['rp-body'].innerHTML, /data-act="reply-send" disabled/);
  assert.match(h.els['rp-body'].innerHTML, /Preparing the screenshot/);
  h.run("state.reply.shrinking=false; state.reply.err=CS.replyErrorText(401,'invalid_or_expired_session'); state.reply.signout=true; renderReply('error')");
  assert.match(h.els['rp-body'].innerHTML, /id="rp-err" role="alert"[^>]*>.*data-act="signout">Sign out</s);
  assert.doesNotMatch(h.els['rp-body'].innerHTML, /data-act="reply-send" disabled/);
  h.run("state.reply.err=CS.replyErrorText(502,'draft_failed'); state.reply.signout=false; renderReply('error')");
  assert.doesNotMatch(h.els['rp-body'].innerHTML, /data-act="signout"/);
});

test('wiring: sign-out clears the drawn view, #reply survives a reload, transparent PNGs are filled white, the live region is persistent', () => {
  const app = read('app.js'), html = read('index.html');
  assert.match(app, /\/\^#\(home\|calendar\|tasks\|payrates\|reply\|ask\|more\|hub\|weather\|stock\|staffqr\|pricing\|manage\|guests\|inbox\|limited\|templates\|notices\|search\|unlock\|kpis\|supply\|bills\|expenses\|money\|messages\|system\|analytics\|stay\|reports\|payex\|help\|bookings\)\//); // 3.10.0: Help and Bookings survive a reload too
  assert.match(app, /state\.reply = null; var rb = \$\('rp-body'\); if \(rb\) rb\.innerHTML = ''/);
  assert.match(app, /window\.CSPay\.PF_shrink\(file, \{ white: true, quality: 0\.82, max: CS\.REPLY_MAX_EDGE \}\)/, 'v7 streamline: the shared shrink, white under');
  assert.match(read('pay/pay-lib.js'), /if \(o\.white\) \{ cx\.fillStyle = '#FFFFFF'; cx\.fillRect\(0, 0, z\.w, z\.h\); \}\s*cx\.drawImage/);
  assert.match(html, /id="v-reply"><div class="sr" id="rp-live" role="status" aria-live="polite"><\/div><div id="rp-body">/);
});

// s140: the Wi-Fi row is read with the staff session, never from the public files
const tick = () => new Promise((r) => setTimeout(r, 0));
const wifiRowOf = (html) => (/<b>Wi-Fi details \(booked guests\)<\/b>.*?<\/div>/.exec(html) || [''])[0];
test('s140: the demo shows a placeholder, has no Copy for Wi-Fi, and never asks the server', async () => {
  const h = replyHarness({ demo: true });
  h.run('rpLoadWifi(); renderReply()'); await tick();
  const row = wifiRowOf(h.els['rp-body'].innerHTML);
  assert.match(row, /Shown after sign-in/); assert.doesNotMatch(row, /<button/); assert.equal(h.asked.length, 0);
});
test('s140: a signed-in phone loads the Wi-Fi line once, shows Copy, and adds it to a draft only when loaded', async () => {
  const h = replyHarness({ rows: { data: [{ key: 'wifi_ssid', value: 'zz-net' }, { key: 'wifi_password', value: 'zz-<pass>' }], error: null } });
  h.run('rpLoadWifi(); renderReply()');
  assert.match(wifiRowOf(h.els['rp-body'].innerHTML), /Loading…/); assert.doesNotMatch(wifiRowOf(h.els['rp-body'].innerHTML), /<button/);
  assert.equal(h.run("CS.withLinks('Hi.', ['wifi'], rpExtra())"), 'Hi.', 'not loaded yet: left out');
  await tick();
  const row = wifiRowOf(h.els['rp-body'].innerHTML);
  assert.match(row, /Network zz-net, password zz-&lt;pass&gt;/, 'drawn escaped, after the read re-renders the pick screen');
  assert.match(row, /data-act="copy" data-copy="Network zz-net, password zz-&lt;pass&gt;"/);
  assert.equal(h.run("CS.withLinks('Hi.', ['wifi'], rpExtra())"), 'Hi.\n\nWi-Fi: Network zz-net, password zz-<pass>');
  h.run('rpLoadWifi()'); await tick();
  assert.deepEqual(h.asked, [['app_settings', 'key,value', 'key', 'wifi_ssid,wifi_password,house_address,house_area']], 'one read (3.9.0: the address lines come with it); a loaded line is not read again');
});
test('s140: a refused or half-empty read says Could not load with Retry, and Retry reads again', async () => {
  for (const rows of [{ data: null, error: { code: '42501' } }, { data: [{ key: 'wifi_ssid', value: 'zz-net' }], error: null }, { data: [{ key: 'wifi_ssid', value: 'zz-net' }, { key: 'wifi_password', value: { a: 1 } }], error: null }]) {
    const h = replyHarness({ rows });
    h.run('rpLoadWifi(); renderReply()'); await tick();
    const row = wifiRowOf(h.els['rp-body'].innerHTML);
    assert.match(row, /Could not load/); assert.match(row, /data-act="wifi-retry"/); assert.doesNotMatch(row, /data-act="copy"/);
    h.run('rpLoadWifi(true)'); await tick(); assert.equal(h.asked.length, 2);
  }
});
test('s140: a read that lands while a reply is being written or typed does not redraw the screen', async () => {
  const h = replyHarness({ rows: { data: [{ key: 'wifi_ssid', value: 'zz-net' }, { key: 'wifi_password', value: 'zz-pass' }], error: null } });
  h.run("renderReply(); state.reply.step='form'; renderReply(); rpLoadWifi()");
  h.els['rp-body'].innerHTML = 'UNTOUCHED'; await tick();
  assert.equal(h.els['rp-body'].innerHTML, 'UNTOUCHED');
});
