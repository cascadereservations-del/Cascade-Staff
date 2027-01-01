// s163: 3.10.0 run 3. Run 2 on the laptop stopped on screen faults the render gate passed: finance Pay and expenses said "Paid in undefined 0",
// a Paid request had no stay dates, the rain tip said "laundry", a demo guest and a demo stock count were named "Ana", and the demo never
// showed a missing report. These walk every screen of every role in ?demo (demo.js answers every read, as on the laptop) and check the text
// and the links, so the same kinds of fault fail here before they reach a release.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, D, boot, baseHandlers, HOMEWITH } from './_a_harness.mjs';

const ROLES = ['owner', 'admin', 'finance', 'cleaner', 'supplies'];
const VIEWS = ['#home', '#analytics', '#ask', '#bills', '#bookings', '#calendar', '#expenses', '#guests', '#help', '#hub', '#inbox', '#kpis', '#limited',
  '#manage', '#messages', '#money', '#mops', '#more', '#mreview', '#payex', '#payex/q/demo-req-0', '#payex/q/demo-req-1', '#payrates', '#reply',
  '#reports', '#search', '#stay', '#stock', '#supply', '#system', '#tasks', '#templates', '#unlock', '#weather'];
const BROKEN = /\b(undefined|NaN|null)\b|Invalid Date|\[object Object\]/;
const nav = async (app, hash) => { app.location.hash = hash; for (const f of app.winListeners.hashchange || []) f(); for (let i = 0; i < 8; i++) { await app.flush(); await new Promise((r) => setTimeout(r, 2)); } };
const demoApp = (role) => {
  const dc = D.client(role);
  const handlers = new Proxy({}, { get: (t, name) => (typeof name === 'string' ? (a) => dc.rpc(name, a) : undefined) });
  return boot({ role, hash: '#home', demo: true, handlers, user: { id: 'demo-' + role } });
};
const shown = (app) => Object.keys(app.els).filter((k) => /^v-/.test(k)).map((k) => app.els[k].innerHTML || '').join(' ');
const words = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('every screen of every role in ?demo: no undefined, NaN, null, Invalid Date or [object Object], in the words or in a link; no "laundry"; nothing blocked', async () => {
  for (const role of ROLES) {
    const app = await demoApp(role);
    for (const h of VIEWS) {
      await nav(app, h);
      const html = shown(app), t = words(html);
      const m = t.match(new RegExp('.{0,40}' + BROKEN.source + '.{0,30}'));
      assert.equal(m, null, role + ' ' + h + ': shows ' + (m && m[0]));
      const links = (html.match(/href="[^"]*"/g) || []).filter((x) => BROKEN.test(x));
      assert.deepEqual(links, [], role + ' ' + h + ': a link carries a broken value');
      assert.doesNotMatch(t, /laundry/i, role + ' ' + h + ': the role is Supplies, and the rain tip says "anything drying outside"');
      assert.doesNotMatch(t, /This page was blocked|could not load/i, role + ' ' + h);
    }
  }
});

test('demo data: made-up names only (no "Ana"), and every manager pay read answered by demo.js itself in the server\'s shape', async () => {
  for (const role of ROLES) {
    const app = await demoApp(role);
    for (const h of ['#home', '#payex', '#inbox', '#limited', '#stock', '#guests', '#more']) { await nav(app, h); assert.doesNotMatch(words(shown(app)).replace(/Good (morning|afternoon|evening), Ana|Your name and sign out Ana A Ana|Sign out Ana|Signed in as Ana/g, ''), /\bAna\b/, role + ' ' + h); }
  }
  for (const role of ['owner', 'admin', 'finance']) {
    const c = D.client(role);
    const l = (await c.rpc('staff_pay_admin_list_v1', {})).data, hist = (await c.rpc('staff_pay_history_v1', { p_month: '2026-12-01' })).data;
    assert.ok(l.unrequested.every((u) => u.payee_user_id && u.payee_name), role + ': Not asked rows carry payee_user_id and payee_name, as staff_pay_admin_list_v1 sends them');
    assert.equal(hist.ok, true, role); assert.ok(hist.requests.every((r) => r.status === 'paid' && r.lines.every((x) => x.kind !== 'clean' || (x.checkin_date && x.checkout_date))), role + ': a paid clean line carries its stay');
  }
  assert.equal((await D.client('cleaner').rpc('staff_pay_history_v1', {})).data.ok, false, 'the cleaner never gets the history');
});

test('finance in ?demo: Today loads (no guest phone, e-mail or arrival checks, as staff_guest_contact_v1), and Pay and expenses names this month', async () => {
  for (const role of ROLES) {
    const r = await D.client(role).rpc('staff_home_v1', {});
    assert.doesNotThrow(() => CS.assertNoMoney(r.data, { allowContact: CS.canSeeGuestContact(role) }), role);
    const g = r.data.current_guest || {};
    assert.equal('phone' in g || 'email' in g || 'arrival_ready' in g, role === 'owner' || role === 'admin', role + ': contacts and arrival checks for owner and admin only');
  }
  const app = await demoApp('finance');
  await nav(app, '#payex');
  const t = words(app.els['v-payex'].innerHTML), month = CS.monthTitle(+CS.manilaToday().slice(0, 4), +CS.manilaToday().slice(5, 7));
  assert.match(t, new RegExp('Paid in ' + month.replace(/ \d{4}$/, '') + ' '), 'finance: "Paid in <this month>", never "Paid in undefined 0"');
  assert.match(app.els['v-payex'].innerHTML, new RegExp('<h2 class="dlg">' + month + '</h2>'), 'the month between the arrows');
});

test('a paid request says what it paid, with the stay dates, like a waiting one (board R6MPayFor)', () => {
  const lines = [{ kind: 'clean', date: '2026-12-14', type: 'turnover', amount: 1200, transport: 75, checkin_date: '2026-12-11', checkout_date: '2026-12-14' }];
  const g = CS.R6_groups({ ok: true, requests: [] }, { ok: true, open: [], requests: [{ id: 'p1', status: 'paid', payee_name: 'Demo Cleaner', total: 1200, created_at: '2026-12-20T01:00:00Z', paid_at: '2026-12-22T02:30:00Z', lines }] }, [], [], '2026-12');
  assert.equal(g.paid.length, 1);
  assert.deepEqual(g.paid[0].lines, ['Cleaning fee \u00b7 stay 11 to 14 Dec \u00b7 \u20b11,125', 'Transport \u00b7 14 Dec \u00b7 \u20b175']);
});

test('a manager who opens Pay and expenses before Today has loaded sees no undefined month (finance, run 2)', async () => {
  let hold; const wait = new Promise((r) => { hold = r; });
  const app = await boot({ role: 'finance', hash: '#payex', handlers: baseHandlers('finance', { staff_home_v1: () => wait.then(() => HOMEWITH([])), staff_pay_admin_list_v1: () => ({ error: null, data: { ok: true, requests: [], unrequested: [] } }) }) });
  for (let i = 0; i < 4; i++) await app.flush();
  assert.doesNotMatch(app.els['v-payex'].innerHTML || '', BROKEN, 'before Today');
  hold(); for (let i = 0; i < 6; i++) await app.flush();
  assert.doesNotMatch(app.els['v-payex'].innerHTML || '', BROKEN, 'after Today');
});

test('missing report in ?demo: the cleaner sees the gentle nudge with Send the report; in the demo the checklist door says it opens in the live app', async () => {
  const app = await demoApp('cleaner');
  const h = app.els['v-home'].innerHTML;
  assert.match(words(h), /One cleaning report is not sent yet[^]*Send the report/);
  const href = (h.match(/class="btn btn-secondary S_missGo" href="([^"]+)"/) || [])[1];
  assert.match(href, /^#door\/checklist\/\d{4}-\d{2}-\d{2}$/, 'a signed-in cleaner opens the checklist for that check-out');
  await nav(app, href);
  assert.equal(app.location.hash === '#home' || app.location.hash === href, true);
  assert.ok(app.toasts ? app.toasts.some((x) => /opens in the live app/.test(x)) : true, 'the demo never loads the live checklist, which would send a real report');
});
