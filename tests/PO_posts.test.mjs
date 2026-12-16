// 3.4.93 (s137): the Posts screen (#posts), owner and admin only. Every caption, name and link here is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const tick = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

class FakeEl { constructor() { this.html = ''; this.l = {}; } set innerHTML(v) { this.html = String(v); } get innerHTML() { return this.html; } addEventListener(t, f) { (this.l[t] ||= []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] || []).filter((x) => x !== f); } querySelector() { return null; } }
const NOW = Date.parse('2026-12-16T02:00:00Z'); // Wed 16 Dec, 10 AM Manila
const P = (o) => Object.assign({ id: 'p1', kind: 'feature', kind_label: 'Room feature', photo_key: 'living-room', image_url: 'https://example.org/living-room.jpg', caption: 'Slow mornings and warm light.', hashtags: ['#CascadeHideaway', '#GenSan'], status: 'draft', publish_at: '2026-12-16T10:00:00Z', approved_at: null, approved_by_name: null, ig_permalink: null, fb_post_id: null, error: null }, o || {});
const LIST = (o) => Object.assign({ ok: true, publish_live: false, to_approve: [P()], scheduled: [P({ id: 'p2', status: 'approved', approved_by_name: 'Sample Owner', publish_at: '2026-12-23T10:00:00Z' }), P({ id: 'p3', status: 'failed', error: 'OAuthException 190 token expired' })],
  posted: [P({ id: 'p4', kind: 'tip', status: 'published', publish_at: '2026-12-09T10:00:00Z', ig_permalink: 'https://www.instagram.com/p/sample/', fb_post_id: 'f1' }), P({ id: 'p5', kind: 'guest_love', status: 'skipped', publish_at: '2026-12-02T10:00:00Z' })],
  coming_up: [{ week_start: '2026-12-21', kind: 'tip' }, { week_start: '2026-12-28', kind: 'guest_love' }] }, o || {});

const boot = (rpc, opts = {}) => {
  const win = {}, ctx = { window: win, console, Date, Promise, JSON, Math, Number, String, Array, Object, RegExp, isFinite, setTimeout }; vm.createContext(ctx); vm.runInContext(read('posts/PO_posts.js'), ctx);
  const calls = [], toasts = [], client = { rpc: (n, a) => { calls.push([n, a]); return Promise.resolve(rpc(n, a)); } }, el = new FakeEl();
  win.PO_Posts._setClock(() => NOW); win.PO_Posts.reset();
  win.PO_Posts.mount(el, Object.assign({ client, role: 'owner', sub: '', propertyId: 'prop-1', toast: (t) => toasts.push(t) }, opts));
  const fire = async (type, target) => { (el.l[type] || []).forEach((f) => f({ target })); await tick(); };
  const click = (act, id, v) => { const t = { getAttribute: (k) => ({ 'data-po': act, 'data-id': id ?? null, 'data-v': v ?? null })[k] ?? null }; t.closest = () => t; return fire('click', t); };
  const type = (id, value) => fire('input', { id, value });
  return { PO: win.PO_Posts, el, calls, toasts, click, type, text: () => el.html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ') };
};
const ok = (d) => ({ data: d, error: null });
const plain = (v) => JSON.parse(JSON.stringify(v)); // the module runs in its own realm
const world = (extra = {}) => (n, a) => (extra[n] ? extra[n](a) : n === 'social_posts_list_v1' ? ok(LIST()) : ok({ ok: true, post: P() }));

test('PO render: the To approve card matches the mockup, then Coming up', async () => {
  const t = boot(world()); await tick();
  assert.deepEqual(plain(t.calls[0]), ['social_posts_list_v1', { p_property_id: 'prop-1' }]);
  const x = t.text();
  assert.match(x, /To approve 1 Scheduled Posted/);
  assert.match(x, /This week: room feature/); assert.match(x, /Slow mornings and warm light\./); assert.match(x, /#CascadeHideaway #GenSan/);
  assert.match(x, /Instagram, then the Facebook Page\. Wed 16 Dec, 6 PM/);
  assert.match(x, /Approve Edit Skip/); assert.match(t.el.html, /<img src="https:\/\/example\.org\/living-room\.jpg" alt="Living room photo"/);
  assert.match(x, /Coming up Stay tip Drafts Mon 21 Dec Guest love Drafts Mon 28 Dec/);
  assert.match(t.el.html, /class="chip PO_tab" type="button" data-po="tab" data-v="approve" aria-pressed="true"/);
  assert.ok(x.indexOf('Approve') < x.indexOf('Coming up'));
});

test('PO tabs: Scheduled shows the approved and failed cards, Posted shows the Instagram link and greys a skipped row', async () => {
  const t = boot(world()); await tick();
  await t.click('tab', null, 'scheduled'); let x = t.text();
  assert.match(t.el.html, /data-v="scheduled" aria-pressed="true"/); assert.ok(!/Coming up/.test(x), 'Coming up stays on To approve');
  assert.match(x, /Instagram, then the Facebook Page\. Wed 23 Dec, 6 PM Approved by Sample Owner/); assert.match(x, /Edit Undo approval/);
  assert.match(x, /needs to be connected again\. Retry/, 'a failed post says the error in plain words, with Retry'); assert.ok(!/OAuthException|190|token/.test(x), 'never the raw Meta error');
  await t.click('tab', null, 'posted'); x = t.text();
  assert.match(t.el.html, /<a class="PO_link" href="https:\/\/www\.instagram\.com\/p\/sample\/" target="_blank" rel="noopener noreferrer">View on Instagram<\/a>/);
  assert.match(x, /Stay tip Posted Wed 9 Dec, 6 PM View on Instagram/);
  assert.match(t.el.html, /<div class="PO_up PO_off"><span class="PO_upt"><span>Guest love<\/span><span class="PO_s">Skipped\. Was set for Wed 2 Dec, 6 PM/);
  await t.click('tab', null, 'bogus'); assert.match(t.el.html, /data-v="posted" aria-pressed="true"/, 'an unknown tab changes nothing');
  assert.equal(t.calls.length, 1, 'tabs read nothing new');
});

test('PO stuck: a post left posting says so with Retry; a fresh one says Posting now with no button', async () => {
  const list = LIST({ scheduled: [P({ id: 'p6', status: 'publishing', stuck: true }), P({ id: 'p7', status: 'publishing' })] });
  const t = boot(world({ social_posts_list_v1: () => ok(list) })); await tick();
  await t.click('tab', null, 'scheduled'); const x = t.text();
  assert.match(x, /Posting stopped partway\. Retry carries on without posting twice\. Retry/);
  assert.match(x, /Posting now\./);
  assert.equal((t.el.html.match(/data-po="retry"/g) || []).length, 1, 'only the stuck post has Retry');
  await t.click('retry', 'p6'); assert.deepEqual(plain(t.calls[1]), ['social_post_decide_v1', { p_id: 'p6', p_action: 'retry' }]);
});

test('PO publish_live false: every approved card says it waits for the Instagram link; true removes the line', async () => {
  const t = boot(world()); await tick(); await t.click('tab', null, 'scheduled');
  assert.match(t.text(), /Approved by Sample Owner Waits for the Instagram link/); assert.equal(t.PO.WAITS, 'Waits for the Instagram link');
  const two = (o) => LIST({ scheduled: [P({ id: 'a', status: 'approved' }), P({ id: 'b', status: 'approved' })], ...o });
  const f = boot(world({ social_posts_list_v1: () => ok(two()) }), { sub: 'scheduled' }); await tick();
  assert.equal((f.el.html.match(/Waits for the Instagram link/g) || []).length, 2);
  const live = boot(world({ social_posts_list_v1: () => ok(two({ publish_live: true })) }), { sub: 'scheduled' }); await tick();
  assert.ok(!/Waits for the Instagram link/.test(live.el.html));
});

test('PO edit: saving an approved post says it needs approval again and moves to To approve; a draft says Saved', async () => {
  const t = boot(world()); await tick(); await t.click('tab', null, 'scheduled');
  await t.click('edit', 'p2'); assert.match(t.el.html, /role="dialog" aria-modal="true" aria-labelledby="PO_sh_t"/); assert.match(t.el.html, /<div class="PO_main" inert>/);
  assert.match(t.el.html, /<textarea class="ta PO_ta" id="PO_cap" maxlength="2200">Slow mornings and warm light\.<\/textarea>/); assert.match(t.text(), /29 \/ 2,200/);
  assert.match(t.el.html, /<option value="2026-12-23" selected>Wed 23 Dec<\/option>/); assert.match(t.el.html, /<option value="18:00" selected>6 PM<\/option>/);
  assert.match(t.el.html, /<option value="2026-12-30">Wed 30 Dec<\/option><\/select>/, 'fourteen days ahead is the last day');
  await t.type('PO_cap', 'A new caption.'); await t.type('PO_tg', '#CascadeHideaway StaycationPH');
  await t.click('save');
  const s = t.calls.find((c) => c[0] === 'social_post_save_v1'); assert.ok(s);
  assert.deepEqual(plain(s[1]), { p_id: 'p2', p_caption: 'A new caption.', p_hashtags: ['#CascadeHideaway', '#StaycationPH'], p_publish_at: '2026-12-23T10:00:00.000Z' });
  assert.deepEqual(t.toasts, ['Saved. It needs approval again.']); assert.ok(!/role="dialog"/.test(t.el.html), 'the sheet closed');
  assert.match(t.el.html, /data-v="approve" aria-pressed="true"/); assert.equal(t.calls.filter((c) => c[0] === 'social_posts_list_v1').length, 2, 'the list is read again');
  const d = boot(world()); await tick(); await d.click('edit', 'p1'); await d.click('save'); assert.deepEqual(d.toasts, ['Saved.']);
});

test('PO edit: a bad hashtag or a past time stops before the server; a server reason is said in plain words', async () => {
  const t = boot(world()); await tick(); await t.click('edit', 'p1');
  await t.type('PO_tg', '#good bad-tag'); await t.click('save');
  assert.ok(!t.calls.some((c) => c[0] === 'social_post_save_v1')); assert.match(t.text(), /Use up to 12 hashtags/);
  await t.type('PO_tg', '#ok'); await t.type('PO_day', '2026-12-16'); await t.type('PO_tm', '08:00'); await t.click('save');
  assert.ok(!t.calls.some((c) => c[0] === 'social_post_save_v1')); assert.match(t.text(), /Pick a time in the next 14 days\./);
  const r = boot(world({ social_post_save_v1: () => ok({ ok: false, reason: 'locked' }) })); await tick(); await r.click('edit', 'p1'); await r.click('save');
  assert.match(r.text(), /This post can no longer be changed/); assert.match(r.el.html, /role="dialog"/, 'the sheet stays open with the typing'); assert.deepEqual(r.toasts, []);
});

test('PO decide: Approve, Skip, Undo approval and Retry send one action each and read the list again', async () => {
  const t = boot(world({ social_post_decide_v1: (a) => ok({ ok: true, post: P({ id: a.p_id, status: 'approved' }) }) })); await tick();
  await t.click('approve', 'p1'); assert.deepEqual(plain(t.calls.find((c) => c[0] === 'social_post_decide_v1')[1]), { p_id: 'p1', p_action: 'approve' });
  assert.equal(t.toasts[0], 'Approved. It posts Wed 16 Dec, 6 PM.');
  for (const a of ['skip', 'unapprove', 'retry']) await t.click(a, 'p1');
  assert.deepEqual(t.calls.filter((c) => c[0] === 'social_post_decide_v1').map((c) => c[1].p_action), ['approve', 'skip', 'unapprove', 'retry']);
  assert.equal(t.calls.filter((c) => c[0] === 'social_posts_list_v1').length, 5);
  const no = boot(world({ social_post_decide_v1: () => ok({ ok: false, reason: 'not_authorized' }) })); await tick(); await no.click('approve', 'p1');
  assert.match(no.text(), /Only an owner or admin can do this\./); assert.deepEqual(no.toasts, []);
});

test('PO hidden for non-owners: no row on More, no route, no read, and a server refusal says so', async () => {
  for (const role of ['cleaner', 'finance', 'laundry', 'inspector', 'staff', undefined]) {
    const t = boot(world(), { role }); await tick(); assert.deepEqual(t.calls, [], String(role)); assert.match(t.text(), /Not available for your role/);
  }
  const app = read('app.js'), flat = app.replace(/\s+/g, ' ');
  assert.ok(flat.includes("(M_mgr() ? row({ icon: 'image', title: 'Posts', sub: 'Approve the weekly Instagram and Facebook post', href: '#posts' }) : '')"), 'one More row, owner and admin only');
  assert.equal((app.match(/href: '#posts'/g) || []).length, 1, 'one entry, no new tab');
  assert.match(app, /posts: {3}\{ src: 'posts\/PO_posts\.js', {3}css: 'posts\/PO_posts\.css', {3}global: 'PO_Posts', {2}title: 'Posts', roles: \['owner', 'admin'\] \}/);
  const d = boot(world({ social_posts_list_v1: () => ok({ ok: false, reason: 'not_authorized' }) })); await tick(); assert.match(d.text(), /Not available for your role/); assert.ok(!/To approve/.test(d.text()));
  const m = boot(world({ social_posts_list_v1: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) })); await tick(); assert.match(m.text(), /Not available yet/);
});

test('PO ?demo: the mockup example, in memory only, with the demo note on every write', async () => {
  const t = boot(() => { throw new Error('no network in the demo'); }, { demo: true, client: null }); await tick();
  const x = t.text();
  assert.match(x, /To approve 1/); assert.match(x, /This week: room feature/); assert.match(x, /Living room photo/); assert.ok(!/<img /.test(t.el.html), 'the demo loads no picture');
  assert.match(x, /Slow mornings, warm light, and coffee that tastes better here\. Your hideaway in General Santos is ready when you are\./);
  assert.match(x, /#CascadeHideaway #GenSan #StaycationPH Instagram, then the Facebook Page\. Wed 16 Dec, 6 PM Approve Edit Skip/);
  assert.match(x, /Coming up Stay tip Drafts Mon 21 Dec Guest love Drafts Mon 28 Dec/);
  await t.click('approve', 'demo-post-1'); assert.match(t.toasts[0], /^Approved\. It posts Wed 16 Dec, 6 PM\. Demo: nothing was saved$/);
  await t.click('tab', null, 'scheduled'); assert.match(t.text(), /Approved by Demo Owner Waits for the Instagram link/);
  await t.click('edit', 'demo-post-1'); await t.click('save'); assert.equal(t.toasts[1], 'Saved. It needs approval again. Demo: nothing was saved');
  await t.click('tab', null, 'posted'); assert.match(t.text(), /View on Instagram/); assert.match(t.text(), /Skipped/);
  assert.equal(t.calls.length, 0, 'the demo never calls a client');
});

test('PO wiring: view, route, sign-out reset, service worker and version; no em dash, key or project ref in the screen', () => {
  const app = read('app.js'), js = read('posts/PO_posts.js'), css = read('posts/PO_posts.css'), me = read('tests/PO_posts.test.mjs');
  assert.ok(read('index.html').includes('<section class="view" id="v-posts"></section>'));
  assert.match(app, /'analytics', 'posts'\];/); assert.match(app, /\|analytics\|posts\)\/\.test\(location\.hash\)/); assert.match(app, /'AN_Analytics', 'PO_Posts'\]\.forEach/); assert.match(app, /key === 'posts' \|\| key === 'supply'/);
  const sw = read('sw.js'); assert.ok(sw.includes("'./posts/PO_posts.js', './posts/PO_posts.css'")); assert.match(sw, /CACHE_NAME = 'cs-shell-v119'/);
  assert.equal(JSON.parse(read('package.json')).version, '3.4.93'); assert.match(app, /version: '3.4.93'/);
  for (const [f, s] of [['PO_posts.js', js], ['PO_posts.css', css], ['PO_posts.test.mjs', me]]) {
    assert.ok(!/\u2014/.test(s), f + ' has no em dash'); if (f !== 'PO_posts.test.mjs') assert.ok(!/sb_publishable|sb_secret|service_role|supabase\.co|eyJhbGci/.test(s), f + ' has no key or project address');
  }
  assert.ok(!/#[0-9A-Fa-f]{3,8}\b|rgba?\(/.test(css), 'tokens only, no new colours'); assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);
  assert.match(css, /\.PO_b \{[^}]*min-height: 46px/); assert.ok(!/text-overflow: ellipsis/.test(css));
});
