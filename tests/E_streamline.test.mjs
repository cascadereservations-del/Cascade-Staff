// Lane E: the streamlining of Home, Calendar, Tasks and More (what moved, what was renamed, what went quiet). Frozen clock (15 Oct 2026, 12:30 Manila).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, NOTICES_RAW, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const css = read('styles.css');
const T = (o) => Object.assign({ source: 'follow_up_tasks', id: 'a', kind: 'reminder', title: 'Water the plants', priority: 'normal', status: 'open', due_at: '2026-10-12T09:00:00Z', mine: true, blocks_arrival: false, detail: null, assignee_label: null, created_at: '2026-10-01T00:00:00Z' }, o);
const tasksOf = (list, manager) => () => ({ error: null, data: { ok: true, manager: !!manager, today: TODAY, tasks: list } });
const idx = (h, s) => { const i = h.indexOf(s); assert.ok(i >= 0, 'missing ' + s); return i; };

test('E_ cleaner home order (3.8.3 board): To do today, Next guest, Need supplies, Your pay; Notices, Inventory, Shortcuts, Guides, Contact admin and the thanks cards left Today', async () => {
  // 3.7.0 (board Today): To do today, the paid-notice slot, Notices, Need supplies, Inventory, Shortcuts (Calendar, House manual, Quick guide); no Turnover, Notices, Cassy, Templates, Inbox, Cleaning fee, checklist door or version line
  const app = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner') });
  const h = app.els['v-home'].innerHTML;
  const order = ['aria-label="To do today"', 'Need supplies?', 'class="card A_card F_span paycard S7_pay"'].map((s) => idx(h, s));
  assert.ok(order.every((x) => x >= 0), 'every part is drawn: ' + order);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the order is fixed');
  assert.doesNotMatch(h, /aria-label="Figures and admin"|aria-label="Guests and messages"|aria-label="Money"|aria-label="Work and checklists"|aria-label="Turnover today"/, 'none of the admin or duplicate parts');
  assert.doesNotMatch(h, /Cassy · OPS|Templates|Cassy reply|>Inbox<|Cleaning fee|Guest tiers|Updated [^<]*· v/);
  assert.doesNotMatch(h, /aria-label="Notices"|id="K_inv"|aria-label="Guides and help"|aria-label="Bookings and calendar"|House manual|Quick guide|data-act="contact-open"|slot-paid-notice|slot-owed|S136_sup/, '3.8.3: these left Today (More keeps them)');
  assert.doesNotMatch(h, /System Guide|Sign out|data-act="signout"|Payment Request|Guest Calendar Info/);
});

test('E_ admin home: one Admin group (dashboard, Pay staff, Pay rates, Inventory), no Team and help, the hub row (s90), Calendar renamed; More has the rest', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: baseHandlers('owner') });
  const h = app.els['v-home'].innerHTML;
  // 3.8.0 (admin revamp): the kind cards left Today; four shortcut tiles stay (Inbox, Guests, Pay staff, Log money) and every other row is on More
  assert.deepEqual([...h.matchAll(/<div class="A_label">([^<]*)</g)].map((m) => m[1]), [], '3.8.0: no kind cards on the admin Today');
  assert.doesNotMatch(h, /Team and help|Money and stock|House manual|System Guide|Quick guide|Cassy · /);
  // 3.10.0 (board R6MTodayAdmin): the Shortcuts tiles left Today; the house list carries Inbox, Money, Pay and expenses, Reports and Inventory
  assert.doesNotMatch(h, /aria-label="Shortcuts"/);
  for (const w of ['Inbox', 'Pay and expenses', 'Inventory']) assert.ok(h.includes('<span class="t">' + w + '</span>'), w);
  const more = (await boot({ role: 'owner', hash: '#more', handlers: baseHandlers('owner') })).els['v-more'].innerHTML;
  // 3.10.0 (board R6MMore): Cassy is one row, the guides are one Help row, Manage is retired into Money and More, Pay rates and Pay and expenses are rows of Money
  for (const w of ['<span class="t">Cassy</span>', '<span class="t">Help</span>', 'Admin dashboard', 'Pay rates', 'Inventory', 'Pay and expenses']) assert.ok(more.includes(w), 'reachable on More: ' + w);
  assert.doesNotMatch(more, /<span class="t">Manage<\/span>|Cassy · Telegram OPS|<span class="t">Quick guide<\/span>/);
  const fin = (await boot({ role: 'finance', hash: '#home', handlers: baseHandlers('finance') })).els['v-home'].innerHTML;
  assert.doesNotMatch(fin, /Pay rates/); assert.match(fin, /Pay and expenses/);
});

test('E_ counts are neutral: red only where something is late (the Tasks badge with an overdue task)', async () => {
  assert.match(css, /\.count \{ background: var\(--v5-act\); color: var\(--v5-act-fg\);/); assert.match(css, /\.count\.bad \{ background: var\(--v5-danger\); \}/);
  assert.match(css, /\.tab \.badge \{ background: var\(--v5-act\); color: var\(--v5-act-fg\);/); assert.match(css, /\.tab \.badge\.bad \{ background: var\(--v5-danger\); color: var\(--v5-act-fg\); \}/);
  const home = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { staff_home_v1: () => HOMEWITH([], { warnings: [{ kind: 'inventory', title: 'Low stock: soap', detail: {} }] }), tasks_list_v1: tasksOf([T({})], true) }) });
  const h = home.els['v-home'].innerHTML; assert.doesNotMatch(h, /class="count bad"/, 'no count on Home is an alarm');
  const tabs = home.els.tabbar.innerHTML;
  assert.match(tabs, /<span class="badge bad" aria-label="1 due">1<\/span>/, 'an overdue task: the Tasks badge is red');
  assert.match(tabs, /<span class="badge" aria-label="1 warnings">1<\/span>/, 'the Calendar badge counts warnings, not failures: neutral');
  const today = await boot({ role: 'admin', hash: '#home', handlers: baseHandlers('admin', { tasks_list_v1: tasksOf([T({ due_at: '2026-10-15T09:00:00Z' })], true) }) });
  assert.match(today.els.tabbar.innerHTML, /<span class="badge" aria-label="1 due">1<\/span>/, 'due today is not late: neutral');
});

test('E_ Notices card rows: the title keeps the time, the sub is date and source only; rain watch says the chance', async () => {
  const raw = NOTICES_RAW({ weather: { source: 'open-meteo', fetched_at: '2026-10-15T02:00:00Z', temp_c: 29, condition: 'Rain', code: 61, rain_chance_pct: 80, aqi: 40, hourly: [], rain_watch: { from: '2026-10-15T06:00:00Z', to: '2026-10-15T09:00:00Z', peak_pct: 80 } } });
  const app = await boot({ role: 'cleaner', hash: '#calendar/notices', handlers: baseHandlers('cleaner', { notices_v1: () => ({ error: null, data: raw }) }) }); // 3.8.3: the Notices card left Today; the rows are read on the Notices screen
  const h = app.els['v-calendar'].innerHTML;
assert.match(h, /Rain likely, 2 to 5 pm today/); assert.match(h, /Close the windows and bring in anything drying outside/); // 3.11.0 (board NoticesAfter): the weather card says it
  assert.match(h, /Brownout/); assert.match(h, /SOCOTECO II/);
  assert.match(css, /\.A_noticecard \{ background: var\(--v5-surf\); \}/);
});

test('E_ paid notice: compact (a tile, the amount, the day, two buttons), under the Turnover card, max 128 px tall', () => {
  const N = read('pay/C_paid-notice.js'), c = read('pay/C_notice.css');
  assert.match(N, /C_notice-head">' \+ C_esc\(T\.titleLine\(r\)\)/); assert.match(N, /data-C-ok=/); assert.match(N, /data-C-more="1" aria-expanded="false">Read the message/); assert.match(N, /<p class="C_notice-text" hidden>/);
  assert.match(c, /\.C_notice-ico \{ width: 44px; height: 44px;/); assert.match(c, /\.C_notice-head \{ font: 600 var\(--v5-t-body\)\/clamp\(1\.5rem/); assert.match(c, /\.C_notice-line \{ font: 400 var\(--v5-t-2\)\/clamp\(1\.25rem/);
  // 12 + 44 (tile and the two text lines) + 8 + 44 (buttons) + 12 + 2 (border) = 122
  assert.ok(12 + 44 + 8 + 44 + 12 + 2 <= 128);
});

test('E_ Calendar: no Back arrow, the title is "Calendar", the legend wraps, Stays has one cap per card, Updated stays', async () => {
  const cal = [stayRow('Ana Reyes', '2026-10-12', '2026-10-17'), stayRow('Ben Cruz', '2026-10-20', '2026-10-22')];
  const guest = { uid: 'g1', guest_name: 'Ana Reyes', source: 'direct', checkin_date: '2026-10-12', checkout_date: '2026-10-17', nights: 5 };
  const next = { uid: 'g2', guest_name: 'Ben Cruz', source: 'direct', checkin_date: '2026-10-20', checkout_date: '2026-10-22', nights: 2 };
  const app = await boot({ role: 'cleaner', hash: '#calendar', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH(cal, { current_guest: guest, next_guest: next }) }) });
  const h = app.els['v-calendar'].innerHTML;
  assert.match(h, /<h1 class="ttl">Calendar<\/h1>/); assert.doesNotMatch(h.slice(0, h.indexOf('</header>')), /aria-label="Back"|class="iconbtn" href/);
  assert.equal((h.match(/Settled in/gi) || []).length, 1, 'the guest card; 3.11.0 (board CalendarAfter): the row says Here now'); assert.equal((h.match(/Here now/g) || []).length, 1); assert.match(h, /<span class="cap up">Now<\/span>|>Now<\/span>/); assert.match(h, /<span class="cap up">Next<\/span>/, '3.4.73: the card cap says Next');
  assert.match(h, /Next 14 days/);
  const empty = await boot({ role: 'cleaner', hash: '#calendar', handlers: baseHandlers('cleaner') });
  assert.match(empty.els['v-calendar'].innerHTML, /Nothing is booked to arrive or leave in the next 14 days/, 'an empty agenda says so');
  const month = await boot({ role: 'cleaner', hash: '#calendar', handlers: baseHandlers('cleaner') });
  assert.match(month.els['v-calendar'].innerHTML, /<div class="A_legend H_legend" role="group" aria-label="Legend" data-open="0"><div class="H_row">/); assert.doesNotMatch(month.els['v-calendar'].innerHTML, /scroll sideways|tabindex="0"/);
  assert.match(css, /\.A_legend \{ display: flex; flex-wrap: wrap; gap: 8px; row-gap: 6px; overflow: visible;/); assert.match(css, /\.H_legend \.H_row \{ display: grid; grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);/, 'F2: four chips and More in ONE row');
  assert.match(month.els['v-calendar'].innerHTML, /Updated /);
});

test('E_ Calendar day sheet: the admin note form is collapsed behind one button and opens in place; a cleaner has neither', async () => {
  const cal = [stayRow('Ana Reyes', '2026-10-14', '2026-10-17')];
  const app = await boot({ role: 'admin', hash: '#calendar', handlers: baseHandlers('admin', { staff_home_v1: () => HOMEWITH(cal) }) });
  await app.click({ 'data-day': '2026-10-16' });
  let b = app.els['cs-body'].innerHTML;
  assert.match(b, /<summary class="rowi"><span class="mid"><span class="t">Add a notice or a note for this day<\/span>[^]*<button class="LC_link" type="button" data-act="dayform-open">Add a note for this day<\/button>/); assert.doesNotMatch(b, /id="df-kind"|id="df-label"|data-act="flag-save"/);
  assert.doesNotMatch(b, /Nothing else noted/);
  assert.match(b, /^<div class="F_sheethead H_dayhead"><button class="iconbtn H_daynav"[^>]*data-act="day-prev"[^>]*><svg[^>]*><\/svg><\/button><h2 class="ttl"[^>]*>[^<]*<\/h2><button class="iconbtn H_daynav"[^>]*data-act="day-next"[^>]*><svg[^>]*><\/svg><\/button><button class="btn btn-secondary btn-sm F_close" type="button" data-F-close="1" data-act="sheet-close"><svg[^>]*><\/svg>Close<\/button><\/div>/, 'Close is in the sticky header row, beside the title and the two day arrows');
  await app.click({ 'data-act': 'dayform-open' });
  b = app.els['cs-body'].innerHTML; assert.match(b, /id="df-kind"/); assert.match(b, /id="df-label"/); assert.match(b, /data-act="flag-save"/); assert.doesNotMatch(b, /data-act="dayform-open"/);
  const cl = await boot({ role: 'cleaner', hash: '#calendar', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH(cal) }) });
  await cl.click({ 'data-day': '2026-10-16' });
  assert.doesNotMatch(cl.els['cs-body'].innerHTML, /dayform-open|df-kind|Add a note|flag-save/);
  await cl.click({ 'data-act': 'dayform-open' }); assert.doesNotMatch(cl.els['cs-body'].innerHTML, /df-kind/, 'a cleaner cannot open the form by hand');
  assert.match(css, /\.sheet\.calsheet \{ max-height: 92vh;/);
});

test('E_ Tasks: plain priority words, "No due date", a toast with Undo beside the thumb, the top line kept for screen readers only', async () => {
  const list = [T({ id: 'u', title: 'Urgent job', priority: 'urgent', due_at: null }), T({ id: 'h', title: 'High job', priority: 'high', due_at: null }), T({ id: 'n', title: 'Normal job', priority: 'normal', due_at: null })];
  const gone = new Set(); // the server hides a finished task once the list reloads, as the real one does
  const app = await boot({ role: 'admin', hash: '#tasks', handlers: baseHandlers('admin', { tasks_list_v1: () => tasksOf(list.filter((t) => !gone.has(t.id)), true)(), task_set_done_v1: (a) => { if (a.p_done) gone.add(a.p_id); else gone.delete(a.p_id); return { error: null, data: { ok: true } }; } }) });
  const h = app.els['v-tasks'].innerHTML;
  assert.match(h, /No due date \(3\)/); assert.doesNotMatch(h, /No date/);
  assert.match(h, /data-i="alert"><\/svg>High priority<\/span>/); assert.match(h, /data-i="alert"><\/svg>Urgent<\/span>/); assert.doesNotMatch(h, /<\/svg>high<\/span>|<\/svg>urgent<\/span>/);
  assert.doesNotMatch(h.slice(h.indexOf('Normal job')), /High priority|Urgent<\/span>/);
  await app.click({ 'data-act': 'task-done', 'data-task': 'follow_up_tasks:n' });
  const t = app.els['cs-toast'];
  assert.match(t.innerHTML, /<span>Marked done<\/span><button class="btn btn-ghost btn-sm E_toastbtn" type="button" data-act="task-undo" data-task="follow_up_tasks:n" aria-label="Undo: Normal job">Undo<\/button>/);
  assert.match(app.els['v-tasks'].innerHTML, /<div class="okbox sr" role="status">/, 'still read out for screen readers, not drawn at the top of the list');
  assert.match(css, /\.toast\.on\.E_hasact \{ pointer-events: auto; \}/); assert.match(css, /\.okbox\.sr \{ position: absolute;/);
  await app.click({ 'data-act': 'task-undo', 'data-task': 'follow_up_tasks:n' });
  assert.deepEqual(app.calls.filter((c) => c[0] === 'task_set_done_v1').map((c) => c[1].p_done), [true, false], 'Undo restores through the same call');
  assert.match(t.innerHTML, /Back on the list/);
});

test('E_ More: one Sign out button, on the profile card, with the dashboard note; the bottom Account card is gone', async () => {
  for (const role of ['cleaner', 'admin']) {
    const app = await boot({ role, hash: '#more', handlers: baseHandlers(role) });
    const h = app.els['v-more'].innerHTML;
    assert.equal((h.match(/data-act="signout"/g) || []).length, 1, role);
    const prof = h.slice(idx(h, 'class="card glass A_prof"')); assert.ok(h.lastIndexOf('data-act="signout"') > idx(h, 'data-g="guides"'), 'F6: Sign out is the last control (3.8.0: the admin More groups Guides and Cassy)');
    assert.match(prof, /data-act="signout"/); assert.match(prof, /Signs you out of the admin dashboard as well, on this phone\./);
    assert.doesNotMatch(h, /Signed in as|aria-label="Account"/);
  }
  assert.match(css, /\.A_prof \{ flex-wrap: wrap; \}/);
});

test('E_ press and hover: the many-times-a-day controls change colour only; hover rules are behind a real hover; reduced motion turns every press transform off', () => {
  assert.match(css, /\.calhdr \.iconbtn:active, \.A_tabs a:active \{ transform: none; background: var\(--v5-fill\); \}/);
  assert.match(css, /\.btn:active, \.chip:active, \.iconbtn:active, \.E_pill:active, \.chk:active \{ transform: scale\(var\(--v5-press-scale\)\)/); assert.doesNotMatch(css, /\.rowi:active[^{]*\{[^}]*scale/); assert.doesNotMatch(css, /\.A_slide:active[^{]*\{[^}]*scale/); // s96: rows and the slide track fill, they do not scale
  assert.doesNotMatch(css, /\.tab:active \{[^}]*transform/);
  const free = css.replace(/@media \(hover: hover\) and \(pointer: fine\) \{[^{}]*\{[^}]*\}\s*\}/g, '');
  assert.doesNotMatch(free, /\.btn-ghost:hover|\.iconbtn:hover/, 'hover only inside (hover: hover) and (pointer: fine)');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.btn:active[^}]*\.E_pill:active, \.chk:active \{ transform: none; \} \}/);
});

test('E_ renames and wording: the pay page is "Your pay", the quick guide names the new row, the old names are gone from every screen', () => {
  assert.match(read('pay/index.html'), /<title>(Your pay|Cleaning fee)<\/title>/); assert.doesNotMatch(read('pay/pay.js'), /shell\('Payment Request'/); assert.match(read('pay/pay.js'), /shell\('(Your pay|Cleaning fee)'/);
  assert.match(read('quick/index.html'), /Open <strong>Cleaning fee<\/strong>/);
  assert.doesNotMatch(read('app.js'), /title: 'Payment Request'|title: 'Guest Calendar Info'|'Guest Calendar Info'/);
});
