// 3.11.0 "less clutter": Inventory (boards Main, FilterA, FilterOn, ItemAfter) and the guest conversation (board ChatAfter), checked as a person sees them,
// and every function the screens had before is still reachable, per role.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setup, mockClient, item } from './I_harness.mjs';
import { load, mkClient, mountIt, listRow, thread, openHandoff, PSID, NOW } from './X_harness.mjs';

const seen = (h) => h.replace(/<span class="(?:sr|X_sr)"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const cat = () => ({ items: [
  item('t1', 'Toilet paper', 4, 12, { category: 'Toiletries', critical: true, optional: false, countedAt: '2026-08-01T00:00:00Z', codes: ['4800000000011'], unitCost: 95, lastPrice: 95 }),
  item('t2', 'Hand soap', 0, 3, { category: 'Toiletries', unit: 'bottles', critical: false, optional: false, countedAt: '2026-10-10T00:00:00Z' }),
  item('k1', 'Coffee', 18, 10, { category: 'Kitchen', critical: false, optional: false, countedAt: '2026-10-10T00:00:00Z' }),
  item('l1', 'Bath towels', 14, 10, { category: 'Linen', consumable: false, unit: 'pieces', critical: false, optional: false })
] });
const stock = (role, bar) => setup({ role, client: mockClient({ catalogue: cat(), rpc: {} }), bar });

test('boards Main, FilterA, FilterOn: one line of views, the rest in one sheet; ticks add up, the line names them, Clear puts all back', async () => {
  for (const role of ['owner', 'admin', 'cleaner', 'laundry']) {
    const e = await stock(role); await e.mount(''); let h = e.html();
    assert.equal((h.match(/class="LC_seg/g) || []).length, 2, role + ': Items or Shopping list, then the views'); assert.doesNotMatch(h, /class="chip/);
    assert.deepEqual([...h.matchAll(/data-act="chip" data-k="(\w+)" aria-pressed="(\w+)">(\w[\w ]*) <span class="LC_n">(\d+)/g)].map((m) => m.slice(1).join(' ')), ['first true All 4', 'low false Low 2', 'need false To count 1'], role);
    await e.act('lf-open'); assert.match(e.sheet(), /role="dialog" aria-modal="true"/);
    assert.match(seen(e.sheet()), /Filter Clear Close Show only Critical items 1 Consumables only 3 Group Kitchen 1 Linen 1 Toiletries 2 Show 4 items/, role);
    await e.act('lf-tick', { 'data-k': 'c:Toiletries' }); await e.act('lf-tick', { 'data-k': 'c:Kitchen' }); assert.match(e.sheet(), /Show 3 items/, 'groups add up');
    await e.act('lf-tick', { 'data-k': 'crit' }); assert.match(e.sheet(), /Show 1 item</, 'Show only narrows'); assert.match(e.html(), /All <span class="LC_n">4/, 'nothing moves behind the sheet before Show');
    await e.act('lf-show'); h = e.html(); assert.equal(e.sheet(), '');
    assert.match(h, /aria-label="Filter, 3 on"[^]*?class="LC_badge" aria-hidden="true">3</); assert.match(h, /Showing <b>[^<]*<\/b>, 1 item</); assert.match(h, /Toilet paper/); assert.doesNotMatch(h, /Bath towels|Coffee/);
    await e.act('lf-open'); await e.act('lf-tick', { 'data-k': 'crit' }); await e.act('lf-close'); assert.match(e.html(), /Filter, 3 on/, 'Close changes nothing');
    await e.act('lf-clear'); assert.match(e.html(), /Bath towels/); assert.doesNotMatch(e.html(), /LC_showing|LC_badge/);
  }
});

test('an old saved view still opens: out as Low, a group or Critical as a tick, All as All', async () => {
  for (const [chip, k, flt] of [['out', 'low', []], ['c:Linen', 'first', ['c:Linen']], ['crit', 'first', ['crit']], ['all', 'first', []]]) {
    const ss = { cs_I_view: JSON.stringify({ role: 'owner', tab: '', chip }) }, e = await setup({ role: 'owner', ss, client: mockClient({ catalogue: cat() }) }); await e.mount('');
    assert.match(e.html(), new RegExp('data-k="' + k + '" aria-pressed="true"'), chip); assert.equal((e.html().match(/Filter, (\d+) on/) || [0, '0'])[1], String(flt.length), chip);
  }
});

test('board Main: the More menu goes in the app bar when the shell gives a place for it, and is cleared on leaving', async () => {
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /slot: key === 'stock' \|\| key === 'inbox' \? 'H_bar' : ''/); assert.match(app, /bar: \$\('H_bar'\)/);
  const e = await stock('owner'); await e.mount(''); const m = /<details class="I_menu">[\s\S]*?<\/details>/.exec(e.html())[0];
  for (const a of ['rm-open', 'addlow-open', 'tidy', 'ilog-open', 'report', 'labels', 'o8-reqs']) assert.match(m, new RegExp('data-act="' + a + '"'), a);
});

test('board ItemAfter: one large button, facts, rows; photo, products and barcodes closed until tapped; each role keeps its actions', async () => {
  const want = { owner: ['low', 'shop', 'photo', 'prod', 'codes', 'price', 'levels', 'flags', 'history'], cleaner: ['low', 'shop', 'photo', 'levels', 'history'], finance: ['photo'] };
  for (const role of Object.keys(want)) {
    const e = await stock(role); await e.mount(''); await e.openCard('t1'); const h = e.sheet();
    assert.ok((h.match(/btn-primary/g) || []).length <= 1, role); assert.doesNotMatch(h, /aria-expanded="true"|I_photo_in|I_grid2/, role + ': nothing open by itself');
    for (const k of want[role]) assert.match(h, new RegExp('data-(?:k|kind)="' + k + '"'), role + ' ' + k);
    if (role === 'finance') assert.doesNotMatch(h, /data-kind="(?:update|flags|levels)"/);
    if (role === 'cleaner') assert.doesNotMatch(h, /₱|data-kind="flags"|Barcodes/, 'no money, no switches, no barcode list');
  }
  const o = await stock('owner'); await o.mount(''); await o.openCard('t1'); await o.act('ifold', { 'data-k': 'codes' });
  assert.match(o.sheet(), /data-k="codes" aria-expanded="true"/); assert.match(o.sheet(), /data-act="unlink" data-code="4800000000011"/); assert.match(o.sheet(), /data-k="photo" aria-expanded="false"/);
});

// ---- the conversation
const chat = async (t, o = {}) => {
  const env = load({ window: {} }), titles = [], bar = { innerHTML: '', querySelector: () => null, addEventListener() {}, removeEventListener() {} };
  const c = mkClient({ rpc: { concierge_conversations_v1: () => ({ data: [listRow(), listRow({ psid: 'psid-2', guest_name: 'Marco', open_handoffs: 0, needs_reply: false })], error: null }), concierge_thread_v1: () => ({ data: t, error: null }) } });
  const m = await mountIt(env, c, Object.assign({ sub: PSID, bar, setTitle: (x) => titles.push(x), openRecord() {} }, o)); return Object.assign(m, { env, bar, titles, c });
};
test('board ChatAfter: the name once, one line for who has the chat, three quick fills, the box with a round Send, text links and the days left', async () => {
  for (const role of ['owner', 'admin']) {
    const m = await chat(thread({ handoffs: [openHandoff()] }), { role });
    assert.equal(m.titles.at(-1), 'Honey'); assert.doesNotMatch(seen(m.el.html('thead').replace(/<h2 class="X_sr"[^]*?<\/h2>/, '')), /Honey/, 'not repeated under the bar');
    assert.match(m.el.html('cnr'), /class="X_state X_swarn"><span class="X_statet">Cassy handed this to you<small>Reason: priority, [^<]+<\/small><\/span><button type="button" class="LC_link" data-xa="noreply">No reply needed</);
    assert.doesNotMatch(m.el.html('msgs'), /Cassy handed this chat to you/, 'said once');
    assert.equal(seen(m.el.html('cquick')), 'Checking Check-in Check-out'); assert.match(m.el.html('cquick'), /aria-label="Fill in: Check-in time"/);
    assert.match(m.el.html('csend'), /class="X_send" data-xa="review" aria-label="Review and send" disabled/); await m.el.type('On our way'); assert.doesNotMatch(m.el.html('csend'), / disabled/);
    assert.equal(seen(m.el.html('cfoot')), 'Cassy draft Templates 6 days left'); assert.match(m.el.html('cfoot'), /class="LC_link" data-xa="draft"[^]*class="LC_link" data-xa="tpl"/);
    assert.doesNotMatch(m.el.all(), /class="btn[^"]*btn-primary/, 'Send is the one large action'); assert.doesNotMatch(m.el.html('cfoot'), /type="checkbox"/);
    for (const re of [/data-xa="record">Log a booking</, /Open the Page inbox/, /data-xa="refresh">Refresh</, /Messenger demo1234/]) assert.match(m.bar.innerHTML, re);
    await m.el.click('review'); assert.match(m.el.html('sheet'), /type="checkbox" data-xf="mark" checked> This answers the open handoff/); m.env.X.unmount(); assert.equal(m.bar.innerHTML, '');
  }
});
test('board ChatAfter: Let Cassy answer again stays one tap away whether or not the guest still needs a reply', async () => {
  const until = new Date(NOW + 3 * 86400000).toISOString();
  const a = await chat(thread({ human_until: until, needs_reply: false })); assert.match(a.el.html('cnr'), /You are handling this<small>3 days left<\/small><\/span><button[^>]*data-xa="resume"/); a.env.X.unmount();
  const b = await chat(thread({ human_until: until, needs_reply: true })); assert.match(b.el.html('cnr'), /data-xa="noreply"/); assert.match(b.bar.innerHTML, /data-xa="resume">Let Cassy answer again</); b.env.X.unmount();
});
test('the Inbox list: one switch at most, one line for what is shown, and no Needs you on every row of the Needs you list', async () => {
  const m = await chat(null, { sub: '' }); let h = m.el.html('list');
  assert.doesNotMatch(h, /X_chip|class="chip|>Inbox</); assert.match(h, /<b>1 needs you<\/b>/); assert.equal((h.match(/Needs you/g) || []).length, 0);
  assert.match(h, /data-xa="refresh"[^>]*>Refresh</); assert.match(h, />Open the Page inbox</);
  await m.el.click('filter', 'all'); h = m.el.html('list'); assert.match(h, /<span class="LC_warn">Needs you<\/span>/); assert.match(h, /<span>Cassy is answering<\/span>/); m.env.X.unmount();
});
test('the new rules keep to the tokens and stand still', () => {
  const css = fs.readFileSync(new URL('../inbox/X_inbox.css', import.meta.url), 'utf8'), part = css.slice(css.indexOf('/* 3.11.0 (board ChatAfter)'));
  assert.doesNotMatch(part, /#[0-9a-f]{3,8}\b|nowrap|infinite|font-size: \d+px/i); assert.match(part, /prefers-reduced-motion/);
});
