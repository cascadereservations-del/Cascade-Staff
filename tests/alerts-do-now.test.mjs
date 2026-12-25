// Needs you in three levels (alerts/AL_now.js + the AL_ hooks of app.js; owner 24 Dec 2026, "Build it as drawn"): Do now from staff_alerts_v1, To do, Good to know, Cleared by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { read, boot, HOMEWITH, baseHandlers, stayRow, TODAY, NOW } from './_a_harness.mjs';

const home = (a) => a.els['v-home'].innerHTML, more = (a) => a.els['v-more'].innerHTML;
const card = (h) => { const i = h.indexOf('id="NY_card"'); return i < 0 ? '' : h.slice(i, h.indexOf('<span>Guests') > i ? h.indexOf('<span>Guests') : undefined); };
const part = (c, t) => { const i = c.indexOf('aria-label="' + t + '"'); return i < 0 ? '' : c.slice(i, c.indexOf('</section>', c.indexOf('NA_l"', i))); };
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const ago = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const al = (o) => Object.assign({ id: 'a1', kind: 'guest', ref: null, day: null, title: 'A guest needs a person', detail: 'Cassy handed this chat over.', url: './#inbox', at_once: false, opened_at: ago(20), gone: false, taken_at: null, taken_by: null, mine: false, can_sort: false }, o);
const list = (open, cleared, repeat) => () => ({ error: null, data: { ok: true, repeat: repeat !== false, open, cleared: cleared || [] } });
const task = (o) => Object.assign({ source: 'follow_up_tasks', id: 't1', kind: 'reminder', title: 'Fix the gate latch', priority: 'normal', status: 'open', due_at: null, mine: true, blocks_arrival: false, detail: null, assignee_label: null, created_at: '2026-10-01T00:00:00Z' }, o);
const tasks = (l) => () => ({ error: null, data: { ok: true, manager: true, today: TODAY, tasks: l } });
const mod = (win) => { vm.runInContext(read('alerts/AL_now.js'), vm.createContext({ window: win, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW.getTime()); } static now() { return NOW.getTime(); } } })); };
const go = (role, over, hash, extra) => boot(Object.assign({ role, hash: hash || '#home', handlers: baseHandlers(role, over), winInit: mod }, extra || {}));

test('Do now: each row says how long it waits and has one button; the number is the Do now rows, in red; the line says how many can wait', async () => {
  for (const role of ['owner', 'admin']) {
    const a = await go(role, { staff_alerts_v1: list([al({ id: 'g', at_once: true, can_sort: true }), al({ id: 'l', kind: 'lock', ref: 'lock', title: 'The door lock is offline', taken_at: ago(65), taken_by: 'Ana', opened_at: ago(130) })]), tasks_list_v1: tasks([task({ due_at: '2026-10-15T09:00:00Z' })]) });
    const c = card(home(a)), d = part(c, 'Do now');
    assert.match(c, /class="NY_n num NA_red" id="NY_n"[^>]*>2</, role); assert.match(c, /id="NY_pre">2 to do now, 1 can wait</, role); assert.match(c, / open><summary/, role + ': nobody has the first one, so it is open');
    assert.match(d, /A guest needs a person[^]*Waiting 20 min[^]*data-act="al-take" data-id="g"[^>]*>I’ve got it</, role); assert.match(d, /Ana has it<\/b>, since 11:25 am/, role);
    assert.equal((d.match(/al-take/g) || []).length, 1, 'a taken one has no second button'); assert.match(d, /href="#inbox"/); assert.match(d, /href="#doorcode\/lock-codes"/);
    assert.ok(c.indexOf('Do now</h3>') < c.indexOf('To do</h3>')); assert.doesNotMatch(c, /See all/);
  }
});

test('I’ve got it, Undo, Sorted (asked once in the row); a failed save says so and changes nothing', async () => {
  let row = al({ id: 'g', at_once: true, can_sort: true }), open = [row], fail = false;
  const a = await go('admin', { staff_alerts_v1: () => list(open)(), staff_alert_take_v1: (x) => { if (fail) return { data: null, error: { message: 'down' } }; row = Object.assign({}, row, x.p_on === false ? { taken_at: null, taken_by: null, mine: false } : { taken_at: ago(0), taken_by: 'Zz', mine: true }); open = [row]; return { error: null, data: { ok: true, taken_at: row.taken_at, taken_by: row.taken_by, mine: row.mine } }; },
    staff_alert_sorted_v1: () => { open = []; return { error: null, data: { ok: true } }; } });
  const of = (n) => a.calls.filter((c) => c[0] === n || c.name === n).length;
  await a.click({ 'data-act': 'al-take', 'data-id': 'g' }); assert.match(card(home(a)), /You have it<\/b>, since 12:30 pm[^]*data-act="al-ask"[^>]*>Sorted</);
  await a.click({ 'data-act': 'al-undo', 'data-task': 'g' }); assert.match(card(home(a)), /data-act="al-take"/);
  fail = true; await a.click({ 'data-act': 'al-take', 'data-id': 'g' }); assert.match(card(home(a)), /data-act="al-take" data-id="g"[^>]*"(?! disabled)>I’ve got it/); fail = false;
  await a.click({ 'data-act': 'al-take', 'data-id': 'g' }); await a.click({ 'data-act': 'al-ask', 'data-id': 'g' }); assert.match(card(home(a)), /Is it sorted\?[^]*data-act="al-no"[^]*data-act="al-yes"/); assert.equal(of('staff_alert_sorted_v1'), 0, 'nothing is closed before the yes');
  await a.click({ 'data-act': 'al-no', 'data-id': 'g' }); assert.doesNotMatch(card(home(a)), /al-yes/);
  await a.click({ 'data-act': 'al-ask', 'data-id': 'g' }); await a.click({ 'data-act': 'al-yes', 'data-id': 'g' }); assert.equal(part(card(home(a)), 'Do now'), '');
});

test('a thing shows once: a Do now row takes the place of its old row (blocking task, system check, booking with a receipt), the rest stay in To do', async () => {
  const f = (key, sev) => ({ key, check_id: 'V8', severity: sev, title: 'Check ' + key, detail: {}, first_seen: TODAY + 'T01:00:00Z', last_seen: TODAY + 'T01:00:00Z' });
  const over = { tasks_list_v1: tasks([task({ id: 'w1', source: 'work_orders', title: 'No water in the shower', blocks_arrival: true, due_at: '2026-10-14T09:00:00Z' }), task({ id: 't9', title: 'Order new pillows', due_at: '2026-10-14T09:00:00Z' })]),
    staff_verifier_findings_v1: () => ({ error: null, data: { ok: true, findings: [f('V8:x', 'red'), f('V5:y', 'yellow')] } }),
    staff_inquiry_payments_v1: () => ({ error: null, data: [{ id: 'b1', guest_name: 'Ana Cruz', checkin_date: '2026-10-20', checkout_date: '2026-10-22', receipt_sent: true }, { id: 'b2', guest_name: 'Ben Diaz', checkin_date: '2026-10-25', checkout_date: '2026-10-27' }] }) };
  const old = card(home(await go('owner', over))); for (const s of ['No water in the shower', 'Ana Cruz', '2 system checks']) assert.ok(old.includes(s), 'without the list: ' + s);
  const c = card(home(await go('owner', Object.assign({ staff_alerts_v1: list([al({ id: '1', kind: 'blocks', ref: 'w1', title: 'No water in the shower' }), al({ id: '2', kind: 'check', ref: 'V8:x', title: 'Check V8:x' }), al({ id: '3', kind: 'receipt', ref: 'b1', title: 'Payment to check: Ana' })]) }, over))));
  const todo = part(c, 'To do'); assert.equal((c.match(/No water in the shower<\/span>/g) || []).length, 1); assert.doesNotMatch(todo, /No water|Ana Cruz|V8:x|2 system checks/); assert.match(todo, /Ben Diaz/); assert.match(todo, /Overdue: 1 task/); assert.match(todo, /Check V5:y/);
  assert.match(c, /href="#bookings\/b1"/); assert.match(c, /data-act="checks-open"/); assert.match(c, /data-act="attn-tasks" data-filter="blocks"/);
});

test('To do shows four rows, then Show N more; the number under Needs you is the rows; red first, then the bookings; a task with no date is a row', async () => {
  const over = { staff_alerts_v1: list([]), tasks_list_v1: tasks([task({ id: 'o', title: 'Late thing', due_at: '2026-10-13T09:00:00Z' }), task({ id: 'd', title: 'Today thing', due_at: '2026-10-15T09:00:00Z' }), task({ id: 'u1', title: 'Cleaning report not in, 10 Oct' }), task({ id: 'u2', title: 'Other' })]),
    staff_inquiry_payments_v1: () => ({ error: null, data: ['b1', 'b2', 'b3'].map((id) => ({ id, guest_name: 'Guest ' + id, checkin_date: '2026-10-25', checkout_date: '2026-10-27' })) }) };
  const a = await go('owner', over); let c = card(home(a)), t = part(c, 'To do'); const n = (h) => (h.match(/<li class="B_row/g) || []).length;
  assert.equal(n(t), 4); const m = +/Show (\d+) more</.exec(c)[1], w = +/id="NY_pre">(\d+) can wait</.exec(c)[1]; assert.equal(m + 4, w); assert.match(c, /class="NY_n num NA_calm"/);
  assert.ok(t.indexOf('Overdue: 1 task') < t.indexOf('Guest b1') && t.indexOf('Guest b1') > 0, 'red, then bookings');
  await a.click({ 'data-act': 'al-more' }); c = card(home(a)); t = part(c, 'To do'); assert.equal(n(t), w); assert.match(c, />Show fewer</); assert.match(t, /2 tasks with no date<\/span><span class="s">Cleaning report not in, 10 Oct and 1 more</);
});

test('notices are Good to know and never in a number; what cleared says why and when; with nothing waiting the card still shows them', async () => {
  const cl = [{ title: 'The door lock is offline', why: 'The lock answered again.', at: ago(60), by: null }, { title: 'A guest can’t get in: Zara', why: 'Sorted.', at: ago(60 * 24 * 9), by: 'Ana' }];
  const a = await go('admin', { staff_alerts_v1: list([], cl) }), c = card(home(a));
  assert.match(c, /Good to know/); assert.match(text(c), /Cleared by itself 1 this week/); assert.match(text(c), /The door lock is offline The lock answered again Today 11:30 am/); assert.match(text(c), /Sorted, Ana Tue 6 Oct 12:30 pm/);
  assert.match(c, /id="NY_pre">Nothing waits for you</); assert.doesNotMatch(c, /id="NY_n"/); assert.doesNotMatch(c, /^id="NY_card" hidden/); assert.doesNotMatch(c, / open><summary class="NY_sum"/);
});

test('an overlap keeps the app’s own words and opens its day; a direct stay open on Airbnb opens in place; both leave To do', async () => {
  const rows = [stayRow('Ana Reyes', '2026-10-20', '2026-10-23', { uid: 'u1' }), stayRow('Ben Cruz', '2026-10-22', '2026-10-25', { uid: 'u2' })];
  const over = { staff_home_v1: () => HOMEWITH(rows) }, o = [al({ id: 'v', kind: 'double', ref: 'V1:x:y', day: '2026-10-22', title: 'Two stays overlap', detail: '20 Oct to 23 Oct and 22 Oct to 25 Oct' }), al({ id: 'f', kind: 'double', ref: 'air:u9', day: '2026-10-28', title: 'A direct stay is still open on Airbnb', detail: '28 Oct to 29 Oct. Block these nights on Airbnb.' })];
  assert.match(card(home(await go('owner', over))), /Clash: Ana Reyes and Ben Cruz overlap/);
  const c = card(home(await go('owner', Object.assign({ staff_alerts_v1: list(o) }, over)))), d = part(c, 'Do now');
  assert.match(d, /data-act="notice-cal" data-date="2026-10-22"/); assert.match(d, /Ana Reyes and Ben Cruz overlap[^]*22 to 23 Oct, 1 night\. One booking needs to move/); assert.doesNotMatch(c, /Clash: /);
  assert.match(d, /data-date="2026-10-28"[^]*A direct stay is still open on Airbnb/, 'a stay the app cannot see opens its day');
  const R = { lib: { canRecord: () => true, airbnbBlockMissing: () => [], runsOf: () => [{ from: '2026-10-28', to: '2026-10-29' }], AIRBNB_URL: 'https://www.airbnb.com/x' }, setHost() {} };
  const h = { staff_home_v1: () => HOMEWITH([stayRow('Cara Lim', '2026-10-28', '2026-10-29', { uid: 'u9' }), stayRow('Dan Go', '2026-11-05', '2026-11-06', { uid: 'u8' })]), staff_app_facts_v1: () => ({ error: null, data: { ok: true, airbnb_synced_at: ago(5), booking_created: { u9: ago(2000), u8: ago(2000) } } }), staff_alerts_v1: list([o[1]]) };
  const g = card(home(await go('owner', h, '#home', { winInit: (w) => { mod(w); w.R_Record = R; } }))), n = part(g, 'Do now');
  assert.match(n, /Block 28 to 29 Oct on Airbnb[^]*Open Airbnb[^]*Copy dates[^]*al-take/); assert.doesNotMatch(n, /Dan/); assert.match(part(g, 'To do'), /Block 5 to 6 Nov on Airbnb/); assert.doesNotMatch(part(g, 'To do'), /Cara/);
});

test('a server without the list, a failed read, or no module: Needs you stays the one list; cleaner and supplies never ask', async () => {
  const over = { tasks_list_v1: tasks([task({ due_at: '2026-10-14T09:00:00Z' })]) };
  const plain = card(home(await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', over) }))); assert.match(plain, /See all/);
  for (const h of [undefined, () => ({ data: null, error: { code: 'PGRST202', message: 'x' } }), () => ({ data: null, error: { message: 'network' } }), () => ({ error: null, data: { ok: false, reason: 'not_authorized' } })]) assert.equal(card(home(await go('admin', h ? Object.assign({ staff_alerts_v1: h }, over) : over))), plain);
  for (const role of ['cleaner', 'laundry']) { const a = await go(role, { staff_alerts_v1: list([al({})]) }); assert.ok(!JSON.stringify(a.calls).includes('staff_alerts_v1'), role); assert.doesNotMatch(home(a), /NA_|al-take/, role); }
});

test('the pill opens Needs you itself; the switch is in More for the owner and admins, not for finance', async () => {
  const over = { staff_alerts_v1: list([al({ kind: 'receipt', ref: 'b1', title: 'Payment to check: Ana' })]) };
  for (const role of ['owner', 'admin', 'finance']) { const a = await go(role, over, '#more'); assert.match(more(a), /System health|Admin dashboard/, role); assert.equal(/data-act="al-repeat" aria-checked="true"/.test(more(a)), role !== 'finance', role); }
  const a = await go('admin', over); await a.click({ 'data-act': 'attn-open' }); assert.doesNotMatch((a.els['cs-body'] || {}).innerHTML || '', /To look at|Overdue/); assert.match(card(home(a)), / open><summary/);
});

test('the phone: a Do now alert is a new one each time and the one before it goes; other alerts are untouched', async () => {
  const on = {}, shown = [], live = [{ tag: 'do-now-admins-1', close() { this.gone = 1; } }, { tag: 'inbox', close() { this.gone = 1; } }, { tag: 'do-now-admins-2', close() { this.gone = 1; } }], reg = { showNotification: (t, o) => { shown.push([t, o]); return Promise.resolve(); }, getNotifications: () => Promise.resolve(live) };
  vm.runInContext(read('pay/C_push-sw.js'), vm.createContext({ self: { addEventListener: (t, f) => { on[t] = f; }, registration: reg, clients: {} } }));
  let p; const push = (d) => { on.push({ data: { json: () => d }, waitUntil: (x) => { p = x; } }); return p; };
  await push({ title: 'Do now', body: 'Do now: the door lock is offline.', tag: 'do-now-admins-2', url: './#home' }); assert.equal(shown[0][1].tag, 'do-now-admins-2'); assert.deepEqual(live.map((n) => !!n.gone), [true, false, false]);
  await push({ title: 'x', body: 'y', tag: 'inbox' }); assert.equal(live[2].gone, undefined);
});

test('the module: words, sizes and safety', () => {
  const css = read('alerts/AL_now.css'), js = read('alerts/AL_now.js'), sw = read('sw.js');
  assert.match(css, /\.NA_got \{[^}]*min-height: 44px/); assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b/i, 'tokens only'); assert.doesNotMatch(js, /localStorage|sessionStorage|swipe/); assert.match(sw, /'\.\/alerts\/AL_now\.js', '\.\/alerts\/AL_now\.css'/);
  const w = {}; mod(w); assert.equal(w.AL_Now._waited(ago(0)), 'Just now'); assert.equal(w.AL_Now._waited(ago(60)), 'Waiting 1 hour'); assert.equal(w.AL_Now._waited(ago(60 * 49)), 'Waiting 2 days'); assert.equal(w.AL_Now._clean({ ok: false }), null);
  assert.equal(w.AL_Now._clean({ ok: true, open: [{ id: 1, title: '<b>x</b>', day: 'bad' }, { title: 'no id' }] }).open.length, 1);
});
